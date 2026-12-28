import type { EvidenceBatch } from "../delivery/zoho/events.js";
import type { App } from "../access/registry.js";
import type { Vault } from "../access/vault.js";
import type { Tx } from "./transaction.js";
import { persistFeedback } from "./feedback.js";

// The caller holds the same scope stream lock as dispatch and settlement.
// Only emit the returned metrics after the whole batch commits.
export async function persistBatch(
  t: Tx,
  app: App,
  vault: Vault,
  batch: EvidenceBatch,
) {
  const { requestHash, payloadHash, items } = batch;
  const { db, s } = t;
  const prior = await db.query(
    `select payload_hash=$3 identical, results from hm_webhook where scope=$1 and request_hash=$2 order by (payload_hash=$3) desc limit 1`,
    [s, requestHash, payloadHash],
  );
  if (prior.rows[0]?.identical)
    return prior.rows[0].results.includes("conflict")
      ? ["conflict" as const]
      : ["duplicate" as const];
  const results: (
    "fresh" | "duplicate" | "invalid" | "conflict" | "unmatched"
  )[] = [];
  if (prior.rowCount) results.push("conflict" as const);
  else {
    // Match the admission lock order across scopes. Lock every affected
    // safety tag before the first item can settle a shared capacity pool.
    const restrictions = items.flatMap((f) =>
      f && (f.kind === "hard_bounce" || f.kind === "complaint")
        ? [f.attemptId]
        : [],
    );
    if (app.sharedSafety && restrictions.length)
      await db.query(
        `with ordered as materialized (
        select distinct unnest(m.safety_tags) tag from hm_message m
        join hm_ledger l on l.scope=m.scope and l.message_id=m.id
        where l.scope=$1 and l.attempt=any($2::text[])
      ) select public.hm_safety(array[tag],false) from ordered order by tag`,
        [s, restrictions],
      );
    for (const fact of items) {
      results.push(
        fact
          ? await persistFeedback(t, app, vault, fact, fact.source)
          : ("invalid" as const),
      );
    }
  }
  await db.query(
    "insert into hm_webhook(scope,request_hash,payload_hash,results) values($1,$2,$3,$4)",
    [s, requestHash, payloadHash, results],
  );
  return results;
}
