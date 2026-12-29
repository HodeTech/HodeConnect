import { test, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { fork } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import {
  digest,
  scope,
  registry,
  randomToken,
} from "../src/access/registry.js";
import { control as operate } from "../src/access/control.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { usage, applyRules } from "../src/staff/usage.js";
import { Traffic } from "../src/api/traffic.js";
import { batchEnabled } from "../src/api/batch.js";
import { server } from "../src/api/http.js";
import { server as historicalServer } from "./retired/http.js";
const pool = new Pool({ connectionString: process.env.HC_DB! });
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
async function setup(
  t: TestContext,
  suffix = "a",
  mixed = false,
  fleet = false,
  extraProfiles: string[] = [],
) {
  const token = randomToken(),
    old = randomToken(),
    editor = randomToken();
  const address = "mail@example.org";
  const cred = (
    s: string,
    scopes = [
      "messages.write",
      "messages.cancel",
      "messages.read",
      "events.read",
    ],
  ) => ({ sha256: digest(s), scopes, expiresAt: "2090-01-01T00:00:00Z" });
  const base = {
    organization: "m-" + digest(t.name).slice(0, 12),
    project: "e",
    app: suffix,
    environment: "development",
    enabled: true,
    ...(mixed && { limitPerMinute: 3, recipientLimitPerHour: 1 }),
    from: { alerts: address },
    route: {
      type: "sink",
      ...(fleet && { oneClickOrigins: ["https://example.org"] }),
    },
    messaging: {
      ...(fleet && { classifications: [{ key: "report", version: "2" }] }),
      revision: 1,
      managed: true,
      schedule: true,
      copies: true,
      validitySeconds: 3600,
      senders: [
        ...extraProfiles.map((profile) => ({
          profile,
          address,
          transport: "alerts",
          class: "notification",
        })),
        {
          profile: "service",
          address,
          transport: "alerts",
          class: "notification",
        },
      ],
    },
    credentials: [
      { ...cred(token), apiVersion: 2 },
      { ...cred(editor, ["templates.manage"]), apiVersion: 2 },
      ...(mixed ? [cred(old)] : []),
    ],
  };
  const app = registry([base])[0]!;
  const store = new Store(pool, vault);
  await store.ready(app);
  const api = (mixed ? historicalServer : server)([app], store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const url = "http://127.0.0.1:" + (api.address() as { port: number }).port;
  const call = async (
    path: string,
    data?: unknown,
    key?: string,
    auth = token,
    expected = scope(app),
  ) =>
    fetch(url + path, {
      signal: AbortSignal.timeout(20000),
      headers: {
        "X-HodeConnect-Expected-Scope": expected,
        Authorization: "Bearer " + auth,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(data === undefined
        ? {}
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-HodeConnect-Expected-Scope": expected,
              Authorization: "Bearer " + auth,
              ...(key ? { "Idempotency-Key": key } : {}),
            },
            body: JSON.stringify(data),
          }),
    });
  return { store, app, editor, token, old, base, cred, call, url };
}
test("only v2 is routable, including for credentials from a prior deployment", async (t) => {
  const { base, old, cred, store, token } = await setup(t);
  const app = registry([
    {
      ...base,
      limitPerMinute: 10,
      recipientLimitPerHour: 1,
      credentials: [{ ...base.credentials[0], batch: true }, cred(old)],
    },
  ])[0]!;
  const http = server([app], store);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    http.closeAllConnections();
    http.close();
  });
  const origin =
    "http://127.0.0.1:" + (http.address() as { port: number }).port;
  const headers = (key: string) => ({
    Authorization: "Bearer " + key,
    "X-HodeConnect-Expected-Scope": scope(app),
  });
  assert.equal(
    (
      await fetch(origin + "/v2/capabilities", {
        headers: { Authorization: "Bearer " + token },
      })
    ).status,
    403,
  );
  for (const [type, body, expected] of [
    ["text/plain", "{}", 415],
    ["application/json", " ".repeat(32769), 413],
    ["application/json", "{", 400],
  ] as const) {
    const response = await fetch(origin + "/v2/messages/validate", {
      method: "POST",
      headers: { ...headers(token), "Content-Type": type },
      body,
    });
    assert.equal(response.status, expected);
    assert.match((await response.json()).requestId, /^req_/);
  }
  for (const key of [token, old]) {
    for (const path of [
      "capabilities",
      "templates",
      "events",
      "messages",
      "messages/msg_0123456789abcdefghijklmn",
      "messages/msg_0123456789abcdefghijklmn/cancel",
      "template-library",
      "template-library/custom.alert/publish",
    ]) {
      for (const method of ["GET", "POST", "DELETE"]) {
        const response = await fetch(origin + "/v1/" + path, {
          method,
          headers: headers(key),
        });
        assert.equal(response.status, 404);
        assert.equal((await response.json()).code, "missing");
      }
    }
  }
  assert.equal(
    (await fetch(origin + "/v2/capabilities", { headers: headers(old) }))
      .status,
    403,
  );
  assert.equal(
    (await fetch(origin + "/v2/capabilities", { headers: headers(token) }))
      .status,
    200,
  );
  // A retained older credential still activates per-recipient limits for
  // this registry, even though only v2 operations are routable.
  const response = await fetch(origin + batchPath, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [1, 2].map(() => ({ key: randomToken(), message: msg })),
    }),
  });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.equal(results[0].status, 202);
  assert.equal(results[1].status, 429);
  assert.equal(results[1].code, "throttled");
  assert.ok(results[1].retryAfter > 0);
});
test("v2 opt-in and scoped discovery work with no catalog or quota", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  const path = "/v2/capabilities";
  const cap = await (await a.call(path)).json();
  assert.equal(cap.scope, scope(a.app));
  assert.equal(cap.quota.mode, "off");
  assert.deepEqual(cap.content, ["direct", "template"]);
  assert.equal(
    (await a.call(path, undefined, undefined, a.token, scope(b.app))).status,
    403,
  );
  assert.equal((await a.call("/v1/capabilities")).status, 404);
  assert.throws(() => registry([{ ...a.base, credentials: [a.cred(a.old)] }]));
  for (const key of [
    { ...a.base.credentials[1], batch: true },
    { ...a.base.credentials[0], batch: false },
  ]) {
    assert.throws(() => registry([{ ...a.base, credentials: [key] }]));
  }
  assert.throws(() =>
    registry([{ ...a.base, from: { alerts: "other@example.org" } }]),
  );
  assert.throws(() => registry([{ ...a.base, messaging: undefined }]));
});
import { completeAdmission } from "./retired/email.js";
import { createMailClient } from "../scripts/integration/email.js";
test("client keeps partial copy receipts uncertain and negotiates v2 explicitly", async (t) => {
  const a = await setup(t);
  const api = await a.call("/v2/capabilities");
  const client = createMailClient({
    origin: new URL(api.url).origin,
    scope: scope(a.app),
    token: a.token,
  });
  assert.deepEqual(await client.v2.capabilities(), await api.json());
  const now = "2027-01-01T00:00:00Z",
    m = {
      id: "msg_abcdef0123456789",
      acceptedAt: now,
      updatedAt: now,
      expiresAt: now,
      revision: 1,
      state: "queued",
    };
  assert(!completeAdmission(m, 1, 0));
  assert(!completeAdmission({ ...m, copies: { cc: [m], bcc: [] } }, 1, 0));
  assert(
    completeAdmission(
      { ...m, copies: { cc: [{ ...m, id: m.id + "2" }], bcc: [] } },
      1,
      0,
    ),
  );
});

import { design, compose, direct } from "../src/messaging/content.js";
import { oneClickOriginsFor } from "../src/messaging/policy.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { rawAlert } from "../src/delivery/ses/copies.js";
const fixture = {
  key: "report",
  class: "notification",
  contractVersion: 1,
  name: "First",
  variables: {
    type: "object",
    additionalProperties: false,
    required: ["title"],
    properties: { title: { type: "string" } },
  },
  defaultLocale: "de",
  fallbacks: { "de-AT": ["de"] },
  translations: {
    de: { subject: "Bereit", blocks: [{ type: "heading", text: "{{title}}" }] },
  },
};
test("the studio accepts a large design without raising normal message limits", async (t) => {
  const { call, editor } = await setup(t);
  const definition = {
    ...fixture,
    translations: {
      de: {
        ...fixture.translations.de,
        blocks: [{ type: "heading", text: "{{title}}" + "a".repeat(42000) }],
      },
    },
  };
  const command = { action: "draft", revision: 0, definition };
  assert.equal(
    (await call("/v2/template-library", command, undefined, editor)).status,
    200,
  );
  assert.equal((await call("/v2/messages/validate", command)).status, 413);
  definition.translations.de.blocks[0]!.text = "{{title}}" + "a".repeat(524288);
  const large = { ...command, revision: 1 };
  assert.equal(
    (await call("/v2/template-library", large, undefined, editor)).status,
    413,
  );
});
test("scoped immutable designs, stale writes and optional content", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  const save = { action: "draft", revision: 0, definition: fixture };
  const edit = (data: unknown) =>
    a.call("/v2/template-library", data, undefined, a.editor);
  assert.equal((await a.call("/v2/template-library", save)).status, 403);
  assert.equal((await edit(save)).status, 200);
  assert.equal((await edit(save)).status, 409);
  const list = async (x: typeof a) =>
    (await (await x.call("/v2/templates")).json()).templates;
  assert.deepEqual(await list(a), []);
  const pub = {
    action: "publish",
    revision: 1,
    key: "report",
    contractVersion: 1,
  };
  assert.equal((await edit(pub)).status, 200);
  assert.deepEqual(await list(b), []);
  assert.equal((await list(a))[0].contentVersion, 1);
  assert.equal(
    (
      await edit({
        ...save,
        revision: 2,
        definition: { ...fixture, name: "Second" },
      })
    ).status,
    200,
  );
  assert.equal((await list(a))[0].name, "First");
  assert.equal(
    (
      await edit({
        ...save,
        revision: 3,
        definition: {
          ...fixture,
          variables: { ...fixture.variables, required: [] },
        },
      })
    ).status,
    409,
  );
  assert.equal(
    (await edit({ ...pub, action: "disable", revision: 3 })).status,
    200,
  );
  assert.deepEqual(await list(a), []);
});
test("managed variables are escaped and locales are explicit, direct parts are literal", () => {
  const d = design(fixture),
    req = {
      key: "report",
      contractVersion: 1,
      locale: "de-AT",
      variables: { title: "<p>" },
    };
  assert.equal(compose(d, req).locale, "de");
  assert.match(compose(d, req).html!, /&lt;p&gt;/);
  assert.throws(() => compose(d, { ...req, variables: { title: false } }));
  assert.throws(() => compose(d, { ...req, locale: "tr" }));
  assert.throws(() =>
    design({
      ...fixture,
      translations: { de: { subject: "ok", html: "<script>run()</script>" } },
    }),
  );
  assert.throws(() => direct.parse({ subject: "a\r\nb", text: "hello" }));
  for (const parts of ["html", "text", "both"] as const) {
    const to = { address: "user@example.org" },
      text = "{{title}}\n中文",
      html = "<p>{{title}}</p>";
    const raw = rawAlert(
      {
        to,
        from: to,
        attemptId: "test",
        purpose: "alert",
        subject: "hi",
        expiresAt: "",
        tracking: "disabled",
        text,
        html,
        version2: { transport: "alerts", parts, extraTo: [], files: [] },
      },
      { to, cc: [] },
    ).toString();
    assert.equal(
      raw.includes(Buffer.from(text).toString("base64")),
      parts !== "html",
    );
    assert.equal(
      raw.includes(Buffer.from(html).toString("base64")),
      parts !== "text",
    );
  }
});

