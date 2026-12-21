import { type App } from "../access/registry.js";
import { Vault } from "../access/vault.js";
import { legacyBinding, evidenceRoute } from "../messages/render.js";
import { evidenceTransition } from "../messages/transitions.js";
import { type Row, type Tx, columns, move } from "./transaction.js";
import type { Feedback } from "../../contracts/provider.js";
export async function persistFeedback(
  t: Tx,
  app: App,
  vault: Vault,
  e: Feedback,
) {
  const { db, s } = t;
  if (!e.receiptId || !e.attemptId) return "unmatched" as const;
  const r = (
    await db.query<
      Row & {
        route: string;
        evidence_route: string | null;
        recipient: string;
        receipt: string | null;
      }
    >(
      `select ${columns},route,evidence_route,recipient,receipt from hm_message where scope=$1 and attempt=$2`,
      [s, e.attemptId],
    )
  ).rows[0];
  if (
    !r ||
    (r.evidence_route === null
      ? r.route !== legacyBinding(app)
      : r.evidence_route !== evidenceRoute(app)) ||
    r.recipient !== vault.recipient(s, e.destination) ||
    (r.receipt && r.receipt !== e.receiptId) ||
    (!r.receipt && !["dispatching", "unknown"].includes(r.state))
  )
    return "unmatched" as const;
  const write = await db.query(
    "insert into hm_evidence(scope,route,event_key,message_id,kind) values ($1,$2,$3,$4,$5) on conflict do nothing",
    [s, r.evidence_route ?? r.route, e.eventKey, r.id, e.kind],
  );
  if (!write.rowCount) {
    const duplicate = await db.query(
      "select 1 from hm_evidence where scope=$1 and route=$2 and event_key=$3 and message_id=$4 and kind=$5",
      [s, r.evidence_route ?? r.route, e.eventKey, r.id, e.kind],
    );
    return duplicate.rowCount === 1
      ? ("duplicate" as const)
      : ("unmatched" as const);
  }
  if (["complaint", "hard_bounce", "suppressed"].includes(e.kind)) {
    await db.query(
      "insert into hm_suppression(scope,recipient,reason) values ($1,$2,$3) on conflict do nothing",
      [s, r.recipient, e.kind],
    );
  }

  const state = evidenceTransition(r.state, e.kind);
  if (state) await move(t, r, state, "feedback", { receipt: e.receiptId });
  return "fresh" as const;
}
