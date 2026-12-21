import { test, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { type Server } from "node:http";
import { Pool } from "pg";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { Observability, service } from "../src/observability/metrics.js";
import { diagnostics, snapshot } from "../src/observability/diagnostics.js";
import { Signals } from "../src/observability/signals.js";
import { randomToken, digest, registry } from "../src/access/registry.js";
import { iso } from "../src/messages/model.js";
import { submission, validMessage } from "../src/api/openapi.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";

const pool = new Pool({ connectionString: process.env.HM_DB! });
const vault = new Vault(Buffer.from(process.env.HM_MASTER!, "base64url"));
const token = randomToken();
const app = registry([
  {
    organization: "synthetic",
    project: "test",
    app: "telemetry",
    environment: "development",
    enabled: true,
    route: { type: "sink" },
    from: { accounts: "example@example.org", billing: "billing@example.org" },
    accountOrigin: "https://app.example.org",
    limitPerMinute: 50,
    recipientLimitPerHour: 50,
    credentials: [
      {
        sha256: digest(token),
        scopes: ["messages.write"],
        expiresAt: iso(Date.now() + 3600000),
      },
    ],
  },
])[0]!;
const secret = "PrivateChallengeRef";
const sample = () =>
  submission({
    sender: "accounts",
    to: { address: "sensitive@example.net" },
    reference: secret,
    template: {
      key: "sign-in-code",
      version: 1,
      locale: "tr-TR",
      variables: { code: "897423", validMinutes: 5 },
    },
    expiresAt: iso(Date.now() + 120000),
  });
async function listen(s: Server) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const a = s.address();
  assert(a && typeof a !== "string");
  return "http://127.0.0.1:" + a.port;
}
after(async () => {
  await pool.end();
});

test("M2b | T22–T24 | only committed transitions, bounded routes, redacted cross-process trace context", async () => {
  const logs = new InMemoryLogRecordExporter();
  const spans = new InMemorySpanExporter();
  const signals = new Signals("all", spans, logs);
  const obs = new Observability("all", signals, false);
  const api = server([app], new Store(pool, vault, Date.now, obs), obs);
  const worker = new Store(pool, vault, Date.now, obs);
  const base = await listen(api);
  try {
    const key = randomToken();
    const supplied = "a".repeat(32);
    const post = (data: unknown) =>
      fetch(base + "/v1/messages", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "content-type": "application/json",
          "idempotency-key": key,
          traceparent: "00-" + supplied + "-bbbbbbbbbbbbbbbb-01",
        },
        body: JSON.stringify(data),
      });
    const body = sample();
    const first = await post(body);
    const m: unknown = await first.json();
    assert(validMessage(m));
    assert.equal((await post(body)).status, 202);
    assert.equal((await post({ ...body, reference: "different" })).status, 409);
    for (let i = 0; i < 4; i++)
      await fetch(base + "/ignored/" + randomToken() + "?after=" + secret);
    assert(await dispatch(worker, app, new Sink(), obs));
    assert(!(await dispatch(worker, app, new Sink(), obs)));
    await signals.flush();
    const metrics = await obs.registry.metrics();
    const found = metrics
      .split("\n")
      .filter((s) => s.startsWith("hodemail_transitions_total{"));
    assert.equal(found.length, 4);
    assert(found.every((r) => r.endsWith(" 1")));
    assert.match(metrics, /hodemail_replays_total\{[^\n]+ 1\n/);
    assert.match(
      metrics,
      /hodemail_http_requests_total\{[^\n]+other[^\n]+ 4\n/,
    );
    const all = spans.getFinishedSpans();
    const root = all.find(
      (s) =>
        s.attributes["hm.request_id"] === first.headers.get("x-request-id"),
    );
    assert(root);
    assert.notEqual(root.spanContext().traceId, supplied);
    for (const name of [
      "message.queued",
      "provider.send",
      "message.delivered",
    ]) {
      const child = all.find((s) => s.name === name);
      assert.equal(child?.spanContext().traceId, root.spanContext().traceId);
      assert.equal(child?.parentSpanContext?.spanId, root.spanContext().spanId);
    }
    assert(
      logs
        .getFinishedLogRecords()
        .some(
          (r) =>
            r.body === "message.transition" &&
            r.spanContext?.traceId === root.spanContext().traceId,
        ),
    );
    const output =
      metrics +
      JSON.stringify(all.map((s) => s.attributes)) +
      JSON.stringify(
        logs.getFinishedLogRecords().map((r) => [r.body, r.attributes]),
      );
    for (const text of [
      secret,
      body.to.address,
      key,
      token,
      m.id,
      '"897423"',
      "/ignored/",
      "after=",
      supplied,
    ])
      assert(!output.includes(text));
  } finally {
    api.close();
    await obs.close();
  }
});

