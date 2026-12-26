import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { control, credentialId } from "../src/access/control.js";
import { test, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Agent, get, request } from "node:http";
import { once } from "node:events";
import { Pool } from "pg";
import { z } from "zod";
import { server } from "./retired/http.js";
import { Traffic } from "../src/api/traffic.js";
import { Store } from "../src/storage/store.js";
import { Vault, opaque } from "../src/access/vault.js";
import { decode } from "../src/shared/json.js";
import { iso, Problem } from "../src/messages/model.js";
import {
  submission,
  validCapabilities,
  validMessage,
  validProblem,
  validEvent,
  validCursor,
} from "../src/api/openapi.js";
import {
  registry,
  scope,
  randomToken,
  digest,
  type App,
  type SesRoute,
} from "../src/access/registry.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { Sink } from "../src/delivery/sink.js";
import { dispatch } from "../src/delivery/worker.js";
import { queueUrl } from "../src/delivery/ses/events.js";
import { render } from "../src/messages/render.js";
import type { FeedbackKind, RenderedMail } from "../contracts/provider.js";

const pool = new Pool({ connectionString: process.env.HC_DB! });
const start = Date.parse("2027-02-01T10:00:00Z");
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const fixture = (name: string) =>
  submission(decode(readFileSync("contracts/examples/" + name + ".json")));
const code = fixture("sign-in"),
  renewal = fixture("renewal"),
  alert = fixture("incident");
after(async () => {
  await pool.end();
});
const principal = (app: App) => ({ app, key: app.credentials[0]! });
const cancel = { method: "POST" };
const pageSchema = z.strictObject({
  items: z.array(z.unknown()),
  nextCursor: z.string(),
});

function setup(t: TestContext) {
  const clock = { now: start };
  const store = new Store(pool, vault, () => clock.now);
  const token = randomToken(),
    rotated = randomToken(),
    reader = randomToken(),
    other = randomToken(),
    old = randomToken(),
    off = randomToken();
  const all = [
    "messages.read",
    "messages.write",
    "events.read",
    "messages.cancel",
  ];
  const credential = (
    value: string,
    scopes = all,
    end = start + 86400000 * 90,
  ) => ({ sha256: digest(value), scopes, expiresAt: iso(end) });
  const base = {
    organization: "test-" + digest(t.name).slice(0, 12),
    project: "project-one",
    app: "api",
    environment: "development",
    enabled: true,
    limitPerMinute: 200,
    recipientLimitPerHour: 20,
    route: { type: "sink" },
    from: {
      accounts: "auth@example.org",
      billing: "billing@example.org",
      alerts: "monitor@example.org",
    },
    support: "support@example.org",
    accountOrigin: "https://app.example.org",
    credentials: [
      credential(token),
      credential(rotated),
      credential(reader, ["events.read"]),
      credential(old, all, start),
    ],
  };
  const apps = registry([
    base,
    {
      ...base,
      project: "project-two",
      from: { accounts: "auth@example.org" },
      credentials: [credential(other)],
    },
    {
      ...base,
      enabled: false,
      app: "disabled",
      credentials: [credential(off)],
    },
  ]);
  const app = apps[0]!;
  const fresh = (name: string): App => ({ ...app, app: name });
  function fact(job: RenderedMail, kind: FeedbackKind) {
    return {
      kind,
      attemptId: job.attemptId,
      receiptId: "receipt-" + job.attemptId,
      eventKey: kind + job.attemptId,
      occurredAt: iso(clock.now),
      destination: job.to.address,
    };
  }

  return {
    clock,
    store,
    token,
    rotated,
    reader,
    other,
    old,
    off,
    base,
    apps,
    app,
    fresh,
    fact,
  };
}
async function httpSetup(t: TestContext, keys?: Traffic) {
  const ctx = setup(t);
  const { apps, store, token } = ctx;
  const api = server(apps, store, undefined, undefined, undefined, keys);
  t.after(() => {
    api.close();
  });
  for (const a of apps) await store.ready(a);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port + "/v1/";
  async function call(
    path: string,
    status: number,
    auth = token,
    options: RequestInit = {},
  ) {
    const response = await fetch(url + path, {
      ...options,
      headers: { Authorization: "Bearer " + auth, ...options.headers },
    });
    const data: unknown = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    assert.equal(response.headers.get("cache-control"), "no-store");
    if (status >= 400) {
      assert(validProblem(data));
      assert.equal(response.headers.get("x-request-id"), data.requestId);
      assert(!JSON.stringify(data).includes(code.to.address));
    }
    if (status === 503) assert.equal(response.headers.get("retry-after"), "30");
    if (status === 202) {
      assert(validMessage(data));
      assert.equal(response.headers.get("location"), "/v1/messages/" + data.id);
    }
    return data;
  }
  const send = (
    key: string,
    payload: unknown = code,
    status = 202,
    auth = token,
    media = "application/json",
  ) =>
    call("messages", status, auth, {
      method: "POST",
      headers: { "Content-Type": media, "Idempotency-Key": key },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    });
  return { ...ctx, call, send, url };
}

