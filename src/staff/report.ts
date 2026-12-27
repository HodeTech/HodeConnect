import type { Pool } from "pg";
import { z } from "zod";
import { leaseRoute } from "../messages/render.js";
import { Denied } from "./common.js";
import { scope, type App } from "../access/registry.js";

const invoice = z.strictObject({
  scope: z.string(),
  start: z.string(),
  end: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  revision: z.int().positive(),
  total: z.int().nonnegative(),
  adjustment: z.int(),
});
type Cost = { currency: string; debit: string; held: string; attempts: number };
export function reconcile(
  costs: Cost[],
  raw: unknown,
  s: string,
  start: string,
  end: string,
) {
  const invoices = new Map<string, z.infer<typeof invoice>>();
  const revisions = new Map<string, z.infer<typeof invoice>>();
  for (const row of z.array(invoice).max(128).parse(raw)) {
    if (row.scope !== s || row.start !== start || row.end !== end) continue;
    const key = row.currency + row.revision;
    const prior = revisions.get(key);
    if (
      prior &&
      prior.revision === row.revision &&
      (prior.total !== row.total || prior.adjustment !== row.adjustment)
    )
      throw new Denied(409);
    revisions.set(key, row);
    if (row.revision > (invoices.get(row.currency)?.revision ?? 0))
      invoices.set(row.currency, row);
  }
  const currencies = new Set([
    ...costs.map((c) => c.currency),
    ...invoices.keys(),
  ]);
  return [...currencies]
    .sort((a, b) => a.localeCompare(b, "en"))
    .map((currency) => {
      const cost = costs.find((c) => c.currency === currency) ?? {
        currency,
        debit: "0",
        held: "0",
        attempts: 0,
      };
      const bill = invoices.get(currency);
      return {
        ...cost,
        invoiced: bill?.total ?? null,
        adjustment: bill?.adjustment ?? null,
        revision: bill?.revision ?? null,
        difference: bill
          ? String(
              BigInt(bill.total) - BigInt(bill.adjustment) - BigInt(cost.debit),
            )
          : null,
      };
    });
}

const cohort = `with facts as (
 select m.id,m.state,m.admitted,m.initial_due as due,m.changed,m.profile,
   l.accepted,l.first_at,l.transport,l.disputed,(e.delivered or m.state='delivered') delivered,e.complaint,e.bounce,e.soft,e.suppressed,e.missing
 from hm_message m left join lateral (
 select bool_or(outcome='debit') accepted,min(created) first_at,
 min(m.acknowledged_at-a.created) filter(where outcome='debit' and a.attempt=m.attempt and m.acknowledged_at>=a.created) transport,
 bool_or(exists(select 1 from hm_review v where v.scope=a.scope and v.attempt=a.attempt)) disputed
 from hm_ledger a where a.scope=m.scope and a.message_id=m.id
 ) l on true left join lateral (
 select bool_or(kind='delivered') delivered,bool_or(kind='complaint') complaint,
 bool_or(kind='hard_bounce') bounce,bool_or(kind='soft_bounce') soft,bool_or(kind='suppressed') suppressed,bool_or(occurred_at is null or received_at is null) missing
 from hm_evidence where scope=m.scope and message_id=m.id
 ) e on true where m.scope=$1 and admitted >= $2 and admitted < $3
)
select count(*)::int admitted,
 count(*) filter(where accepted)::int accepted,
 count(*) filter(where delivered)::int delivered,
 count(*) filter(where complaint)::int complaints,
 count(*) filter(where bounce)::int bounces,
 count(*) filter(where soft)::int soft_bounces,
 count(*) filter(where suppressed or state='suppressed')::int suppressed,
 count(*) filter(where disputed or missing or state in ('submitted','unknown','delayed','dispatching')
   or (delivered or complaint or bounce or soft or suppressed) and accepted is not true)::int incomplete,
 count(*) filter(where disputed)::int disputed,
 count(*) filter(where accepted and transport is null)::int missing_ack,
 count(*) filter(where state='submitted')::int submitted,
 count(*) filter(where state='unknown')::int unknown,
 count(*) filter(where first_at is not null and due is null)::int missing_ready,
 count(*) filter(where state='delayed')::int delayed,
 count(*) filter(where state='expired')::int expired,
 count(*) filter(where state='failed')::int failed,
 count(*) filter(where state='cancelled')::int cancelled,
 count(*) filter(where state in ('queued','scheduled','retry_wait','dispatching'))::int pending,
 max(extract(epoch from (transaction_timestamp()-changed))) filter(where state in ('unknown','delayed'))::float8 oldest,
 percentile_disc(array[0.5,0.95,0.99]) within group(order by extract(epoch from (first_at-due))::float8*1000) filter(where first_at>=due) queue,
 percentile_disc(array[0.5,0.95,0.99]) within group(order by extract(epoch from transport)::float8*1000) handoff
from facts`;
const billing = `select tariff->>'currency' currency,
 coalesce(sum(micros) filter(where outcome='debit'),0)::text debit,
 coalesce(sum(micros) filter(where outcome is null),0)::text held,
 count(*) filter(where outcome='debit')::int attempts
 from hm_ledger where scope=$1 and created >=$2 and created <$3 group by 1`;
