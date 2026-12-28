import { columns, move, type Row, type Tx } from "./transaction.js";
import { retentionDays } from "../messaging/policy.js";

const day = 86400000;
const batch = 100;

export async function expire(t: Tx) {
  const { db, s, now } = t;
  const { rows } = await db.query<Row & { content_revoked: boolean }>(
    `select ${columns},content_revoked from hm_message where scope=$1 and
  ((state in ('scheduled','queued','retry_wait') and (deadline<=$2 or content_revoked))
   or (state='dispatching' and (changed<=$3 or deadline<=$2)))
   order by deadline,id limit $4`,
    [s, now, new Date(+now - 60000), batch],
  );
  for (const r of rows) {
    if (r.state === "dispatching")
      await move(t, r, "unknown", "reconciliation");
    else if (r.content_revoked) await move(t, r, "failed", "policy");
    else await move(t, r, "expired", "expiry");
  }
  return rows.length;
}

// An older event may follow a newer one when the wall clock moves backwards.
// Only delete the contiguous eligible prefix, never skip over a retained row.
export async function prune({ db, s, now, floor, epoch }: Tx) {
  const assets = await db.query(
    `delete from hm_asset where scope=$1 and id in (
    select id from hm_asset where scope=$1 and expires<=$2 order by expires,id limit $3
  )`,
    [s, now, batch],
  );
  const deleted = await db.query<{ sequence: string }>(
    `with page as (
   select sequence, recorded from hm_event where scope=$1 and sequence>$2 order by sequence limit $3
 ), prefix as (
   select sequence from page where recorded<=$4 and
     sequence<coalesce((select min(sequence) from page where recorded>$4),9223372036854775807)
 )
 delete from hm_event e using prefix p where e.scope=$1 and e.sequence=p.sequence
 returning e.sequence`,
    [s, floor, batch, new Date(+now - 7 * day)],
  );
  const end = BigInt(floor) + BigInt(deleted.rows.length);
  if (deleted.rows.length) {
    if (!deleted.rows.every((r) => BigInt(r.sequence) <= end))
      throw new Error("Noncontiguous event prefix");
    await db.query("update hm_stream set floor=$2 where scope=$1", [
      s,
      end.toString(),
    ]);
  }
  // A scheduled envelope may become billable long after admission. Keep its
  // dimensions through the reporting period following the last transition.
  // Keep the entire v2 group cancellable while a sibling can still dispatch.
  const cutoff = new Date(+now - retentionDays * day);
  if (s.endsWith("/development") && epoch === undefined)
    await db.query(
      `delete from hm_webhook where scope=$1 and (request_hash,payload_hash) in
    (select request_hash,payload_hash from hm_webhook where scope=$1 and received<$2 order by received limit $3)`,
      [s, cutoff, batch],
    );
  else if (epoch !== undefined)
    await db.query("select public.hm_prune_webhooks()");
  const messages = await db.query(
    `with eligible as (
       select id, admitted, v2->>'submission' as grp from hm_message where scope=$1
       and state in ('delivered','bounced','complained','suppressed','failed','expired','cancelled')
       and admitted<=$2 and changed<=$2 and deadline<=$4 and (v2 is null or not exists (select from hm_message x where x.scope=$1 and x.v2 is not null
           and x.v2->>'submission'=hm_message.v2->>'submission'
           and (x.changed>$2 or x.deadline>$4 or x.admitted>$2 or x.state not in
              ('delivered','bounced','complained','suppressed','failed','expired','cancelled'))))
     ), checked as not materialized (
       select *, grp is not null and not exists (
         select from hm_submission h where h.scope=$1 and h.receipt->>'id'=grp
       ) as orphan from eligible
     ), candidates as (
       select id,grp from checked where not orphan order by admitted,id limit $3
     ), removed as (
       delete from hm_submission where scope=$1 and created<=$2 and receipt->>'id' in (select grp from candidates)
       returning receipt->>'id' as grp
     ), deleted as (delete from hm_message where scope=$1 and
       ((v2 is null and id in(select id from candidates where grp is null))
       or (v2 is not null and v2->>'submission' in(select grp from removed))) returning id)
     select (select count(*)::int from deleted) as n, exists (
       select from (select orphan from checked order by admitted,id limit $3) page where orphan) as orphan`,
    [s, cutoff, batch, now],
  );
  await db.query(
    `delete from hm_submission where scope=$1 and intent in(
      select intent from hm_submission where scope=$1 and created<=$2 and receipt is null
      order by created,intent limit $3)`,
    [s, cutoff, batch],
  );
  return {
    orphan: messages.rows[0].orphan as boolean,
    events: deleted.rows.length,
    messages: messages.rows[0].n as number,
    assets: assets.rowCount ?? 0,
  };
}