test("M1-01 | credential pressure affects all operations and leaves a sibling key usable", async (t) => {
  const keys = new Traffic(5, 250, 1);
  const { url, token, rotated, call } = await httpSetup(t, keys);
  const release = keys.acquire(digest(token));
  const id = opaque("msg");
  for (const [method, path] of [
    ["GET", "capabilities"],
    ["GET", "templates"],
    ["GET", "events"],
    ["GET", "messages/" + id],
    ["POST", "messages/" + id + "/cancel"],
    ["POST", "messages"],
  ] as const) {
    const res = await fetch(url + path, {
      method,
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), "1");
    const problem: unknown = await res.json();
    assert(validProblem(problem));
    assert.equal(problem.code, "throttled");
    assert.equal(problem.requestId, res.headers.get("x-request-id"));
  }
  await call("capabilities", 200, rotated);
  release();
  await call("capabilities", 200);
});

test("M1-01 | durable windows throttle new submissions across credentials and permit exact replay", async (t) => {
  const { url, app, clock, rotated, send } = await httpSetup(t);
  app.limitPerMinute = 1;
  app.recipientLimitPerHour = 1;
  const key = randomToken();
  const first = await send(key);
  const next = randomToken();
  for (const [payload, seconds] of [
    [alert, "60"],
    [code, "3600"],
  ] as const) {
    const res = await fetch(url + "messages", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + rotated,
        "Content-Type": "application/json",
        "Idempotency-Key": next,
      },
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), seconds);
    const problem: unknown = await res.json();
    assert(validProblem(problem));
    assert.equal(problem.code, "throttled");
    assert.equal(problem.requestId, res.headers.get("x-request-id"));
  }
  assert.deepEqual(await send(key, code, 202, rotated), first);
  clock.now += 60000;
  await send(next, alert, 202, rotated);
});

test("M1-03 | 410 recovery requires same-scope status access", async (t) => {
  const { reader, clock, app, store, call, send } = await httpSetup(t);
  const before = pageSchema.parse(await call("events?limit=100", 200, reader));
  await call("events?after=" + vault.cursor(scope(app), "1"), 410, reader);
  const first = await send(randomToken());
  assert(validMessage(first));
  const path = "messages/" + first.id;
  await call(path + "/cancel", 400, undefined, {
    ...cancel,
    headers: { "Idempotency-Key": randomToken() },
  });
  await call(path + "/cancel", 400, undefined, { ...cancel, body: "{}" });
  const cancelled = await call(path + "/cancel", 200, undefined, cancel);
  clock.now += 8 * 86400000;
  await store.sweep(app);
  const error = await call("events?after=" + before.nextCursor, 410, reader);
  assert(validProblem(error));
  assert.equal(error.code, "cursor_expired");
  await call(path, 403, reader);
  assert.deepEqual(await call(path, 200), cancelled);
  assert.deepEqual(
    pageSchema.parse(await call("events", 200, reader)).items,
    [],
  );
});

