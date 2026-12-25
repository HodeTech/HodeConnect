import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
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
// monitoring processes. No HodeConnect call or Alertmanager route is involved.
const health = {};
async function watch(target, url, signal) {
  let timer;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  let misses = 0;
  let incident;
  const check = async () => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]),
        redirect: "error",
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error("Unhealthy service");
      if (incident) record("watchdog", target, "resolved", incident);
      incident = undefined;
      misses = 0;
      health[target] = true;
    } catch {
      if (signal.aborted) return;
      health[target] = false;
      if (++misses === 2) {
        incident = Date.now();
        record("watchdog", target, "firing", incident);
      }
    } finally {
      if (!signal.aborted) timer = setTimeout(check, 2000);
    }
  };
  await check();
}
export function receiver(webhook, historyKey) {
  if (
    webhook === historyKey ||
    ![webhook, historyKey].every((v) => /^[A-Za-z0-9_-]{43}$/.test(v))
  )
    throw new Error("Separate receiver credentials required");
  const server = createServer(
    {
      requestTimeout: 5000,
      headersTimeout: 4000,
      connectionsCheckingInterval: 1000,
      maxHeaderSize: 4096,
    },
    async (req, res) => {
      if (!["GET", "POST"].includes(req.method) || req.url !== "/events") {
        res.writeHead(404).end();
        return;
      }
      const expected = Buffer.from(
        "Bearer " + (req.method === "GET" ? historyKey : webhook),
      );
      const provided = Buffer.from(req.headers.authorization ?? "");
      if (
        req.headersDistinct.authorization?.length !== 1 ||
        provided.length !== expected.length ||
        !timingSafeEqual(provided, expected)
      ) {
        res.writeHead(401, { Connection: "close" }).end();
        return;
      }
      if (req.method === "GET") {
        res
          .writeHead(200, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          })
          .end(JSON.stringify({ health, sequence, history }));
        return;
      }
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > 262144) {
            res.writeHead(413, { Connection: "close" }).end();
            return;
          }
          chunks.push(chunk);
        }
        const { alerts } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!Array.isArray(alerts) || !alerts.length)
          throw new Error("Missing alerts");
        const events = alerts.map((event) => {
          const name = event.labels.alertname;
          const started = Date.parse(event.startsAt);
          if (
            typeof name !== "string" ||
            !/^HodeConnect[A-Za-z]{1,64}$/.test(name) ||
            !Number.isFinite(started) ||
            !["firing", "resolved"].includes(event.status)
          )
            throw new Error("Invalid alert");
          return [
            event.labels.job === "collector" ? "collector" : "other",
            name,
            event.status,
            started,
          ];
        });
        for (const event of events) record(...event);
        res.writeHead(200).end();
      } catch {
        res.writeHead(400).end();
      }
    },
  );
  server.maxConnections = 32;
  return server;
}

if (import.meta.main) {
  const read = (name) =>
    readFileSync("/run/secrets/" + name + "-token", "utf8").trim();
  const stop = new AbortController();
  const server = receiver(read("webhook"), read("history")).listen(
    8099,
    "0.0.0.0",
  );
  const shutdown = () => {
    stop.abort();
    server.close();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  await Promise.all([
    watch("prometheus", "http://prometheus:9090/-/ready", stop.signal),
    watch("alertmanager", "http://alertmanager:9093/-/ready", stop.signal),
  ]);
}
