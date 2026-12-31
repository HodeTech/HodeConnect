// One scope, one primary and one previously activated epoch. No activation path.
import { createPublicKey } from "node:crypto";
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { accessWitness } from "../../dist/src/access/control.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { fingerprint, fullScope } from "../../dist/src/platform/plan.js";
import { readTrust } from "./apply.mjs";
import {
  authenticated,
  hash,
  inspect,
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
const observation = z.strictObject({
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
const endorsement = z.strictObject({
  type: z.literal("hc.lease.1"),
  proof: hash,
  previous: serial,
  until: serial,
});
export function validate(input, trust, current) {
  const d = authenticated(grant, input.owner, trust.key, trust.owner);
  const target = current.entries.find((e) => e.scope === d.scope);
  const app = current.decision.products.find(
    (p) => p.plan.scopes[0] === d.scope,
  )?.registry[0];
  requireState(
    target &&
      target.epoch === d.epoch &&
      app?.route.type === "ses-production" &&
      d.inventory === current.digest &&
      d.route === leaseRoute(app) &&
      new Set([
        trust.owner,
        trust.witnessPin,
        trust.root.solo.recoveryKey,
        d.observer,
        d.signer,
      ]).size === 5,
  );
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
      r.until > r.previous,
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
export async function extend(db, checked, current, trust, head) {
  const { d, proof } = checked;
  await db.query("begin");
  try {
    await db.query(
      "select set_config('hodeconnect.scope',$1,true),pg_advisory_xact_lock(hashtextextended($1,0))",
      [d.scope],
    );
    await db.query("select pg_advisory_xact_lock_shared(42107,1)");
    const {
      rows: [row],
    } = await db.query(
      `select g.epoch,g.enabled,g.route,g.valid_until,b.digest,b.generation,b.continuity,b.expires,b.provider_observed,b.mode,
 coalesce((select max(revision)::text from hm_control where scope=$1),'0') as revision
 from hm_gate g join lateral (select * from hm_binding where scope=g.scope order by generation desc limit 1) b on b.epoch=g.epoch
 where g.scope=$1 and current_user='hm_platform' and not pg_is_in_recovery()`,
      [d.scope],
    );
    await accessWitness(db, d.scope, proof.witness);
    const {
      rows: [latest],
    } = await db.query(
      "select generation::int,digest,phase,clock_timestamp() at from hc_control.changes order by generation desc limit 1",
    );
    const now = +latest.at;
    requireState(Math.abs(Date.now() - now) <= 2000);
    match(head, trust, current, latest, now);
    const until = renewal(checked, row, now);
    const result = await db.query(
      "select valid_until from hm_lease($1,$2,$3,true)",
      [d.epoch, d.route, new Date(until)],
    );
    requireState(+result.rows[0].valid_until === until);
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
async function main(id) {
  requireState(/^hc_[a-f0-9]{20}$/.test(id));
  const dir = "/etc/hc/renew/" + id;
  const { trust, read } = readTrust(dir);
  for (const k of ["observer", "signer"])
    trust[k] = createPublicKey(
      protectedFile(dir + "/lease-" + k + ".pub", 65536, true),
    );
  const current = inspect(read("inventory.json"), trust);
  const packet = validate(read("request.json"), trust, current);
  requireState(
    current.entries.some((e) => e.id === id && e.scope === packet.d.scope),
  );
  const connectionString = privateDatabase(dir),
    uri = new URL(connectionString);
  requireState(
    uri.hostname === "db." + trust.root.domain &&
      uri.pathname === "/" + trust.root.database &&
      uri.username === "hm_platform" &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    connectionTimeoutMillis: 2000,
    statement_timeout: 3000,
    query_timeout: 4000,
  });
  await db.connect();
  try {
    console.log(
      JSON.stringify(
        await extend(db, packet, current, trust, read("head.json")),
      ),
    );
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await main(process.argv[2]).catch(() => {
    console.error("Renewal held. Check epoch, intake and signed observations.");
    process.exitCode = 1;
  });