test("M1-01 | the JSON limit applies to declared and streamed bytes before parsing", async (t) => {
  const { url, send, token, call } = await httpSetup(t);
  const raw = JSON.stringify(code);
  const body = raw + " ".repeat(32768 - Buffer.byteLength(raw));
  await send(
    randomToken(),
    body,
    202,
    token,
    'application/json; charset="utf-8"',
  );
  await send(randomToken(), body + " ", 413);
  const req = request(url + "messages", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": randomToken(),
      "Transfer-Encoding": "chunked",
    },
  });
  const received = once(req, "response");
  req.write(body);
  req.end(" ");
  const [res] = await received;
  assert.equal(res.statusCode, 413);
  let response = "";
  for await (const chunk of res) response += chunk;
  assert.deepEqual(JSON.parse(response), {
    code: "oversized",
    requestId: res.headers["x-request-id"],
  });
  await call("messages", 400, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw,
  });
  await call("events?limit=101", 400);
  const head = await fetch(url + "capabilities", {
    method: "HEAD",
    headers: { Authorization: "Bearer " + token },
  });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), "");
});

test("M1-01 | schema and mailbox checks agree, 422 hints never expose arbitrary properties", async (t) => {
  const { send } = await httpSetup(t);
  const cases = z
    .object({ accept: z.array(z.string()), reject: z.array(z.string()) })
    .parse(decode(readFileSync("contracts/examples/recipient-cases.json")));
  for (const address of cases.accept)
    await send(randomToken(), { ...code, to: { address } });
  for (const address of cases.reject) {
    const result = await send(randomToken(), { ...code, to: { address } }, 422);
    assert(validProblem(result));
    assert.equal(result.field, "to");
  }
  const bad = structuredClone(renewal);
  assert(bad.template.key === "renewal-reminder");
  bad.template.variables.renewalDate = "2027-02-29";
  const result = await send(randomToken(), bad, 422);
  assert(validProblem(result));
  assert.equal(result.field, "template");
  const unknown = await send(
    randomToken(),
    { ...code, arbitrary: "ignored" },
    422,
  );
  assert(validProblem(unknown));
  assert.equal(unknown.field, undefined);
});

test("M1-01 | keep-alive preserves JSON and retry hints beyond 200 requests", async (t) => {
  const { url, token, store } = await httpSetup(t);
  t.mock.method(store, "describe", async () => {
    throw new Problem(503, "unavailable", undefined, 30);
  });
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  t.after(() => agent.destroy());
  const options = { agent, headers: { Authorization: "Bearer " + token } };
  for (let i = 0; i < 201; i++) {
    const req = get(url + "capabilities", options);
    const [res] = await once(req, "response");
    let body = "";
    for await (const part of res) body += part;
    assert.equal(req.reusedSocket, i > 0);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["retry-after"], "30");
    assert.deepEqual(JSON.parse(body), {
      code: "unavailable",
      requestId: res.headers["x-request-id"],
    });
  }
});

