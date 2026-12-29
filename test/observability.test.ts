import { test, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { Pool } from "pg";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { Observability, service } from "../src/observability/metrics.js";
import { get as secureGet } from "node:https";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { certificates } from "./tls-fixture.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import {
  diagnostics,
  clockHealthy,
  snapshot,
  startDiagnostics,
} from "../src/observability/diagnostics.js";
import { Signals } from "../src/observability/signals.js";
import { randomToken, digest, registry } from "../src/access/registry.js";
import { iso } from "../src/messages/model.js";
import { submission, validMessage } from "../src/api/openapi.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "./retired/http.js";

const pool = new Pool({ connectionString: process.env.HC_DB! });
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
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
  await worker.ready(app);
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
      .filter((s) => s.startsWith("hodeconnect_transitions_total{"));
    assert.equal(found.length, 4);
    assert(found.every((r) => r.endsWith(" 1")));
    assert.match(metrics, /hodeconnect_replays_total\{[^\n]+ 1\n/);
    assert.match(
      metrics,
      /hodeconnect_http_requests_total\{[^\n]+other[^\n]+ 4\n/,
    );
    const all = spans.getFinishedSpans();
    const root = all.find(
      (s) =>
        s.attributes["hc.request_id"] === first.headers.get("x-request-id"),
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
  await store.ready(a);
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
  await store.ready(a);
  try {
    const m = await store.submit(who, body, key);
    assert(await dispatch(store, a, new Sink(), obs));
    await assert.rejects(signals.flush());
    assert(signals.failures.traces > 0 && signals.failures.logs > 0);
    const scrapes = await Promise.all([
      obs.registry.metrics(),
      obs.registry.metrics(),
    ]);
    for (const data of scrapes)
      for (const [name, count] of Object.entries(signals.failures))
        assert.match(
          data,
          new RegExp(
            'hodeconnect_export_failures_total\\{[^\\n]*signal="' +
              name +
              '"[^\\n]* ' +
              count +
              "\\n",
          ),
        );
    assert.equal((await store.submit(who, body, key)).id, m.id);
  } finally {
    await obs.close();
  }
});

test("M2b | missing or future feedback time stays outside the delay histogram", async () => {
  const a = { ...app, app: "time-check" };
  const now = Date.now();
  const obs = new Observability("worker", undefined, false);
  const store = new Store(pool, vault, () => now, obs);
  const caller = { app: a, key: a.credentials[0]! };
  await store.ready(a);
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
  assert.match(
    metrics,
    /hodeconnect_feedback_time_unavailable_total\{[^\n]+ 2\n/,
  );
  assert.match(metrics, /hodeconnect_feedback_lag_seconds_count\{[^\n]+ 1\n/);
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

test("M2b-10 | T06, T10, T11, T13 | scoped holds, estimates, classes and conflicting feedback survive restart", async () => {
  const capacity = structuredClone(syntheticCapacity);
  capacity.tariff.kibMicros = 0;
  capacity.application.monthlyMicros = 250;
  const a = { ...app, organization: "metered", capacity };
  const caller = { app: a, key: a.credentials[0]! };
  const store = new Store(pool, vault);
  assert.equal((await snapshot(pool, a)).ledger, null);
  await store.ready(a);
  const send = () => store.submit(caller, sample(), randomToken());
  await send();
  const queued = await snapshot(pool, a);
  assert.equal(queued.classes.accounts.ready, 1);
  assert.equal(queued.classes.alerts.ready, 0);
  const first = await store.claim(a);
  assert(first);
  await store.settle(a, first, { outcome: "not_accepted", reason: "policy" });
  await send();
  const second = await store.claim(a);
  assert(second);
  await store.settle(a, second, { outcome: "unknown", reason: "timeout" });
  await send();
  const third = await store.claim(a);
  assert(third);
  const proof = {
    attemptId: third.attemptId,
    receiptId: randomToken(),
    occurredAt: null,
    destination: third.to.address,
    kind: "delivered",
    eventKey: randomToken(),
  } as const;
  await store.feedback(a, proof);
  await store.feedback(a, proof);
  await store.feedback(a, {
    ...proof,
    eventKey: randomToken(),
    kind: "hard_bounce",
  });
  const results = await Promise.all([snapshot(pool, a), snapshot(pool, a)]);
  const s = results[0];
  assert.deepEqual(s.ledger, results[1].ledger);
  assert.equal(s.daily, 3);
  assert.equal(s.suppressed, true);
  assert.equal(s.reviews, true);
  assert.deepEqual(s.ledger, {
    debit: { attempts: 1, micros: 100 },
    release: { attempts: 1, micros: 100 },
    held: { attempts: 1, micros: 100 },
  });
  for (const bucket of [
    "application",
    "provider",
    "organization",
    "project",
    "sender",
  ] as const) {
    const changed = structuredClone(a);
    changed.capacity[bucket].monthlyMicros++;
    assert.equal((await snapshot(pool, changed)).ledger, null);
  }
  const swapped = {
    ...a,
    from: { accounts: a.from.billing!, billing: a.from.accounts! },
  };
  assert.equal((await snapshot(pool, swapped)).ledger, null);
  const fewer = { ...a, from: { accounts: a.from.accounts! } };
  assert.equal((await snapshot(pool, fewer)).ledger, null);
  await store.ready(fewer);
  assert.equal((await snapshot(pool, a)).ledger, null);
  assert.deepEqual((await snapshot(pool, fewer)).ledger, s.ledger);
  await store.ready(a);
  assert.deepEqual((await snapshot(pool, a)).ledger, s.ledger);
  const empty = await snapshot(pool, { ...a, app: "another" });
  assert.equal(empty.ledger, null);
  assert.equal(empty.daily, 0);
  assert.equal(empty.suppressed, false);
  assert.equal(empty.reviews, false);
  const obs = new Observability("worker", undefined, false);
  obs.snapshot(a, s);
  let data = await obs.registry.metrics();
  assert.match(
    data,
    /hodeconnect_application_utilization_ratio\{[^\n]*month[^\n]* 0\.8\n/,
  );
  assert.equal(s.opening, 0);
  obs.snapshot(a, { ...s, opening: 25 });
  assert.match(
    await obs.registry.metrics(),
    /hodeconnect_application_utilization_ratio\{[^\n]*month[^\n]* 0\.9\n/,
  );
  assert(!data.includes(third.attemptId) && !data.includes(proof.receiptId));
  obs.snapshot(a);
  assert.match(
    await obs.registry.metrics(),
    /hodeconnect_snapshot_timestamp_seconds\{[^\n]* 0\n/,
  );
  obs.snapshot(a, { ...s, ledger: null, paused: true });
  data = await obs.registry.metrics();
  assert.match(data, /hodeconnect_ledger_complete\{[^\n]* 0\n/);
  assert.doesNotMatch(data, /hodeconnect_ledger_usd_micros\{/);
  assert.doesNotMatch(data, /hodeconnect_application_utilization_ratio\{/);
  assert.match(data, /hodeconnect_instrumentation_errors_total\{[^\n]* 0\n/);
  assert.match(data, /hodeconnect_dispatch_configured\{[^\n]* 0\n/);
  await obs.close();
});

test("M2b-09 | T28 | repeated synthetic paths and request IDs do not grow the series budget", async (t) => {
  const obs = new Observability("all", undefined, false);
  const fixture = { ...app, app: "cardinality" };
  await new Store(pool, vault).ready(fixture);
  const s = await snapshot(pool, fixture);
  assert(s.ledger);
  for (let i = 0; i < 16; i++) {
    const a = { ...app, app: "meter-" + i };
    obs.register(a);
    obs.snapshot(a, s);
    for (const [method, path] of [
      ["GET", "/v2/capabilities"],
      ["GET", "/v2/templates"],
      ["POST", "/v2/template-library"],
      ["GET", "/v2/events"],
      ["GET", "/v2/messages/id"],
      ["POST", "/v2/messages"],
      ["POST", "/v2/messages/id/cancel"],
    ] as const)
      for (const status of [200, 429, 503])
        obs.request(method, path, randomToken()).finish(status, a);
    obs.expect(a, "dispatch");
    obs.cycle(a, "dispatch", true);
    for (const profile of ["accounts", "alerts", "billing"]) {
      obs.transition(
        a,
        {
          kind: "dispatch",
          state: "dispatching",
          profile,
          due: 0,
          parent: null,
        },
        100,
      );
    }
  }
  const count = async () =>
    (await obs.registry.metrics())
      .split("\n")
      .filter((line) => line.startsWith("hodeconnect_")).length;
  obs.request("GET", "/unrecognized", randomToken()).finish(404);
  const initial = await count();
  for (let i = 0; i < 1000; i++)
    obs.request("GET", "/" + randomToken(), randomToken()).finish(404);
  assert.equal(await count(), initial);
  const metrics = await obs.registry.metrics();
  assert.match(
    metrics,
    /hodeconnect_http_requests_total[^\n]*operation="templates"[^\n]* 1\n/,
  );
  assert.doesNotMatch(
    metrics,
    /hodeconnect_http_request_duration_seconds_bucket[^\n]*operation="templates"/,
  );
  assert.match(
    metrics,
    /hodeconnect_http_request_duration_seconds_count[^\n]*operation="capabilities"[^\n]* 2\n/,
  );
  assert.match(
    metrics,
    /hodeconnect_template_library_duration_seconds_count[^\n]* 16\n/,
  );
  assert.match(
    metrics,
    /hodeconnect_http_requests_total[^\n]*operation="library"/,
  );
  assert(!metrics.includes("custom.test"));
  assert(initial > 0 && initial <= 6000);
  t.diagnostic(
    "16 scopes, 1000 paths: " +
      initial +
      " series, " +
      Buffer.byteLength(await obs.registry.metrics()) +
      " bytes",
  );
  await obs.close();
});

test("M2b-06 | T09, T23 | short-lived mTLS credentials and separate bearer are both required", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-metrics-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const read = (name: string) => readFileSync(join(dir, name + ".pem"));
  const obs = new Observability("intake", undefined, false);
  const key = randomToken();
  const listener = diagnostics(obs, key, dir);
  t.after(async () => {
    listener.close();
    await obs.close();
  });
  const url = (await listen(listener)).replace("http:", "https:");
  const get = (cert: boolean, bearer: string, path = "/metrics") =>
    new Promise<number | undefined>((resolve, reject) => {
      secureGet(
        url + path,
        {
          agent: false,
          ca: read("ca"),
          headers: { authorization: "Bearer " + bearer },
          ...(cert ? { cert: read("client"), key: read("client-key") } : {}),
        },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      ).on("error", reject);
    });
  await assert.rejects(get(false, key));
  for (const path of ["/livez", "/readyz"])
    await assert.rejects(get(false, key, path));
  assert.equal(await get(true, token, "/livez"), 200);
  assert.equal(await get(true, token, "/readyz"), 503);
  assert.equal(await get(true, token), 401);
  assert.equal(await get(true, key), 200);
});

test("M2b-06 | T09, T28 | private telemetry cannot fall back to the demo network, expose mixed environments or reuse a product token", async (t) => {
  const env = process.env;
  t.after(() => {
    process.env = env;
  });
  process.env = { HC_OBSERVABILITY: "demo-network", HC_PRIVATE: "yes" };
  const start = (apps = [app]) => startDiagnostics("worker", apps, "", pool);
  await assert.rejects(start(), /private telemetry/);
  process.env = {
    HC_OBSERVABILITY: "local",
    HC_PRIVATE: "yes",
    HC_METRICS_TLS_DIR: "test",
    HC_OTLP: "on",
  };
  await assert.rejects(start(), /private telemetry/);
  process.env = { HC_OTLP: "on" };
  await assert.rejects(start(), /requires monitoring/);
  process.env = { HC_OBSERVABILITY: "local" };
  await assert.rejects(
    start([app, { ...app, environment: "staging" }]),
    /Separate telemetry/,
  );
  await assert.rejects(start(Array(17).fill(app)), /Separate telemetry/);
  const dir = mkdtempSync(join(tmpdir(), "hc-metrics-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.HC_METRICS_TOKEN_FILE = join(dir, "scrape");
  writeFileSync(process.env.HC_METRICS_TOKEN_FILE, token, { mode: 0o600 });
  await assert.rejects(start(), /Separate product/);
  chmodSync(process.env.HC_METRICS_TOKEN_FILE, 0o644);
  await assert.rejects(start(), /restricted secret file/);
  process.env.HC_OBSERVABILITY = "demo-network";
  await assert.rejects(start(), /restricted secret file/);
  chmodSync(process.env.HC_METRICS_TOKEN_FILE, 0o600);
  writeFileSync(process.env.HC_METRICS_TOKEN_FILE, randomToken());
  await assert.rejects(
    start([{ ...app, environment: "staging" }]),
    /Demo network is synthetic only/,
  );
  process.env = {
    HC_PRIVATE: "yes",
    HC_OBSERVABILITY: "local",
    HC_METRICS_TLS_DIR: dir,
    HC_API_TLS_DIR: dir,
  };
  await assert.rejects(start(), /Separate TLS/);
});

test("M2b-07 | initial observation includes both status families, inventory and monotonic readiness", async () => {
  const obs = new Observability("api", undefined, false);
  try {
    obs.register(app);
    const data = await obs.registry.metrics();
    for (const status of ["202", "503"])
      assert.match(
        data,
        new RegExp(
          'hodeconnect_http_requests_total\\{[^\\n]*operation="submit"[^\\n]*status="' +
            status +
            '"[^\\n]* 0\\n',
        ),
      );
    assert.match(
      data,
      /hodeconnect_provider_attempts_total\{[^\n]*outcome="unknown"[^\n]* 0\n/,
    );
    assert.match(data, /hodeconnect_scope_expected\{[^\n]* 1\n/);
    assert.match(
      data,
      /hodeconnect_transitions_total\{[^\n]*state="delivered"[^\n]* 0\n/,
    );
    obs.startedServing();
    const primary = new Date();
    obs.database(clockHealthy(primary, +primary + 2000), 0);
    assert(obs.ready());
    assert(!obs.ready(+primary - 1));
    obs.database(clockHealthy(primary, +primary + 2001), 0);
    assert(!obs.ready());
    obs.database(clockHealthy(primary, +primary), 0);
    assert(obs.ready());
  } finally {
    await obs.close();
  }
});

test("M2b-03 | T25 | local diagnostics start, report readiness and shut down", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-monitor-"));
  const env = process.env;
  t.after(() => {
    process.env = env;
    rmSync(dir, { recursive: true, force: true });
  });
  const probe = createServer();
  const url = await listen(probe);
  probe.close();
  await once(probe, "close");
  const file = join(dir, "token"),
    key = randomToken();
  writeFileSync(file, key, { mode: 0o600 });
  process.env = {
    HC_OBSERVABILITY: "local",
    HC_METRICS_PORT: new URL(url).port,
    HC_METRICS_TOKEN_FILE: file,
  };
  const started = await startDiagnostics("api", [app], env.HC_DB!, pool);
  assert(started);
  try {
    started.obs.startedServing();
    for (let i = 0; i < 60 && !started.obs.ready(); i++)
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal((await fetch(url + "/readyz")).status, 200);
    const metrics = await fetch(url + "/metrics", {
      headers: { authorization: "Bearer " + key },
    });
    assert.equal(metrics.status, 200);
    assert((await metrics.text()).includes(service(app)));
  } finally {
    await started.stop();
  }
  assert(!started.obs.ready());
});

test("M2b-07 | HTTP metrics separate authenticated scopes, quota, throttle and planned pause", async () => {
  const obs = new Observability("api", undefined, false);
  obs.register(app);
  obs.request("POST", "/v2/messages", randomToken()).finish(503, app, "paused");
  obs.request("POST", "/v2/messages", randomToken()).finish(429, app, "quota");
  obs
    .request("POST", "/v2/messages", randomToken())
    .finish(429, undefined, "throttled");
  const data = await obs.registry.metrics();
  for (const [reason, family, id] of [
    ["paused", "5xx", service(app)],
    ["quota", "4xx", service(app)],
    ["throttled", "4xx", "unknown"],
  ]) {
    const row = data
      .split("\n")
      .find(
        (line) =>
          line.startsWith("hodeconnect_http_requests_total{") &&
          line.includes('reason="' + reason + '"') &&
          line.endsWith(" 1"),
      );
    assert(
      row?.includes('status_family="' + family + '"') &&
        row.includes('service_id="' + id + '"'),
    );
  }
  await obs.close();
});
test("M4e-10 | bounded v2 transport operations redact dynamic catalog ids and queries", async () => {
  const obs = new Observability("all", undefined, false);
  obs.register(app);
  for (const [method, url, label] of [
    ["GET", "/v2/templates/private-example/13?q=private-example", "templates"],
    ["POST", "/v2/messages/validate", "validate"],
    ["POST", "/v2/assets", "asset"],
    ["POST", "/v2/submissions/cancel", "cancel"],
    ["POST", "/v2/submissions/lookup", "status"],
    ["POST", "/v2/messages", "submit"],
    ["GET", "/v2/events?after=private-example", "events"],
  ] as const) {
    obs.request(method, url, randomToken()).finish(200, app);
    const data = await obs.registry.metrics();
    assert.ok(data.includes('operation="' + label + '"'));
    assert.ok(!data.includes("private-example"));
  }
  await obs.close();
});

test("M4e-15 | the first upload and validation failure increment existing series", async (t) => {
  const obs = new Observability("api", undefined, false);
  t.after(() => obs.close());
  for (const [op, path] of [
    ["asset", "/v2/assets"],
    ["validate", "/v2/messages/validate"],
  ] as const) {
    const samples = async () =>
      (await obs.registry.metrics())
        .split("\n")
        .filter(
          (l) =>
            l.startsWith("hodeconnect_http_requests_total{") &&
            l.includes('operation="' + op + '"') &&
            l.includes('status="503"') &&
            l.includes('reason="normal"'),
        );
    const baseline = await samples();
    assert.equal(baseline.length, 1);
    assert.ok(baseline[0]?.endsWith(" 0"));
    obs.request("POST", path, randomToken()).finish(503);
    assert.deepEqual(await samples(), [baseline[0]!.slice(0, -1) + "1"]);
  }
});

test("M6-03 | first batch rejections are measurable and retain the refusal reason", async (t) => {
  const obs = new Observability("api", undefined, false);
  t.after(() => obs.close());
  const normal = obs.request("POST", "/v2/submissions/batch", "batch");
  for (const status of [403, 409, 413, 422]) {
    const count = async () =>
      (await obs.registry.metrics())
        .split("\n")
        .find(
          (line) =>
            line.startsWith("hodeconnect_batch_items_total{") &&
            line.includes('status="' + status + '"') &&
            line.includes('reason="normal"'),
        )
        ?.split(" ")
        .at(-1);
    assert.equal(await count(), "0");
    normal.item(status);
    assert.equal(await count(), "1");
  }
  normal.item(202);
  normal.finish(200);
  obs.request("GET", "/v2/extensions", "extensions").finish(200);
  const samples = (await obs.registry.metrics()).split("\n");
  for (const op of ["batch", "extensions"])
    assert.ok(
      samples.some(
        (line) =>
          line.startsWith("hodeconnect_http_requests_total{") &&
          line.includes('operation="' + op + '"') &&
          line.includes('status="200"') &&
          line.endsWith(" 1"),
      ),
    );
  assert.ok(
    samples.some(
      (line) =>
        line.startsWith("hodeconnect_batch_items_total{") &&
        line.includes('status="202"') &&
        line.includes('reason="normal"') &&
        line.endsWith(" 1"),
    ),
  );
  for (const reason of ["quota", "throttled"]) {
    const metric = new RegExp(
      'hodeconnect_batch_items_total\\{(?=[^}]*status="429")[^}]*reason="' +
        reason +
        '"[^}]*\\} ',
    );
    assert.match(
      await obs.registry.metrics(),
      new RegExp(metric.source + "0\\n"),
    );
    const observed = obs.request("POST", "/v2/submissions/batch", "sample");
    observed.item(429, reason === "quota" ? "quota_exceeded" : "throttled");
    observed.finish(200);
    assert.match(
      await obs.registry.metrics(),
      new RegExp(metric.source + "1\\n"),
    );
  }
});
