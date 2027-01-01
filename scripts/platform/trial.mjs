// Restricted controller on A. Never submit mail, activate a binding or grant a lease.
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { policy } from "../../dist/src/access/control.js";
import { evidenceRoute } from "../../dist/src/messages/render.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { transaction, verifyOwner } from "../deploy.mjs";
import { readTrust } from "./apply.mjs";
import {
  approved,
  checkRecords,
  tasks,
  trial,
  verifyEvidence,
} from "./qualification.mjs";
import { release } from "./release.mjs";
import { match } from "./supervisor.mjs";
import {
  authenticated,
  hash,
  inspect,
  requireState,
  serial,
} from "./inventory.mjs";

// A v2 acceptance receipt must name exactly this single primary recipient.
const admitted = `exists(select from hm_submission s where s.scope=m.scope and s.intent=m.intent
 and s.fingerprint=m.fingerprint and s.receipt->>'id'=m.v2->>'submission'
 and s.receipt->'recipients'=jsonb_build_array(jsonb_build_object(
   'role','to','index',0,'messageId',m.id,'state','queued','revision',1)))`;

export async function record(db, packet, c, now) {
  const { d, a, next, app } = approved(packet, c, now);
  checkRecords(a, c, (name) => c.records[name], now);
  const {
    rows: [latest],
  } = await db.query(
    "select status,decision,completed from hc_release.log order by sequence desc limit 1",
  );
  requireState(
    latest?.status === "observed" &&
      latest.completed instanceof Date &&
      +latest.completed <= a.checks.T128.at,
  );
  const observed = release.parse(latest.decision);
  requireState(
    fingerprint(observed) === a.release &&
      observed.inventory === a.inventory &&
      observed.kind === "forward" &&
      observed.previous === null &&
      observed.previousInventory === null &&
      observed.revision === a.revision &&
      observed.image === a.image &&
      observed.installation === a.installation &&
      observed.plan === a.plan &&
      observed.controller === a.controller &&
      observed.pair === a.pair &&
      observed.network === a.network &&
      observed.external === a.observer &&
      observed.vpn === c.trust.vpn &&
      observed.issued <= +latest.completed &&
      +latest.completed < observed.until,
  );
  const remaining = await checkHead(db, c, next, now);
  const first = c.admissionHead.decision.observed;
  // This archived observation preceded admission. A fresh head is checked separately.
  match(
    c.admissionHead,
    c.trust,
    next,
    {
      generation: next.decision.generation,
      digest: d.inventory,
      phase: "committed",
    },
    first,
  );
  requireState(first >= next.decision.issued && first <= d.issued);
  const { rowCount } = await db.query(
    `insert into hc_control.trials(operation,approval,inventory,scope,epoch,route,message,envelope,maximum,issued,expires)
 select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
 where clock_timestamp()>=$10 and clock_timestamp()<least($11::timestamptz,$12::timestamptz)
 and exists(select from hc_control.changes where generation=$13 and phase='committed' and digest=$14
   and updated<=$15)
 and exists(select from hm_message m join hc_control.changes i on i.digest=$3
   where m.scope=$4 and m.id=$7 and m.state='queued' and m.tries=0
   and m.deadline>=$11 and i.updated<=$17 and m.admitted between $17 and $10
   and not m.cancel_requested and not m.has_copies
   and not secondary and not content_revoked and ${admitted}
   and attempt is null and receipt is null and evidence_route=$16
   and v2 @> '{"delivery":"provider","provider":"ses","role":"to","index":0}'
   and v2->>'class' in ('transactional','notification'))
 and not exists(select from hm_message where scope=$4 and id<>$7)
 and not exists(select from hm_review where scope=$4)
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
      new Date(a.checks.T128.at),
      evidenceRoute(app),
      new Date(first),
    ],
  );
  requireState(rowCount === 1);
}
async function checkHead(db, c, state, now) {
  const {
    rows: [head],
  } = await db.query(
    "select phase,digest,generation::int,updated from hc_control.changes order by generation desc limit 1",
  );
  const deadline = match(c.head, c.trust, state, head, now);
  requireState(
    c.head.decision.observed >= state.decision.issued &&
      c.head.decision.observed >= +head.updated,
  );
  return deadline;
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
export const proofNames = [
  "recipientConfirmation",
  "delivery",
  "revocation",
  "archive",
  "zeroTraffic",
];
export async function reconcile(db, d, c, now, raw) {
  const r = result.parse(raw),
    returned = inspect(c.returned, c.trust);
  requireState(
    r.approval === fingerprint(d) &&
      r.micros <= d.maximumMicros &&
      r.returned === returned.digest &&
      !returned.entries.length &&
      returned.decision.previous === d.inventory &&
      returned.decision.issued >= d.issued &&
      returned.decision.operation !== d.operation &&
      returned.decision.issued <= now &&
      new Set([
        r.approval,
        r.returned,
        r.receipt,
        d.readiness,
        r.recipientConfirmation,
        r.delivery,
        r.revocation,
        r.archive,
        r.zeroTraffic,
      ]).size === 9,
  );
  const records = proofNames.map((task) =>
    verifyEvidence(c.proofs[task], c.trust, r.approval, task, r[task], now),
  );
  requireState(
    new Set(records.map((x) => x.record)).size === proofNames.length &&
      records.every((x) => x.at >= d.issued),
  );
  const deadline = await checkHead(db, c, returned, now);
  // A disabled gate alone can leave the caller authorized to enqueue work.
  requireState((await policy(db, d.scope)).stopped);
  const { rowCount } = await db.query(
    `update hc_control.trials set result=$8 where operation=$1 and (result is null or result=$8) and exists(select from hc_control.trials x join hm_ledger l using(scope,attempt)
 join hm_attempt_receipt a using(scope,attempt) join hm_message m on m.scope=x.scope and m.id=x.message
 join hc_control.changes prior on prior.digest=x.inventory
 join hc_control.changes returned on returned.generation=prior.generation+1
 where x.operation=$1 and x.approval=$2 and x.spent>=x.issued and x.spent<x.expires
 and x.closed<=$9 and x.spent<=$10 and x.closed>=x.spent and x.closed<=returned.updated and returned.digest=$7
 and prior.phase='committed' and returned.phase='committed' and ${admitted}
 and x.attempt=$3 and l.message_id=x.message and l.outcome='debit' and l.micros=$4
 and l.created between x.issued and x.spent
 and l.recorded between date_trunc('milliseconds',x.spent) and returned.updated
 and a.receipt_hash=$5 and a.receipt_hash=encode(sha256(convert_to(m.receipt,'UTF8')),'hex')
 and a.route=m.evidence_route and m.state='delivered' and m.tries=1 and m.attempt=x.attempt
 and exists(select from hm_evidence e where e.scope=x.scope and e.message_id=x.message
   and e.kind='delivered' and e.route=a.route and e.attempt=x.attempt
   and e.event_key=encode(sha256(convert_to(
     '['||to_json(x.attempt)::text||','||to_json(m.receipt)::text||',"delivered"]','UTF8')),'hex')
   and e.received_at between x.spent and returned.updated)
 and exists(select from hm_control c where c.scope=x.scope and c.action='stop'
   and c.recorded between x.spent and returned.updated)
 and clock_timestamp()<$6
 and not exists(select from hm_gate where scope=x.scope and enabled)
 and not exists(select from hm_message other where other.scope=x.scope and other.id<>x.message
   and other.state<>'cancelled')
 and not exists(select from hm_review where scope=x.scope)
 and not exists(select from hm_ledger other where other.scope=x.scope and other.attempt<>x.attempt))`,
    [
      d.operation,
      r.approval,
      r.attempt,
      r.micros,
      r.receipt,
      new Date(deadline),
      r.returned,
      fingerprint(r),
      new Date(returned.decision.issued),
      new Date(Math.min(...records.map((x) => x.at))),
    ],
  );
  requireState(rowCount === 1);
  return fingerprint(r);
}
async function run(action) {
  requireState(
    process.argv.length === 3 &&
      ["close", "install", "reconcile"].includes(action),
  );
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
  db.on("error", () => {
    process.exitCode = 1;
    console.error("Trial database connection lost");
  });
  await db.connect();
  let resultHash;
  try {
    await verifyOwner(db, trust.root);
    await transaction(db, async () => {
      await db.query("select set_config('hodeconnect.scope',$1,true)", [
        d.scope,
      ]);
      const {
        rows: [row],
      } = await db.query(
        "select clock_timestamp() at where not pg_is_in_recovery() and pg_try_advisory_xact_lock_shared(42107,1)",
      );
      requireState(row && Math.abs(Date.now() - row.at) <= 2000);
      // Serialize admission, late feedback and scope controls with this check.
      await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
        d.scope,
      ]);
      if (action === "close") return close(db, d);
      const context = { trust, head: read("head.json") };
      if (action === "install")
        return record(
          db,
          packet,
          {
            ...context,
            records: Object.fromEntries(
              [
                "release.json",
                ...tasks.map((t) => "evidence/" + t + ".json"),
              ].map((name) => [name, read(name)]),
            ),
            admissionHead: read("admission-head.json"),
            empty: read("empty.json"),
            acceptance: read("platform.json"),
            installed: read("inventory.json"),
          },
          +row.at,
        );
      requireState(action === "reconcile");
      resultHash = await reconcile(
        db,
        d,
        {
          ...context,
          returned: read("returned.json"),
          proofs: Object.fromEntries(
            proofNames.map((t) => [t, read("evidence/" + t + ".json")]),
          ),
        },
        +row.at,
        read("result.json"),
      );
    });
  } finally {
    await db.end();
  }
  console.log(action, resultHash ?? fingerprint(d));
}
if (import.meta.main)
  await run(process.argv[2]).catch(() => {
    console.error(
      "Deneme doğrulanmadı. Gönderimi durdurun ve defterleri uzlaştırın.",
    );
    process.exitCode = 1;
  });
