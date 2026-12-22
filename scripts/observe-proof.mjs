import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const get = async (path) => {
  const r = await fetch("http://" + path, {
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  assert.ok(r.ok);
  return r.json();
};
const prom = async (expr) =>
  (await get("prometheus:9090/api/v1/query?query=" + encodeURIComponent(expr)))
    .data.result;
const mode = process.argv[2];
if (mode === "db-down") {
  for (const target of ["api:9464", "worker:9465"]) {
    assert((await get(target + "/livez")).ok);
    const response = await fetch("http://" + target + "/readyz", {
      signal: AbortSignal.timeout(3000),
    });
    assert.equal(response.status, 503);
  }
  const token = readFileSync("/run/secrets/catalog-token", "utf8");
  const status = await fetch("http://127.0.0.1:3100/v1/capabilities", {
    headers: { authorization: "Bearer " + token },
    signal: AbortSignal.timeout(6000),
  });
  assert.equal(status.status, 503);
} else if (mode === "replica") {
  assert((await get("127.0.0.1:9465/readyz")).ok);
  const credential = readFileSync("/run/metrics", "utf8");
  const data = await fetch("http://127.0.0.1:9465/metrics", {
    headers: { authorization: "Bearer " + credential },
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(data.status, 200);
  const samples = (await data.text()).split("\n");
  const { service } = await import("../dist/src/observability/metrics.js");
  const apps = JSON.parse(readFileSync("/run/registry.json", "utf8"));
  assert.equal(apps.length, 2);
  for (const app of apps) {
    const value = (name, filter = "") => {
      const lines = samples.filter(
        (s) =>
          s.startsWith("hodemail_" + name + "{") &&
          s.includes('service_id="' + service(app) + '"') &&
          s.includes(filter),
      );
      assert.equal(lines.length, 1);
      return Number(lines[0].split(" ").at(-1));
    };
    const age = Date.now() / 1000 - value("snapshot_timestamp_seconds");
    assert(age >= 0 && age < 20);
    assert.equal(value("ledger_complete"), 1);
    assert.equal(
      value("ledger_attempts", 'disposition="debit"'),
      app.project === "relavium" ? 1 : 4,
    );
  }
} else if (mode === "enqueue") {
  const token = readFileSync("/run/secrets/catalog-token", "utf8");
  const caps = await (
    await fetch("http://127.0.0.1:3100/v1/capabilities", {
      headers: { authorization: "Bearer " + token },
    })
  ).json();
  assert.equal(caps.project, "relavium");
  assert.deepEqual(
    caps.templates.map((t) => t.key),
    ["sign-in-code"],
  );
  const message = JSON.parse(
    readFileSync("contracts/examples/sign-in.json", "utf8"),
  );
  message.expiresAt =
    new Date(Date.now() + 240000).toISOString().slice(0, 19) + "Z";
  const response = await fetch("http://127.0.0.1:3100/v1/messages", {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
      "idempotency-key": crypto.randomUUID(),
    },
    body: JSON.stringify(message),
  });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).state, "queued");
  const request = response.headers.get("x-request-id");
  assert(request);
  console.log(request);
} else if (mode === "ready") {
  for (const target of ["api:9464", "worker:9465"]) {
    assert((await get(target + "/readyz")).ok);
    assert.equal((await fetch("http://" + target + "/metrics")).status, 401);
  }
  const result = await prom("up");
  assert(result.length >= 6 && result.every((m) => m.value[1] === "1"));
} else if (mode === "signals") {
  const panels = JSON.parse(
    readFileSync("/work/dashboard.json", "utf8"),
  ).panels;
  for (const p of panels)
    if (p.datasource.uid === "hm-prom") await prom(p.targets[0].expr);
  const durable = await prom(
    'sum(hodemail:ledger_attempts:max{disposition="debit"})',
  );
  assert.equal(Number(durable[0].value[1]), process.argv[3] ? 3 : 2);
  const series = await prom('scrape_samples_scraped{job="hodemail"}');
  assert(
    series.length === 2 &&
      series.every((s) => Number(s.value[1]) > 0 && Number(s.value[1]) <= 6000),
  );
  const total = await prom(
    'sum(hodemail_transitions_total{state="delivered"})',
  );
  assert(Number(total[0].value[1]) >= (process.argv[3] ? 1 : 2));
  const logs = await get(
    "loki:3100/loki/api/v1/query_range?limit=300&query=" +
      encodeURIComponent('{service_name="hodemail"}'),
  );
  assert(JSON.stringify(logs).includes("message.transition"));
  assert(!JSON.stringify(logs).includes("member@example.net"));
  const hits = await get("tempo:3200/api/search?limit=80");
  let linked = false;
  for (const hit of hits.traces) {
    const data = JSON.stringify(
      await get("tempo:3200/api/traces/" + hit.traceID),
    );
    if (
      (!process.argv[3] || data.includes(process.argv[3])) &&
      data.includes("http.submit") &&
      data.includes("provider.send") &&
      data.includes("message.delivered") &&
      JSON.stringify(logs).includes(hit.traceID)
    ) {
      linked = true;
      break;
    }
  }
  assert(linked);
} else {
  const { history, sequence, health } = await get("receiver:8099/events");
  if (mode === "baseline") {
    assert(health.prometheus && health.alertmanager);
    assert(Number.isSafeInteger(sequence));
    const up = await prom('up{job="collector"}');
    assert.equal(up.length, 1);
    assert.equal(up[0].value[1], "1");
    assert.equal(
      (await prom('ALERTS{job="collector",alertname="HodeMailTargetDown"}'))
        .length,
      0,
    );
    console.log(sequence + "-" + Date.now());
  } else {
    assert(
      ["firing", "resolved", "watch-firing", "watch-resolved"].includes(mode),
    );
    const [checkpoint, at] = process.argv[3].split("-").map(Number);
    assert(Number.isSafeInteger(at));
    assert(Number.isSafeInteger(checkpoint));
    const watcher = mode.startsWith("watch-");
    for (const name of watcher
      ? ["prometheus", "alertmanager"]
      : ["HodeMailTargetDown"]) {
      const events = history.filter(
        (e) =>
          e.sequence > checkpoint &&
          e.incident >= at &&
          e.name === name &&
          e.source === (watcher ? "watchdog" : "collector"),
      );
      const first = events.find((e) => e.status === "firing");
      assert(first);
      const resolved = events.some(
        (e) =>
          e.sequence > first.sequence &&
          e.status === "resolved" &&
          first.incident === e.incident,
      );
      assert.equal(resolved, mode.endsWith("resolved"));
      if (watcher) assert.equal(health[name], resolved);
    }
  }
}
if (!["enqueue", "baseline"].includes(mode)) console.log("ok");
