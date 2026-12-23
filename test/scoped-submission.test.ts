import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  digest,
  randomToken,
  registry,
  scope,
  type App,
} from "../src/access/registry.js";
import { previousScopeHeader } from "../src/shared/protocol.js";
import { credentialId } from "../src/access/control.js";
import { Vault } from "../src/access/vault.js";
import { server } from "../src/api/http.js";
import {
  submission,
  validAdmission,
  validProblem,
  validTemplateList,
} from "../src/api/openapi.js";
import { Store } from "../src/storage/store.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { simulatorRecipients } from "../src/delivery/routing.js";
import { render } from "../src/messages/render.js";

const pool = new Pool({ connectionString: process.env.HC_DB! });
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const store = new Store(pool, vault, () => Date.parse("2027-02-01T10:00:00Z"));
const fixture = (name: string) =>
  JSON.parse(readFileSync("contracts/" + name + ".json", "utf8"));
function sample(project: string) {
  const token = randomToken(),
    reader = randomToken();
  const catalog: NonNullable<App["catalog"]> =
    fixture("catalog/console").catalog;
  const owner = "copies/" + project + "/backend/development";
  catalog.scope = owner;
  for (const item of catalog.products) item.owner = owner;
  const expiresAt = "2027-02-05T10:00:00Z";
  const app = registry([
    {
      organization: "copies",
      project,
      app: "backend",
      environment: "development",
      route: { type: "sink" },
      enabled: true,
      sharedSafety: true,
      limitPerMinute: 30,
      recipientLimitPerHour: 10,
      from: {
        accounts: "login@example.org",
        alerts: project + "@example.org",
        billing: "renewal@example.org",
      },
      support: "support@example.org",
      accountOrigin: "https://example.org",
      catalog,
      credentials: [
        {
          sha256: digest(token),
          scopes: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
          ],
          expiresAt,
        },
        { sha256: digest(reader), scopes: ["messages.read"], expiresAt },
      ],
    },
  ])[0]!;
  const body = fixture("examples/alert-copies");
  Object.assign(body.sender, { organization: "copies", project });
  const caller = { app, key: app.credentials[0]! };
  return { app, body, caller, token, reader };
}
async function http(t: TestContext, project = "http") {
  const setup = sample(project);
  const { app, token, reader } = setup;
  await store.ready(app);
  const api = server([app], store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.close();
    api.closeAllConnections();
  });
  const addr = api.address();
  assert(addr && typeof addr !== "string");
  const call = async (
    path: string,
    status: number,
    opts: {
      body?: unknown;
      key?: string;
      expected?: string;
      previous?: string;
      reader?: boolean;
    } = {},
  ) => {
    const res = await fetch("http://127.0.0.1:" + addr.port + "/v1/" + path, {
      method: opts.body || path.endsWith("/cancel") ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + (opts.reader ? reader : token),
        ...((opts.previous === undefined || opts.expected !== undefined) && {
          "X-HodeConnect-Expected-Scope": opts.expected ?? scope(app),
        }),
        ...(opts.previous !== undefined && {
          [previousScopeHeader]: opts.previous,
        }),
        ...(opts.body !== undefined && {
          "Content-Type": "application/json",
          "Idempotency-Key": opts.key ?? randomToken(),
        }),
      },
      ...(opts.body !== undefined && { body: JSON.stringify(opts.body) }),
    });
    const data = await res.json();
    assert.equal(res.status, status, path + " " + (data.code ?? ""));
    return data;
  };
  return { ...setup, call };
}

test("M2c-03 | explicit template owner is mandatory even on unused editions and copied catalogs", () => {
  const { app } = sample("owner");
  const c = app.catalog!;
  for (const owner of [
    undefined,
    "other/owner/backend/development",
    "copies/other/backend/development",
    "copies/owner/notifier/development",
    "copies/owner/backend/staging",
  ]) {
    assert.throws(() =>
      registry([
        {
          ...app,
          catalog: {
            ...c,
            grants: [],
            products: [{ ...c.products[0], owner }],
          },
        },
      ]),
    );
  }
  assert.throws(() =>
    registry([
      {
        ...app,
        catalog: {
          ...c,
          products: c.products.map((p) => ({ ...p, allowCopies: true })),
        },
      },
    ]),
  );
  c.products[1]!.owner = "foreign";
  assert.throws(
    () => render(app, submission(fixture("examples/incident")), "preview"),
    /Foreign template/,
  );
});