test("scoped discovery, revoked app, expired credential and rights", async (t) => {
  const { reader, other, old, off, base, call, send } = await httpSetup(t);
  const who = await call("capabilities", 200, reader);
  assert(validCapabilities(who));
  assert.deepEqual(
    z.object({ scopes: z.array(z.string()) }).parse(who).scopes,
    ["events.read"],
  );
  assert(!JSON.stringify(who).includes(digest(reader)));
  await call("capabilities", 401, randomToken());
  await call("capabilities", 401, old);
  await call("capabilities", 403, off);
  await send(randomToken(), code, 403, reader);
  await send(randomToken(), alert, 403, other);
  assert.throws(
    () => registry([base, { ...base, project: "second" }]),
    /Duplicate application, credential or provider binding/,
  );
  assert.throws(
    () => registry([{ ...base, environment: "production" }]),
    /Invalid production isolation/,
  );
  assert.throws(
    () => registry([{ ...base, environment: "unknown" }]),
    (e: unknown) =>
      e instanceof z.ZodError &&
      e.issues.some((i) => i.path[1] === "environment"),
  );
});
test("reject invalid wire inputs, duplicate keys, dates, recipient lists and unknown fields", async (t) => {
  const { clock, token, call, send } = await httpSetup(t);
  for (const bad of [
    { ...code, project: "x" },
    { ...code, to: { address: "a@example.org,b@example.org" } },
    { ...code, expiresAt: "2027-02-30T00:00:00Z" },
    { ...code, expiresAt: iso(clock.now) },
    { ...code, sendAt: iso(clock.now) },
    { ...alert, to: { address: "bad@example.org\n" } },
    { ...code, template: { ...code.template, locale: "en" } },
  ])
    await send(randomToken(), bad, 422);
  await send(randomToken(), '{"a":1,"\\u0061":2}', 400);
  await send(randomToken(), '{"a":"\\ud800"}', 400);
  await send(randomToken(), '{"a":', 400);
  await send(randomToken(), " ".repeat(32769), 413);
  await send(randomToken(), code, 415, token, "text/plain");
  await send("bad", code, 400);
  await call("events?limit=01", 400);
  await call("events?limit=2&limit=3", 400);
  await call("events?project=other", 400);
});
test("concurrent admission across keys, foreign status and cursor, independent subscribers, RLS", async (t) => {
  const { store, token, rotated, reader, other, apps, app, call, send } =
    await httpSetup(t);
  const k = randomToken();
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      send(
        k,
        i % 2 ? code : { reference: code.reference, ...code },
        202,
        i % 2 ? token : rotated,
      ),
    ),
  );
  const record = results[0];
  assert(validMessage(record));
  for (const item of results) assert.deepEqual(item, record);
  await send(k, alert, 409);
  const path = "messages/" + record.id;
  assert.deepEqual(await call(path, 200), record);
  await call(path, 404, other);
  await call(path + "/cancel", 404, other, cancel);
  await call(path + "/cancel", 403, reader, cancel);
  const foreign = await send(k, code, 202, other);
  assert(validMessage(foreign) && foreign.id !== record.id);
  const page = pageSchema.parse(await call("events?limit=1", 200, reader));
  assert.equal(page.items.length, 1);
  assert(validCursor(page.nextCursor) && validEvent(page.items[0]));
  assert.deepEqual(page.items[0].message, record);
  assert(!JSON.stringify(page).includes(code.to.address));
  assert.deepEqual(await call("events", 200, rotated), page);
  await call("events?after=" + page.nextCursor, 400, other);
  await call("events?after=" + page.nextCursor + "x", 400);
  assert.deepEqual(await call("events?after=" + page.nextCursor, 200), {
    items: [],
    nextCursor: page.nextCursor,
  });
  const db = await pool.connect();
  try {
    assert.equal((await db.query("select * from hm_message")).rowCount, 0);
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    const rows = await db.query<{ id: string; payload: Buffer }>(
      "select id,payload from hm_message",
    );
    assert.equal(rows.rowCount, 1);
    assert.equal(rows.rows[0]?.id, record.id);
    const raw = rows.rows[0]!.payload;
    assert(!raw.includes(code.to.address));
    assert.throws(() => vault.open(scope(apps[1]!), record.id, raw));
    await db.query("rollback");
  } finally {
    db.release();
  }
  await Promise.all([
    dispatch(store, app, new Sink()),
    dispatch(store, app, new Sink()),
  ]);
  const delivered = await call(path, 200);
  assert(
    validMessage(delivered) &&
      delivered.state === "delivered" &&
      delivered.revision === 4,
  );
  await call(path + "/cancel", 409, token, cancel);
  const next = pageSchema.parse(
    await call("events?after=" + page.nextCursor, 200, rotated),
  );
  assert.equal(next.items.length, 3);
  assert(next.items.every((e) => validEvent(e)));
  assert.deepEqual(await send(k), delivered);
});
test("scheduled cancellation, repeat cancel and expiry replay", async (t) => {
  const { clock, store, token, app, call, send } = await httpSetup(t);
  const m = await send(randomToken(), renewal);
  assert(validMessage(m) && m.state === "scheduled");
  assert.equal(await store.claim(app), undefined);
  const path = "messages/" + m.id + "/cancel";
  const cancelled = await call(path, 200, token, cancel);
  assert(validMessage(cancelled) && cancelled.state === "cancelled");
  assert.deepEqual(await call(path, 200, token, cancel), cancelled);
  const k = randomToken();
  await send(k);
  clock.now += 301000;
  await store.sweep(app);
  const result = await send(k);
  assert(validMessage(result) && result.state === "expired");
  await send(randomToken(), code, 422);
});
test("quota accounting is atomic and idempotent, scopes remain independent", async (t) => {
  const { store, fresh } = setup(t);
  const a = { ...fresh("quota"), limitPerMinute: 1, recipientLimitPerHour: 1 };
  const k = randomToken();
  const m = await store.submit(principal(a), code, k);
  assert.deepEqual(await store.submit(principal(a), code, k), m);
  await assert.rejects(store.submit(principal(a), alert, randomToken()), {
    status: 429,
    retryAfter: 60,
  });
  await assert.rejects(store.submit(principal(a), code, randomToken()), {
    status: 429,
    retryAfter: 3600,
  });
  const b = { ...a, environment: "staging" as const };
  assert.notEqual((await store.submit(principal(b), code, k)).id, m.id);
});
test("lost worker stays unknown until matching feedback arrives, duplicate evidence and late complaint", async (t) => {
  const { clock, store, app, fresh, fact } = setup(t);
  const a = fresh("crash");
  const m = await store.submit(principal(a), code, randomToken());
  const job = await store.claim(a);
  assert(job);
  clock.now = start + 61000;
  const restarted = new Store(pool, vault, () => clock.now);
  await restarted.sweep(a);
  assert.equal((await restarted.get(principal(a), m.id)).state, "unknown");
  assert.equal(await restarted.claim(a), undefined);
  const event = fact(job, "delivered");
  assert(
    !(await restarted.feedback(a, { ...event, destination: alert.to.address })),
  );
  assert(!(await restarted.feedback(app, event)));
  assert(await restarted.feedback(a, event));
  assert(await restarted.feedback(a, event));
  await restarted.feedback(a, fact(job, "delayed"));
  assert.equal((await restarted.get(principal(a), m.id)).revision, 4);
  await restarted.feedback(a, fact(job, "complaint"));
  assert.equal((await restarted.get(principal(a), m.id)).state, "complained");
  assert.equal(
    (await restarted.submit(principal(a), code, randomToken())).state,
    "suppressed",
  );
});
test("definitive throttling backs off, attempts are bounded, ambiguous handoff is never repeated", async (t) => {
  const { clock, store, fresh } = setup(t);
  const a = fresh("retry");
  const m = await store.submit(principal(a), code, randomToken());
  for (let i = 0; i < 2; i++) {
    const job = await store.claim(a);
    assert(job);
    await store.settle(a, job, {
      outcome: "not_accepted",
      reason: "throttled",
      retryAfterSeconds: 5,
    });
    assert.equal(await store.claim(a), undefined);
    clock.now += 6000;
  }
  assert.equal((await store.get(principal(a), m.id)).state, "failed");
  const next = await store.submit(principal(a), alert, randomToken());
  class Lost extends Sink {
    override async sendOnce(): Promise<never> {
      throw Error();
    }
  }
  await dispatch(store, a, new Lost());
  assert.equal((await store.get(principal(a), next.id)).state, "unknown");
  assert(!(await dispatch(store, a, new Sink())));
});
test("feedback before receipt wins, stops queued copy, changed routes cannot silently send", async (t) => {
  const { store, fresh, fact } = setup(t);
  const a = fresh("early");
  const m = await store.submit(principal(a), code, randomToken());
  const job = await store.claim(a);
  assert(job);
  const pending = await store.submit(principal(a), code, randomToken());
  const e = fact(job, "hard_bounce");
  await store.feedback(a, e);
  await store.settle(a, job, { outcome: "accepted", receiptId: e.receiptId });
  assert.equal((await store.get(principal(a), m.id)).state, "bounced");
  assert(!(await store.claim(a)));
  assert.equal((await store.get(principal(a), pending.id)).state, "suppressed");
  const freshMail = await store.submit(principal(a), alert, randomToken());
  assert(!(await store.claim({ ...a, from: { alerts: "new@example.net" } })));
  assert.equal((await store.get(principal(a), freshMail.id)).state, "failed");
});
test("cursor retention and status reconciliation", async (t) => {
  const { clock, store, fresh } = setup(t);
  const a = fresh("retention");
  await store.ready(a);
  const cursor = (await store.events(principal(a), undefined, 10)).nextCursor;
  const m = await store.submit(principal(a), alert, randomToken());
  await dispatch(store, a, new Sink());
  clock.now = start + 8 * 86400000;
  await store.sweep(a);
  await assert.rejects(store.events(principal(a), cursor, 5), { status: 410 });
  assert.equal(
    (await store.events(principal(a), undefined, 10)).items.length,
    0,
  );
  assert.equal((await store.get(principal(a), m.id)).state, "delivered");
  clock.now = start + 31 * 86400000;
  await store.sweep(a);
  assert.equal((await store.get(principal(a), m.id)).state, "delivered");
  clock.now += 86400000;
  await store.sweep(a);
  await assert.rejects(store.get(principal(a), m.id), { status: 404 });
});
test("SES adapter offline send, event binding and recipient checks", async (t) => {
  const { clock, app } = setup(t);
  const r: SesRoute = {
    type: "ses-simulator",
    account: "123456789012",
    region: "eu-central-1",
    configurationSet: "demo",
    topic: "events",
    queue: "feedback",
  };
  const destination = "success@simulator.amazonses.com";
  const attempt = opaque("att");
  const job = render(app, { ...code, to: { address: destination } }, attempt);
  let calls = 0;
  const adapter = new SesTransport(r, async (cmd) => {
    calls++;
    assert.equal(cmd.input.Destination?.ToAddresses?.[0], destination);
    assert.equal(cmd.input.EmailTags?.[0]?.Value, attempt);
    assert.equal(cmd.input.ConfigurationSetName, r.configurationSet);
    return { MessageId: "receipt" };
  });
  assert.equal(
    (await adapter.sendOnce(job, new AbortController().signal)).outcome,
    "accepted",
  );
  assert.equal(
    (
      await adapter.sendOnce(
        { ...job, to: code.to },
        new AbortController().signal,
      )
    ).outcome,
    "not_accepted",
  );
  assert.equal(calls, 1);
  const data = {
    eventType: "Delivery",
    mail: {
      messageId: "receipt",
      timestamp: iso(clock.now),
      sendingAccountId: r.account,
      destination: [destination],
      tags: {
        hm_attempt: [attempt],
        "ses:configuration-set": [r.configurationSet],
      },
    },
    delivery: { recipients: [destination] },
  };
  const input = (value: unknown) => ({
    transport: "queue" as const,
    queueRef: queueUrl(r),
    raw: Buffer.from(
      JSON.stringify({
        Type: "Notification",
        TopicArn: "arn:aws:sns:eu-central-1:123456789012:events",
        Message: JSON.stringify(value),
      }),
    ),
  });
  const proof = await adapter.verifyAndNormalize(input(data));
  assert(proof.outcome === "verified" && proof.events[0]?.kind === "delivered");
  assert.equal(proof.events[0].occurredAt, null);
  const when = iso(start + 60000);
  const timed = await adapter.verifyAndNormalize(
    input({ ...data, delivery: { ...data.delivery, timestamp: when } }),
  );
  assert(timed.outcome === "verified");
  assert.equal(timed.events[0]?.occurredAt, when);
  assert.equal(
    (await adapter.verifyAndNormalize({ ...input(data), queueRef: "other" }))
      .outcome,
    "invalid",
  );
  assert.equal(
    (
      await adapter.verifyAndNormalize(
        input({
          ...data,
          delivery: { recipients: [destination, destination] },
        }),
      )
    ).outcome,
    "quarantine",
  );
  assert.equal(
    (
      await adapter.verifyAndNormalize(
        input({
          ...data,
          mail: { ...data.mail, sendingAccountId: "000000000000" },
        }),
      )
    ).outcome,
    "invalid",
  );
});
test("cancel and claim serialize, only the winner can change the outcome", async (t) => {
  const { store, fresh } = setup(t);
  const a = fresh("race");
  for (let i = 0; i < 10; i++) {
    const m = await store.submit(principal(a), code, randomToken());
    const tryCancel = () =>
      store.cancel(principal(a), m.id).then(
        () => true,
        (err: unknown) => {
          assert(err instanceof Error && err.message === "too_late");
          return false;
        },
      );
    const [job, cancelled] =
      i % 2
        ? await Promise.all([store.claim(a), tryCancel()])
        : await Promise.all([tryCancel(), store.claim(a)]).then(
            ([c, j]) => [j, c] as const,
          );
    assert.equal(!!job, !cancelled);
    assert.equal(
      (await store.get(principal(a), m.id)).state,
      cancelled ? "cancelled" : "dispatching",
    );
  }
});
test("master key drift blocks admission instead of bypassing deduplication", async (t) => {
  const { clock, store, fresh } = setup(t);
  const a = fresh("drift");
  const key = randomToken();
  const m = await store.submit(principal(a), code, key);
  const wrongKey = new Store(
    pool,
    new Vault(Buffer.from(randomToken(), "base64url")),
    () => clock.now,
  );
  await assert.rejects(
    wrongKey.submit(principal(a), code, key),
    /Master key mismatch/,
  );
  assert.deepEqual(await store.submit(principal(a), code, key), m);
});
test("planned reminder renders the bound origin in both alternatives only after its due time", async (t) => {
  const { clock, store, fresh } = setup(t);
  const a = fresh("timing");
  const m = await store.submit(principal(a), renewal, randomToken());
  assert.equal(await store.claim(a), undefined);
  clock.now = Date.parse(renewal.sendAt!);
  const job = await store.claim(a);
  assert(job);
  assert(
    job.html.includes("https://app.example.org/billing") &&
      job.text.includes("https://app.example.org/billing"),
  );
  assert.equal(job.replyTo?.address, a.support);
  assert.equal((await store.get(principal(a), m.id)).state, "dispatching");
});
test("simulator gate and suppressed recipient apply independently per service", async (t) => {
  const { store, fresh, fact } = setup(t);
  const a = fresh("identity");
  const b = fresh("billing");
  const simulator: App = {
    ...a,
    environment: "staging",
    route: {
      type: "ses-simulator",
      account: "123456789012",
      region: "eu-central-1",
      configurationSet: "demo",
      topic: "demo",
      queue: "demo",
    },
  };
  await assert.rejects(
    store.submit(principal(simulator), code, randomToken()),
    {
      status: 403,
    },
  );
  const k = randomToken();
  const first = await store.submit(principal(a), code, k);
  const job = await store.claim(a);
  assert(job);
  await store.feedback(a, fact(job, "complaint"));
  assert.equal(
    (await store.submit(principal(a), code, randomToken())).state,
    "suppressed",
  );
  const second = await store.submit(principal(b), code, k);
  assert.equal(second.state, "queued");
  assert.notEqual(first.id, second.id);
  await assert.rejects(store.get(principal(b), first.id), { status: 404 });
});

