// Independent observer only. No signing material or arbitrary commands from the release host.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from "node:crypto";
import { request } from "node:https";
import { writeFileSync, renameSync } from "node:fs";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { readTrust } from "./apply.mjs";
import {
  authenticated,
  hash,
  serial,
  pin,
  requireState,
  inWindow,
} from "./inventory.mjs";
import { vpn as overlay } from "./vpn.mjs";
import { release } from "./release.mjs";

const conditions = {
  preflight: [
    "backupRestored",
    "cleanBuild",
    "pair",
    "clock",
    "network",
    "ledger",
    "alarms",
  ],
  freeze: ["paused", "egressClosed", "writersStopped", "settled"],
  verify: ["schema", "singleWriter", "grants", "image"],
  inventory: ["independentHead", "installed", "network"],
  api: ["api", "noIngress"],
  worker: ["worker", "noHandoff"],
  feedback: ["intake", "noQueueChanges"],
  paused: ["paused", "egressClosed"],
  directory: ["directory", "webauthn", "revocations"],
  panel: ["panel", "audit", "owner"],
  readonly: ["panel", "deniedWrite", "noIngress"],
  observe: [
    "directory",
    "audit",
    "alarms",
    "api",
    "worker",
    "intake",
    "independentHead",
    "network",
    "panel",
    "noHandoff",
    "noIngress",
  ],
};
const challenge = z.strictObject({
  nonce: z.uuid(),
  at: serial,
  phase: z.enum(Object.keys(conditions)),
  release: hash,
});
const sample = z.strictObject({
  request: hash,
  operation: z.uuid(),
  sequence: serial,
  inventory: hash,
  image: hash,
  plan: hash,
  pair: hash,
  network: hash,
  backup: hash,
  sql: hash,
  controller: hash,
  observed: serial,
  send: z.literal(false),
  writable: z.literal(false),
  checks: z.record(z.string().max(64), hash),
});
export function externalSample(raw, req, d, now) {
  challenge.parse(req);
  const report = sample.parse(raw);
  const expected = conditions[req.phase];
  requireState(
    req.release === fingerprint(d) &&
      report.request === fingerprint(req) &&
      report.observed >= req.at &&
      report.observed <= now &&
      now - req.at < 15000 &&
      [
        "operation",
        "sequence",
        "inventory",
        "image",
        "plan",
        "pair",
        "network",
        "backup",
        "sql",
        "controller",
      ].every((k) => d[k] === report[k]) &&
      Object.keys(report.checks).length === expected.length &&
      expected.every((name) => Object.hasOwn(report.checks, name)),
  );
  return report;
}
// Pin the exact private address and TLS name. Never follow a redirect or send cookies.
export function panelProbe(ca, expected, lookup = request) {
  return new Promise((resolve, reject) => {
    const host = "panel.hodeconnect.internal";
    const req = lookup(
      {
        hostname: overlay.panel,
        localAddress: overlay.staff,
        servername: host,
        path: "/",
        port: 443,
        headers: { host },
        ca,
        agent: false,
        minVersion: "TLSv1.3",
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(4000),
      },
      (r) => {
        const sum = createHash("sha256");
        let bytes = 0;
        r.on("error", reject);
        r.on("data", (data) => {
          bytes += data.length;
          if (bytes > 1048576) r.destroy(new Error("oversize"));
          else sum.update(data);
        });
        r.on("end", () => {
          const digest = sum.digest("hex");
          if (
            r.complete &&
            r.statusCode === 200 &&
            r.headers["cache-control"] === "no-store" &&
            r.headers["strict-transport-security"] === "max-age=31536000" &&
            digest === expected
          )
            resolve(digest);
          else reject(new Error("Unexpected panel response"));
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}
export function attest(d, raw, report, role, key, now) {
  const req = challenge.parse(raw);
  z.enum(["vpn", "external"]).parse(role);
  requireState(
    pin(createPublicKey(key)) === d[role] &&
      d.vpn !== d.external &&
      req.release === fingerprint(d) &&
      req.at <= now &&
      now - req.at < 15000,
  );
  if (req.phase !== "freeze") inWindow(d, now);
  if (role === "vpn")
    requireState(req.phase === "observe" && hash.parse(report) === d.panel);
  else externalSample(report, req, d, now);
  const decision = {
    type: "hc.platform.receipt.1",
    request: fingerprint(req),
    report: fingerprint(report),
    observed: role === "vpn" ? now : report.observed,
    closed: true,
    ok: true,
  };
  return {
    decision,
    signature: sign(null, Buffer.from(canonicalize(decision)), key).toString(
      "base64url",
    ),
  };
}
async function main(dir, role) {
  z.enum(["vpn", "external"]).parse(role);
  const { trust, read } = readTrust(dir);
  const d = authenticated(
    release,
    read("approval.json"),
    trust.key,
    trust.owner,
  );
  const req = challenge.parse(read("request.json"));
  requireState(
    d[role] !== trust.owner &&
      d.external === trust.witnessPin &&
      d.vpn === trust.vpn &&
      d.plan === fingerprint(trust.root) &&
      d.pair === trust.pair &&
      d.installation === trust.release &&
      req.release === fingerprint(d),
  );
  const key = createPrivateKey(protectedFile(dir + "/measurement.key"));
  let report;
  if (role === "vpn") {
    requireState(
      req.phase === "observe" &&
        trust.root.domain === "panel.hodeconnect.internal",
    );
    inWindow(d, Date.now());
    report = await panelProbe(
      protectedFile(dir + "/ca.pem", 65536, true),
      d.panel,
    );
  } else report = read("measured.json");
  const proof = attest(d, req, report, role, key, Date.now());
  const out = dir + "/" + role + ".json";
  writeFileSync(out + ".tmp", canonicalize(proof), { mode: 0o600 });
  renameSync(out + ".tmp", out);
}
if (import.meta.main)
  await main(...process.argv.slice(2)).catch(() => {
    console.error("Independent measurement unavailable");
    process.exitCode = 1;
  });