async function timelineFor(db: import("pg").PoolClient, s: string, id: string) {
  const { rows } = await db.query(
    `select m.id,m.state,coalesce(u.v2->>'senderProfile',m.profile) as profile,m.revision,m.admitted,m.changed,m.due,m.deadline
      from hm_message m left join hm_usage_message u using(scope,id) where m.scope=$1 and m.id=$2`,
    [s, id],
  );
  if (!rows[0]) throw new Denied(404);
  const timeline = await db.query(
    "select kind,occurred_at,received_at from hm_evidence where scope=$1 and message_id=$2 order by received_at desc nulls last, occurred_at desc nulls last, kind limit 51",
    [s, id],
  );
  return {
    message: rows[0],
    timeline: timeline.rows.slice(0, 50),
    truncated: timeline.rows.length > 50,
  };
}

function invoiceCosts(
  rows: Cost[],
  invoices: unknown,
  s: string,
  start: string,
  end: string,
) {
  let costs,
    invoiceError = false;
  try {
    costs = reconcile(rows, invoices, s, start, end);
  } catch (e) {
    if (!(e instanceof z.ZodError || e instanceof Denied)) throw e;
    invoiceError = true;
    costs = reconcile(rows, [], s, start, end);
  }
  return { costs, invoiceError };
}
function feedStatus(app: App, heartbeat: number | undefined, now: number) {
  if (app.route.type === "sink") return "synthetic";
  if (heartbeat === undefined) return "missing";
  return heartbeat > now || now - heartbeat > 30000 ? "stale" : "current";
}
export async function read(
  pool: Pool,
  app: App,
  request: { days: 1 | 7 | 30; id?: string; finance?: boolean },
  invoices: unknown = [],
  heartbeat?: number,
) {
  const db = await pool.connect(),
    s = scope(app);
  let discard = false;
  try {
    await db.query("begin isolation level repeatable read read only");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    if (request.id) return await timelineFor(db, s, request.id);
    const instant: Date = (
      await db.query("select transaction_timestamp() as snapshot_at")
    ).rows[0].snapshot_at;
    const start = new Date(
        Date.UTC(
          instant.getUTCFullYear(),
          instant.getUTCMonth(),
          instant.getUTCDate() + 1 - request.days,
        ),
      ).toISOString(),
      end = new Date(Date.parse(start) + request.days * 86400000).toISOString();
    const args = [s, start, end];
    const { rows } = await db.query<Cost>(billing, args);
    const range = { start, end, asOf: instant.toISOString() };
    if (request.finance)
      return { ...range, ...invoiceCosts(rows, invoices, s, start, end) };
    const summary = (await db.query(cohort, args)).rows[0];
    const arrivals = await db.query(
      `select (received_at at time zone 'UTC')::date::text as day,kind,count(*)::int count,
  min(occurred_at) as first_event,max(received_at) as last_receipt
  from hm_evidence where scope=$1 and received_at>=$2 and received_at<$3 group by 1,2 order by 1 desc,2`,
      args,
    );
    const ages = await db.query(
      `select coalesce(u.v2->>'senderProfile',m.profile) as profile,m.state,count(*)::int count,floor(max(extract(epoch from (transaction_timestamp()-m.changed))))::int seconds
      from hm_message m left join hm_usage_message u using(scope,id)
      where m.scope=$1 and m.admitted>=$2 and m.admitted<$3 and m.state in ('unknown','expired','delayed','submitted','failed','queued','dispatching','retry_wait','scheduled') group by 1,2 order by seconds desc,profile,state`,
      args,
    );
    if (app.route.type !== "sink" && heartbeat === undefined) {
      const status = await db.query(
        "select checked from hm_intake where scope=$1 and route=$2 and healthy",
        [s, leaseRoute(app)],
      );
      if (status.rows[0]) heartbeat = +status.rows[0].checked;
    }
    const feed = feedStatus(app, heartbeat, +instant);
    const rate =
      summary.accepted &&
      !summary.incomplete &&
      !["missing", "stale"].includes(feed)
        ? summary.delivered / summary.accepted
        : null;
    return {
      ...range,
      costs: rows,
      simulator: app.route.type === "ses-simulator",
      summary,
      rate,
      feed,
      arrivals: arrivals.rows,
      ages: ages.rows,
      complaintRate:
        rate === null ? null : summary.complaints / summary.accepted,
      bounceRate: rate === null ? null : summary.bounces / summary.accepted,
    };
  } finally {
    try {
      await db.query("rollback");
    } catch {
      discard = true;
    }
    db.release(discard);
  }
}