test("M1-01 | active schemas, scope assertions on every route, redacted durable copy results", async (t) => {
  const { body, call, app } = await http(t);
  await call("templates", 403, { reader: true });
  const list = await call("templates", 200);
  assert.equal(validTemplateList(list), true);
  assert.equal(list.templates.length, 6);
  assert(
    !/example.org|copy|subject|credentials|\$ref/i.test(JSON.stringify(list)),
  );
  for (const item of list.templates) {
    assert.equal(item.owner, scope(app));
    assert.equal(
      item.maxCopiesPerList,
      item.sender.profile === "alerts" ? 4 : 0,
    );
    assert.deepEqual(
      item.variables.required,
      Object.keys(item.variables.properties),
    );
    assert.equal(item.variables.additionalProperties, false);
  }
  const alert = list.templates.find(
    (v: { key: string }) => v.key === "monitor-change",
  );
  assert.deepEqual(alert.sender, body.sender);
  const check = new Ajv2020().compile(alert.variables);
  assert(check(body.template.variables));
  assert(!check({ ...body.template.variables, state: "unexpected" }));
  assert(!check({ ...body.template.variables, foreign: true }));
  const key = randomToken();
  for (const prop of [
    "organization",
    "application",
    "project",
    "environment",
  ]) {
    await call("messages", 403, {
      body: {
        ...body,
        sender: {
          ...body.sender,
          [prop]: prop === "environment" ? "staging" : "other",
        },
      },
      key,
    });
  }
  for (const path of [
    "capabilities",
    "templates",
    "messages",
    "messages/msg_0123456789abcdef",
    "messages/msg_0123456789abcdef/cancel",
    "events",
  ]) {
    const wrong = "copies/wrong/backend/development";
    await call(path, 403, {
      previous: wrong,
      ...(path === "messages" ? { body, key } : {}),
    });
    await call(path, 403, {
      expected: wrong,
      ...(path === "messages" ? { body, key } : {}),
    });
  }
  const invalidTemplate = structuredClone(body);
  invalidTemplate.template.variables.state = "unknown";
  assert.equal(
    (await call("messages", 422, { key, body: invalidTemplate })).field,
    "template",
  );
  for (const to of [
    { ...body.to, cc: [] },
    { ...body.to, cc: Array(5).fill(body.to.cc[0]) },
    { ...body.to, cc: [{ address: "invalid" }] },
    { ...body.to, cc: [{ address: "Other@example.org", bcc: body.to.bcc }] },
    { ...body.to, bcc: [{ address: "ONCALL@example.org" }] },
    { ...body.to, bcc: body.to.cc },
  ]) {
    const error = await call("messages", 422, { body: { ...body, to }, key });
    assert.equal(error.field, "to");
  }
  for (const name of ["renewal", "sign-in"]) {
    const one = fixture("examples/" + name);
    await call("messages", 422, { body: { ...one, to: body.to }, key });
  }
  assert.deepEqual((await call("events", 200)).items, []);
  const first = await call("messages", 202, { key, body });
  assert.equal(validAdmission(first), true);
  const { id, copies } = first;
  const ids = [id, copies.cc[0].id, copies.bcc[0].id];
  assert.equal(new Set(ids).size, 3);
  const page = await call("events", 200);
  assert.deepEqual(
    page.items.map((e: { message: { id: string } }) => e.message.id),
    ids,
  );
  assert(!JSON.stringify([page, first]).includes("@"));
  await call("messages", 409, {
    key,
    body: {
      ...body,
      to: { ...body.to, bcc: [{ address: "other@example.org" }] },
    },
  });
  await call("messages", 409, {
    key,
    body: {
      ...body,
      to: {
        ...body.to,
        cc: [...body.to.cc, { address: "second@example.org" }],
      },
    },
  });
  await call("messages", 409, {
    key,
    body: { ...body, to: { address: body.to.address } },
  });
  await call("messages/" + ids[2] + "/cancel", 200);
  const replay = await call("messages", 202, { key, body });
  assert.equal(replay.id, id);
  assert.equal(replay.copies.bcc[0].state, "cancelled");
  assert.equal(replay.copies.cc[0].state, "queued");
  assert.equal((await call("messages/" + id, 200)).state, "queued");
  assert.equal((await call("events", 200)).items.length, 4);
  // Simulate an incomplete restore without changing the primary intent.
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    assert.equal(
      (
        await db.query("update hm_message set intent='orphan' where id=$1", [
          ids[1],
        ])
      ).rowCount,
      1,
    );
    await db.query("commit");
  } finally {
    db.release();
  }
  await call("messages", 409, { key, body });
  assert.equal((await call("events", 200)).items.length, 4);
});