test("v2 catalog cursor includes contract and never leaks another scope or a draft", async (t) => {
  const a = await setup(t),
    b = await setup(t, "other");
  const edit = (op: unknown) =>
    a.call("/v2/template-library", op, undefined, a.editor);
  const save = { action: "draft", revision: 0 };
  assert.equal(
    (
      await edit({
        ...save,
        definition: { ...fixture, contractVersion: 2147483648 },
      })
    ).status,
    422,
  );
  for (let contractVersion = 1; contractVersion <= 51; contractVersion++) {
    assert.equal(
      (await edit({ ...save, definition: { ...fixture, contractVersion } }))
        .status,
      200,
    );
    assert.equal(
      (
        await edit({
          action: "publish",
          revision: 1,
          key: "report",
          contractVersion,
        })
      ).status,
      200,
    );
  }
  const page = await (await a.call("/v2/templates?q=rep")).json();
  assert.equal(page.nextCursor, "report.50");
  assert.equal(page.templates.length, 50);
  const last = await (
    await a.call("/v2/templates?after=" + page.nextCursor)
  ).json();
  assert.equal(last.templates.length, 1);
  assert.equal(last.templates[0].contractVersion, 51);
  assert.equal(last.more, false);
  assert.equal(
    (await a.call("/v2/templates?after=report.2147483648")).status,
    400,
  );
  assert.equal(
    (await a.call("/v2/templates?after=report.1&after=report.2")).status,
    400,
  );
  const item = "/v2/templates/report/51";
  assert.deepEqual(
    (await (await a.call(item)).json()).templates,
    last.templates,
  );
  assert.equal((await b.call(item)).status, 404);
  const managed = await (await edit({ action: "list" })).json();
  assert.equal(managed.nextCursor, "report.50");
  const next = await (
    await edit({ action: "list", after: managed.nextCursor })
  ).json();
  assert.deepEqual(
    next.templates,
    last.templates.map((x: object) => ({ ...x, publishedVersion: 1 })),
  );
});
import { inspect } from "../src/messaging/scan.js";
test("attachments stay quarantined across scanner outages", async (t) => {
  const a = await setup(t);
  a.app.messaging!.assets = true;
  a.app.messaging!.revision++;
  await a.store.ready(a.app);
  const f = {
    name: "demo.pdf",
    type: "application/pdf",
    data: Buffer.from("%PDF-synthetic\n%%EOF").toString("base64"),
    expiresAt: new Date(Date.now() + 7200000).toISOString(),
  };
  const post = async () => a.call("/v2/assets", f);
  const first = await (await post()).json();
  const status = (id: string, token = a.token) =>
    a.call("/v2/assets/" + id, undefined, undefined, token);
  assert.equal(first.state, "quarantine");
  assert.equal(
    (await (await status(first.assetId)).json()).state,
    "quarantine",
  );
  assert.equal((await status(first.assetId, a.editor)).status, 403);
  assert.equal((await status("asset_" + "x".repeat(24))).status, 404);
  await assert.rejects(
    inspect(pool, a.app, vault, async () => {
      throw new Error("offline");
    }),
  );
  assert.equal(
    (await inspect(pool, a.app, vault, async () => false)).state,
    "revoked",
  );
  assert.equal((await (await status(first.assetId)).json()).state, "revoked");
  const { assetId } = await (await post()).json();
  const mail = { ...msg, attachments: [{ assetId }] };
  assert.equal((await a.call(path, mail, randomToken())).status, 422);
  assert.equal(
    (
      await inspect(
        pool,
        a.app,
        vault,
        async (b) => b.toString() === "%PDF-synthetic\n%%EOF",
      )
    ).state,
    "ready",
  );
  assert.equal(
    (
      await a.call(
        path,
        { ...mail, attachments: [{ assetId, inline: true }] },
        randomToken(),
      )
    ).status,
    422,
  );
  assert.deepEqual(await (await status(assetId)).json(), {
    assetId,
    state: "ready",
    expiresAt: f.expiresAt,
  });
  assert.equal((await a.call(path, mail, randomToken())).status, 202);
});
import { releaseArtifacts } from "../src/delivery/canary.js";
test("direct transport proof binds application and policy with no synthetic template", async (t) => {
  const { app } = await setup(t);
  assert.notEqual(
    releaseArtifacts(app),
    releaseArtifacts({
      ...app,
      messaging: { ...app.messaging!, copies: false },
    }),
  );
});

import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
const msg = {
  to: [{ address: "reader@example.org" }],
  content: { subject: "Raporunuz hazır", html: "<p>{{title}}</p>" },
};
const path = "/v2/messages";
test("v2 direct intent, replay, atomic fanout, delivery, events and cancellation barrier", async (t) => {
  const { app, store, call } = await setup(t);
  const key = randomToken(),
    job = {
      ...msg,
      visibility: "shared",
      to: [...msg.to, { address: "reader2@example.org" }],
      cc: [{ address: "cc@example.org" }],
      bcc: [{ address: "hidden@example.org" }],
    };
  assert.equal((await call(path + "/validate", job)).status, 200);
  assert.equal((await call("/v2/submissions/lookup", { key })).status, 404);
  const [first, next] = await Promise.all([
    call(path, job, key),
    call(path, job, key),
  ]);
  assert.equal(first.status, 202);
  const receipt = await first.json();
  assert.equal(receipt.recipients.length, 4);
  assert.deepEqual(await next.json(), receipt);
  assert.deepEqual(
    await (await call("/v2/submissions/lookup", { key })).json(),
    receipt,
  );
  assert.equal((await call(path, msg, key)).status, 409);
  const sink = new Sink();
  assert(await dispatch(store, app, sink));
  const result = await (await call("/v2/submissions/cancel", { key })).json();
  assert.equal(result.recipientCount, 4);
  assert.deepEqual(
    result.results.map((r: { id: string }) => r.id),
    receipt.recipients.map((r: { messageId: string }) => r.messageId),
  );
  assert.equal(
    result.results.filter((x: { state: string }) => x.state === "cancelled")
      .length,
    3,
  );
  assert.equal(
    result.results.filter((x: { state: string }) => x.state === "delivered")
      .length,
    1,
  );
  const events = await (await call("/v2/events")).json();
  assert(events.items.length >= 9);
  assert(!JSON.stringify(events).includes("hidden@example.org"));
  const cancel = randomToken();
  assert.deepEqual(
    await (await call("/v2/submissions/cancel", { key: cancel })).json(),
    { cancelled: true },
  );
  assert.equal((await call(path, msg, cancel)).status, 409);
  assert.equal(
    (
      await call(
        path,
        { ...msg, content: { subject: "bad\nheader", text: "foo" } },
        randomToken(),
      )
    ).status,
    422,
  );
  assert.equal(
    (await call(path, { ...msg, template: {} }, randomToken())).status,
    422,
  );
  assert.equal(
    (
      await call(
        path,
        { ...msg, sender: { address: "x@example.org" } },
        randomToken(),
      )
    ).status,
    422,
  );
});
test("v2 content is fixed at admission, withdrawal stops pending handoff", async (t) => {
  const a = await setup(t);
  const edit = (data: unknown) =>
    a.call("/v2/template-library", data, undefined, a.editor);
  const pub = { key: "report", contractVersion: 1 };
  const draft = { action: "draft", revision: 0, definition: fixture };
  const job = {
    to: msg.to,
    template: { ...pub, locale: "de-AT", variables: { title: "Title" } },
  };
  await edit(draft);
  await edit({ ...pub, action: "publish", revision: 1 });
  const key = randomToken();
  const receipt = await (await a.call(path, job, key)).json();
  assert.equal(receipt.selection.resolvedLocale, "de");
  await edit({
    ...draft,
    revision: 2,
    definition: { ...fixture, name: "Next" },
  });
  await edit({ ...pub, action: "publish", revision: 3 });
  assert.deepEqual(await (await a.call(path, job, key)).json(), receipt);
  assert.equal(
    (await edit({ ...pub, action: "disable", revision: 4 })).status,
    200,
  );
  assert.equal(await dispatch(a.store, a.app, new Sink()), false);
  assert.equal(
    (await (await a.call(path + "/" + receipt.recipients[0].messageId)).json())
      .state,
    "failed",
  );
});
async function enforce(
  s: string,
  limit: number,
  period: object = { seconds: 60 },
) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    await db.query(
      "insert into hm_rules(scope,revision,rules,actor) values($1,1,$2,'test')",
      [
        s,
        JSON.stringify([
          {
            id: "rule",
            period,
            measure: "accepted",
            mode: "enforce",
            limit,
          },
        ]),
      ],
    );
    await db.query("commit");
  } finally {
    db.release();
  }
}
test("v2 optional recipient quota serializes competing admissions and never blocks replay", async (t) => {
  const a = await setup(t);
  await enforce(scope(a.app), 1);
  const keys = [randomToken(), randomToken()];
  const res = await Promise.all(keys.map((k) => a.call(path, msg, k)));
  assert.deepEqual(res.map((r) => r.status).sort(), [202, 429]);
  const win = keys[res.findIndex((r) => r.status === 202)];
  assert.equal((await a.call(path, msg, win)).status, 202);
  assert.equal(
    (
      await a.call(
        path,
        { ...msg, to: [...msg.to, { address: "another@example.org" }] },
        randomToken(),
      )
    ).status,
    422,
  );
});

