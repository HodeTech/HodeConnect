import { execFileSync } from "node:child_process";
import { publishFile } from "./output.mjs";
// Installed independently of the candidate. CLI never unpacks or executes it.
import { randomUUID, createPublicKey } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";
import { z } from "zod";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { deployPair } from "../deploy.mjs";
import { checkCI, github, digest, exportImage } from "../manual.mjs";
import { readTrust } from "./apply.mjs";
import { approve, distinct } from "./approve.mjs";
import { render } from "./pair.mjs";
import {
  authenticated,
  hash,
  serial,
  inWindow,
  pin,
  requireState,
} from "./inventory.mjs";
import { release } from "./release-schema.mjs";
import { authorizePair, validateDecision } from "./release-policy.mjs";
export { release };
export {
  authorizePair,
  contracts,
  inventoryPredecessor,
  recordInventory,
} from "./release-policy.mjs";
// Display only verified labels. Do not echo the network configuration or registry.
export function releaseSummary(d, c, network, now) {
  const current = validateDecision(d, c, now);
  render(network, d.pair, "a", d.network, {
    packet: c.next,
    trust: c.trust,
    digest: d.inventory,
  });
  const machine = ({ id, name }) => ({ id, name });
  return {
    environment: d.environment,
    project: network.project,
    location: network.location,
    a: machine(network.a),
    b: machine(network.b),
    generation: current.decision.generation,
    productCount: current.entries.length,
    scopes: current.entries.map((e) => e.scope),
    ingress: false,
    dispatch: false,
  };
}
const result = z.strictObject({
  type: z.literal("hc.platform.receipt.1"),
  request: hash,
  observed: serial,
  closed: z.literal(true),
  ok: z.literal(true),
  report: hash,
});
export function confirm(request, packet, key, expected, now, panel) {
  const e = authenticated(result, packet, key, expected);
  requireState(
    e.request === fingerprint(request) &&
      (panel === undefined || e.report === fingerprint(hash.parse(panel))) &&
      e.observed >= request.at &&
      e.observed <= now &&
      now - request.at < 15000,
  );
  return e.observed;
}
export async function watch(tick, now, wait) {
  // Count only intervals between actual observations. An initial delayed
  // response cannot contribute to the required observation period.
  let start,
    first,
    previous,
    last = now();
  for (;;) {
    const before = now();
    requireState(before >= last && before - last <= 15000);
    const observed = z.tuple([serial, serial]).parse(await tick());
    if (previous)
      requireState(
        observed.every((t, i) => t > previous[i] && t - previous[i] <= 15000),
      );
    first ??= observed;
    previous = observed;
    const after = now();
    requireState(after >= before && after - last <= 15000);
    start ??= after;
    last = after;
    if (
      before - start >= 900000 &&
      observed.every((t, i) => t - first[i] >= 900000)
    )
      return;
    await wait(5000);
  }
}
function config(dir) {
  const { trust, read } = readTrust(dir);
  const vpnKey = createPublicKey(protectedFile(dir + "/vpn.pub", 65536, true));
  requireState(pin(vpnKey) === trust.vpn);
  return {
    trust,
    read,
    vpnKey,
    prior: read("prior.json"),
    previousTrust:
      read("prior.json") === null ? null : read("prior-trust.json"),
    next: read("inventory.json"),
  };
}
function readObservations(c, phase) {
  let proof, vpn;
  try {
    proof = c.read("external.json");
    if (phase === "observe") vpn = c.read("vpn.json");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  return { proof, vpn };
}
async function install() {
  const dir = "/etc/hc/release",
    c = config(dir),
    packet = c.read("approval.json");
  const d = authorizePair(packet, c, Date.now());
  releaseSummary(d, c, c.read("network.json"), Date.now());
  requireState(d.archive === digest(dir) && d.until - Date.now() > 900000);
  const connectionString = privateDatabase(dir),
    uri = new URL(connectionString);
  requireState(
    uri.username === "hm_migrator" &&
      uri.hostname === "db." + c.trust.root.domain &&
      uri.pathname === "/" + c.trust.root.database &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    statement_timeout: 30000,
    connectionTimeoutMillis: 3000,
    query_timeout: 31000,
  });
  await db.connect();
  try {
    const primary = async () => {
      const {
        rows: [row],
      } = await db.query(
        "select clock_timestamp() at where not pg_is_in_recovery()",
      );
      const t = +row.at;
      requireState(Math.abs(Date.now() - t) <= 2000);
      return t;
    };
    const step = async (phase) => {
      const tick = async () => {
        const at = await primary();
        if (phase !== "freeze") inWindow(d, at);
        const req = { at, phase, release: fingerprint(d), nonce: randomUUID() };
        const file = "/run/hc-release/request.json";
        publishFile(file, JSON.stringify(req), 0o640);
        const stop = performance.now() + (phase === "observe" ? 9000 : 60000);
        for (;;) {
          requireState(performance.now() < stop);
          const { proof, vpn } = readObservations(c, phase);
          if (
            proof?.decision?.request === fingerprint(req) &&
            (phase !== "observe" || vpn?.decision?.request === fingerprint(req))
          ) {
            const when = await primary();
            const outside = confirm(
              req,
              proof,
              c.trust.witnessKey,
              d.external,
              when,
            );
            if (phase !== "freeze") inWindow(d, when);
            if (phase === "observe")
              return [
                outside,
                confirm(req, vpn, c.vpnKey, d.vpn, when, d.panel),
              ];
            return;
          }
          await delay(250);
        }
      };
      if (phase === "observe")
        await watch(tick, () => performance.now(), delay);
      else await tick();
    };
    await deployPair(db, packet, c, step);
    console.log(
      "Observed. Product ingress, dispatch and management writes remain closed pending separate checks.",
    );
  } finally {
    await db.end();
  }
}
// Rebuild from the exact clean, reviewed checkout on the signing machine.
// The local builder is trusted, image labels and build.json alone are not.
export function verifyBuild(d, built) {
  requireState(
    built.clean === true &&
      built.revision === d.revision &&
      built.image === "sha256:" + d.image &&
      built.artifact === d.artifact &&
      built.sql === d.sql,
    "Rebuilt image does not match",
  );
}
export function buildCandidate({ noCache = false, isolated = false } = {}) {
  const output = execFileSync(
    process.execPath,
    [
      "scripts/image.mjs",
      "--platform-candidate",
      ...(noCache ? ["--no-cache"] : []),
      ...(isolated ? ["--isolated"] : []),
    ],
    {
      timeout: 600000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      env: {
        HOME: process.env.HOME,
        PATH: "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin",
        DOCKER_DEFAULT_PLATFORM: "linux/amd64",
        HC_RELEASE_PNPM: process.env.HC_RELEASE_PNPM,
        npm_execpath: process.env.npm_execpath,
      },
    },
  );
  return JSON.parse(output.trim().split("\n").at(-1));
}
async function sign(dir, keys, out) {
  requireState(arguments.length === 3);
  distinct([dir, keys, out]);
  const c = config(dir),
    d = release.parse(c.read("decision.json"));
  const summary = releaseSummary(d, c, c.read("network.json"), Date.now());
  requireState(d.until - Date.now() > 900000);
  const ci = () => checkCI(github, d, c.trust.root.solo, d.pullRequest);
  await ci();
  verifyBuild(d, buildCandidate());
  inWindow(d, Date.now());
  requireState(
    exportImage(
      {
        image: "sha256:" + d.image,
        revision: d.revision,
        artifact: d.artifact,
        sql: d.sql,
        clean: true,
      },
      out,
      d.panel,
    ) === d.archive,
  );
  console.log("Kapalı platform yayını · Ürün girişi ve gönderim kapalı kalır.");
  console.log(JSON.stringify(summary, null, 2));
  await approve(d, c.trust, "YAYINLA", keys, out, async (p) => {
    authorizePair(p, c, Date.now());
    await ci();
    requireState(digest(out) === d.archive && d.until - Date.now() > 900000);
  });
}
if (import.meta.main)
  await (async () => {
    if (process.argv[2] === "sign") await sign(...process.argv.slice(3));
    else {
      requireState(process.argv[2] === "install" && process.argv.length === 3);
      await install();
    }
  })().catch(() => {
    console.error(
      "Platform release held. Confirm isolation and reconcile both ledgers.",
    );
    process.exitCode = 1;
  });
