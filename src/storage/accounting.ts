import { rawAlert } from "../delivery/ses/copies.js";
import { groups, capacity } from "../access/domains.js";
import { syntheticCapacity } from "../access/capacity.js";
import type { RenderedMail } from "../../contracts/provider.js";
import { digest, type App } from "../access/registry.js";
import type { Vault } from "../access/vault.js";
import { type Tx, type Row, columns, move } from "./transaction.js";

export function safetyTags(
  app: App,
  from: string,
  to: string,
  vault: Vault,
  legacy = false,
) {
  if (!app.sharedSafety) return [];
  const { project, sender, provider } = groups(app, from);
  return ["project/" + project, "sender/" + sender, "provider/" + provider].map(
    (k) => vault.recipient("safety/" + k, legacy ? to : to.toLowerCase()),
  );
}
export async function safety(t: Tx, tags: string[], deny = false) {
  if (!tags.length) return false;
  return (
    await t.db.query<{ held: boolean }>(
      deny
        ? "select public.hm_safety($1,true) held"
        : "select public.hm_check($1) held",
      [tags],
    )
  ).rows[0]!.held;
}
// Bound the UTF-8 transfer for the current text + HTML port. Allow worst-case
// quoted-printable expansion, folding and fixed MIME/transport headers.
export function encodedBytes(mail: RenderedMail) {
  if (mail.version2)
    return (
      1024 + rawAlert(mail, mail.visible ?? { to: mail.to, cc: [] }).length
    );
  const n = Buffer.byteLength(JSON.stringify(mail));
  return 8192 + 3 * n + Math.ceil((3 * n) / 72) * 3;
}
export { capacity };
export function estimate(
  tariff: typeof syntheticCapacity.tariff,
  bytes: number,
) {
  return tariff.recipientMicros + Math.ceil(bytes / 1024) * tariff.kibMicros;
}
export async function bindReceipt(
  t: Tx,
  attempt: string,
  message: { id: string; route: string; evidence_route: string | null },
  receipt: string,
) {
  // The original message constraint spans senders on a single route. Catch
  // conflicts before a row update could abort a whole signed batch.
  const source = message.evidence_route ?? message.route;
  // Match evidence by Agent AND sender, but reserve a receipt once per Agent.
  const route = source.startsWith("zoho:")
    ? source.slice(0, source.lastIndexOf(":"))
    : source;
  const args = [t.s, attempt, route, digest(receipt)];
  const insert = await t.db.query(
    `insert into hm_attempt_receipt(scope,attempt,route,receipt_hash)
     select $1,$2,$3,$4 where not exists(
       select from hm_message where scope=$1 and route=$5 and receipt=$6 and id<>$7
     ) on conflict do nothing`,
    [...args, message.route, receipt, message.id],
  );
  if (insert.rowCount) return true;
  const known = await t.db.query(
    "select 1 from hm_attempt_receipt where scope=$1 and attempt=$2 and route=$3 and receipt_hash=$4",
    args,
  );
  if (known.rowCount) return true;
  await review(t, attempt, "receipt");
  return false;
}
export async function reserve(
  t: Tx,
  policy: NonNullable<ReturnType<typeof capacity>>,
  id: string,
  profile: string,
  mail: RenderedMail,
  bytes: number,
) {
  const { limits, tariff } = policy;
  const cost = estimate(tariff, bytes);
  return (
    await t.db.query<{ reserved: boolean }>(
      "select public.hm_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9) reserved",
      [t.s, mail.attemptId, id, profile, t.now, limits, tariff, bytes, cost],
    )
  ).rows[0]!.reserved;
}
export async function review(
  t: Tx,
  attempt: string,
  reason: "terminal" | "settlement" | "receipt" | "event",
) {
  await t.db.query(
    "insert into hm_review(scope,attempt,reason) values($1,$2,$3) on conflict do nothing",
    [t.s, attempt, reason],
  );
}
export async function resolve(
  t: Tx,
  attempt: string,
  outcome: "debit" | "release",
) {
  const decision = (
    await t.db.query<{ prior: string | null }>(
      "select public.hm_resolve($1,$2,$3,$4) prior",
      [t.s, attempt, outcome, t.now],
    )
  ).rows[0]!.prior;
  if (!decision) throw new Error("Missing attempt ledger");
  if (decision !== outcome) await review(t, attempt, "settlement");
  return decision;
}

// A proven throttle clears the job pointer. Resolve delayed contradictions
// through the scoped attempt history, even when a newer attempt is active.
export async function findAttempt(t: Tx, attempt: string, forDispatch = false) {
  return (
    await t.db.query<
      Row & {
        attempt: string | null;
        receipt: string | null;
        tries: number;
        route: string;
        evidence_route: string | null;
        recipient: string;
        safety_tags: string[];
        released: boolean;
        recorded: boolean;
        legacy?: boolean;
        payload?: Buffer;
        payload_version?: number;
      }
    >(
      `with prior as (select message_id,outcome from hm_ledger where scope=$1 and attempt=$2)
 select ${columns},attempt,receipt,tries,route,evidence_route,recipient,safety_tags,
 ${forDispatch ? "v2 is null as legacy,case when v2 is null then payload end payload,payload_version," : ""}
 exists(select 1 from prior) recorded,exists(select 1 from prior where outcome='release') released
 from hm_message where scope=$1 and id=coalesce(
 (select message_id from prior),
 (select id from hm_message where scope=$1 and attempt=$2))`,
      [t.s, attempt],
    )
  ).rows[0];
}
export async function dispute(t: Tx, r: Row, attempt: string) {
  await review(t, attempt, "settlement");
  // A cancelled retry can also be contradicted by late proof for the
  // released attempt. Keep its disposition for review and never resend.
  if (r.state === "retry_wait" || r.state === "cancelled")
    await move(t, r, "unknown", "reconciliation", { attempt });
}