test("mixed v1/v2 retain one intent namespace, legacy limits and a shared quota", async (t) => {
  const { app, call, old } = await setup(t, "both", true);
  const one = randomToken(),
    two = randomToken(),
    cancelled = randomToken();
  const legacy = (key: string, address: string) =>
    call(
      "/v1/messages",
      {
        sender: "alerts",
        to: { address },
        template: {
          key: "monitor-change",
          version: 1,
          locale: "en-US",
          variables: { monitor: "Test", state: "down", incidentId: "demo" },
        },
        expiresAt: new Date(Date.now() + 300000)
          .toISOString()
          .replace(/\.\d+Z$/, "Z"),
      },
      key,
      old,
    );
  const first = msg.to[0]!.address;
  assert.equal((await legacy(one, first)).status, 202);
  assert.equal((await call(path, msg, one)).status, 409);
  assert.equal(
    (await call("/v2/submissions/cancel", { key: one })).status,
    409,
  );
  assert.equal((await call(path, msg, two)).status, 429);
  const second = { ...msg, to: [{ address: "second@example.org" }] };
  assert.equal((await call(path, second, two)).status, 202);
  assert.equal((await legacy(two, first)).status, 409);
  assert.equal(
    (await call("/v2/submissions/cancel", { key: cancelled })).status,
    200,
  );
  assert.equal((await legacy(cancelled, first)).status, 409);
  await enforce(scope(app), 2);
  const rejected = await legacy(randomToken(), "third@example.org");
  assert.equal(rejected.status, 429);
  assert.equal((await rejected.json()).code, "throttled");
  assert.equal((await call(path, second, two)).status, 202);
  // Model a pre-migration fanout whose primary aged out before the last
  // unresolved copy. The remainder still owns the original key.
  const s = scope(app),
    db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const changed = await db.query(
      "update hm_message set intent=$3 where scope=$1 and intent=$2",
      [s, vault.tag(s, "intent", one), vault.tag(s, "copy-intent", [one, 8])],
    );
    assert.equal(changed.rowCount, 1);
    await db.query("commit");
  } finally {
    db.release();
  }
  assert.equal((await call(path, msg, one)).status, 409);
  assert.equal((await legacy(one, first)).status, 409);
});

test("v2 long scheduling keeps a cancelled sibling, original receipt and expiry barrier", async (t) => {
  const { app } = await setup(t);
  const caller = { app, key: app.credentials[0]! };
  const day = 86400000;
  let now = Date.parse("2027-01-01T00:00:00Z");
  const store = new Store(pool, vault, () => now);
  const key = randomToken();
  const job = {
    ...msg,
    to: [...msg.to, { address: "later@example.org" }],
    sendAt: "2027-02-15T00:00:00Z",
  };
  const receipt = await store.submitV2(caller, job, key);
  const [first, second] = receipt.recipients;
  await store.cancel(caller, first.messageId);
  now += 34 * day;
  await store.sweep(app);
  assert.deepEqual(await store.lookupV2(caller, key, false), receipt);
  await store.lookupV2(caller, key, true);
  assert.equal((await store.get(caller, second.messageId)).state, "cancelled");
  now += 14 * day;
  await store.sweep(app);
  assert.deepEqual(await store.lookupV2(caller, key, false), receipt);
  assert.equal((await store.lookupV2(caller, key, true)).results.length, 2);
  now += 32 * day;
  await store.sweep(app);
  await assert.rejects(store.lookupV2(caller, key, false), { status: 404 });
});

test("v2 drops a new acceptance if a credential or deadline elapsed while acquiring shared locks", async (t) => {
  const { app } = await setup(t);
  const key = app.credentials[0]!;
  const caller = { app, key };
  const now = Date.parse("2027-01-01T00:00:00Z");
  for (const expiry of ["envelope", "credential"]) {
    let reads = 0;
    const store = new Store(pool, vault, () =>
      ++reads <= 2 ? now : now + 2000,
    );
    const deadline = "2027-01-01T00:00:01Z";
    if (expiry === "credential") key.expiresAt = deadline;
    await assert.rejects(
      store.submitV2(
        caller,
        expiry === "credential" ? msg : { ...msg, expiresAt: deadline },
        randomToken(),
      ),
      { status: expiry === "credential" ? 401 : 422 },
    );
  }
  assert.equal(
    (await new Store(pool, vault, () => now).events(caller, undefined, 10))
      .items.length,
    0,
  );
});

test("v2 normalizes only domain labels before duplicate, dispatch and hidden-copy checks", async (t) => {
  const { store, app, call } = await setup(t);
  const key = randomToken();
  const body = {
    ...msg,
    to: [{ address: "Reader@bücher.example.org", name: "Örnek" }],
  };
  const duplicate = await call(path + "/validate", {
    ...body,
    visibility: "shared",
    bcc: [{ address: "Reader@xn--bcher-kva.example.org" }],
  });
  assert.equal(duplicate.status, 422);
  assert.equal((await duplicate.json()).field, "/bcc/0/address");
  for (const address of [
    "üser@example.org",
    "a@bücher.example.org/path",
    "a@bücher.example.org%20",
    "a@@example.org",
    "a@bücher.-example.org",
    "a@bücher-.example.org",
    "a@a..example.org",
    "a@a.example.org-",
    "a@bücher.example.org\n",
  ]) {
    assert.equal(
      (await call(path + "/validate", { ...msg, to: [{ address }] })).status,
      422,
    );
  }
  assert.equal((await call(path, body, key)).status, 202);
  assert.equal((await call(path, { ...body, content: {} }, key)).status, 409);
  const mail = await store.claim(app);
  assert.deepEqual(mail?.to, {
    address: "Reader@xn--bcher-kva.example.org",
    displayName: "Örnek",
  });
  await store.settleSink(app, mail!, "synthetic");
});

test("M4e-16 | two products reconcile 265 sent, 261 delivered across editions and retries", async (t) => {
  const start = new Date(Date.now() - 60000).toISOString();
  const a = await setup(t, "first"),
    b = await setup(t, "second");
  const reports = new Pool({ connectionString: process.env.HC_REPORTS_DB! }),
    control = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(async () => {
    await Promise.all([reports.end(), control.end()]);
  });
  await applyRules(control, scope(b.app), "review", 0, [
    {
      id: "warning",
      mode: "warn",
      measure: "accepted",
      limit: 10,
      period: { seconds: 86400 },
    },
  ]);
  async function populate(
    x: typeof a,
    editions: number,
    batches: [number, number, number][],
  ) {
    const editor = { app: x.app, key: x.app.credentials[1]! },
      caller = { app: x.app, key: x.app.credentials[0]! };
    const ref = { key: fixture.key, contractVersion: 1 };
    let revision = 0;
    while (revision < editions) {
      await x.store.editV2(editor, {
        action: "draft",
        revision,
        definition: {
          ...fixture,
          name: "Report " + revision,
          translations: {
            de: { subject: "Report " + (revision + 1), text: "{{title}}" },
          },
        },
      });
      revision++;
    }
    for (const [contentVersion, count, missing] of batches) {
      if (contentVersion) {
        await x.store.editV2(editor, {
          ...ref,
          action: "publish",
          contentVersion,
          revision,
        });
        revision++;
      }
      const intent = randomToken(),
        title = "متن · <raw> {{marker}}";
      const request = {
        to: Array.from({ length: count }, (_, i) => ({
          address: "viewer" + i + "@example.org",
        })),
        ...(contentVersion
          ? { template: { ...ref, contentVersion, variables: { title } } }
          : { content: { subject: "Report 0", text: title } }),
      };
      const receipt = await x.store.submitV2(caller, request, intent);
      assert.equal(receipt.recipients.length, count);
      assert.deepEqual(
        await x.store.submitV2(caller, request, intent),
        receipt,
      );
      for (let i = 0; i < count; i++) {
        const job = await x.store.claim(x.app);
        assert.ok(job);
        assert.equal(job.subject, "Report " + contentVersion);
        assert.equal(job.text, title);
        const receiptId = randomToken();
        if (i < missing)
          await x.store.settle(x.app, job, { outcome: "accepted", receiptId });
        else await x.store.settleSink(x.app, job, receiptId);
      }
      assert.equal(await x.store.claim(x.app), undefined);
    }
  }
  await Promise.all([
    populate(a, 3, [
      [2, 120, 2],
      [3, 80, 0],
      [0, 25, 1],
    ]),
    populate(b, 1, [[1, 40, 1]]),
  ]);
  const query = {
    action: "usage",
    basis: "sent",
    start,
    end: new Date(Date.now() + 1000).toISOString(),
    zone: "Europe/Istanbul",
    interval: "day",
  } as const;
  const [left, right] = await Promise.all(
    [a, b].map((x) => usage(reports, scope(x.app), query, "admin")),
  );
  assert.ok(left && right);
  assert.deepEqual([left.total.sent, right.total.sent], [225, 40]);
  assert.deepEqual([left.total.intents, right.total.intents], [3, 1]);
  assert.deepEqual([left.total.delivered, right.total.delivered], [222, 39]);
  assert.equal(left.total.delivered + right.total.delivered, 261);
  assert.equal(left.total.pending + right.total.pending, 4);
  assert.equal(left.rules.length, 0);
  assert.equal(right.rules[0]!.reached, true);
  for (const report of [left, right]) {
    assert.equal(report.partial, false);
    for (const rows of [report.series, report.items]) {
      for (const k of ["sent", "attempts", "delivered", "pending"])
        assert.equal(
          rows.reduce((n, r) => n + r[k], 0),
          report.total[k],
        );
    }
    assert.equal(report.total.sent, report.total.attempts);
    assert.doesNotMatch(JSON.stringify(report), /example\.org|marker/);
  }
  for (const [contentVersion, sent, delivered] of [
    [2, 120, 118],
    [3, 80, 80],
  ] as const) {
    const slice = await usage(
      reports,
      scope(a.app),
      { ...query, key: "report", contractVersion: 1, contentVersion },
      "finance",
    );
    assert.deepEqual(
      [slice.total.sent, slice.total.delivered],
      [sent, delivered],
    );
  }
  assert.equal(
    (await usage(reports, scope(a.app), { ...query, mode: "direct" }, "admin"))
      .total.sent,
    25,
  );
});

