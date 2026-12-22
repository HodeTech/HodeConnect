import { createServer } from "node:http";

// A disposable, isolated observer. Never forward the webhook or persist labels.
const history = [];
let sequence = 0;
function record(source, name, status, incident) {
  history.push({
    sequence: ++sequence,
    source,
    name,
    status,
    incident,
    at: new Date().toISOString(),
  });
  if (history.length > 100) history.shift();
}

// This timer and local incident log survive simultaneous failure of both
// monitoring processes. No HodeMail call or Alertmanager route is involved.
const health = {};
async function watch(target, url) {
  let misses = 0;
  let incident;
  const check = async () => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(1500),
        redirect: "error",
      });
      await response.body?.cancel();
      if (!response.ok) throw Error();
      if (incident) record("watchdog", target, "resolved", incident);
      incident = undefined;
      misses = 0;
      health[target] = true;
    } catch {
      health[target] = false;
      if (++misses === 2) {
        incident = Date.now();
        record("watchdog", target, "firing", incident);
      }
    } finally {
      setTimeout(check, 2000);
    }
  };
  await check();
}
void watch("prometheus", "http://prometheus:9090/-/ready");
void watch("alertmanager", "http://alertmanager:9093/-/ready");

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/events") {
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ health, sequence, history }));
    return;
  }
  if (req.method !== "POST" || req.url !== "/events") {
    res.writeHead(404).end();
    return;
  }
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 262144) throw Error();
    }
    for (const event of JSON.parse(body).alerts) {
      const name = event.labels.alertname;
      const started = Date.parse(event.startsAt);
      if (
        typeof name !== "string" ||
        !/^HodeMail[A-Za-z]{1,64}$/.test(name) ||
        !Number.isFinite(started) ||
        !["firing", "resolved"].includes(event.status)
      )
        throw Error();
      record(
        event.labels.job === "collector" ? "collector" : "other",
        name,
        event.status,
        started,
      );
    }
    res.writeHead(200).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(8099, "0.0.0.0");
