// One scope, one primary and one previously activated epoch. No activation path.
import { createPublicKey } from "node:crypto";
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { registry } from "../../dist/src/access/registry.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { fingerprint, fullScope } from "../../dist/src/platform/plan.js";
import { readTrust } from "./apply.mjs";
import {
  authenticated,
  hash,
  history,
  requireState,
  serial,
  windowFields,
} from "./inventory.mjs";
import { match } from "./supervisor.mjs";

export const grant = z.strictObject({
  type: z.literal("hc.renew.1"),
  ...windowFields,
  inventory: hash,
  scope: fullScope,
  epoch: serial,
  route: hash,
  continuity: hash,
  observer: hash,
  signer: hash,
  revision: z.string().regex(/^(0|[1-9]\d{0,17})$/),
});
export const observation = z.strictObject({
  type: z.literal("hc.providers.1"),
  grant: hash,
  binding: hash,
  generation: serial,
  observed: serial,
  dnsTTL: serial.max(86400),
  intake: serial,
  workerUntil: serial,
  intakeUntil: serial,
  certificateUntil: serial,
  witness: hash,
  healthy: z.literal(true),
  apiRead: hash,
  workerRead: hash,
});
export const endorsement = z.strictObject({
  type: z.literal("hc.lease.1"),
  proof: hash,
  previous: serial,
  until: serial,
});
export function validateScope(d, trust, current) {
  requireState(
    !current.decision.trial &&
      d.until > d.issued &&
      d.until - d.issued <= 3600000,
  );
  const target = current.entries.find((e) => e.scope === d.scope);
  const product = current.decision.products.find(
    (p) => p.plan.scopes[0] === d.scope,
  );
  requireState(product);
  const [app] = registry(product.registry);
  requireState(
    target &&
      target.epoch === d.epoch &&
      app.enabled &&
      app.route.type === "ses-production" &&
      d.inventory === current.digest &&
      d.route === leaseRoute(app) &&
      ![trust.vpn, trust.root.trustRoot].some(
        (k) => k === d.observer || k === d.signer,
      ) &&
      new Set([
        trust.owner,
        trust.witnessPin,
        trust.root.solo.recoveryKey,
        d.observer,
        d.signer,
      ]).size === 5,
  );
  return app;
}
export function validate(input, trust, current) {
  const d = authenticated(grant, input.owner, trust.key, trust.owner);
  validateScope(d, trust, current);
  const proof = authenticated(
    observation,
    input.measurement,
    trust.observer,
    d.observer,
  );
  const permission = authenticated(
    endorsement,
    input.consent,
    trust.signer,
    d.signer,
  );
  requireState(
    proof.grant === fingerprint(d) &&
      permission.proof === fingerprint(proof) &&
      proof.apiRead === proof.binding &&
      proof.workerRead === proof.binding,
  );
  return { d, proof, permission };
}
export function renewal({ d, proof: p, permission: r }, row, now) {
  requireState(
    d.issued <= p.observed &&
      p.observed <= now &&
      d.issued <= p.intake &&
      p.intake <= now &&
      now - p.intake < 30000 &&
      row.enabled &&
      row.mode === "active" &&
      row.epoch === d.epoch &&
      row.route === d.route &&
      row.continuity === d.continuity &&
      row.revision === d.revision &&
      row.generation === p.generation &&
      row.digest === p.binding &&
      +row.provider_observed === p.observed &&
      +row.valid_until === r.previous &&
      r.previous > now &&
      r.until >= r.previous + 5000 &&
      r.until > now + 5000,
  );
  const end = Math.min(
    d.until,
    +row.expires,
    p.workerUntil - 60000,
    p.intakeUntil - 60000,
    p.certificateUntil,
    p.observed + Math.min(300, p.dnsTTL) * 1000,
    now + 120000,
  );
  requireState(end >= r.until);
  return r.until;
}
const busy = new WeakSet();
export async function extend(
  db,
  checked,
  current,
  trust,
  head,
  confirming = false,
) {
  requireState(
    typeof db.totalCount !== "number" && !busy.has(db),
    "Dedicated connection required",
  );
  busy.add(db);
  try {
    return await extendTransaction(
      db,
      checked,
      current,
      trust,
      head,
      confirming,
    );
  } finally {
    busy.delete(db);
  }
}
async function extendTransaction(
  db,
  checked,
  current,
  trust,
  head,
  confirming,
) {
  const { d, proof } = checked;
  await db.query("begin");
  try {
    const { permission } = checked;
    // The definer function compares the installed grant and primary intake
    // under the inventory and scope locks. Never give a timer hm_platform.
    const {
      rows: [row],
    } = await db.query(
      confirming
        ? "select * from hc_control.confirm_lease($1,$2,$3,$4,$5)"
        : "select * from hc_control.renew_lease($1,$2,$3,$4,$5)",
      [
        fingerprint(d),
        proof.binding,
        new Date(permission.previous),
        new Date(permission.until),
        fingerprint(checked),
      ],
    );
    const latest = {
      phase: "committed",
      digest: row.inventory,
      generation: row.sequence,
    };
    requireState(
      fingerprint(row.witness) === proof.witness && proof.intake <= +row.intake,
    );
    // A wait on the previous confirmation or a slow response must not let
    // either controller cross the old lease, head, or intake deadline.
    const {
      rows: [time],
    } = await db.query("select clock_timestamp() as at");
    const now = +time.at;
    requireState(now >= +row.at_time && Math.abs(Date.now() - now) <= 2000);
    match(head, trust, current, latest, now);
    const until = renewal(checked, row, now);
    await db.query("commit");
    return {
      observed: now,
      until,
      checkBy: Math.min(now + 10000, until - 5000),
    };
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}
async function main(id, action) {
  requireState(process.argv.length === 4);
  requireState(/^hc_[a-f0-9]{20}$/.test(id));
  const confirming = z.enum(["confirm", "renew"]).parse(action) === "confirm";
  const dir = "/etc/hc/" + action + "/" + id;
  const { trust, read } = readTrust(dir);
  for (const k of ["observer", "signer"])
    trust[k] = createPublicKey(
      protectedFile(dir + "/lease-" + k + ".pub", 65536, true),
    );
  const request = read("request.json");
  const d = authenticated(grant, request.owner, trust.key, trust.owner);
  const current = history(read("inventory.json"), trust, d.inventory);
  const packet = validate(request, trust, current);
  requireState(
    current.entries.some((e) => e.id === id && e.scope === packet.d.scope),
  );
  const connectionString = privateDatabase(dir),
    uri = new URL(connectionString);
  requireState(
    uri.hostname === "db." + trust.root.domain &&
      uri.pathname === "/" + trust.root.database &&
      uri.username === (confirming ? "c-" : "r-") + id &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    connectionTimeoutMillis: 2000,
    statement_timeout: 3000,
    query_timeout: 4000,
  });
  db.on("error", () => {
    console.error("LEASE_DB_LOST");
    process.exitCode = 1;
  });
  await db.connect();
  try {
    console.log(
      JSON.stringify(
        await extend(db, packet, current, trust, read("head.json"), confirming),
      ),
    );
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await main(process.argv[2], process.argv[3]).catch(() => {
    console.error("Renewal held. Check epoch, intake and signed observations.");
    process.exitCode = 1;
  });
