import { columns, move, type Row, type Tx } from "./transaction.js";
import { retentionDays } from "../messaging/policy.js";

const day = 86400000;
const batch = 100;

export async function expire(t: Tx) {
  const { db, s, now } = t;
  const { rows } = await db.query<Row>(
    `select ${columns} from hm_message where scope=$1 and
  ((state in ('scheduled','queued','retry_wait') and deadline<=$2)
   or (state='dispatching' and (changed<=$3 or deadline<=$2)))
   order by deadline,id limit $4`,
    [s, now, new Date(+now - 60000), batch],
  );
  for (const r of rows) {
    if (r.state === "dispatching")
      await move(t, r, "unknown", "reconciliation");
    else await move(t, r, "expired", "expiry");
  }
  return rows.length;
}

// An older event may follow a newer one when the wall clock moves backwards.
// Only delete the contiguous eligible prefix, never skip over a retained row.
export async function prune({ db, s, now, floor }: Tx, mixed = false) {
  await db.query(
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
  const messages = await db.query(
    `with purge as (
   select id from hm_message where scope=$1 and admitted<=$2
   and (($4::boolean is false and v2 is null) or
        (admitted<=$5 and changed<=$5 and (v2 is null or deadline<=$6)))
   and state in ('delivered','bounced','complained','suppressed','failed','expired','cancelled')
   order by admitted,id limit $3
 ) delete from hm_message m using purge p where m.scope=$1 and m.id=p.id`,
    [s, new Date(+now - 30 * day), batch, mixed, cutoff, now],
  );
  await db.query(
    `delete from hm_submission where scope=$1 and intent in(
      select intent from hm_submission x where scope=$1 and created<=$2
      and not exists(select from hm_message m where m.scope=x.scope and m.v2 is not null
                     and m.v2->>'submission'=x.receipt->>'id')
      order by created,intent limit $3)`,
    [s, cutoff, batch],
  );
  return { events: deleted.rows.length, messages: messages.rowCount ?? 0 };
}
