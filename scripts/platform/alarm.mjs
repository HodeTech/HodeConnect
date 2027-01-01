import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  timingSafeEqual,
} from "node:crypto";
import { createServer } from "node:http";
import { request } from "node:https";
import { lstatSync, readFileSync } from "node:fs";
import { alarmPolicy } from "./egress.mjs";
import { names, route, signedBytes, validSignal } from "./alarm-wire.mjs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { requireState } from "./inventory.mjs";

const isSide = (side) => side === "a" || side === "b";
function identity(pem, expected) {
  const key = createPrivateKey(pem);
  requireState(key.asymmetricKeyType === "ed25519");
  const { x } = createPublicKey(key).export({ format: "jwk" });
  requireState(Buffer.from(x, "base64url").toString("base64") === expected);
  return key;
}

// No URL parameter, DNS lookup, proxy, forwarding of supplied headers or redirects.
function exchange(host, ip, body, signature, send) {
  return new Promise((resolve, reject) => {
    const r = send(
      {
        hostname: ip,
        port: 443,
        servername: host,
        method: "POST",
        path: route,
        agent: false,
        rejectUnauthorized: true,
        minVersion: "TLSv1.3",
        signal: AbortSignal.timeout(3500),
        headers: {
          host,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          "x-hc-signature": signature,
        },
      },
      (res) => {
        res.destroy();
        if (res.statusCode === 204) resolve();
        else reject(new Error("Alarm not acknowledged"));
      },
    );
    r.once("error", reject);
    r.end(body);
  });
}
export function sender(raw, side, pem, send = request) {
  const { host, ipv4, keys } = alarmPolicy.parse(raw);
  requireState(isSide(side));
  const key = identity(pem, keys[side]);
  let generation = 0;
  return async function publish(signal) {
    requireState(validSignal(signal, Date.now()) && signal.side === side);
    const body = JSON.stringify(signal);
    const signature = sign(null, signedBytes(host, body), key).toString(
      "base64url",
    );
    // One destination per invocation. Advance only on failure for the next scheduled attempt.
    const attempt = generation;
    try {
      await exchange(host, ipv4[attempt % ipv4.length], body, signature, send);
    } catch (e) {
      // An earlier overlapping request can fail after a full rotation.
      if (generation === attempt) generation++;
      throw e;
    }
  };
}

export function compact(message, now) {
  const { alerts, groupKey, groupLabels, status } = message;
  const name = groupLabels?.alertname;
  requireState(
    message.version === "4" &&
      message.truncatedAlerts === 0 &&
      typeof groupKey === "string" &&
      groupKey.length > 0 &&
      groupKey.length <= 2048 &&
      Array.isArray(alerts) &&
      alerts.length > 0 &&
      alerts.length <= 256,
  );
  requireState(
    alerts.every(
      (x) =>
        x.labels?.alertname === name &&
        ["firing", "resolved"].includes(x.status),
    ),
  );
  const open = alerts.some((x) => x.status === "firing");
  requireState(status === (open ? "firing" : "resolved"));
  if (name === "PairWatchdog") {
    // Alertmanager 0.34 sends the Go zero time while a notification is firing.
    const end = alerts[0].endsAt;
    requireState(
      open &&
        alerts.length === 1 &&
        (end === "0001-01-01T00:00:00Z" || Date.parse(end) > now),
    );
    return { kind: "watchdog", side: "b", at: now };
  }
  requireState(names.includes(name));
  const changed = Math.max(
    ...alerts
      .filter((x) => x.status === status)
      .map((x) => Date.parse(open ? x.startsAt : x.endsAt)),
  );
  requireState(
    Number.isSafeInteger(changed) && changed > 0 && changed <= now + 5000,
  );
  const group = createHash("sha256")
    .update(groupKey)
    .digest("hex")
    .slice(0, 32);
  return { kind: "incident", side: "b", at: now, changed, name, group, open };
}
const digest = (text) => createHash("sha256").update(text).digest();
function permitted(req, secret) {
  return (
    req.socket.remoteAddress === "127.0.0.1" &&
    req.method === "POST" &&
    req.url === "/alerts" &&
    req.headersDistinct.authorization?.length === 1 &&
    timingSafeEqual(digest(req.headers.authorization), secret) &&
    req.headersDistinct["content-type"]?.length === 1 &&
    req.headers["content-type"].split(";")[0] === "application/json" &&
    !req.headers["content-encoding"]
  );
}
async function read(req) {
  let len = 0;
  const chunks = [];
  for await (const part of req) {
    len += part.length;
    requireState(len <= 131072);
    chunks.push(part);
  }
  requireState(req.complete);
  return compact(JSON.parse(Buffer.concat(chunks).toString()), Date.now());
}
export function receiver(token, publish) {
  requireState(/^[A-Za-z0-9_-]{43,128}$/.test(token));
  const secret = digest("Bearer " + token);
  const server = createServer(
    {
      maxHeaderSize: 4096,
      headersTimeout: 4000,
      requestTimeout: 5000,
      connectionsCheckingInterval: 1000,
    },
    async (req, res) => {
      const end = (code) => res.writeHead(code, { connection: "close" }).end();
      if (!permitted(req, secret)) return end(403);
      let signal;
      try {
        signal = await read(req);
      } catch {
        return end(400);
      }
      try {
        await publish(signal);
        end(204);
      } catch {
        end(503);
      }
    },
  );
  server.maxConnections = 12;
  server.setTimeout(9000);
  return server;
}
function start() {
  const side = readFileSync("/etc/hc/side", "utf8").trim();
  const credential = (name) =>
    protectedFile(process.env.CREDENTIALS_DIRECTORY + "/" + name, 4096);
  const dir = "/etc/hc/alarm";
  const path = dir + "/alarm.json";
  requireState(lstatSync(dir).uid === 0 && lstatSync(path).uid === 0);
  const policy = JSON.parse(protectedFile(path, 4096, true));
  requireState(
    policy.side === side &&
      policy.uid === process.getuid() &&
      process.getuid() > 0,
  );
  const pem = credential("signing");
  let publish;
  try {
    publish = sender(policy.relay, side, pem);
  } finally {
    pem.fill(0);
  }
  if (side === "b") {
    requireState(
      process.env.LISTEN_PID === String(process.pid) &&
        process.env.LISTEN_FDS === "1",
    );
    const server = receiver(credential("dispatch").toString().trim(), publish);
    server.listen({ fd: 3 }, () => {
      const a = server.address();
      requireState(a.address === "127.0.0.1" && a.port === 947);
    });
  }
  function tick() {
    publish({ kind: "pulse", side, at: Date.now() }).catch(() =>
      console.error("External signal unavailable"),
    );
  }
  setInterval(tick, 30000);
  tick();
}
if (import.meta.main) {
  try {
    start();
  } catch {
    console.error("External alarm configuration unavailable");
    process.exitCode = 1;
  }
}