test("new v2 intents use the admission clock after waiting and bound the entire batch", async (t) => {
  const { app, call } = await setup(t);
  const caller = { app, key: app.credentials[0]! };
  const now = Date.parse("2027-01-01T00:00:00Z");
  function delayed() {
    let reads = 0;
    return new Store(pool, vault, () => (++reads <= 2 ? now : now + 10000));
  }
  await assert.rejects(
    delayed().submitV2(
      caller,
      { ...msg, sendAt: "2027-01-01T00:00:05Z" },
      randomToken(),
    ),
    { status: 422 },
  );
  const receipt = await delayed().submitV2(caller, msg, randomToken());
  assert.equal(receipt.expiresAt, "2027-01-01T01:00:10Z");
  for (const field of ["sendAt", "expiresAt"])
    assert.equal(
      (
        await call(
          path,
          { ...msg, [field]: "9999-01-01T00:00:00Z" },
          randomToken(),
        )
      ).status,
      422,
    );
  const to = Array.from({ length: 129 }, (_, i) => ({
    address: "copy" + i + "@example.org",
  }));
  assert.equal((await call(path, { ...msg, to }, randomToken())).status, 422);
  assert.equal(
    (
      await call(
        path,
        {
          to: to.slice(1),
          content: { subject: "Hello", text: "x".repeat(18000) },
        },
        randomToken(),
      )
    ).status,
    413,
  );
});
test("template writes replay by operation and expose the credential actor in history", async (t) => {
  const { app, store } = await setup(t);
  const c = { app, key: app.credentials[1]! };
  const save = {
    operation: crypto.randomUUID(),
    action: "draft",
    revision: 0,
    definition: fixture,
  };
  const first = await store.editV2(c, save);
  assert.deepEqual(await store.editV2(c, save), first);
  await assert.rejects(store.editV2(c, { ...save, revision: 1 }), {
    status: 409,
  });
  const history = await store.editV2(c, {
    action: "history",
    key: fixture.key,
    contractVersion: fixture.contractVersion,
  });
  assert.ok(
    "history" in history &&
      history.history?.length === 1 &&
      history.history[0].actor,
  );
});

test("v2 validation reads through a stream row lock but refuses a pending policy change", async (t) => {
  const { app, call } = await setup(t);
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    const row = await db.query(
      "select scope from hm_stream where scope=$1 for update",
      [scope(app)],
    );
    assert.equal(row.rowCount, 1);
    // Bound a regression to the database timeout, including on slower runners.
    await db.query("set local idle_in_transaction_session_timeout='10s'");
    assert.equal((await call(path + "/validate", msg)).status, 200);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      scope(app),
    ]);
    assert.equal((await call(path + "/validate", msg)).status, 503);
  } finally {
    await db.query("rollback");
    db.release();
  }
});

test("studio pages stay within the client budget without skipping a large draft", async (t) => {
  const { app, store } = await setup(t);
  const c = { app, key: app.credentials[1]! };
  const keys = Array.from(
    { length: 50 },
    (_, i) => "catalog-" + String(i).padStart(2, "0"),
  );
  const properties = Object.fromEntries(
    Array.from({ length: 240 }, (_, i) => [
      "field_" + i + "_" + "k".repeat(45),
      { type: "string", sensitive: true },
    ]),
  );
  for (const key of keys) {
    const definition = {
      ...fixture,
      key,
      variables: {
        ...fixture.variables,
        properties: { ...fixture.variables.properties, ...properties },
      },
    };
    await store.editV2(c, { action: "draft", revision: 0, definition });
  }
  const found: string[] = [];
  let after: string | undefined;
  do {
    const page = await store.editV2(c, { action: "list", after });
    assert.ok("templates" in page && page.templates);
    assert.ok(
      page.templates.length < 50 &&
        Buffer.byteLength(JSON.stringify(page)) < 1024 * 1024,
    );
    found.push(...page.templates.map((x) => x.key));
    assert.ok(found.length <= keys.length);
    after = page.nextCursor;
  } while (after);
  assert.deepEqual(found, keys);
});

test("v2 requires an explicit expiry only when the scope has no default", async (t) => {
  const { app, call } = await setup(t);
  const discovery = async () => (await call("/v2/capabilities")).json();
  assert.equal((await discovery()).validitySeconds, 3600);
  const sendAt = new Date(Date.now() + 600000).toISOString().slice(0, 19) + "Z";
  const plannedKey = randomToken();
  const planned = await call(path, { ...msg, sendAt }, plannedKey);
  assert.equal(planned.status, 202);
  assert.equal(
    Date.parse((await planned.json()).expiresAt),
    Date.parse(sendAt) + 3600000,
  );
  delete app.messaging!.validitySeconds;
  app.messaging!.revision++;
  await assert.rejects(new Store(pool, vault).ready(app), /Drain portable/);
  app.messaging!.revision--;
  app.messaging!.validitySeconds = 3600;
  assert.equal(
    (await call("/v2/submissions/cancel", { key: plannedKey })).status,
    200,
  );
  delete app.messaging!.validitySeconds;
  app.messaging!.revision++;
  await new Store(pool, vault).ready(app);
  assert.equal(Object.hasOwn(await discovery(), "validitySeconds"), false);
  const key = randomToken();
  for (const [url, intent] of [
    [path + "/validate", undefined],
    [path, key],
  ] as const) {
    const denied = await call(url, msg, intent);
    assert.equal(denied.status, 422);
    const error = await denied.json();
    assert.equal(error.code, "invalid_message");
    assert.equal(error.field, "/expiresAt");
  }
  const expiresAt =
    new Date(Date.now() + 3600000).toISOString().slice(0, 19) + "Z";
  const explicit = { ...msg, expiresAt };
  assert.equal((await call(path + "/validate", explicit)).status, 200);
  const accepted = await call(path, explicit, key);
  assert.equal(accepted.status, 202);
  assert.equal((await accepted.json()).expiresAt, expiresAt);
});

test("M4e-17 | stale workers cannot mutate a later policy's jobs", async (t) => {
  const { app, store } = await setup(t);
  const next = structuredClone(app);
  next.messaging!.revision++;
  await store.ready(next);
  const c = { app: next, key: next.credentials[0]! };
  const receipt = await store.submitV2(c, msg, randomToken());
  await assert.rejects(store.claim(app), { status: 503 });
  await assert.rejects(store.ready(app), /Stale messaging/);
  assert.equal(
    (await store.get(c, receipt.recipients[0].messageId)).state,
    "queued",
  );
  assert.ok(await store.claim(next));
});

test("M4e-17 | cleanup preserves a prior admission for the whole 31-day quota window", async (t) => {
  const { app } = await setup(t, "month", true);
  let now = Date.parse("2027-01-01T00:05:00Z");
  const store = new Store(pool, vault, () => now);
  const old = { app, key: app.credentials[2]! },
    current = { app, key: app.credentials[0]! };
  const result = await store.submit(
    old,
    {
      sender: "alerts",
      to: { address: "test@example.org" },
      template: {
        key: "monitor-change",
        version: 1,
        locale: "en-US",
        variables: { monitor: "Test", state: "down", incidentId: "demo" },
      },
      expiresAt: "2027-01-01T00:10:00Z",
    },
    randomToken(),
  );
  await store.cancel(old, result.id);
  await enforce(scope(app), 1, { calendar: "month", zone: "UTC" });
  now = Date.parse("2027-01-31T01:00:00Z");
  const key = randomToken();
  const submit = () => store.submitV2(current, msg, key);
  await assert.rejects(submit(), { status: 429 });
  assert.equal((await store.sweep(app)).messages, 0);
  await assert.rejects(submit(), { status: 429 });
  now = Date.parse("2027-02-01T00:00:01Z");
  assert.equal((await submit()).recipients.length, 1);
});
test("M4f-01 | profile restriction covers implicit, explicit, validation, discovery and replay", async (t) => {
  const { app, store } = await setup(t);
  const v = app.messaging!;
  v.defaultProfile = "service";
  v.defaultAddress = v.senders[0]!.address;
  v.senders.push({ ...v.senders[0]!, profile: "news" });
  const restricted = {
    ...app.credentials[0]!,
    scopes: ["messages.write" as const],
    profiles: ["news"],
    sha256: digest(randomToken()),
  };
  app.credentials.push(restricted);
  app.app = "isolated";
  await store.ready(app);
  registry([app]);
  for (const profiles of [[], ["missing"], ["news", "news"]])
    assert.throws(() =>
      registry([{ ...app, credentials: [{ ...restricted, profiles }] }]),
    );
  assert.throws(() =>
    registry([
      { ...app, credentials: [{ ...restricted, scopes: ["messages.read"] }] },
    ]),
  );
  const c = { app, key: restricted };
  const manager = { app, key: app.credentials[1]! };
  for (const [name, profiles] of [
    ["mixed", ["service", "news"]],
    ["hidden", ["service"]],
  ] as const) {
    await store.editV2(manager, {
      action: "draft",
      revision: 0,
      definition: { ...fixture, key: name, profiles },
    });
    await store.editV2(manager, {
      action: "publish",
      revision: 1,
      key: name,
      contractVersion: 1,
    });
  }
  assert.deepEqual(
    (await store.templatesV2(c)).templates.map((t) => [t.key, t.profiles]),
    [["mixed", ["news"]]],
  );
  const cap = await store.describeV2(c);
  assert.equal(cap.defaultProfile, undefined);
  assert.equal(cap.defaultAddress, undefined);
  assert.deepEqual(
    cap.senders.map((s) => s.profile),
    ["news"],
  );
  const data = {
    to: [{ address: "recipient@example.org" }],
    content: { subject: "Test", text: "Test" },
  };
  const key = randomToken();
  await store.submitV2({ app, key: app.credentials[0]! }, data, key);
  await assert.rejects(store.submitV2(c, data, key), { status: 403 });
  for (const sender of [undefined, { profile: "service" }]) {
    await assert.rejects(
      store.submitV2(c, sender ? { ...data, sender } : data),
      { status: 422 },
    );
  }
  const result = await store.submitV2(
    c,
    { ...data, sender: { profile: "news" } },
    randomToken(),
  );
  assert.equal(result.selection.senderProfile, "news");
});

