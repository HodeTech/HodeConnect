import {
  bindReceipt,
  findAttempt,
  dispute,
  safety,
  review,
  resolve,
} from "./accounting.js";
import { type App } from "../access/registry.js";
import { Vault } from "../access/vault.js";
import { legacyBinding, evidenceRoute } from "../messages/render.js";
import { evidenceTransition } from "../messages/transitions.js";
import { type Tx, move } from "./transaction.js";
import type { Feedback } from "../../contracts/provider.js";
function matchesRoute(
  app: App,
  r: { evidence_route: string | null; route: string },
  source?: string,
) {
  if (source !== undefined) return r.evidence_route === source;
  return r.evidence_route === null
    ? r.route === legacyBinding(app)
    : r.evidence_route === evidenceRoute(app);
}
export async function persistFeedback(
  t: Tx,
  app: App,
  vault: Vault,
  e: Feedback,
  verifiedSource?: string,
) {
  const { db, s } = t;
  if (!e.receiptId || !e.attemptId) return "unmatched" as const;
  const r = await findAttempt(t, e.attemptId);
  if (
    !r ||
    !matchesRoute(app, r, verifiedSource) ||
    (r.recipient !== vault.recipient(s, e.destination) &&
      r.recipient !== vault.recipient(s, e.destination.toLowerCase())) ||
    (!r.released && !r.receipt && !["dispatching", "unknown"].includes(r.state))
  )
    return "unmatched" as const;
  if (r.attempt === e.attemptId && r.receipt && r.receipt !== e.receiptId) {
    await review(t, e.attemptId, "receipt");
    return "unmatched" as const;
  }
  const route = r.evidence_route ?? r.route;
  // Scoped writers hold the stream lock. Reject reused evidence keys before
  // pinning a new receipt, including a collision on the same message.
  const previous = await db.query<{ same: boolean }>(
    "select message_id=$4 and kind=$5 and (attempt is null or attempt=$6) same from hm_evidence where scope=$1 and route=$2 and event_key=$3",
    [s, route, e.eventKey, r.id, e.kind, e.attemptId],
  );
  if (previous.rowCount && !previous.rows[0]!.same) {
    await review(t, e.attemptId, "event");
    return "unmatched" as const;
  }
  if (!(await bindReceipt(t, e.attemptId, r, e.receiptId))) {
    if (r.released) await dispute(t, r, e.attemptId);
    return "unmatched" as const;
  }
  if (previous.rowCount) return "duplicate" as const;
  await db.query(
    "insert into hm_evidence(scope,route,event_key,message_id,kind,attempt,occurred_at) values ($1,$2,$3,$4,$5,$6,$7)",
    [s, route, e.eventKey, r.id, e.kind, e.attemptId, e.occurredAt],
  );
  await recordSuppression(
    t,
    r,
    e,
    vault.recipient(s, e.destination.toLowerCase()),
  );

  if (r.released) {
    await dispute(t, r, e.attemptId);
    return "fresh" as const;
  }
  await settleEvidence(t, r, e);
  return "fresh" as const;
}
async function recordSuppression(
  t: Tx,
  r: NonNullable<Awaited<ReturnType<typeof findAttempt>>>,
  e: Feedback,
  canonical: string,
) {
  const { db, s } = t;
  if (["complaint", "hard_bounce", "suppressed"].includes(e.kind)) {
    await safety(
      t,
      e.kind === "suppressed"
        ? r.safety_tags.slice(2)
        : r.safety_tags.slice(0, 2),
      true,
    );
    await db.query(
      "insert into hm_suppression(scope,recipient,reason) select $1,unnest($2::text[]),$3 on conflict do nothing",
      [s, [r.recipient, canonical], e.kind],
    );
  }
}
const terminal = new Set([
  "delivered",
  "bounced",
  "failed",
  "suppressed",
  "complained",
]);
async function settleEvidence(
  t: Tx,
  r: NonNullable<Awaited<ReturnType<typeof findAttempt>>>,
  e: Feedback,
) {
  const final = evidenceTransition("dispatching", e.kind);
  // Completed pre-006 messages can have a receipt without a ledger.
  // Preserve late complaints and flag the missing financial history.
  if (!r.recorded && r.receipt && terminal.has(r.state))
    await review(t, e.attemptId, "settlement");
  else await resolve(t, e.attemptId, "debit");
  if (
    final &&
    terminal.has(final) &&
    terminal.has(r.state) &&
    r.state !== final &&
    !(r.state === "delivered" && final === "complained") &&
    !(r.state === "complained" && final === "delivered")
  )
    await review(t, e.attemptId, "terminal");
  const state = evidenceTransition(r.state, e.kind);
  if (state) await move(t, r, state, "feedback", { receipt: e.receiptId });
}