test("M2b | T25 | liveness, readiness, scrape authentication and shutdown are separate", async () => {
  const obs = new Observability("worker", undefined, false);
  const key = randomToken();
  const health = diagnostics(obs, key);
  const base = await listen(health);
  const status = async (path: string, credential?: string) =>
    (
      await fetch(base + path, {
        headers: credential ? { Authorization: "Bearer " + credential } : {},
      })
    ).status;
  try {
    assert.equal(await status("/livez"), 200);
    assert.equal(await status("/readyz"), 503);
    assert.equal(await status("/metrics"), 401);
    assert.equal(await status("/metrics", token), 401);
    assert.equal(await status("/metrics?debug=1", key), 404);
    assert.equal(await status("/metrics", key), 200);
    obs.database(true, 0);
    assert.equal(await status("/readyz"), 503);
    obs.expect(app, "sweep");
    obs.startedServing();
    obs.database(true, 0);
    assert.equal(await status("/readyz"), 503);
    obs.cycle(app, "sweep", true);
    assert.equal(await status("/readyz"), 200);
    assert(!obs.ready(Date.now() + 50000));
    obs.database(false, 1);
    assert.equal(await status("/readyz"), 503);
    obs.database(true, 0);
    obs.drain();
    assert.equal(await status("/readyz"), 503);
    assert.equal(await status("/livez"), 200);
  } finally {
    health.close();
  }
});

test("M2b | T25, T28 | scoped schedule, expired work and unresolved age survive a process restart", async () => {
  const a = { ...app, app: "clock-check" };
  const who = { app: a, key: a.credentials[0]! };
  const obs = new Observability("worker", undefined, false);
  const store = new Store(pool, vault, () => Date.now() - 20000, obs);
  await store.submit(who, sample(), randomToken());
  await store.submit(
    who,
    { ...sample(), expiresAt: iso(Date.now() - 1000) },
    randomToken(),
  );
  await store.submit(
    who,
    submission({
      sender: "billing",
      to: { address: "user@example.org" },
      sendAt: iso(Date.now() + 60000),
      expiresAt: iso(Date.now() + 90000),
      template: {
        key: "renewal-reminder",
        version: 2,
        locale: "en-US",
        variables: {
          plan: "Demo",
          renewalDate: "2028-01-01",
          accountPage: "billing",
        },
      },
    }),
    randomToken(),
  );
  const before = await snapshot(pool, a);
  assert.equal(before.ready, 1);
  assert(before.auth >= 19);
  const target = new Store(pool, vault, Date.now, obs);
  const claim = await target.claim(a);
  assert(claim);
  await target.settle(a, claim, { outcome: "unknown", reason: "interrupted" });
  const next = await snapshot(pool, a);
  assert.equal(next.ready, 0);
  assert.equal(next.held, 1);
  assert.equal((await snapshot(pool, app)).held, 0);
  obs.snapshot(a, next);
  assert((await obs.registry.metrics()).includes(service(a)));
});

test("M2b | T26 | an exporter failure never rolls back email work", async () => {
  const logs = new InMemoryLogRecordExporter();
  const spans = new InMemorySpanExporter();
  spans.export = (_, done) => done({ code: 1 });
  logs.export = (_, done) => done({ code: 1 });
  const signals = new Signals("all", spans, logs);
  const obs = new Observability("all", signals, false);
  const a = { ...app, app: "outage" };
  const store = new Store(pool, vault, Date.now, obs);
  const who = { app: a, key: a.credentials[0]! };
  const key = randomToken();
  const body = sample();
  const m = await store.submit(who, body, key);
  assert(await dispatch(store, a, new Sink(), obs));
  await obs.close();
  assert.equal((await store.submit(who, body, key)).id, m.id);
});

test("M2b | missing or future feedback time stays outside the delay histogram", async () => {
  const a = { ...app, app: "time-check" };
  const now = Date.now();
  const obs = new Observability("worker", undefined, false);
  const store = new Store(pool, vault, () => now, obs);
  const caller = { app: a, key: a.credentials[0]! };
  for (const occurredAt of [null, iso(now + 20000), iso(now - 5000)]) {
    await store.submit(caller, sample(), randomToken());
    const job = await store.claim(a);
    assert(job);
    const e = {
      attemptId: job.attemptId,
      receiptId: randomToken(),
      destination: job.to.address,
      kind: "delivered",
      eventKey: randomToken(),
      occurredAt,
    } as const;
    assert(await store.feedback(a, e));
    assert(await store.feedback(a, e));
  }
  const metrics = await obs.registry.metrics();
  assert.match(metrics, /hodemail_feedback_time_unavailable_total\{[^\n]+ 2\n/);
  assert.match(metrics, /hodemail_feedback_lag_seconds_count\{[^\n]+ 1\n/);
});

test("M2b | post-commit observer faults cannot turn a durable admission into an error", async () => {
  const obs = new Observability("api", undefined, false);
  const a = { ...app, app: "recorder-error" };
  const caller = { app: a, key: a.credentials[0]! };
  const store = new Store(pool, vault, Date.now, obs);
  obs.transition = () => {
    throw Error("synthetic observer failure");
  };
  const key = randomToken();
  const b = sample();
  const m = await store.submit(caller, b, key);
  assert.equal((await store.submit(caller, b, key)).id, m.id);
});