test("M4f-08/10 | only approved dimensions, one encrypted link for one recipient", async (t) => {
  const { call, store, app } = await setup(t, "a", false, true);
  const classification = { key: "report", version: "2" };
  const unsubscribe = {
    oneClick: true,
    url: "https://example.org/out/opaque-token",
  };
  const request = { ...msg, classification, unsubscribe };
  const caps = await (await call("/v2/capabilities")).json();
  assert.deepEqual(caps.classifications, [classification]);
  assert.deepEqual(caps.oneClickOrigins, ["https://example.org"]);
  for (const change of [
    { classification: { ...classification, version: "1" } },
    { to: [...msg.to, { address: "two@example.org" }] },
    { visibility: "shared" },
    ...[
      "http://example.org/stop",
      "https://example.org/x#s",
      "https://example.org.evil.invalid/out",
      "https://example.org/z\r\nTest: header",
      "https://user@example.org/out",
    ].map((url) => ({ unsubscribe: { ...unsubscribe, url } })),
  ]) {
    const res = await call(path + "/validate", { ...request, ...change });
    assert.equal(res.status, 422);
    assert.ok(!(await res.text()).includes("opaque-token"));
  }
  const key = randomToken();
  const res = await call(path, request, key);
  assert.equal(res.status, 202);
  assert.ok(!(await res.text()).includes("opaque-token"));
  assert.equal((await call(path, { ...msg, unsubscribe }, key)).status, 409);
  assert.equal(
    (
      await call(
        path,
        {
          ...request,
          unsubscribe: { ...unsubscribe, url: unsubscribe.url + "b" },
        },
        key,
      )
    ).status,
    409,
  );
  assert.throws(() =>
    registry([
      {
        ...app,
        route: {
          ...app.route,
          oneClickOrigins: ["https://bad_host.example.org"],
        },
      },
    ]),
  );
  const plain = await setup(t, "b");
  assert.equal(
    (await plain.call(path + "/validate", { ...msg, unsubscribe })).status,
    422,
  );
  const job = await store.claim(app);
  assert.ok(job);
  const raw = rawAlert(job, { to: job.to, cc: [] }).toString();
  assert.deepEqual(
    raw.split("\r\n").filter((x) => x.startsWith("List-")),
    [
      "List-Unsubscribe: <" + unsubscribe.url + ">",
      "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    ],
  );
  assert.ok(
    !(await (await call("/v2/events")).text()).includes("opaque-token"),
  );
});
test("M4f-10 | an unqualified SES configuration cannot advertise one-click, adapter enforces origin", async (t) => {
  const { app, store, call } = await setup(t, "a", false, true);
  const url = "https://example.org/stop/abc";
  assert.equal(
    (
      await call(
        path,
        { ...msg, unsubscribe: { url, oneClick: true } },
        randomToken(),
      )
    ).status,
    202,
  );
  const job = await store.claim(app);
  assert.ok(job);
  const mail = {
    ...job,
    to: {
      address: "user@notify." + digest(randomToken()).slice(0, 24) + ".com",
    },
  };
  const route = {
    type: "ses-production" as const,
    account: "100000000000",
    region: "eu-north-1" as const,
    version: 1,
    from: app.from,
    topic: "test",
    queue: "test",
    configurationSet: "test",
  };
  const enabled = { ...route, oneClickOrigins: ["https://example.org"] };
  assert.equal(
    oneClickOriginsFor({ ...app, environment: "production", route: enabled }),
    undefined,
  );
  let sent = 0;
  const disabled = new SesTransport(route, async () => {
    sent++;
    return {};
  });
  assert.equal(disabled.features.supportsOneClickUnsubscribe, false);
  const adapter = new SesTransport(enabled, async (cmd) => {
    sent++;
    assert.ok(
      Buffer.from(cmd.input.Content!.Raw!.Data!)
        .toString()
        .includes("List-Unsubscribe: <" + url + ">"),
    );
    return { MessageId: "synthetic" };
  });
  assert.equal(adapter.features.supportsOneClickUnsubscribe, true);
  const signal = new AbortController().signal;
  assert.equal((await disabled.sendOnce(mail, signal)).outcome, "not_accepted");
  assert.equal(
    (
      await adapter.sendOnce(
        {
          ...mail,
          version2: {
            ...mail.version2!,
            unsubscribe: "https://other.example.org/out",
          },
        },
        signal,
      )
    ).outcome,
    "not_accepted",
  );
  assert.equal((await adapter.sendOnce(mail, signal)).outcome, "accepted");
  assert.equal(sent, 1);
});
test("M4f-09/11 | intent survives 409 and batch cancellation, acceptance and uncertainty stay distinct", async (t) => {
  const { call, store, app, editor } = await setup(t);
  const caller = { app, key: app.credentials[0]! };
  for (const outcome of ["unsent", "throttle", "unknown", "accepted"]) {
    const key = randomToken();
    const id = (await (await call(path, msg, key)).json()).recipients[0]
      .messageId;
    const detail = path + "/" + id + "/delivery";
    const job = await store.claim(app);
    assert.ok(job);
    if (outcome === "throttle") {
      const res = await call("/v2/submissions/cancel", { key });
      assert.equal((await res.json()).results[0].state, "dispatching");
    } else await assert.rejects(store.cancel(caller, id), { status: 409 });
    assert.equal(
      (await call(detail, undefined, undefined, editor)).status,
      403,
    );
    assert.deepEqual(await (await call(detail)).json(), {
      id,
      state: "dispatching",
      cancellationRequested: true,
    });
    if (outcome === "unsent") {
      await assert.rejects(store.fence(app, job.attemptId));
      await store.releaseUnsent(app, job.attemptId);
    } else if (outcome === "throttle")
      await store.settle(app, job, {
        outcome: "not_accepted",
        reason: "throttled",
      });
    else if (outcome === "unknown")
      await store.settle(app, job, { outcome: "unknown", reason: "timeout" });
    else {
      const receiptId = randomToken();
      await store.settle(app, job, { outcome: "accepted", receiptId });
      assert.deepEqual(await (await call(detail)).json(), {
        id,
        state: "submitted",
        cancellationRequested: true,
      });
      for (const kind of ["delivered", "accepted"] as const) {
        assert.ok(
          await store.feedback(app, {
            kind,
            eventKey: randomToken(),
            receiptId,
            attemptId: job.attemptId,
            destination: job.to.address,
            occurredAt:
              kind === "accepted"
                ? "2026-01-01T00:00:01.000Z"
                : "2026-01-01T00:00:03.400Z",
          }),
        );
      }
      assert.deepEqual(await (await call(detail)).json(), {
        id,
        state: "delivered",
        cancellationRequested: true,
        providerAcceptedAt: "2026-01-01T00:00:01.000Z",
        deliveredAt: "2026-01-01T00:00:03.400Z",
      });
    }
    assert.equal(
      (await store.get(caller, id)).state,
      outcome === "accepted"
        ? "delivered"
        : outcome === "unknown"
          ? "unknown"
          : "cancelled",
    );
    assert.equal(await store.claim(app), undefined);
  }
});

test("M4f-09/11 | late proof for a refused attempt supersedes cancellation without retry", async (t) => {
  const { call, store, app } = await setup(t);
  const caller = { app, key: app.credentials[0]! };
  for (const duringDispatch of [true, false]) {
    const id = (await (await call(path, msg, randomToken())).json())
      .recipients[0].messageId;
    const job = await store.claim(app);
    assert.ok(job);
    if (duringDispatch)
      await assert.rejects(store.cancel(caller, id), { status: 409 });
    await store.settle(app, job, {
      outcome: "not_accepted",
      reason: "throttled",
    });
    if (!duringDispatch) await store.cancel(caller, id);
    assert.equal((await store.get(caller, id)).state, "cancelled");
    const receiptId = randomToken();
    const at = "2026-01-01T00:00:01.000Z";
    if (duringDispatch)
      await store.settle(app, job, { outcome: "accepted", receiptId });
    else
      assert.ok(
        await store.feedback(app, {
          kind: "accepted",
          eventKey: randomToken(),
          receiptId,
          attemptId: job.attemptId,
          destination: job.to.address,
          occurredAt: at,
        }),
      );
    assert.equal((await store.get(caller, id)).state, "unknown");
    assert.deepEqual(await store.delivery(caller, id), {
      id,
      state: "unknown",
      cancellationRequested: true,
      ...(!duringDispatch && { providerAcceptedAt: at }),
    });
    assert.equal(await store.claim(app), undefined);
  }
});

test("M4f-09/11 | isolated roles serialize cancellation and refusal without leaking another scope", async (t) => {
  const { app, store, call } = await setup(t);
  const other = (await setup(t, "b")).app;
  const api = new Pool({ connectionString: process.env.HC_API_DB! });
  const worker = new Pool({ connectionString: process.env.HC_WORKER_DB! });
  const inbox = new Pool({ connectionString: process.env.HC_INBOX_DB! });
  t.after(async () => {
    await Promise.all([api.end(), worker.end(), inbox.end()]);
  });
  const caller = { app, key: app.credentials[0]! };
  const reader = new Store(api, vault);
  const sender = new Store(worker, vault, Date.now, undefined, {
    role: "worker",
    epoch: 1,
  });
  const intake = new Store(inbox, vault, Date.now, undefined, {
    role: "intake",
    epoch: 1,
  });
  const key = randomToken();
  const id = (await (await call(path, msg, key)).json()).recipients[0]
    .messageId;
  const job = await store.claim(app);
  assert.ok(job);
  await Promise.all([
    reader.lookupV2(caller, key, true),
    sender.settle(app, job, { outcome: "not_accepted", reason: "throttled" }),
  ]);
  assert.deepEqual(await reader.delivery(caller, id), {
    id,
    state: "cancelled",
    cancellationRequested: true,
  });
  const acceptedAt = "2026-01-01T00:00:05.432Z";
  assert.ok(
    await intake.feedback(app, {
      kind: "accepted",
      attemptId: job.attemptId,
      receiptId: randomToken(),
      eventKey: randomToken(),
      destination: job.to.address,
      occurredAt: acceptedAt,
    }),
  );
  assert.deepEqual(await reader.delivery(caller, id), {
    id,
    state: "unknown",
    cancellationRequested: true,
    providerAcceptedAt: acceptedAt,
  });
  await assert.rejects(
    reader.delivery({ app: other, key: other.credentials[0]! }, id),
    { status: 404 },
  );
  await assert.rejects(api.query("select attempt from hm_evidence limit 1"), {
    code: "42501",
  });
});

test("M4f-12/13 | opt-in type quota counts the right profile, separates usage from live activity", async (t) => {
  const x = await setup(t, "typed", false, true);
  const reports = new Pool({ connectionString: process.env.HC_REPORTS_DB! }),
    control = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(async () => {
    await Promise.all([reports.end(), control.end()]);
  });
  const s = scope(x.app),
    classification = { key: "report", version: "2" };
  const scoped = { ...msg, classification };
  const warning = {
    id: "type",
    mode: "warn",
    measure: "accepted",
    period: { seconds: 3600 },
    limit: 1,
    direct: true,
    senderProfile: "service",
    classification: { key: "report" },
  } as const;
  await applyRules(control, s, "review", 0, [warning]);
  const k = randomToken();
  assert.equal((await x.call(path, scoped, k)).status, 202);
  assert.equal((await x.call(path, scoped, randomToken())).status, 202);
  await applyRules(control, s, "review", 1, [
    { ...warning, classification, mode: "enforce" },
  ]);
  assert.equal((await x.call(path, scoped, randomToken())).status, 429);
  assert.equal((await x.call(path, msg, randomToken())).status, 202);
  assert.equal((await x.call(path, scoped, k)).status, 202);
  assert.equal((await x.call("/v2/events")).status, 200);
  const query = {
    action: "usage",
    basis: "admitted",
    start: new Date(Date.now() - 60000).toISOString(),
    end: new Date(Date.now() + 1000).toISOString(),
    zone: "UTC",
    interval: "day",
    classification,
  } as const;
  const report = await usage(reports, s, query, "admin");
  assert.equal(report.total.admitted, 2);
  assert.equal(report.rules[0]?.used, "2");
  assert.equal(report.items[0]?.notification, "report");
  assert.equal(report.items[0]?.variant, "2");
  assert.equal(report.health?.pending, 3);
  assert.ok(report.health?.api && report.health?.feed);
  assert.equal((await usage(reports, s, query, "finance")).health, undefined);
  await assert.rejects(usage(reports, s, query, "editor"));
  // A version-independent rule must also match the worker JSON selector.
  // Do not let a deferred classified row hold up unclassified mail.
  await applyRules(control, s, "review", 2, [
    {
      ...warning,
      measure: "sent",
      mode: "enforce",
    },
  ]);
  const first = await x.store.claim(x.app);
  assert.ok(first);
  await x.store.settleSink(x.app, first, randomToken());
  const next = await x.store.claim(x.app);
  assert.ok(next);
  await x.store.settleSink(x.app, next, randomToken());
  assert.equal(await x.store.claim(x.app), undefined);
  const after = await usage(
    reports,
    s,
    { ...query, end: new Date(Date.now() + 1000).toISOString() },
    "admin",
  );
  assert.equal(after.total.sent, 1);
  assert.equal(after.rules[0]?.used, "1");
  assert.equal(after.health?.pending, 1);
  await applyRules(control, s, "review", 3, []);
  assert.ok(await x.store.claim(x.app));
});

test("M4f-15 | the same intent in concurrent products survives lost replies, one pause and a second profile", async (t) => {
  const [a, b] = await Promise.all([
    setup(t, "one", false, true, ["news"]),
    setup(t, "two"),
  ]);
  const admin = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(() => admin.end());
  const key = randomToken(),
    second = randomToken();
  const account = {
    ...msg,
    sender: { profile: "service", address: "mail@example.org" },
    content: { subject: "Giriş isteği", text: "Örnek kod 012345." },
  };
  const news = {
    ...msg,
    sender: { profile: "news" },
    classification: { key: "report", version: "2" },
    content: { subject: "Rapor hazır", html: "<p>Rapor hazır.</p>" },
  };
  const monitor = {
    ...msg,
    content: {
      subject: "Status change",
      text: "The service recovered.",
      html: "<p>The service recovered.</p>",
    },
  };
  const [original, other, update] = await Promise.all([
    a.call(path, account, key),
    b.call(path, monitor, key),
    a.call(path, news, second),
  ]);
  for (const r of [original, other, update]) assert.equal(r.status, 202);
  // Simulate losing the response body after admission and recover the id by lookup.
  await original.body!.cancel();
  const lookup = await a.call("/v2/submissions/lookup", { key });
  assert.equal(lookup.status, 200);
  const [first, foreign, notice] = await Promise.all([
    lookup.json(),
    other.json(),
    update.json(),
  ]);
  for (const r of [first, foreign, notice]) {
    assert.deepEqual(Object.keys(r).sort(), [
      "acceptedAt",
      "expiresAt",
      "id",
      "recipients",
      "selection",
    ]);
    assert.deepEqual(Object.keys(r.selection).sort(), [
      "mode",
      "policyRevision",
      "senderProfile",
    ]);
    assert.deepEqual(Object.keys(r.recipients[0]).sort(), [
      "index",
      "messageId",
      "revision",
      "role",
      "state",
    ]);
  }
  assert.notEqual(first.id, foreign.id);
  assert.equal(notice.selection.senderProfile, "news");
  assert.equal(first.selection.senderProfile, "service");
  assert.equal((await a.call(path, news, key)).status, 409);
  assert.equal((await b.call(path, undefined, undefined, a.token)).status, 401);
  assert.equal(
    (
      await a.call(
        "/v2/capabilities",
        undefined,
        undefined,
        a.token,
        scope(b.app),
      )
    ).status,
    403,
  );
  const target = path + "/" + first.recipients[0].messageId;
  for (const suffix of ["", "/delivery"])
    assert.equal((await b.call(target + suffix)).status, 404);
  await operate(admin, [a.app], ["pause", scope(a.app), "0", "LAB-150"]);
  const paused = await a.call(path, account, randomToken());
  assert.equal(paused.status, 503);
  assert.equal(paused.headers.get("Retry-After"), "30");
  assert.deepEqual(await (await a.call(path, account, key)).json(), first);
  const lost = await a.call("/v2/submissions/cancel", { key });
  assert.equal(lost.status, 200);
  await lost.body!.cancel();
  const cancelled = await (
    await a.call("/v2/submissions/cancel", { key })
  ).json();
  assert.equal(cancelled.results[0].state, "cancelled");
  assert.equal(cancelled.results[0].id, first.recipients[0].messageId);
  assert.equal(await a.store.claim(a.app), undefined);
  assert.equal((await b.call(path, account, second)).status, 202);
  assert(await dispatch(b.store, b.app, new Sink()));
  assert(await dispatch(b.store, b.app, new Sink()));
  const otherId = foreign.recipients[0].messageId;
  // A valid cursor ahead of the head can occur after restoring older data.
  const expired = await b.call(
    "/v2/events?after=" + encodeURIComponent(vault.cursor(scope(b.app), "999")),
  );
  assert.equal(expired.status, 410);
  assert.equal((await expired.json()).code, "cursor_expired");
  const current = await b.call(path + "/" + otherId);
  assert.equal(current.status, 200);
  assert.equal((await current.json()).state, "delivered");
  const feed = await (await b.call("/v2/events")).json();
  assert(
    feed.items.some(
      (x: { message: { id: string; state: string } }) =>
        x.message.id === otherId && x.message.state === "delivered",
    ),
  );
  assert(!JSON.stringify(feed).includes(first.recipients[0].messageId));
  const page = await (await b.call("/v2/events?limit=1")).json();
  assert.equal(page.items.length, 1);
  const follow = "/v2/events?after=" + encodeURIComponent(page.nextCursor);
  assert.equal((await a.call(follow)).status, 400);
  const tail = await (await b.call(follow)).json();
  assert.deepEqual(tail.items, feed.items.slice(1));
  assert.equal(tail.nextCursor, feed.nextCursor);
  // Prune a real prefix. The original receipt and current message must still be accessible.
  const later = new Store(pool, vault, () => Date.now() + 8 * 86400000);
  assert.equal((await later.sweep(b.app)).events, feed.items.length);
  assert.equal((await b.call(follow)).status, 410);
  assert.deepEqual(
    await (await b.call("/v2/submissions/lookup", { key })).json(),
    foreign,
  );
  assert.equal(
    (await (await b.call(path + "/" + otherId)).json()).state,
    "delivered",
  );
  assert.deepEqual(await (await b.call("/v2/events")).json(), {
    items: [],
    nextCursor: feed.nextCursor,
  });
  assert.equal(
    (await (await a.call(path + "/" + notice.recipients[0].messageId)).json())
      .state,
    "queued",
  );
});

test(
  "shipping main serves v2 only, validates and replays an admission in a separate process",
  { timeout: 15000 },
  async (t) => {
    const { base, app, token } = await setup(t, "process");
    const dir = mkdtempSync(join(tmpdir(), "hc-api-"));
    const file = join(dir, "registry.json");
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(file, JSON.stringify([base]), { mode: 0o600 });
    const worker = fork("dist/src/main.js", [], {
      execArgv: [],
      env: {
        HC_DB: process.env.HC_DB,
        HC_MASTER: process.env.HC_MASTER,
        HC_PORT: "0",
        HC_MODE: "api",
        HC_REGISTRY: file,
      },
    });
    t.after(async () => {
      if (worker.exitCode === null && !worker.signalCode) {
        const exit = once(worker, "exit");
        worker.kill("SIGTERM");
        await exit;
      }
    });
    const [ready] = await Promise.race([
      once(worker, "message", { signal: AbortSignal.timeout(9000) }),
      once(worker, "exit").then(() => {
        throw new Error("early API exit");
      }),
    ]);
    assert.equal(ready.event, "listening");
    const key = randomToken();
    const post = (url: string, data: unknown) =>
      fetch("http://127.0.0.1:" + ready.port + url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-HodeConnect-Expected-Scope": scope(app),
          Authorization: "Bearer " + token,
          "Idempotency-Key": key,
        },
        body: JSON.stringify(data),
      });
    assert.equal((await post("/v1/messages", msg)).status, 404);
    assert.equal((await post(path, {})).status, 422);
    const response = await post(path, msg);
    assert.equal(response.status, 202);
    const receipt = await response.json();
    assert.equal(receipt.recipients.length, 1);
    assert.deepEqual(await (await post(path, msg)).json(), receipt);
  },
);

