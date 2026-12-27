// M2-07 / M2b-09. Run under scripts/local.mjs with a disposable database.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { createHistogram } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { Pool } from "pg";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../dist/src/access/registry.js";
import { syntheticCapacity } from "../dist/src/access/capacity.js";
import { Vault } from "../dist/src/access/vault.js";
import { server } from "../dist/src/api/http.js";
import { Sink } from "../dist/src/delivery/sink.js";
import { dispatch } from "../dist/src/delivery/worker.js";
import { iso } from "../dist/src/messages/model.js";
import { snapshot } from "../dist/src/observability/diagnostics.js";
import { Observability, service } from "../dist/src/observability/metrics.js";
import { Store } from "../dist/src/storage/store.js";
import { labURL, verifyLab } from "./upgrade-check.mjs";

const mode = process.argv[2] ?? "smoke";
if (mode === "--help") {
  console.log(
    "node scripts/local.mjs load [smoke|--full|--soak|--burst [1|4]]",
  );
  process.exit(0);
}
const seconds = {
  smoke: [3, 3, 3],
  "--burst": [30],
  "--full": [600, 60, 30],
  "--soak": [43110, 60, 30],
};
assert(
  Object.hasOwn(seconds, mode) &&
    (process.argv.length <= 3 ||
      (mode === "--burst" &&
        process.argv.length === 4 &&
        ["1", "4"].includes(process.argv[3]))),
  "Expected smoke, --full, --burst [1|4] or --soak",
);
const db = labURL(process.env.HC_DB, "hodeconnect");
const pool = new Pool({
  connectionString: db.href,
  max: 10,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
const vault = new Vault(Buffer.from(process.env.HC_MASTER, "base64url"));
const fixtures = ["sign-in", "incident", "renewal"].map((name) =>
  JSON.parse(readFileSync("contracts/examples/" + name + ".json", "utf8")),
);
const timings = () => {
  const series = new Map();
  return {
    add(key, ms) {
      if (!series.has(key)) series.set(key, createHistogram());
      series.get(key).record(Math.max(1, Math.round(ms * 1000)));
    },
    report() {
      return Object.fromEntries(
        Array.from(series, ([k, h]) => [
          k,
          [h.count, ...[50, 95, 99].map((p) => h.percentile(p) / 1000)],
        ]),
      );
    },
  };
};
const round = (n) => Number(n.toFixed(2));
const now = () => performance.now();

const authSlots = mode === "--burst" ? Number(process.argv[3] ?? 4) : 1;
function profiles(name, keys) {
  const capacity = structuredClone(syntheticCapacity);
  // Deliberate bottleneck between aggregate peak and overload.
  Object.assign(capacity.provider, { second: 12, authSlots });
  return registry(
    keys.map((key, i) => ({
      organization: name,
      project: i < 2 ? "primary" : "secondary",
      app: "scope-" + i,
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      sharedSafety: true,
      capacity,
      messaging: {
        revision: 1,
        managed: false,
        copies: false,
        schedule: true,
        senders: [
          ["alerts", "notification"],
          ["accounts", "identity"],
          ["billing", "transactional"],
        ].map(([profile, type]) => ({
          profile,
          transport: profile,
          class: type,
          address: profile + "@example.org",
        })),
      },
      from: {
        accounts: "accounts@example.org",
        alerts: "alerts@example.org",
        billing: "billing@example.org",
      },
      accountOrigin: "https://app.example.org",
      support: "help@example.org",
      credentials: [
        {
          apiVersion: 2,
          sha256: digest(key),
          expiresAt: iso(Date.now() + 86400000),
          scopes: ["messages.write", "messages.read", "events.read"],
        },
      ],
    })),
  );
}

class PacedSink extends Sink {
  retries = new Set();
  calls = 0;
  throttles = 0;
  async sendOnce(mail) {
    if (++this.calls % 10 === 0) await wait(100);
    const recipient = mail.to.address;
    if (recipient.startsWith("retry-") && !this.retries.delete(recipient)) {
      this.retries.add(recipient);
      this.throttles++;
      return { outcome: "not_accepted", reason: "throttled" };
    }
    return super.sendOnce();
  }
}

// Cross-check independent per-scope counts, one debit per delivered message,
// throttle releases, no outstanding holds and integer fixture costs.
function metricLookup(samples, app) {
  return (name, labels = {}, count = false) => {
    const series = samples.find((m) => m.name === "hodeconnect_" + name);
    assert(series, "Missing metric " + name);
    const rows = series.values.filter(
      (v) =>
        (!count || v.metricName === series.name + "_count") &&
        (!app || v.labels.service_id === service(app)) &&
        Object.entries(labels).every(([key, value]) => v.labels[key] === value),
    );
    assert.equal(rows.length, 1, "Missing or duplicate measurement " + name);
    return rows[0].value;
  };
}
async function reconcile(app, expected, sink, samples, observed) {
  const client = await pool.connect();
  try {
    await client.query("begin read only");
    await client.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    assert.equal(
      (await client.query("select 1 from hm_review limit 1")).rowCount,
      0,
    );
    const { rows } = await client.query(
      `
      select m.profile, count(*)::int attempts,
        count(*) filter(where outcome='debit')::int debits,
        count(distinct message_id) filter(where outcome='debit')::int delivered,
        count(*) filter(where outcome='release')::int releases,
        bool_and(m.id is not null and m.state='delivered' and m.v2->>'capacity'=l.profile and m.v2->>'senderProfile'=m.profile
          and micros=100+(bytes+1023)/1024) valid,
        sum(micros) filter(where outcome='debit') cost
      from hm_ledger l left join hm_message m on m.scope=l.scope and m.id=l.message_id
      where l.scope=$1 group by m.profile`,
      [scope(app)],
    );
    assert.equal(rows.length, Object.keys(expected).length);
    let releases = 0,
      cost = 0;
    for (const row of rows) {
      assert(row.valid);
      assert.equal(row.debits, expected[row.profile]);
      assert.equal(row.delivered, row.debits);
      assert.equal(row.attempts, row.debits + row.releases);
      cost += Number(row.cost);
      releases += row.releases;
    }
    assert.equal(releases, sink.throttles);
    assert.equal(sink.retries.size, 0);
    assert.equal(
      sink.calls,
      rows.reduce((n, r) => n + r.attempts, 0),
    );
    if (samples) {
      const value = metricLookup(samples, app);
      const total = rows.reduce((n, r) => n + r.delivered, 0);
      assert.equal(value("replays_total"), total);
      assert.equal(value("ledger_complete"), 1);
      assert.equal(value("queue_ready"), 0);
      assert.equal(value("ledger_attempts", { disposition: "held" }), 0);
      assert.equal(value("ledger_usd_micros", { disposition: "held" }), 0);
      for (const row of rows) {
        const profile = row.profile;
        assert.equal(
          value("transitions_total", { profile, state: "delivered" }),
          row.delivered,
        );
        assert.equal(
          value("queue_wait_seconds", { profile }, true),
          row.attempts,
        );
      }
      const byPeriod = await client.query(
        `select outcome,count(*)::int n,sum(micros) amount from hm_ledger
        where scope=$1 and date_trunc('month',created,'UTC')=date_trunc('month',to_timestamp($2),'UTC') group by outcome`,
        [scope(app), observed],
      );
      for (const disposition of ["debit", "release"]) {
        const summary = byPeriod.rows.find((r) => r.outcome === disposition);
        assert.equal(
          value("ledger_attempts", { disposition }),
          summary?.n ?? 0,
        );
        assert.equal(
          value("ledger_usd_micros", { disposition }),
          Number(summary?.amount ?? 0),
        );
      }
    }
    // Encode only timestamps and the priority bit. Even the 24-hour
    // protocol has fewer than 50,000 attempts per scope in a window.
    const {
      rows: [timeline],
    } = await client.query(
      `select array_agg(
      (extract(epoch from created)*1000)::bigint*2+case when profile like 'v2-identity-%' then 1 else 0 end
    ) encoded from hm_ledger where scope=$1`,
      [scope(app)],
    );
    return { cost, times: timeline.encoded.map(Number) };
  } finally {
    // Discard also rolls back a failed transaction without masking its error.
    client.release(true);
  }
}

async function phase(metrics, rate, duration) {
  const keys = Array.from({ length: 4 }, () => randomToken());
  const apps = profiles("load-" + metrics + "-" + rate, keys);
  const obs = metrics ? new Observability("all", undefined, false) : undefined;
  for (const app of apps) obs?.register(app);
  const observations = new Map();
  const tasks = [];
  const stats = timings();
  let lastDelivery = 0;
  const store = new Store(pool, vault, Date.now, {
    acquired(t) {
      stats.add("pool", now() - t);
      obs?.acquired(t);
    },
    transaction(t, result) {
      stats.add("transaction", now() - t);
      obs?.transaction(t, result);
    },
    transition(app, event, committed) {
      if (event.state === "delivered") lastDelivery = now();
      if (event.due !== undefined) {
        const ms = committed - event.due;
        stats.add("queue/" + event.profile, ms);
        stats.add("queue/" + app.app, ms);
      }
      obs?.transition(app, event, committed);
    },
    feedback: (...args) => obs?.feedback(...args),
    replay: (app) => obs?.replay(app),
    sweep: (...args) => obs?.sweep(...args),
  });
  await Promise.all(apps.map((app) => store.ready(app)));
  const api = server(apps, store, obs);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const base = "http://127.0.0.1:" + api.address().port + "/v2/";
  const n = rate * duration;
  const start = now(),
    end = start + duration * 1000,
    cpu = process.cpuUsage();
  const stop = new AbortController();
  const sleep = (ms) => wait(ms, undefined, { signal: stop.signal });
  const until = (deadline) => sleep(Math.max(0, deadline - now()));
  let finished = 0,
    maxRss = 0,
    maxReady = 0,
    oldest = 0;
  let peakSeries = 0,
    peakBytes = 0,
    maxPending = 0,
    lastWrite = 0;
  async function sample() {
    maxRss = Math.max(maxRss, process.memoryUsage.rss());
    if (!obs) return;
    for (const app of apps) {
      const s = await snapshot(pool, app);
      observations.set(app, s.observed);
      obs.snapshot(app, s);
      maxReady = Math.max(maxReady, s.ready);
      oldest = Math.max(oldest, s.oldest);
    }
    const body = await obs.registry.metrics();
    peakSeries = Math.max(
      peakSeries,
      body.split("\n").filter((line) => line && !line.startsWith("#")).length,
    );
    peakBytes = Math.max(peakBytes, Buffer.byteLength(body));
  }

  async function exercise(app, i) {
    const sink = new PacedSink();
    const expected = {};
    const pending = new Map();
    let cursor;
    const drained = new AbortController();
    async function request(op, path, body, key) {
      const t = now();
      const res = await fetch(base + path, {
        method: body ? "POST" : "GET",
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]),
        headers: {
          authorization: "Bearer " + keys[i],
          "X-HodeConnect-Expected-Scope": scope(app),
          ...(body
            ? { "content-type": "application/json", "idempotency-key": key }
            : {}),
        },
        body: body && JSON.stringify(body),
      });
      const result = await res.json();
      assert.equal(res.status, body ? 202 : 200, op + " HTTP " + res.status);
      const ms = now() - t;
      stats.add(op, ms);
      if (op === "admit") {
        stats.add("admit/" + app.app, ms);
        stats.add("admit/" + body.sender.profile, ms);
      }
      return result;
    }
    async function consume() {
      const page = await request(
        "events",
        "events?limit=100" + (cursor ? "&after=" + cursor : ""),
      );
      for (const { message } of page.items) {
        const entry = pending.get(message.id);
        assert(entry, "Unexpected message");
        assert.equal(
          message.revision,
          ++entry.revision,
          "Unexpected scope or revision",
        );
        for (const snapshot of entry.snapshots)
          if (snapshot.revision === message.revision)
            assert.deepEqual(
              message,
              snapshot,
              "Read did not match event revision",
            );
        if (message.state === "delivered") {
          assert(entry.snapshots.every((s) => s.revision <= message.revision));
          pending.delete(message.id);
        } else {
          assert(
            [
              "scheduled",
              "queued",
              "dispatching",
              "submitted",
              "retry_wait",
            ].includes(message.state),
            "Unexpected terminal state",
          );
        }
      }
      cursor = page.nextCursor;
    }
    async function admitAndRead(j) {
      // Mix the two projects differently while exercising every class.
      const fixture = fixtures[i < 2 ? j % 3 : [1, 2, 0, 1, 1, 0][j % 6]];
      const body = {
        sender: { profile: fixture.sender },
        to: [
          {
            address:
              (j % 16 === 1 ? "retry-" : "load-") +
              i +
              "-" +
              j +
              "@example.org",
          },
        ],
        content: { subject: "Load", text: "Synthetic message" },
        reference: fixture.reference,
        expiresAt: iso(Date.now() + 240000),
        ...(fixture.sendAt && { sendAt: iso(Date.now() + 2000) }),
      };
      const key = randomToken();
      const admission = await request("admit", "messages", body, key);
      const { messageId: id, revision, state } = admission.recipients[0];
      assert.equal(revision, 1);
      assert.equal(state, body.sendAt ? "scheduled" : "queued");
      assert.equal(admission.expiresAt, body.expiresAt);
      lastWrite = now();
      expected[body.sender.profile] = (expected[body.sender.profile] ?? 0) + 1;
      assert(!pending.has(id));
      const snapshots = [];
      pending.set(id, { revision: 0, snapshots });
      maxPending = Math.max(maxPending, pending.size);
      assert(pending.size <= 256, "Consumer backlog limit");
      const replay = await request("replay", "messages", body, key);
      const status = await request("status", "messages/" + id);
      assert.deepEqual(replay, admission);
      assert.equal(status.reference, body.reference);
      for (const snapshot of [status]) {
        assert.equal(snapshot.id, id);
        assert(
          Number.isInteger(snapshot.revision) && snapshot.revision >= revision,
        );
        snapshots.push(snapshot);
      }
    }
    async function produce() {
      for (let j = 0; j < n && !stop.signal.aborted; j++) {
        const due = start + (1000 * j) / rate;
        await until(due);
        if (stop.signal.aborted) return;
        const lag = now() - due;
        assert(lag < 5000, "Producer more than five seconds behind");
        stats.add("producerLag", lag);
        await admitAndRead(j);
        await consume();
      }
      if (stop.signal.aborted) return;
      await until(end);
      while (pending.size && !stop.signal.aborted) {
        assert(now() < end + 60000, "Drain timeout");
        await sleep(100);
        await consume();
      }
      assert(now() <= end + 60000, "Consumer drain exceeded deadline");
      drained.abort();
    }
    async function worker() {
      let delay = 100,
        sweep = start + 5000;
      while (!drained.signal.aborted && !stop.signal.aborted) {
        if (now() >= sweep) {
          await store.sweep(app);
          sweep = now() + 5000;
        }
        const busy = await dispatch(store, app, sink, obs);
        delay = busy ? 0 : Math.min(500, Math.max(100, delay * 2));
        await sleep(delay);
      }
    }
    const pair = [produce(), worker()];
    tasks.push(...pair);
    await Promise.all(pair);
    finished++;
    return { app, expected, sink };
  }
  async function monitor() {
    let nextProgress = start + 600000;
    while (finished < apps.length && !stop.signal.aborted) {
      await sample();
      if (now() >= nextProgress) {
        console.log(
          JSON.stringify({
            metrics,
            rate,
            elapsedSeconds: round((now() - start) / 1000),
            maxRss,
            maxPending,
            peakSeries,
          }),
        );
        nextProgress = now() + 600000;
      }
      const ticks = mode === "smoke" ? 4 : 20;
      for (
        let i = 0;
        i < ticks && finished < apps.length && !stop.signal.aborted;
        i++
      )
        await sleep(250);
    }
    if (!stop.signal.aborted) await sample();
  }
  try {
    const monitoring = monitor();
    tasks.push(monitoring);
    const [runs] = await Promise.all([
      Promise.all(apps.map(exercise)),
      monitoring,
    ]);
    const elapsed = Math.max(end, lastDelivery) - start,
      used = process.cpuUsage(cpu);
    assert(
      lastDelivery > 0 && lastDelivery <= end + 60000,
      "Delivery drain exceeded deadline",
    );
    const samples = await obs?.registry.getMetricsAsJSON();
    if (samples) {
      assert(peakSeries > 0 && peakSeries <= 6000);
      assert.equal(metricLookup(samples)("instrumentation_errors_total"), 0);
      assert.throws(
        () =>
          metricLookup(
            samples.filter((m) => m.name !== "hodeconnect_replays_total"),
            apps[0],
          )("replays_total"),
        /Missing metric/,
      );
    }
    const costs = await Promise.all(
      runs.map((r) =>
        reconcile(r.app, r.expected, r.sink, samples, observations.get(r.app)),
      ),
    );
    const ordered = costs.flatMap((c) => c.times).sort((a, b) => a - b);
    // Non-authentication calls sort first for equal millisecond times.
    // A tied group must have a feasible order preserving the reserved slots.
    let startIndex = 0,
      rollingPeak = 0;
    for (const [i, encoded] of ordered.entries()) {
      const cutoff = Math.floor(encoded / 2) - 1000;
      while (Math.floor(ordered[startIndex] / 2) <= cutoff) startIndex++;
      const count = i - startIndex + 1;
      assert(
        count <= (encoded % 2 ? 12 : 12 - authSlots),
        "Rolling provider limit or auth headroom exceeded",
      );
      rollingPeak = Math.max(rollingPeak, count);
    }
    if (rate === 4)
      assert(
        rollingPeak >= (mode === "--burst" ? 13 - authSlots : 12 - authSlots),
        "Insufficient contention at overload",
      );
    const admitted = n * apps.length;
    const releases = runs.reduce((sum, r) => sum + r.sink.throttles, 0);
    assert.equal(releases, apps.length * Math.floor((n + 14) / 16));
    const latency = stats.report();
    assert.equal(latency.admit[0], admitted);
    assert.equal(
      fixtures.reduce((s, f) => s + latency["queue/" + f.sender][0], 0),
      admitted + releases,
    );
    const dbBytes = (
      await pool.query("select pg_database_size(current_database()) bytes")
    ).rows[0].bytes;
    const report = {
      metrics,
      rate,
      duration,
      admitted,
      releases,
      authSlots,
      rollingPeak,
      debitedMicros: costs.reduce((a, b) => a + b.cost, 0),
      admittedPerSec: round(
        (1000 * admitted) / Math.max(duration * 1000, lastWrite - start),
      ),
      deliveredPerSec: round((1000 * admitted) / elapsed),
      drainMs: round(elapsed - duration * 1000),
      cpuMs: round((used.user + used.system) / 1000),
      maxRssMiB: round(maxRss / 1048576),
      dbMiB: round(Number(dbBytes) / 1048576),
      maxPending,
      ...(metrics
        ? { peakSeries, peakBytes, maxReady, oldest: round(oldest) }
        : {}),
      latency,
    };
    console.log(JSON.stringify(report));
  } finally {
    stop.abort();
    api.close();
    api.closeAllConnections();
    await Promise.allSettled(tasks);
    await obs?.close();
  }
}

try {
  await verifyLab(pool, process.env.HC_LAB_NONCE, "hodeconnect");
  console.log(
    JSON.stringify({
      mode,
      node: process.version,
      arch: process.arch,
      cpu: cpus()[0]?.model,
      memoryGiB: round(totalmem() / 2 ** 30),
      postgres: (await pool.query("show server_version")).rows[0]
        .server_version,
      latency: "count,p50ms,p95ms,p99ms",
    }),
  );
  for (const metrics of [false, true]) {
    for (const [index, duration] of seconds[mode].entries()) {
      await phase(metrics, mode === "--burst" ? 4 : 2 ** index, duration);
    }
  }
} finally {
  await pool.end();
}
