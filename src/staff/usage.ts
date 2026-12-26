import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import {
  dimension,
  dimensionsSql,
  rules,
  zone,
  type Rule,
} from "../messaging/quota.js";
import { slug } from "../messaging/settings.js";
import { Denied } from "./common.js";

export const period = z.strictObject({
  action: z.literal("usage"),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  zone,
  basis: z.enum(["admitted", "sent", "activity"]),
  interval: z.enum(["hour", "day", "week", "month"]),
  mode: z.enum(["direct", "template", "legacy"]).optional(),
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_.-]{0,95}$/)
    .optional(),
  senderProfile: slug.optional(),
  contractVersion: z.int().positive().optional(),
  contentVersion: z.int().positive().optional(),
  compare: z.boolean().optional(),
  export: z.boolean().optional(),
});
export const simulation = z.strictObject({
  action: z.literal("simulate"),
  rules,
});
type Query = z.infer<typeof period>;
async function scoped<T>(
  pool: Pool,
  s: string,
  read: boolean,
  fn: (db: PoolClient) => Promise<T>,
) {
  const db = await pool.connect();
  try {
    await db.query(
      (read ? "begin isolation level repeatable read read only" : "begin") +
        "; set local lock_timeout='2s'; set local statement_timeout='5s'",
    );
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
async function latest(db: PoolClient, s: string) {
  const { rows } = await db.query(
    "select revision,rules,recorded from hm_rules where scope=$1 order by revision desc limit 1",
    [s],
  );
  return {
    revision: rows[0]?.revision ?? 0,
    recorded: rows[0]?.recorded ?? null,
    rules: rules.parse(rows[0]?.rules ?? []),
  };
}
async function verifyZones(db: PoolClient, list: Rule[]) {
  const names = new Set<string>();
  for (const r of list) {
    if ("calendar" in r.period) names.add(r.period.zone);
    if (r.hours) names.add(r.hours.zone);
  }
  if (
    names.size &&
    (
      await db.query("select name from pg_timezone_names where name=any($1)", [
        [...names],
      ])
    ).rowCount !== names.size
  )
    throw new Denied(422, "zone");
}
export async function applyRules(
  pool: Pool,
  s: string,
  actor: string,
  revision: number,
  next: Rule[],
) {
  return scoped(pool, s, false, async (db) => {
    await verifyZones(db, next);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [s]);
    const head = await latest(db, s);
    if (head.revision !== revision) throw new Denied(409, "revision");
    await db.query(
      "insert into hm_rules(scope,revision,rules,actor) values($1,$2,$3,$4)",
      [s, revision + 1, JSON.stringify(next), actor],
    );
    return { revision: revision + 1 };
  });
}
async function counters(db: PoolClient, list: Rule[]) {
  const results = [];
  for (const r of list) {
    const p = r.period;
    const result = (
      await db.query("select public.hm_rule_usage($1,$2,$3,$4,$5,$6) as used", [
        dimension(r),
        r.measure,
        !!r.recipient,
        "seconds" in p ? p.seconds : null,
        "calendar" in p ? p.calendar : null,
        "calendar" in p ? p.zone : null,
      ])
    ).rows[0];
    results.push({
      ...r,
      used: result.used,
      reached: BigInt(result.used) >= BigInt(r.limit),
    });
  }
  return results;
}
export async function previewRules(pool: Pool, s: string, next: Rule[]) {
  return scoped(pool, s, true, async (db) => {
    await verifyZones(db, next);
    const head = await latest(db, s);
    return {
      scope: s,
      revision: head.revision,
      rules: await counters(db, next),
    };
  });
}
// Aggregate the ledger by envelope before joining feedback. A retry or
// duplicate evidence must never multiply recipients, debits or attempts.
async function series(db: PoolClient, s: string, q: Query, finance: boolean) {
  const range = (col: string) => col + ">=$2 and " + col + "<$3";
  const activity = q.basis === "activity";
  const first = q.basis === "sent" ? "l.sent" : "m.admitted";
  const filter = activity ? "" : "and " + range(first);
  const charged = activity ? " and " + range("a.created") : "";
  const bucket = (x: string) => "date_trunc($4," + x + ",$5)";
  const sql = `with facts as (
 select m.id, m.v2->>'submission' intent,m.state,m.admitted,${dimensionsSql} d,m.template_id,m.template_version,
 l.sent, l.attempts,l.debit,l.held,e.delivered,e.bounced,e.complained,e.uncertain,
 ${first} as anchor
 from hm_message m cross join lateral (
 select min(a.created) filter(where outcome='debit') sent,
 count(*) filter(where true ${charged}) attempts,
 sum(micros) filter(where outcome='debit' ${charged}) debit,
 sum(micros) filter(where outcome is null ${charged}) held
 from hm_ledger a where a.scope=m.scope and a.message_id=m.id
 ) l cross join lateral (
 select min(occurred_at) filter(where kind='delivered') delivered,
 min(occurred_at) filter(where kind='hard_bounce') bounced,
 min(occurred_at) filter(where kind='complaint') complained,
 bool_or(occurred_at is null) uncertain from hm_evidence
 where scope=m.scope and message_id=m.id
 )e where m.scope=$1 ${filter} and ${dimensionsSql} @> $6::jsonb
 and ($7::text is null or coalesce(m.v2->>'key',m.template_id)=$7)
 ), points as (
 select intent,d->>'mode' mode,coalesce(d->>'key',template_id) family,d->>'contractVersion' contract,
 coalesce(d->>'contentVersion',template_version::text) content,d->>'senderProfile' sender,d->>'resolvedLocale' locale,
 ${activity ? `p.kind,${bucket("p.at")} bucket,p.attempts,p.debit,p.held` : `'all' kind,${bucket("anchor")} bucket,attempts,debit,held`},
 sent,delivered,bounced,complained,uncertain,state
 from facts f
 ${
   activity
     ? `cross join lateral (
 select kind, instant as at,0::numeric attempts,0::numeric debit,0::numeric held from
 (values ('admitted',admitted),('sent',sent),('delivered',delivered),('bounced',bounced),('complained',complained)) v(kind,instant)
 where ${range("instant")}
 union all select 'ledger',a.created,1,case when outcome='debit' then micros else 0 end,case when outcome is null then micros else 0 end
 from hm_ledger a where a.scope=$1 and a.message_id=f.id and ${range("a.created")}
 )p`
     : ""
 }
 )
 select grouping(mode,bucket) as level,mode,family,contract,content,sender,locale,bucket,
 count(distinct intent) filter(where kind in ('all','admitted'))::int intents,
 count(*) filter(where kind in ('all','admitted'))::int admitted,
 count(*) filter(where kind='sent' or kind='all' and sent is not null)::int sent,
 count(*) filter(where kind='delivered' or kind='all' and (delivered is not null or state='delivered'))::int delivered,
 count(*) filter(where kind='bounced' or kind='all' and (bounced is not null or state='bounced'))::int bounced,
 count(*) filter(where kind='complained' or kind='all' and (complained is not null or state='complained'))::int complained,
 count(*) filter(where kind='all' and state='suppressed')::int suppressed,
 count(*) filter(where kind='all' and (uncertain or state in ('unknown','delayed')))::int uncertain,
 count(*) filter(where kind='all' and state in ('queued','retry_wait','scheduled','dispatching'))::int pending,
 count(*) filter(where kind='all' and state in ('failed','expired','cancelled'))::int stopped,
 coalesce(sum(attempts),0)::int attempts
 ${finance ? ",coalesce(sum(debit),0)::text debit,coalesce(sum(held),0)::text held" : ""}
 from points group by grouping sets((),(bucket),(mode,family,contract,content,sender,locale))
 order by level desc,bucket,mode,family,contract,content,sender,locale limit 2501`;
  const { rows } = await db.query(sql, [
    s,
    q.start,
    q.end,
    q.interval,
    q.zone,
    {
      mode: q.mode,
      senderProfile: q.senderProfile,
      contractVersion: q.contractVersion,
      contentVersion: q.contentVersion,
    },
    q.key ?? null,
  ]);
  return {
    total: rows[0],
    series: rows.filter((r) => r.level === 2),
    items: rows.filter((r) => r.level === 1).slice(0, 2500),
    partial: rows.length > 2500,
  };
}
export async function usage(pool: Pool, s: string, q: Query, role: string) {
  const span = Date.parse(q.end) - Date.parse(q.start);
  if (!(span > 0 && span <= 32 * 86400000)) throw new Denied(422, "end");
  return scoped(pool, s, true, async (db) => {
    const asOf = (
      await db.query(
        "select now() as at from pg_timezone_names where name=$1",
        [q.zone],
      )
    ).rows[0]?.at;
    if (!asOf) throw new Denied(422, "zone");
    const head = await latest(db, s);
    const admin = role === "admin";
    const report = await series(db, s, q, admin || role === "finance");
    const history = admin
      ? (
          await db.query(
            "select revision,actor,recorded,rules from hm_rules where scope=$1 order by revision desc limit 10",
            [s],
          )
        ).rows
      : [];
    return {
      scope: s,
      asOf,
      earliest: new Date(+asOf - 30 * 86400000),
      ...q,
      ...report,
      revision: head.revision,
      history,
      rules: admin ? await counters(db, head.rules) : [],
    };
  });
}