const batchPath = "/v2/submissions/batch";
test("M6-03 | HTTP admission charges before the first item and stops on a disconnected caller", async (t) => {
  const a = await setup(t);
  a.app.credentials[0]!.batch = true;
  const limited = server(
    [a.app],
    a.store,
    undefined,
    undefined,
    new Traffic(1, 10, 2),
    new Traffic(1, 3, 2),
  );
  limited.listen(0, "127.0.0.1");
  await once(limited, "listening");
  t.after(() => {
    limited.closeAllConnections();
    limited.close();
  });
  const addr = limited.address();
  assert.ok(addr && typeof addr !== "string");
  const items = Array.from({ length: 4 }, () => ({
    key: randomToken(),
    message: msg,
  }));
  const call = () =>
    fetch("http://127.0.0.1:" + addr.port + batchPath, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + a.token,
        "X-HodeConnect-Expected-Scope": scope(a.app),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ items }),
    });
  const submit = a.store.submitV2.bind(a.store);
  const closed = Promise.withResolvers<void>();
  const gate = t.mock.method(
    a.store,
    "submitV2",
    async (...args: Parameters<Store["submitV2"]>) => {
      const receipt = await submit(...args);
      limited.closeAllConnections();
      await closed.promise;
      return receipt;
    },
  );
  const rejected = await call();
  assert.equal(rejected.status, 429);
  assert.equal(rejected.headers.get("retry-after"), "1");
  assert.equal(gate.mock.callCount(), 0);
  limited.once("request", (_req, res) =>
    res.once("close", () => closed.resolve()),
  );
  items.splice(2);
  await assert.rejects(call(), TypeError);
  await closed.promise;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(gate.mock.callCount(), 1);
  for (const [i, { key }] of items.entries()) {
    assert.equal(
      (await a.call("/v2/submissions/lookup", { key })).status,
      i === 0 ? 200 : 404,
    );
  }
});
test("M6-03 | only development can advertise batch without a signed active binding", async (t) => {
  const { app } = await setup(t);
  const key = { ...app.credentials[0]!, batch: true as const };
  for (const environment of ["development", "staging", "production"] as const) {
    assert.equal(
      batchEnabled({ app: { ...app, environment }, key }),
      environment === "development",
    );
  }
});
test("M6-03 | exact UTF-8 transport bounds and envelope errors precede all item writes", async (t) => {
  const a = await setup(t);
  a.app.credentials[0]!.batch = true;
  const post = async (body: string, headers: Record<string, string> = {}) =>
    fetch(a.url + batchPath, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + a.token,
        "X-HodeConnect-Expected-Scope": scope(a.app),
        "Content-Type": "application/json",
        ...headers,
      },
      body,
    });
  const item = {
    key: randomToken(),
    message: { ...msg, content: { subject: "Türkçe", text: "✅" } },
  };
  const raw = JSON.stringify({ items: [item] });
  const full = raw + " ".repeat(32768 - Buffer.byteLength(raw));
  assert.equal((await post(full + " ")).status, 413);
  assert.equal((await post(raw, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post(raw, { "Content-Encoding": "gzip" })).status, 415);
  for (const body of [
    "{",
    JSON.stringify({ items: [item], other: 1 }),
    JSON.stringify({ items: [{ ...item, other: 1 }] }),
    "[".repeat(16) + "]".repeat(16),
  ]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal(
    (await a.call("/v2/submissions/lookup", { key: item.key })).status,
    404,
  );
  const result = await post(full);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).results[0].status, 202);
  const invalid = await post(
    JSON.stringify({ items: [{ key: randomToken(), message: null }] }),
  );
  assert.equal(invalid.status, 200);
  assert.equal((await invalid.json()).results[0].status, 422);
});
test("M6-03 | independent receipts share the single-intent lock, quota and cancel barrier", async (t) => {
  const a = await setup(t),
    b = await setup(t, "other");
  const client = createMailClient({
    origin: a.url,
    token: a.token,
    scope: scope(a.app),
  }).v2;
  const item = () => ({ key: randomToken(), message: msg });
  const first = item(),
    second = item(),
    third = item(),
    cancelled = item();
  assert.equal((await client.extensions()).batch, null);
  assert.equal((await a.call(batchPath, { items: [first] })).status, 403);
  a.app.credentials[0]!.batch = true;
  assert.deepEqual((await client.extensions()).batch, {
    maxItems: 8,
    maxBytes: 32768,
  });
  assert.equal(
    (await a.call(batchPath, { items: [first] }, randomToken())).status,
    400,
  );
  assert.equal(
    (await a.call(batchPath, { items: [first] }, undefined, a.editor)).status,
    403,
  );
  for (const items of [
    [],
    [first, first],
    [first, { key: "short", message: msg }],
    [first, { key: randomToken() }],
    Array.from({ length: 9 }, item),
  ])
    assert.equal((await a.call(batchPath, { items })).status, 400);
  assert.equal(
    (await a.call("/v2/submissions/lookup", { key: first.key })).status,
    404,
  );
  await enforce(scope(a.app), 2);
  const existing = await client.submit(second.key, JSON.stringify(msg));
  await client.cancel(cancelled.key);
  const invalid = {
    key: randomToken(),
    message: { ...msg, to: [...msg.to, ...msg.to] },
  };
  const raw = JSON.stringify({
    items: [invalid, first, second, cancelled, third],
  });
  const [result, one] = await Promise.all([
    client.batch(raw),
    client.submit(first.key, JSON.stringify(msg)),
  ]);
  assert.deepEqual(
    result.results.map((r) => r.status),
    [422, 202, 202, 409, 429],
  );
  assert.deepEqual(result.results[1], { index: 1, status: 202, receipt: one });
  assert.deepEqual(result.results[2], {
    index: 2,
    status: 202,
    receipt: existing,
  });
  assert.ok(!JSON.stringify(result).includes(first.key));
  assert.deepEqual(
    (await client.batch(raw)).results.slice(0, 4),
    result.results.slice(0, 4),
  );
  assert.deepEqual(await client.lookup(first.key, JSON.stringify(msg)), one);
  assert.equal(
    (await a.call("/v2/submissions/lookup", { key: invalid.key })).status,
    404,
  );
  assert.equal(
    (await b.call("/v2/submissions/lookup", { key: first.key })).status,
    404,
  );
  assert.equal((await (await a.call("/v2/events")).json()).items.length, 2);
  const mixed = await client.batch(
    JSON.stringify({
      items: [
        first,
        { key: randomToken(), message: { ...msg, unexpected: true } },
      ],
    }),
  );
  assert.deepEqual(mixed.results, [
    { index: 0, status: 202, receipt: one },
    { index: 1, status: 422, code: "invalid_message", field: "/" },
  ]);
  const changed = await client.batch(
    JSON.stringify({
      items: [{ ...first, message: { ...msg, reference: "new" } }],
    }),
  );
  assert.equal(changed.results[0]?.status, 409);
});