test("M2-01 | scoped pause, stale revision, committed dispatch, replay and separate authority", async (t) => {
  const { clock, store, token, fresh, fact } = setup(t);
  const admin = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  const a = fresh("pause");
  const who = principal(a);
  const act = (op: string, ...args: string[]) =>
    control(admin, [a], [op, scope(a), ...args]);
  try {
    const k = randomToken();
    const m = await store.submit(who, code, k);
    const sending = await store.claim(a);
    assert(sending);
    const hold = await store.submit(who, alert, randomToken());
    await assert.rejects(
      control(pool, [a], ["pause", scope(a), "0", "INC-29"]),
    );
    await assert.rejects(admin.query("select id from hm_message"), {
      code: "42501",
    });
    await assert.rejects(pool.query("delete from hm_control"), {
      code: "42501",
    });
    await assert.rejects(admin.query("update hm_control set action='resume'"), {
      code: "42501",
    });
    const result = await Promise.allSettled([
      act("pause", "0", "INC-29"),
      act("pause", "0", "INC-30"),
    ]);
    assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
    const state = await act("status");
    assert(state.paused);
    assert.equal(state.revision, "1");
    assert.equal(state.recent[0]?.actor, "hm_operator");
    assert(!JSON.stringify(state).includes(digest(token)));
    assert.equal(await store.claim(a), undefined);
    const restart = new Store(pool, vault, () => clock.now);
    assert.equal(await restart.claim(a), undefined);
    await assert.rejects(restart.submit(who, code, randomToken()), {
      status: 503,
      retryAfter: 30,
    });
    assert.equal((await store.submit(who, code, k)).id, m.id);
    await store.feedback(a, fact(sending, "delivered"));
    assert.equal((await store.get(who, m.id)).state, "delivered");
    assert.equal((await store.cancel(who, hold.id)).state, "cancelled");
    await assert.rejects(act("resume", "0", "INC-31"));
    assert.equal((await act("resume", "1", "INC-31")).paused, false);
    assert.equal(
      (await restart.submit(who, alert, randomToken())).state,
      "queued",
    );
  } finally {
    await admin.end();
  }
});

