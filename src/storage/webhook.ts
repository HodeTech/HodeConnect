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
    `select payload_hash=$3 identical from hm_webhook where scope=$1 and request_hash=$2 order by (payload_hash=$3) desc limit 1`,
    [s, requestHash, payloadHash],
  );
  if (prior.rows[0]?.identical) return ["duplicate" as const];
  const results: (
    "fresh" | "duplicate" | "invalid" | "conflict" | "unmatched"
  )[] = [];
  if (prior.rowCount) results.push("conflict" as const);
  else
    for (const fact of items) {
      results.push(
        fact
          ? await persistFeedback(t, app, vault, fact, fact.source)
          : ("invalid" as const),
      );
    }
  await db.query(
    "insert into hm_webhook(scope,request_hash,payload_hash,results) values($1,$2,$3,$4)",
    [s, requestHash, payloadHash, results],
  );
  return results;
}
