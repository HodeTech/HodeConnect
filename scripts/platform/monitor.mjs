import { createServer, request } from "node:https";
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, statfsSync } from "node:fs";

import {
  protectedFile,
  tlsConfig,
  serverRenewal,
  workload,
} from "../../dist/src/access/tls.js";
import { requireState, hash } from "./inventory.mjs";
import { vpn } from "./vpn.mjs";
const dir = "/etc/hc/monitor";
const get = (name, base = dir) =>
  protectedFile(base + "/" + name)
    .toString()
    .trim();
const sha = (s) => createHash("sha256").update(s).digest();
function auth(base) {
  const token = get("token", base);
  requireState(/^[A-Za-z0-9_-]{43,128}$/.test(token));
  return "Bearer " + token;
}
export function availableRatio(meminfo) {
  const available = Number(/^MemAvailable:\s+(\d+) kB$/m.exec(meminfo)?.[1]);
  const total = Number(/^MemTotal:\s+(\d+) kB$/m.exec(meminfo)?.[1]);
  requireState(available >= 0 && total > 0 && available <= total);
  return available / total;
}
function resources() {
  const { blocks, bavail } = statfsSync("/var/lib");
  requireState(blocks > 0 && bavail >= 0 && bavail <= blocks);
  return {
    disk: 1 - bavail / blocks,
    free: availableRatio(readFileSync("/proc/meminfo", "utf8")),
  };
}
export function endpoint(side, base = dir, sample = resources) {
  requireState(["a", "b"].includes(side));
  const tls = tlsConfig(base);
  const server = createServer(
    {
      ...tls,
      maxHeaderSize: 4096,
      requestTimeout: 5000,
      headersTimeout: 4000,
    },
    (req, res) => {
      try {
        requireState(
          req.url === "/metrics" &&
            req.method === "GET" &&
            req.headersDistinct.authorization?.length === 1 &&
            workload(req) === hash.parse(get("client.pin", base)) &&
            timingSafeEqual(
              sha(req.headers.authorization ?? ""),
              sha(auth(base)),
            ),
        );
        const { disk, free } = sample();
        const lines = [
          "hc_host_disk_ratio " + disk,
          "hc_host_free_ratio " + free,
        ];
        if (side === "a")
          lines.push(
            protectedFile(
              "/run/hc-health/inventory.prom",
              65536,
              true,
            ).toString(),
          );
        res.writeHead(200, {
          "Content-Type": "text/plain; version=0.0.4",
          "Cache-Control": "no-store",
        });
        res.end(lines.join("\n") + "\n");
      } catch {
        res.writeHead(503);
        res.end();
      }
    },
  );
  const renew = serverRenewal(tls, (options) =>
    server.setSecureContext(options),
  );
  const timer = setInterval(() => {
    try {
      renew(tlsConfig(base));
    } catch {
      console.error("Platform telemetry certificate not renewed");
    }
  }, 30000);
  timer.unref();
  server.once("close", () => clearInterval(timer));
  server.maxConnections = 8;
  server.setTimeout(6000, (s) => s.destroy());
  return server;
}
export async function heartbeat(side) {
  requireState(["a", "b"].includes(side));
  const url = new URL(get("heartbeat-url"));
  requireState(
    url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash,
  );
  const token = get("heartbeat-token");
  requireState(/^[A-Za-z0-9_-]{43,128}$/.test(token));
  const body = JSON.stringify({ side, at: Date.now() });
  await new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "POST",
        agent: false,
        minVersion: "TLSv1.3",
        signal: AbortSignal.timeout(5000),
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const ok = res.statusCode === 204;
        res.destroy();
        if (ok) resolve();
        else reject(new Error("Heartbeat refused"));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}
if (import.meta.main)
  try {
    const side = readFileSync("/etc/hc/side", "utf8").trim();
    if (process.argv[2] === "heartbeat") await heartbeat(side);
    else {
      requireState(process.argv[2] === "serve");
      endpoint(side).listen(18447, side === "a" ? vpn.app : "127.0.0.1");
    }
  } catch {
    console.error("Platform telemetry unavailable");
    process.exitCode = 1;
  }