test("M2-01 | online revocation across HTTP, rotation, pause and isolation", async (t) => {
  const { token, rotated, reader, other, apps, app, call, send } =
    await httpSetup(t);
  const admin = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  const act = (op: string, ...args: string[]) =>
    control(admin, apps, [op, scope(app), ...args]);
  try {
    const k = randomToken();
    const submitted = await send(k);
    assert(validMessage(submitted));
    const id = credentialId(digest(token));
    await assert.rejects(
      act("revoke", "0", "INC-48", credentialId(digest(other))),
    );
    await act("revoke", "0", "INC-48", id);
    await call("capabilities", 401);
    await call("templates", 401);
    await call("messages/" + submitted.id, 401);
    await call("messages/" + submitted.id + "/cancel", 401, token, cancel);
    await call("events", 401);
    await send(k, code, 401);
    assert.deepEqual(await send(k, code, 202, rotated), submitted);
    await act("pause", "1", "INC-48");
    await call("templates", 200, rotated);
    await send(randomToken(), code, 503, rotated);
    assert.deepEqual(await send(k, code, 202, rotated), submitted);
    await send(randomToken(), code, 202, other);
    await call("events", 200, reader);
    await act("resume", "2", "INC-49");
    await call("capabilities", 401);
    await send(randomToken(), code, 202, rotated);
  } finally {
    await admin.end();
  }
});

