import { test, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Pool } from "pg";
import {
  digest,
  scope,
  registry,
  randomToken,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";
const pool = new Pool({ connectionString: process.env.HC_DB! });
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
async function setup(t: TestContext, suffix = "a") {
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
    from: { alerts: address },
    route: { type: "sink" },
    messaging: {
      revision: 1,
      managed: true,
      schedule: true,
      copies: true,
      validitySeconds: 3600,
      senders: [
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
    ],
  };
  const app = registry([base])[0]!;
  const store = new Store(pool, vault);
  await store.ready(app);
  const api = server([app], store);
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
  return { store, app, editor, token, old, base, cred, call };
}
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
  assert.equal((await a.call("/v1/capabilities")).status, 403);
  assert.throws(() => registry([{ ...a.base, credentials: [a.cred(a.old)] }]));
  assert.throws(() =>
    registry([{ ...a.base, from: { alerts: "other@example.org" } }]),
  );
  assert.throws(() => registry([{ ...a.base, messaging: undefined }]));
});
import {
  completeAdmission,
  createMailClient,
} from "../scripts/integration/email.js";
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
  assert.deepEqual(next.templates, last.templates);
});
import { inspect } from "../src/messaging/scan.js";
test("attachments stay quarantined across scanner outages", async (t) => {
  const a = await setup(t);
  a.app.messaging!.assets = true;
  const f = {
    name: "demo.pdf",
    type: "application/pdf",
    data: Buffer.from("%PDF-synthetic").toString("base64"),
    expiresAt: "2030-01-01T00:00:00Z",
  };
  const post = async () => a.call("/v2/assets", f);
  assert.equal((await (await post()).json()).state, "quarantine");
  await assert.rejects(
    inspect(pool, a.app, vault, async () => {
      throw new Error("offline");
    }),
  );
  assert.equal(
    (await inspect(pool, a.app, vault, async () => false)).state,
    "revoked",
  );
  await post();
  assert.equal(
    (
      await inspect(
        pool,
        a.app,
        vault,
        async (b) => b.toString() === "%PDF-synthetic",
      )
    ).state,
    "ready",
  );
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
test("v2 optional recipient quota serializes competing admissions and never blocks replay", async (t) => {
  const a = await setup(t);
  const db = await pool.connect(),
    s = scope(a.app);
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
            period: { seconds: 60 },
            measure: "accepted",
            mode: "enforce",
            limit: 1,
          },
        ]),
      ],
    );
    await db.query("commit");
  } finally {
    db.release();
  }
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