test("M6-01/02 | independent direct and published designs expire in queue and before retry", async (t) => {
  const directApp = await setup(t, "paper"),
    managed = await setup(t, "lab");
  const ref = { key: "sample-ready", contractVersion: 1 };
  const edit = (data: unknown) =>
    managed.call("/v2/template-library", data, undefined, managed.editor);
  const definition = {
    ...fixture,
    ...ref,
    defaultLocale: "ja",
    fallbacks: {},
    variables: {
      type: "object",
      additionalProperties: false,
      required: ["amount"],
      properties: { amount: { type: "string" } },
    },
    translations: { ja: { subject: "検査", text: "{{amount}}" } },
  };
  assert.equal(
    (await edit({ action: "draft", revision: 0, definition })).status,
    200,
  );
  assert.equal(
    (await edit({ action: "publish", revision: 1, ...ref })).status,
    200,
  );
  const template = {
    ...ref,
    locale: "ja",
    variables: { amount: "-45.63 NZD" },
  };
  const managedMessage = { to: msg.to, template };
  assert.equal(
    (await directApp.call(path, managedMessage, randomToken())).status,
    422,
  );
  assert.equal(
    (
      await managed.call(
        path,
        {
          ...managedMessage,
          template: { ...template, variables: { amount: 123 } },
        },
        randomToken(),
      )
    ).status,
    422,
  );
  for (const [a, body] of [
    [
      directApp,
      { ...msg, content: { subject: "Arşiv talebi", text: "12.000 NOK" } },
    ],
    [managed, managedMessage],
  ] as const) {
    let now = Date.parse("2027-02-10T16:00:00Z");
    const store = new Store(pool, vault, () => now),
      caller = { app: a.app, key: a.app.credentials[0]! };
    const short = { ...body, expiresAt: "2027-02-10T16:00:15Z" };
    const first = await store.submitV2(caller, short, randomToken());
    const job = await store.claim(a.app);
    assert.ok(job);
    await store.settle(a.app, job, {
      outcome: "not_accepted",
      reason: "throttled",
    });
    assert.equal(
      (await store.get(caller, first.recipients[0].messageId)).state,
      "retry_wait",
    );
    const second = await store.submitV2(caller, short, randomToken());
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [
        scope(a.app),
      ]);
      const priorities = await db.query(
        "select priority from hm_message where scope=$1",
        [scope(a.app)],
      );
      assert.deepEqual(
        priorities.rows.map((x) => x.priority),
        [2, 2],
      );
    } finally {
      await db.query("rollback");
      db.release();
    }
    now += 15000;
    assert.equal(await dispatch(store, a.app, new Sink()), false);
    await store.sweep(a.app);
    for (const receipt of [first, second])
      assert.equal(
        (await store.get(caller, receipt.recipients[0].messageId)).state,
        "expired",
      );
  }
});

test("M6-06 | two domains reconcile cancellation before admission and during a scheduled handoff", async (t) => {
  for (const domain of ["archive", "travel"]) {
    const a = await setup(t, domain),
      caller = { app: a.app, key: a.app.credentials[0]! };
    let now = Date.parse("2027-02-10T16:00:00Z");
    const store = new Store(pool, vault, () => now);
    const body = { ...msg, reference: domain, sendAt: "2027-02-10T16:00:05Z" },
      before = randomToken(),
      during = randomToken();
    await store.lookupV2(caller, before, true);
    await assert.rejects(store.submitV2(caller, body, before), {
      code: "cancelled",
    });
    await store.submitV2(caller, body, during);
    const receipt = await store.lookupV2(caller, during, false);
    assert.equal(await store.claim(a.app), undefined);
    now += 5000;
    const job = await store.claim(a.app);
    assert.ok(job);
    assert.equal(
      (await store.lookupV2(caller, during, true)).results[0].state,
      "dispatching",
    );
    await store.settle(a.app, job, { outcome: "unknown", reason: "timeout" });
    assert.equal(
      (await store.get(caller, receipt.recipients[0].messageId)).state,
      "unknown",
    );
    assert.deepEqual(await store.submitV2(caller, body, during), receipt);
    assert.equal(await store.claim(a.app), undefined);
    await store.feedback(a.app, {
      kind: "delivered",
      eventKey: randomToken(),
      receiptId: randomToken(),
      attemptId: job.attemptId,
      destination: job.to.address,
      occurredAt: new Date(now).toISOString(),
    });
    assert.equal(
      (await store.get(caller, receipt.recipients[0].messageId)).state,
      "delivered",
    );
    const next = await store.submitV2(
      caller,
      {
        ...msg,
        content: { subject: "Update", text: domain + " update" },
        reference: domain + "_changed",
      },
      randomToken(),
    );
    assert.notEqual(next.id, receipt.id);
  }
});

