import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Restricted to the disposable Compose network. All addresses are fixed by
// the lab and no redirects are followed, including on authenticated checks.
assert(
  process.env.HC_OBSERVABILITY === "demo-network" &&
    process.env.HC_PRIVATE === undefined,
  "Only the disposable Compose lab is supported",
);
const labHosts = new Set([
  "api:9464",
  "worker:9465",
  "prometheus:9090",
  "tempo:3200",
  "loki:3100",
  "receiver:8099",
  "127.0.0.1:3100",
]);
function request(path, options = {}) {
  const url = new URL("http://" + path);
  assert(
    labHosts.has(url.host) && !url.username && !url.password,
    "Expected a local lab target",
  );
  return fetch(url, {
    signal: AbortSignal.timeout(3000),
    ...options,
    redirect: "error",
  });
}
const get = async (path, headers) => {
  const r = await request(path, { headers });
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
    const response = await request(target + "/readyz");
    assert.equal(response.status, 503);
  }
  const token = readFileSync("/run/secrets/catalog-token", "utf8");
  const status = await request("127.0.0.1:3100/v2/capabilities", {
    headers: {
      authorization: "Bearer " + token,
      "X-HodeConnect-Expected-Scope": "hodetech/relavium/identity/development",
    },
    signal: AbortSignal.timeout(6000),
  });
  assert.equal(status.status, 503);
} else if (mode === "replica") {
  const { service } = await import("../dist/src/observability/metrics.js");
  const apps = JSON.parse(readFileSync("/run/registry.json", "utf8"));
  assert.equal(apps.length, 2);
  const workers = await prom('up{job="hodeconnect",role="worker"} == 1');
  const instances = workers
    .map((s) => s.metric.instance)
    .sort((a, b) => a.localeCompare(b, "en"));
  assert.equal(new Set(instances).size, 2);
  for (const app of apps) {
    const id = service(app);
    const expected = app.project === "relavium" ? 1 : 4;
    const labels = 'role="worker",service_id="' + id + '"';
    for (const [name, value] of [
      ["hodeconnect:snapshot:fresh{" + labels + "}", 1],
      ["hodeconnect_ledger_complete{" + labels + "}", 1],
      [
        "hodeconnect_ledger_attempts{" + labels + ',disposition="debit"}',
        expected,
      ],
    ]) {
      const rows = await prom(name);
      assert.deepEqual(rows.map((s) => s.metric.instance).sort(), instances);
      assert(rows.every((s) => Number(s.value[1]) === value));
    }
    const aggregate = await prom(
      'hodeconnect:ledger_attempts:max{service_id="' +
        id +
        '",disposition="debit"}',
    );
    assert.equal(aggregate.length, 1);
    assert.equal(Number(aggregate[0].value[1]), expected);
  }
} else if (mode === "enqueue") {
  const token = readFileSync("/run/secrets/catalog-token", "utf8");
  const caps = await (
    await request("127.0.0.1:3100/v2/capabilities", {
      headers: {
        authorization: "Bearer " + token,
        "X-HodeConnect-Expected-Scope":
          "hodetech/relavium/identity/development",
      },
    })
  ).json();
  assert.equal(caps.scope, "hodetech/relavium/identity/development");
  assert.deepEqual(caps.content, ["direct"]);
  const message = {
    to: [{ address: "reader@example.org" }],
    content: { subject: "Verification", text: "Synthetic check" },
  };
  message.expiresAt =
    new Date(Date.now() + 240000).toISOString().slice(0, 19) + "Z";
  const response = await request("127.0.0.1:3100/v2/messages", {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "X-HodeConnect-Expected-Scope": caps.scope,
      "content-type": "application/json",
      "idempotency-key": crypto.randomUUID(),
    },
    body: JSON.stringify(message),
  });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).recipients[0].state, "queued");
  const requestId = response.headers.get("x-request-id");
  assert.match(requestId ?? "", /^req_[\w-]{24}$/);
  console.log(encodeURIComponent(requestId));
} else if (mode === "ready") {
  for (const target of ["api:9464", "worker:9465"]) {
    assert((await get(target + "/readyz")).ok);
    assert.equal((await request(target + "/metrics")).status, 401);
  }
  const result = await prom("up");
  // The lab has one API and one worker at each steady-state checkpoint.
  // A removed DNS target can still report its previous successful scrape.
  assert.deepEqual(
    result
      .map(({ metric }) =>
        metric.job === "hodeconnect" ? metric.role : metric.job,
      )
      .sort(),
    ["alertmanager", "api", "backends", "backends", "collector", "worker"],
  );
  assert(result.every((m) => m.value[1] === "1"));
} else if (mode === "signals") {
  const panels = JSON.parse(
    readFileSync("/work/dashboard.json", "utf8"),
  ).panels;
  assert.equal(panels.length, 34);
  for (const p of panels) {
    for (const { expr } of p.targets) {
      if (p.datasource.uid === "hc-loki") {
        assert.equal(expr, '{service_name="hodeconnect"}');
        continue;
      }
      const rows = await prom(expr);
      // This lab has no commercial installation. The positive case uses
      // the same queries with commercial series in the promtool fixture.
      if (p.id === 34) {
        assert.equal(rows.length, 0, "Unexpected commercial scope");
        continue;
      }
      // A percentile without observations can be NaN even with a valid series.
      assert(rows.length > 0, "Empty panel: " + p.title);
    }
  }
  const privateValues = ["demo-token", "catalog-token", "history-token"].map(
    (name) => readFileSync("/run/secrets/" + name, "utf8").trim(),
  );
  privateValues.push(
    "reader@example.org",
    "Rapor",
    "Rapor hazır.",
    "Verification",
    "Synthetic check",
    readFileSync("/run/metrics", "utf8").trim(),
    process.env.HC_MASTER,
  );
  for (const fixture of ["sign-in", "incident", "renewal"]) {
    const { to, reference, template, labels } = JSON.parse(
      readFileSync("contracts/examples/" + fixture + ".json", "utf8"),
    );
    privateValues.push(
      ...Object.values(to),
      reference,
      ...Object.values(labels ?? {}),
    );
    for (const [key, value] of Object.entries(template.variables)) {
      // Short numbers and the billing profile are legitimate metric values.
      if (key === "validMinutes" || key === "accountPage")
        privateValues.push(key);
      else if (key === "code") privateValues.push('"' + value + '"');
      else privateValues.push(value);
    }
  }
  const redacted = (data) => {
    for (const value of privateValues)
      assert(!data.includes(value), "Private fixture data in telemetry");
  };
  redacted(JSON.stringify(await prom('{job="hodeconnect"}')));
  const durable = await prom(
    'sum(hodeconnect:ledger_attempts:max{disposition="debit"})',
  );
  assert.equal(Number(durable[0].value[1]), process.argv[3] ? 3 : 2);
  const series = await prom('scrape_samples_scraped{job="hodeconnect"}');
  assert(
    series.length === 2 &&
      series.every((s) => Number(s.value[1]) > 0 && Number(s.value[1]) <= 6000),
  );
  const total = await prom(
    'sum(hodeconnect_transitions_total{state="delivered"})',
  );
  assert(Number(total[0].value[1]) >= (process.argv[3] ? 1 : 2));
  const logs = await get(
    "loki:3100/loki/api/v1/query_range?limit=300&query=" +
      encodeURIComponent('{service_name="hodeconnect"}'),
  );
  assert(JSON.stringify(logs).includes("message.transition"));
  redacted(JSON.stringify(logs));
  const hits = await get("tempo:3200/api/search?limit=80");
  let linked = false;
  for (const hit of hits.traces) {
    assert.match(hit.traceID, /^[a-f0-9]{1,32}$/i);
    const data = JSON.stringify(
      await get("tempo:3200/api/traces/" + hit.traceID),
    );
    redacted(data);
    if (
      (!process.argv[3] || data.includes(process.argv[3])) &&
      data.includes("http.submit") &&
      data.includes("provider.send") &&
      data.includes("message.delivered") &&
      JSON.stringify(logs).includes(hit.traceID)
    ) {
      linked = true;
    }
  }
  assert(linked);
} else {
  const { history, sequence, health } = await get("receiver:8099/events", {
    authorization:
      "Bearer " + readFileSync("/run/secrets/history-token", "utf8").trim(),
  });
  if (mode === "baseline") {
    assert(health.prometheus && health.alertmanager);
    assert(Number.isSafeInteger(sequence) && sequence >= 0);
    const up = await prom('up{job="collector"}');
    assert.equal(up.length, 1);
    assert.equal(up[0].value[1], "1");
    assert.equal(
      (await prom('ALERTS{job="collector",alertname="HodeConnectTargetDown"}'))
        .length,
      0,
    );
    console.log("%d-%d", Number(sequence), Date.now());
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
      : ["HodeConnectTargetDown"]) {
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
