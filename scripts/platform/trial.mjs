// Restricted controller on A. Never submit mail, activate a binding or grant a lease.
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { transaction, verifyOwner } from "../deploy.mjs";
import { readTrust } from "./apply.mjs";
import { approved, trial } from "./qualification.mjs";
import { match } from "./supervisor.mjs";
import {
  authenticated,
  hash,
  inspect,
  requireState,
  serial,
} from "./inventory.mjs";

export async function record(db, packet, c, now) {
  const { d, a, next } = approved(packet, c, now);
  const {
    rows: [release],
  } = await db.query(
    "select status,decision from hc_release.log order by sequence desc limit 1",
  );
  requireState(
    release?.status === "observed" &&
      fingerprint(release.decision) === a.release &&
      release.decision.revision === a.revision &&
      release.decision.image === a.image &&
      release.decision.installation === a.installation &&
      release.decision.plan === a.plan &&
      release.decision.controller === a.controller &&
      release.decision.pair === a.pair &&
      release.decision.network === a.network &&
      release.decision.external === a.observer,
  );
  const remaining = await checkHead(db, c, next, now);
  const { rowCount } = await db.query(
    `insert into hc_control.trials(operation,approval,inventory,scope,epoch,route,message,envelope,maximum,issued,expires)
 select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
 where clock_timestamp()>=$10 and clock_timestamp()<least($11::timestamptz,$12::timestamptz)
 and exists(select from hc_control.changes where generation=$13 and phase='committed' and digest=$14)
 and exists(select from hm_message where scope=$4 and id=$7 and state='queued' and tries=0
 and deadline>=$11 and not cancel_requested)
 and not exists(select from hm_ledger where scope=$4)`,
    [
      d.operation,
      fingerprint(d),
      d.inventory,
      d.scope,
      d.epoch,
      d.route,
      d.message,
      d.envelope,
      d.maximumMicros,
      new Date(d.issued),
      new Date(d.until),
      new Date(remaining),
      next.decision.generation - 1,
      a.inventory,
    ],
  );
  requireState(rowCount === 1);
}
async function checkHead(db, c, state, now) {
  const {
    rows: [head],
  } = await db.query(
    "select phase,digest,generation::int from hc_control.changes order by generation desc limit 1",
  );
  return match(c.head, c.trust, state, head, now);
}
export async function close(db, d) {
  // Idempotent and valid after expiry. Wait for any racing spend, keep its result.
  requireState(
    (
      await db.query(
        "update hc_control.trials set closed=coalesce(closed,clock_timestamp()) where operation=$1 and approval=$2",
        [d.operation, fingerprint(d)],
      )
    ).rowCount === 1,
  );
}
const result = z.strictObject({
  approval: hash,
  returned: hash,
  attempt: z.string().regex(/^att_[a-zA-Z0-9_-]{24}$/),
  receipt: hash,
  micros: serial,
  recipientConfirmation: hash,
  delivery: hash,
  revocation: hash,
  archive: hash,
  zeroTraffic: hash,
});
export async function reconcile(db, d, c, now, raw) {
  const r = result.parse(raw),
    returned = inspect(c.returned, c.trust);
  requireState(
    r.approval === fingerprint(d) &&
      r.micros <= d.maximumMicros &&
      r.returned === returned.digest &&
      !returned.entries.length &&
      returned.decision.previous === d.inventory &&
      new Set([
        r.recipientConfirmation,
        r.delivery,
        r.revocation,
        r.archive,
        r.zeroTraffic,
      ]).size === 5,
  );
  const deadline = await checkHead(db, c, returned, now);
  const { rowCount } = await db.query(
    `select from hc_control.trials x join hm_ledger l using(scope,attempt)
 join hm_attempt_receipt a using(scope,attempt) join hm_message m on m.scope=x.scope and m.id=x.message
 where x.operation=$1 and x.approval=$2 and x.closed is not null and x.spent is not null and
 x.attempt=$3 and l.message_id=x.message and l.outcome='debit' and l.micros=$4
 and a.receipt_hash=$5 and m.state='delivered' and clock_timestamp()<$6
 and not exists(select from hm_gate where scope=x.scope and enabled)
 and not exists(select from hm_review where scope=x.scope)
 and not exists(select from hm_ledger other where other.scope=x.scope and other.attempt<>x.attempt)`,
    [
      d.operation,
      r.approval,
      r.attempt,
      r.micros,
      r.receipt,
      new Date(deadline),
    ],
  );
  requireState(rowCount === 1);
  return fingerprint(r);
}
async function run(action) {
  const dir = "/etc/hc/trial",
    { read, trust } = readTrust(dir),
    packet = read("approval.json");
  const d = authenticated(trial, packet, trust.key, trust.owner);
  const connectionString = privateDatabase(dir),
    uri = new URL(connectionString);
  requireState(
    uri.username === "hm_migrator" &&
      uri.hostname === "db." + trust.root.domain &&
      uri.pathname === "/" + trust.root.database &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    statement_timeout: 10000,
    connectionTimeoutMillis: 3000,
    query_timeout: 11000,
  });
  await db.connect();
  let hash;
  try {
    await verifyOwner(db, trust.root);
    await transaction(db, async () => {
      await db.query("select set_config('hodeconnect.scope',$1,true)", [
        d.scope,
      ]);
      if (action === "close") return close(db, d);
      const {
        rows: [row],
      } = await db.query(
        "select clock_timestamp() at where not pg_is_in_recovery() and pg_try_advisory_xact_lock_shared(42107,1)",
      );
      requireState(row && Math.abs(Date.now() - row.at) <= 2000);
      const context = { trust, head: read("head.json") };
      if (action === "install")
        return record(
          db,
          packet,
          {
            ...context,
            empty: read("empty.json"),
            acceptance: read("platform.json"),
            installed: read("inventory.json"),
          },
          +row.at,
        );
      requireState(action === "reconcile");
      hash = await reconcile(
        db,
        d,
        { ...context, returned: read("returned.json") },
        +row.at,
        read("result.json"),
      );
    });
  } finally {
    await db.end();
  }
  console.log(action, hash ?? fingerprint(d));
}
if (import.meta.main)
  await run(process.argv[2]).catch(() => {
    console.error(
      "Deneme doğrulanmadı. Gönderimi durdurun ve defterleri uzlaştırın.",
    );
    process.exitCode = 1;
  });
