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
if (mode === "enqueue") {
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
  assert(["firing", "resolved"].includes(mode));
  const history = await get("receiver:8099/events");
  assert(
    history.some(
      (e) =>
        e.name === "HodeMailTargetDown" && e.status === mode && e.collector,
    ),
  );
}
if (mode !== "enqueue") console.log("ok");