test("M2-02 | service and recipient windows reopen exactly at the boundary", async (t) => {
  const { clock, store, fresh } = setup(t);
  const subject = principal({
    ...fresh("windows"),
    limitPerMinute: 1,
    recipientLimitPerHour: 1,
  });

  const key = randomToken();
  const first = await store.submit(subject, code, key);
  clock.now += 59001;
  await assert.rejects(store.submit(subject, alert, randomToken()), {
    status: 429,
    retryAfter: 1,
  });
  assert.deepEqual(await store.submit(subject, code, key), first);
  await assert.rejects(store.submit(subject, code, randomToken()), {
    status: 429,
    retryAfter: 3541,
  });
  clock.now = start + 60000;
  await store.submit(subject, alert, randomToken());
  clock.now = start + 3600000;
  const freshCode = { ...code, expiresAt: iso(clock.now + 120000) };
  const batch = await Promise.allSettled(
    Array.from({ length: 6 }, () =>
      store.submit(subject, freshCode, randomToken()),
    ),
  );
  assert.equal(batch.filter((x) => x.status === "fulfilled").length, 1);
  for (const entry of batch)
    if (entry.status === "rejected") assert.equal(entry.reason.status, 429);
});

test("M2-01 | separate CLI process applies policy without runtime secrets", async (t) => {
  const { store, token, fresh } = setup(t);
  const a = fresh("cli");
  await store.ready(a);
  const path = process.env.HC_REGISTRY!;
  writeFileSync(path, JSON.stringify([a]), { mode: 0o600, flag: "wx" });
  function cli(action: string, ...args: string[]) {
    const output = execFileSync(
      process.execPath,
      ["dist/src/operator.js", action, scope(a), ...args],
      {
        env: { HC_CONTROL_DB: process.env.HC_CONTROL_DB, HC_REGISTRY: path },
        encoding: "utf8",
      },
    );
    assert(!output.includes(token) && !output.includes(digest(token)));
    return z
      .object({
        paused: z.boolean(),
        revision: z.string(),
        keys: z.array(z.object({ id: z.string(), revoked: z.boolean() })),
      })
      .parse(JSON.parse(output));
  }
  chmodSync(path, 0o644);
  assert.throws(() => cli("status"));
  chmodSync(path, 0o600);
  const first = cli("status");
  assert.equal(first.revision, "0");
  const key = first.keys[0]!;
  assert.equal(key.id, credentialId(a.credentials[0]!.sha256));
  assert(cli("pause", "0", "INC-93").paused);
  await assert.rejects(store.submit(principal(a), code, randomToken()), {
    status: 503,
  });
  assert(cli("revoke", "1", "INC-93", key.id).keys[0]?.revoked);
  assert(!cli("resume", "2", "OPS-94").paused);
  await assert.rejects(store.describe(principal(a)), { status: 401 });
});