async function overlap<T>(
  t: TestContext,
  a: Awaited<ReturnType<typeof setup>>,
  items: { key: string; message: unknown }[],
  compete: (running: () => void) => Promise<T>,
) {
  const ready = Promise.withResolvers<void>(),
    resume = Promise.withResolvers<void>();
  const submit = a.store.submitV2.bind(a.store);
  const gate = t.mock.method(
    a.store,
    "submitV2",
    async (...args: Parameters<Store["submitV2"]>) => {
      const receipt = await submit(...args);
      if (args[2] === items[0]!.key) {
        ready.resolve();
        await resume.promise;
      }
      return receipt;
    },
  );
  let settled = false;
  const batch = a.call(batchPath, { items }).finally(() => {
    settled = true;
  });
  let result: T;
  try {
    await Promise.race([
      ready.promise,
      batch.then(() => assert.fail("no committed prefix")),
    ]);
    result = await compete(() =>
      assert.equal(settled, false, "batch must remain in progress"),
    );
  } finally {
    gate.mock.restore();
    resume.resolve();
  }
  return [await batch, result] as const;
}
function admittedEight(results: { status: number; index: number }[]) {
  assert.equal(results.length, 8);
  for (const [i, r] of results.entries()) {
    assert.equal(r.index, i);
    assert.equal(r.status, 202);
  }
}
test("M6-03 | bounded independent admissions preserve single request progress", async (t) => {
  const a = await setup(t);
  a.app.credentials[0]!.batch = true;
  const single = async () => {
    const start = performance.now();
    assert.equal((await a.call(path, msg, randomToken())).status, 202);
    return Math.round(performance.now() - start);
  };
  const sample = {
    baseline: [] as number[],
    concurrent: [] as number[],
    batch: [] as number[],
    bytes: 0,
  };
  const memory = process.memoryUsage().rss;
  let peak = memory;
  for (let i = 0; i < 8; i++) {
    sample.baseline.push(await single());
    const payload = {
      items: Array.from({ length: 8 }, () => ({
        key: randomToken(),
        message: {
          ...msg,
          content: { subject: "sample", text: "x".repeat(3750) },
        },
      })),
    };
    sample.bytes = Buffer.byteLength(JSON.stringify(payload));
    assert.ok(sample.bytes >= 31000 && sample.bytes <= 32768);
    if (i === 0) {
      const [control] = await overlap(t, a, payload.items, async (running) => {
        await single();
        running();
      });
      admittedEight((await control.json()).results);
      for (const item of payload.items) item.key = randomToken();
    }
    const start = performance.now();
    const [res, elapsed] = await Promise.all([
      a.call(batchPath, payload),
      single(),
    ]);
    sample.batch.push(Math.round(performance.now() - start));
    sample.concurrent.push(elapsed);
    assert.equal(res.status, 200);
    admittedEight((await res.json()).results);
    peak = Math.max(peak, process.memoryUsage().rss);
  }
  console.log(
    "M6 sample",
    JSON.stringify({ ...sample, rssDelta: peak - memory }),
  );
});

test("M6-03 | a cancelled file item is not dispatched and an expired file cannot be reused", async (t) => {
  const a = await setup(t);
  a.app.messaging!.assets = true;
  a.app.messaging!.revision++;
  a.app.credentials[0]!.batch = true;
  await a.store.ready(a.app);
  const file = {
    name: "example.pdf",
    type: "application/pdf",
    data: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
    expiresAt: new Date(Date.now() + 7200000).toISOString(),
  };
  const { assetId } = await (await a.call("/v2/assets", file)).json();
  assert.equal(
    (await inspect(pool, a.app, vault, async () => true)).state,
    "ready",
  );
  const key = randomToken();
  const attached = { ...msg, attachments: [{ assetId }] };
  const response = await a.call(batchPath, {
    items: [
      { key, message: attached },
      {
        key: randomToken(),
        message: {
          ...attached,
          expiresAt:
            new Date(Date.now() + 10800000).toISOString().split(".")[0] + "Z",
        },
      },
    ],
  });
  const results = (await response.json()).results;
  assert.deepEqual(
    results.map((r: { status: number }) => r.status),
    [202, 422],
  );
  assert.equal(results[1].code, "asset_unavailable");
  assert.equal(
    (await (await a.call("/v2/submissions/cancel", { key })).json()).results[0]
      .state,
    "cancelled",
  );
  assert.equal(await dispatch(a.store, a.app, new Sink()), false);
});

test("M6-03 | interruption after commit preserves the prefix and bills once after recovery", async (t) => {
  const { app, store, call } = await setup(t);
  app.credentials[0]!.batch = true;
  const start = new Date(Date.now() - 60000).toISOString();
  const items = Array.from({ length: 3 }, () => ({
    key: randomToken(),
    message: msg,
  }));
  const submit = store.submitV2.bind(store);
  const fault = t.mock.method(
    store,
    "submitV2",
    async (...args: Parameters<Store["submitV2"]>) => {
      const receipt = await submit(...args);
      if (args[2] === items[1]!.key) throw new Error("response lost");
      return receipt;
    },
  );
  assert.equal((await call(batchPath, { items })).status, 503);
  fault.mock.restore();
  const prefix = [];
  for (const { key } of items) {
    const res = await call("/v2/submissions/lookup", { key });
    assert.equal(res.status, prefix.length === 2 ? 404 : 200);
    prefix.push(await res.json());
  }
  const { results } = await (await call(batchPath, { items })).json();
  assert.deepEqual(
    results.map((x: { status: number }) => x.status),
    [202, 202, 202],
  );
  assert.deepEqual(
    results.slice(0, 2).map((x: { receipt: unknown }) => x.receipt),
    prefix.slice(0, 2),
  );
  for (const _item of items) assert.ok(await dispatch(store, app, new Sink()));
  assert.equal(await dispatch(store, app, new Sink()), false);
  const reports = new Pool({ connectionString: process.env.HC_REPORTS_DB! });
  t.after(() => reports.end());
  const report = await usage(
    reports,
    scope(app),
    {
      action: "usage",
      basis: "sent",
      start,
      end: new Date(Date.now() + 1000).toISOString(),
      zone: "UTC",
      interval: "day",
    },
    "admin",
  );
  assert.ok(report);
  assert.deepEqual(
    [report.total.intents, report.total.sent, report.total.attempts],
    [3, 3, 3],
  );
});

test("M6-03 | maximum fanout does not lock out a competing single admission and claim", async (t) => {
  const a = await setup(t);
  a.app.credentials[0]!.batch = true;
  const message = {
    ...msg,
    to: Array.from({ length: 128 }, (_, i) => ({
      address: "r" + i + "@example.org",
    })),
  };
  const items = Array.from({ length: 8 }, () => ({
    key: randomToken(),
    message,
  }));
  const bytes = Buffer.byteLength(JSON.stringify({ items }));
  const start = performance.now(),
    rss = process.memoryUsage().rss;
  const [res, { admitted, claimed }] = await overlap(
    t,
    a,
    items,
    async (running) => {
      const response = await a.call(path, msg, randomToken());
      running();
      assert.equal(response.status, 202);
      const single = await response.json();
      const admitted = performance.now();
      const id = single.recipients[0].messageId;
      assert.ok(await dispatch(a.store, a.app, new Sink(), undefined, id));
      running();
      return { admitted, claimed: performance.now() };
    },
  );
  assert.equal(res.status, 200);
  const { results } = await res.json();
  admittedEight(results);
  for (const r of results) assert.equal(r.receipt.recipients.length, 128);
  console.log(
    "M6 fanout",
    JSON.stringify({
      bytes,
      single: Math.round(admitted - start),
      targetedDispatch: Math.round(claimed - admitted),
      total: Math.round(performance.now() - start),
      rssDelta: process.memoryUsage().rss - rss,
    }),
  );
});

test("M6-03 | writer expiry between items stops new admissions without rolling back the first", async (t) => {
  const a = await setup(t);
  const writer = a.app.credentials[0]!;
  writer.batch = true;
  const items = [
    { key: randomToken(), message: msg },
    { key: randomToken(), message: msg },
  ];
  const submit = a.store.submitV2.bind(a.store);
  const expiry = writer.expiresAt;
  t.mock.method(
    a.store,
    "submitV2",
    async (...args: Parameters<Store["submitV2"]>) => {
      const result = await submit(...args);
      writer.expiresAt = "2020-01-01T00:00:00Z";
      return result;
    },
  );
  assert.equal((await a.call(batchPath, { items })).status, 401);
  writer.expiresAt = expiry;
  const states = await Promise.all(
    items.map(
      async ({ key }) =>
        (await a.call("/v2/submissions/lookup", { key })).status,
    ),
  );
  assert.deepEqual(states, [200, 404]);
  assert.equal((await (await a.call("/v2/events")).json()).items.length, 1);
});

test("M6-03 | authority failures stop the list, message policy is local to an item", async (t) => {
  const a = await setup(t);
  const key = a.app.credentials[0]!;
  key.batch = true;
  const caller = { app: a.app, key };
  const items = Array.from({ length: 3 }, () => ({
    key: randomToken(),
    message: msg,
  }));
  const { batch } = await import("../src/api/batch.js");
  await assert.rejects(
    batch(
      { items },
      a.store,
      caller,
      undefined,
      () => assert.fail(),
      () => true,
    ),
    { status: 503 },
  );
  const { Problem, ItemForbidden } = await import("../src/messages/model.js");
  const submit = a.store.submitV2.bind(a.store);
  const mock = t.mock.method(
    a.store,
    "submitV2",
    async (...args: Parameters<Store["submitV2"]>) => {
      if (args[2] === items[1]!.key) throw new Problem(403, "forbidden");
      return submit(...args);
    },
  );
  assert.equal((await a.call(batchPath, { items })).status, 403);
  assert.equal(mock.mock.callCount(), 2);
  mock.mock.mockImplementation(
    async (...args: Parameters<Store["submitV2"]>) => {
      if (args[2] === items[1]!.key) throw new ItemForbidden();
      return submit(...args);
    },
  );
  const response = await a.call(batchPath, { items });
  assert.equal(response.status, 200);
  mock.mock.mockImplementation(async () => {
    throw new Problem(413, "oversized", "/template/variables/private");
  });
  const oversized = await a.call(batchPath, {
    items: [{ key: randomToken(), message: msg }],
  });
  assert.deepEqual(await oversized.json(), {
    results: [
      {
        index: 0,
        status: 413,
        code: "oversized",
        field: "/template/variables",
      },
    ],
  });
  assert.deepEqual(
    (await response.json()).results.map(
      (item: { status: number }) => item.status,
    ),
    [202, 403, 202],
  );
});