test("M1-01 | every copy consumes quota, last-recipient rejection rolls back, revoked and unapproved copies fail closed", async () => {
  const { body, caller, app } = sample("quota");
  app.recipientLimitPerHour = 1;
  await store.ready(app);
  const intent = randomToken();
  const b = submission(body);
  await store.submit(
    caller,
    { ...b, to: { address: body.to.bcc[0].address } },
    randomToken(),
  );
  await assert.rejects(store.submit(caller, b, intent), {
    status: 429,
    retryAfter: 3600,
  });
  assert.equal((await store.events(caller, undefined, 20)).items.length, 1);
  app.recipientLimitPerHour = 5;
  app.limitPerMinute = 3;
  await assert.rejects(store.submit(caller, b, intent), {
    status: 429,
    retryAfter: 60,
  });
  assert.equal((await store.events(caller, undefined, 20)).items.length, 1);
  app.limitPerMinute = 4;
  const results = await Promise.all([
    store.submit(caller, b, intent),
    store.submit(caller, b, intent),
  ]);
  assert.deepEqual(results[0], results[1]);
  assert.equal((await store.events(caller, undefined, 20)).items.length, 4);
  const next = structuredClone(app);
  next.catalog!.generation++;
  next.catalog!.grants.find((g) => g.template === "sample-alerts-1")!.state =
    "draining";
  await store.ready(next);
  const changed = { app: next, key: next.credentials[0]! };
  assert.deepEqual(await store.submit(changed, b, intent), results[0]);
  await assert.rejects(store.templates(caller), { status: 503 });
  assert(
    !(await store.templates(changed)).templates.some(
      (t) => t.key === "monitor-change",
    ),
  );
  await assert.rejects(store.submit(changed, b, randomToken()), {
    status: 403,
  });
  const denied = sample("unapproved");
  delete denied.app.catalog!.products[1]!.allowCopies;
  await store.ready(denied.app);
  assert(
    (await store.templates(denied.caller)).templates.every(
      (item) => item.maxCopiesPerList === 0,
    ),
  );
  await assert.rejects(
    store.submit(denied.caller, submission(denied.body), intent),
    { status: 403 },
  );
});

test("M1-01 | blind recipients have separate encrypted envelopes, restrictions, evidence and reservations", async () => {
  const { body, caller, app } = sample("envelopes");
  body.to.bcc.push({ address: "observer@example.org" });
  await store.ready(app);
  const b = submission(body);
  const receipt = await store.submit(caller, b, randomToken());
  const jobs = [receipt, ...receipt.copies!.cc, ...receipt.copies!.bcc];
  const addresses = [
    body.to.address,
    body.to.cc[0].address,
    ...body.to.bcc.map((r: { address: string }) => r.address),
  ];
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    const { rows } = await db.query(
      "select id,payload from hm_message where scope=$1",
      [scope(app)],
    );
    assert.equal(rows.length, 4);
    for (const row of rows) {
      const payload = JSON.stringify(
        vault.open(scope(app), row.id, row.payload),
      );
      for (const i of [2, 3])
        assert.equal(payload.includes(addresses[i]), jobs[i]!.id === row.id);
    }
  } finally {
    await db.query("rollback");
    db.release();
  }
  const sent = new Set();
  for (const _job of jobs) {
    const mail = await store.claim(app);
    assert(mail);
    const i = addresses.indexOf(mail.to.address);
    assert(i >= 0 && !sent.has(i));
    sent.add(i);
    assert.deepEqual(mail.visible, {
      to: { address: addresses[0] },
      cc: [{ address: addresses[1] }],
    });
    assert(!JSON.stringify(mail.visible).includes("audit"));
    await store.fence(app, mail.attemptId);
    const event = {
      attemptId: mail.attemptId,
      receiptId: randomToken(),
      kind: i === 2 ? ("complaint" as const) : ("delivered" as const),
      occurredAt: null,
      eventKey: randomToken(),
      destination: mail.to.address,
    };
    await store.settle(app, mail, {
      outcome: "accepted",
      receiptId: event.receiptId,
    });
    assert(
      !(await store.feedback(app, {
        ...event,
        destination: addresses[(i + 1) % 4],
      })),
    );
    assert(await store.feedback(app, event));
    assert.equal(
      (await store.get(caller, jobs[i]!.id)).state,
      i === 2 ? "complained" : "delivered",
    );
  }
  assert.equal(await store.claim(app), undefined);
  const again = await store.submit(caller, b, randomToken());
  assert.equal(again.state, "queued");
  assert.deepEqual(
    again.copies!.bcc.map((r) => r.state),
    ["suppressed", "queued"],
  );
});

test("M1-01 | simulator MIME keeps blind envelopes out of visible headers, named tests deny copies", async () => {
  const { app, body } = sample("mime");
  const [primary, cc, bcc] = simulatorRecipients;
  body.to = {
    address: primary,
    cc: [{ address: cc, name: "İzleme Takımı" }],
    bcc: [{ address: bcc }],
  };
  const b = submission(body);
  const route = {
    type: "ses-simulator" as const,
    region: "eu-north-1",
    topic: "sample",
    configurationSet: "sample",
    queue: "sample",
    account: "990000001234",
  };
  let calls = 0;
  const provider = new SesTransport(route, async (cmd) => {
    calls++;
    assert.deepEqual(cmd.input.ConfigurationOverrides?.Tracking, {
      OpenTrackingEnabled: "DISABLED",
      ClickTrackingEnabled: "DISABLED",
    });
    assert.deepEqual(cmd.input.Destination, { ToAddresses: [bcc] });
    const raw = Buffer.from(cmd.input.Content!.Raw!.Data!).toString();
    assert(
      raw.includes("To: " + primary) &&
        raw.includes("Cc: =?UTF-8?B?") &&
        raw.includes("<" + cc + ">"),
    );
    assert(!raw.includes(bcc!) && !/^bcc:/im.test(raw));
    assert(raw.split("\r\n").every((line) => line.length <= 998));
    return { MessageId: "simulated" };
  });
  const mail = render(app, b, "preview", undefined, b.to.bcc![0]);
  const signal = new AbortController().signal;
  assert.equal((await provider.sendOnce(mail, signal)).outcome, "accepted");
  assert.equal(
    (
      await provider.sendOnce(
        { ...mail, visible: { to: { address: "other@example.org" }, cc: [] } },
        signal,
      )
    ).outcome,
    "not_accepted",
  );
  const named = new SesTransport(
    { ...route, type: "ses-test", allowlist: ["audit@example.org"] },
    async () => {
      calls++;
      return {};
    },
  );
  assert.equal(
    (
      await named.sendOnce(
        { ...mail, to: { address: "audit@example.org" } },
        signal,
      )
    ).outcome,
    "not_accepted",
  );
  assert.equal(calls, 1);
});

test("M1-01 | maximum fan-out reuses all nine IDs, obeys the whole-group retry time and withdraws every job", async () => {
  const { app, caller, body } = sample("maximum");
  let time = store.clock();
  const db = new Store(pool, vault, () => time);
  app.limitPerMinute = 9;
  await db.ready(app);
  const addresses = (prefix: string) =>
    Array.from({ length: 4 }, (_, index) => ({
      address: prefix + index + "@example.org",
    }));
  body.to.cc = addresses("c");
  body.to.bcc = addresses("b");
  const b = submission(body);
  for (const address of ["one@example.org", "two@example.org"]) {
    await db.submit(caller, { ...b, to: { address } }, randomToken());
    time += 10000;
  }
  const key = randomToken();
  await assert.rejects(db.submit(caller, b, key), {
    status: 429,
    retryAfter: 50,
  });
  time += 50000;
  const first = await db.submit(caller, b, key);
  assert.equal(first.copies!.cc.length, 4);
  assert.equal(first.copies!.bcc.length, 4);
  assert.deepEqual(await db.submit(caller, b, key), first);
  const next = structuredClone(app);
  next.catalog!.generation++;
  next.catalog!.grants = [];
  await db.ready(next);
  assert.equal(await db.claim(next), undefined);
  const latest = await db.submit(
    { app: next, key: next.credentials[0]! },
    b,
    key,
  );
  assert(
    [latest, ...latest.copies!.cc, ...latest.copies!.bcc].every(
      (m) => m.state === "failed",
    ),
  );
});

test("M1-05 | explicit and implicit email share one intent, unknown channels never enter the queue", async (t) => {
  const { call, app, body } = await http(t, "channel");
  const key = randomToken();
  await call("capabilities", 200, { previous: scope(app) });
  await call("templates", 403, {
    previous: "other/project/backend/development",
  });
  await call("templates", 400, { previous: scope(app), expected: scope(app) });
  for (const channel of ["sms", "", null, "EMAIL", ["email"]]) {
    const invalid = await call("messages", 422, {
      body: { ...body, channel },
      key,
    });
    assert.equal(validProblem(invalid), true);
    assert.equal(invalid.field, "channel");
  }
  assert.equal((await call("events", 200)).items.length, 0);
  const { channel, ...legacy } = body;
  assert.equal(channel, "email");
  const original = await call("messages", 202, {
    body: legacy,
    key,
    previous: scope(app),
  });
  assert.deepEqual(await call("messages", 202, { body, key }), original);
  assert.equal((await call("events", 200)).items.length, 3);
});

test("M1-05 | v1 scope markers, ciphertext, key verifiers and credential revocations survive the rename", () => {
  // Public synthetic compatibility vectors recorded on 9013287.
  const v = new Vault(
    Buffer.alloc(32, 1),
    2,
    new Map([[2, Buffer.alloc(32, 2)]]),
  );
  const s = "org/project/app/development";
  assert.equal(
    v.tag(s, "key-check", "v1"),
    "sGZ0e0m1fpXOAgcFm8O27SBC4g2M_1N4o1ck4DImzdM",
  );
  assert.equal(
    v.recipient(s, "User@EXAMPLE.org"),
    "cM5xcopPV2xg5zEEt6p4sDcK6ZzX0HHV-a11naMuD6Q",
  );
  assert.equal(
    v.recipient(s, "User@EXAMPLE.org"),
    v.recipient(s, "User@example.org"),
  );
  assert.notEqual(
    v.recipient(s, "User@example.org"),
    v.recipient(s, "user@example.org"),
  );
  assert.equal(
    v.tag(s, "intent", "test"),
    "82Jt5sSYdsoa4EMsZlUgomM2Auz368l_mK5zEW45xJk",
  );
  assert.equal(
    v.tag(s, "copy-intent", ["test", 1]),
    "wJQZDAGXTkMgeHbyRxiJpoPjL7yL-id_2Dwda5aNvgc",
  );
  assert.equal(
    v.tag(s, "request", {
      sender: "alerts",
      to: { address: "User@example.org" },
    }),
    "IL5fWzvsmkwiDk6PPxzVtXyhkqeUW5iekTMHQjirqSU",
  );
  const cursor = "12_zrAcYzBWvjIMs5cak0UgvVNChSq9O5FhupTVAOn3ltE";
  assert.equal(v.cursor(s, "12"), cursor);
  assert.equal(v.position(s, cursor), "12");
  assert.equal(v.verifier(s, 2), "ra3DtUBXsB_lfO8U1Z-3I65CS4uCmC6_GVdIXueBcxg");
  assert.equal(
    credentialId("0".repeat(64)),
    "22efd00a48fc9f61d78575844ca00e8b0fbf3f0d075fcf3a1e6b55b9471b45ad",
  );
  const payload = Buffer.from(
    "417f0addfe7a43b1de70ac3f3d870c02e650e08852e45483b3afac9c5886630b280f945c6166b07c61",
    "hex",
  );
  assert.deepEqual(v.open(s, "legacy", payload), { test: true });
});
