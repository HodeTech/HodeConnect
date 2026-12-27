import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import {
  notification,
  dimension,
  match,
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
  delivery: z.enum(["synthetic", "provider"]).optional(),
  mode: z.enum(["direct", "template", "legacy"]).optional(),
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_.-]{0,95}$/)
    .optional(),
  classification: notification.optional(),
  senderProfile: slug.optional(),
  locale: z.string().min(1).max(255).optional(),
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
export async function scoped<T>(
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
  operation?: string,
) {
  return scoped(pool, s, false, async (db) => {
    await verifyZones(db, next);
    // Match the JSON representation stored in PostgreSQL on operation replay.
    const serialized = JSON.stringify(next);
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [s]);
    if (operation) {
      const done = (
        await db.query(
          "select revision,actor,rules from hm_rules where scope=$1 and operation=$2",
          [s, operation],
        )
      ).rows[0];
      if (done) {
        if (
          done.actor !== actor ||
          done.revision !== revision + 1 ||
          !isDeepStrictEqual(done.rules, JSON.parse(serialized))
        )
          throw new Denied(409);
        return { revision: done.revision as number };
      }
    }
    const head = await latest(db, s);
    if (head.revision !== revision) throw new Denied(409, "revision");
    await db.query(
      "insert into hm_rules(scope,revision,rules,actor,operation) values($1,$2,$3,$4,$5)",
      [s, revision + 1, serialized, actor, operation],
    );
    return { revision: revision + 1 };
  });
}
async function counters(db: PoolClient, list: Rule[]) {
  if (!list.length) return [];
  // Evaluate the whole snapshot under one statement timeout, including
  // per-recipient high-water marks. No destination data leaves the DB.
  const params = list.map((r, ord) => ({
    ord,
    filters: dimension(r),
    measure: r.measure,
    recipient: !!r.recipient,
    ...r.period,
  }));
  const { rows } = await db.query<{
    used: string;
    at_time: Date;
    partial: boolean;
  }>(
    `select now() at_time,coalesce(
       case when seconds is not null then now()-make_interval(secs=>seconds) else date_trunc(calendar,now(),zone) end
       < (select history_from from hm_stream where scope=current_setting('hodeconnect.scope',true))-
       case when measure='accepted' then interval '720 hours' else interval '0' end,false) as partial,
    public.hm_rule_usage(filters,measure,recipient,seconds,calendar,zone) as used
    from jsonb_to_recordset($1::jsonb) as x(ord int,filters jsonb,measure text,
    recipient boolean,seconds int,calendar text,zone text) order by ord`,
    [JSON.stringify(params)],
  );
  return list.map((r, i) => {
    const { used, at_time, partial } = rows[i]!;
    const active = match(
      r,
      {
        mode: r.direct ? "direct" : "template",
        senderProfile: r.senderProfile ?? "",
        class: r.class ?? "",
        ...(r.classification && { classification: r.classification }),
        ...(r.key && { key: r.key }),
        ...(r.contractVersion && { contractVersion: r.contractVersion }),
        ...(r.contentVersion && { contentVersion: r.contentVersion }),
      },
      at_time,
    );
    return {
      ...r,
      used,
      ...(partial && !r.direct && !r.key && { incomplete: true }),
      active,
      reached: active && BigInt(used) >= BigInt(r.limit),
    };
  });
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
async function series(
  db: PoolClient,
  s: string,
  q: Query,
  role: string,
  totalsOnly: boolean,
) {
  const finance = role === "admin" || role === "finance";
  const range = (col: string) => col + ">=$2 and " + col + "<$3";
  const activity = q.basis === "activity";
  const first = q.basis === "sent" ? "l.sent" : "m.admitted";
  const filter = activity ? "" : "and " + range(first);
  // Only inspect full histories of envelopes with an event in range.
  // A late or repeated event is still bucketed by the first occurrence.
  const candidateFilter = activity
    ? `union all select id from hm_message where scope=$1 and ${range("admitted")}
     union all select id from hm_usage_message where scope=$1 and ${range("sink_delivery")}
     union all select message_id from hm_evidence where scope=$1 and ${range("occurred_at")}
     union all select message_id from hm_evidence where scope=$1 and occurred_at is null and ${range("received_at")}`
    : "and outcome='debit'";
  const candidates =
    q.basis === "admitted"
      ? ""
      : `join (select distinct message_id from (select message_id from hm_ledger where scope=$1 and ${range("created")}
     ${candidateFilter}
    ) events) recent on recent.message_id=m.id`;
  const bucket = (x: string) => "date_trunc($4," + x + ",$5)";
  // Other application cards need a single aggregate. Avoid their full
  // time-series and dimension sorts, and never read their rule histories.
  const grouping = totalsOnly
    ? ""
    : "group by grouping sets((),(bucket),(mode,family,contract,content,sender,locale,notification,variant)) order by level desc,bucket,mode,family,contract,content,sender,locale,notification,variant limit 3300";
  const sql = `with facts as (
 select m.id, m.v2->>'submission' intent,m.state,m.admitted,${dimensionsSql} d,m.template_id,m.template_version,
 l.sent, l.attempts,l.debit,l.held,coalesce(e.delivered,m.sink_delivery) delivered,e.bounced,e.complained,
 e.has_delivery,e.has_bounce,e.has_complaint,e.has_suppression,
 (e.uncertain or l.disputed or (l.sent is null and (e.has_delivery or e.has_bounce or e.has_complaint or m.state in ('delivered','bounced','complained')))) uncertain,
 ${first} as anchor
 from hm_usage_message m ${candidates} cross join lateral (
 select min(a.created) filter(where outcome='debit') sent,
 count(*) attempts,
 sum(micros) filter(where outcome='debit') debit,
 sum(micros) filter(where outcome is null) held,
 bool_or(exists(select 1 from hm_review r where r.scope=a.scope and r.attempt=a.attempt)) disputed
 from hm_ledger a where a.scope=m.scope and a.message_id=m.id
 ) l cross join lateral (
 select min(occurred_at) filter(where kind='delivered') delivered,
 min(occurred_at) filter(where kind in ('hard_bounce','soft_bounce')) bounced,
 min(occurred_at) filter(where kind='complaint') complained,
 bool_or(kind='delivered') has_delivery,bool_or(kind in ('hard_bounce','soft_bounce')) has_bounce,
 bool_or(kind='complaint') has_complaint,bool_or(kind='suppressed') has_suppression,
 bool_or(occurred_at is null or received_at is null) uncertain from hm_evidence
 where scope=m.scope and message_id=m.id
 )e where m.scope=$1 ${filter} and ${dimensionsSql} @> $6::jsonb
 and ($7::text is null or coalesce(m.v2->>'key',m.template_id)=$7)
 and ($8::text is null or coalesce(m.v2->>'contentVersion',m.template_version::text)=$8)
 ), points as (
 select id,intent,d->>'mode' mode,coalesce(d->>'key',template_id) family,d->>'contractVersion' contract,
 coalesce(d->>'contentVersion',template_version::text) content,${role === "editor" ? "null::text" : "d->>'senderProfile'"} sender,d->>'resolvedLocale' locale,d#>>'{classification,key}' notification,d#>>'{classification,version}' variant,
 ${activity ? `p.kind,${bucket("p.at")} bucket,p.attempts,p.debit,p.held` : `'all' kind,${bucket("anchor")} bucket,attempts,debit,held`},
 sent,has_delivery,has_bounce,has_complaint,has_suppression,uncertain,state
 from facts f
 ${
   activity
     ? `cross join lateral (
 select kind, instant as at,0::numeric attempts,0::numeric debit,0::numeric held from
 (values ('admitted',admitted),('sent',sent),('delivered',delivered),('bounced',bounced),('complained',complained)) v(kind,instant)
 where ${range("instant")}
 union all select 'ledger',a.created,1,case when outcome='debit' then micros else 0 end,case when outcome is null then micros else 0 end
 from hm_ledger a where a.scope=$1 and a.message_id=f.id and ${range("a.created")}
 union all select 'undated',e.received_at,0,0,0 from hm_evidence e
 where e.scope=$1 and e.message_id=f.id and e.occurred_at is null and ${range("e.received_at")}
 )p`
     : ""
 }
 )
 select ${totalsOnly ? "3 as level" : "grouping(mode,bucket) as level,mode,family,contract,content,sender,locale,notification,variant,bucket"},
 count(distinct intent)::int intents,
 count(*) filter(where kind in ('all','admitted'))::int admitted,
 count(*) filter(where kind='sent' or kind='all' and sent is not null)::int sent,
 count(*) filter(where kind='delivered' or kind='all' and (has_delivery or state='delivered'))::int delivered,
 count(*) filter(where kind='bounced' or kind='all' and (has_bounce or state='bounced'))::int bounced,
 count(*) filter(where kind='complained' or kind='all' and (has_complaint or state='complained'))::int complained,
 count(*) filter(where kind='all' and (has_suppression or state='suppressed'))::int suppressed,
 count(distinct id) filter(where uncertain or state in ('unknown','delayed'))::int uncertain,
 count(*) filter(where kind='all' and state in ('queued','retry_wait','scheduled','dispatching','submitted'))::int pending,
 count(*) filter(where kind='all' and state='failed')::int failed,
 count(*) filter(where kind='all' and state in ('failed','expired','cancelled'))::int stopped,
 coalesce(bool_or(kind='undated'),false) undated, coalesce(sum(attempts),0)::int attempts
 ${finance ? ",coalesce(sum(debit),0)::text debit,coalesce(sum(held),0)::text held" : ""}
 from points ${grouping}`;
  const { rows } = await db.query(sql, [
    s,
    q.start,
    q.end,
    q.interval,
    q.zone,
    {
      delivery: q.delivery,
      mode: q.mode,
      classification: q.classification,
      senderProfile: q.senderProfile,
      resolvedLocale: q.locale,
      contractVersion: q.contractVersion,
    },
    q.key ?? null,
    q.contentVersion ?? null,
  ]);
  // An older cleanup may have removed the dimensions for an in-range
  // ledger or feedback entry. A filtered total cannot account for such rows.
  const incomplete =
    q.basis !== "admitted" &&
    (
      await db.query(
        `select exists(select from (select message_id from hm_ledger where scope=$1 and ` +
          range("created") +
          ` ` +
          candidateFilter +
          `) recent
       where not exists(select from hm_message m where scope=$1 and m.id=recent.message_id)) as missing`,
        [s, q.start, q.end],
      )
    ).rows[0].missing;
  return {
    total: rows[0],
    series: rows.filter((r) => r.level === 2),
    items: rows.filter((r) => r.level === 1).slice(0, 2500),
    partial:
      incomplete ||
      rows[0]?.undated ||
      rows.filter((r) => r.level === 1).length > 2500,
  };
}
async function health(db: PoolClient, s: string) {
  // Split the states for the existing partial due and unresolved indexes.
  // A scheduled row remains scheduled until claimed, even when overdue.
  const {
    rows: [summary],
  } = await db.query(
    `with backlog as (
 select count(*) filter(where state in ('queued','retry_wait','dispatching') or (state='scheduled' and due<=now()))::int pending,
 count(*) filter(where state='scheduled' and due>now())::int scheduled,
 count(*) filter(where state='unknown')::int uncertain,
 count(*) filter(where cancel_requested and state in ('dispatching','unknown'))::int cancelling,
 min(due) filter(where state in ('scheduled','queued','dispatching','retry_wait') and due<=now()) oldest
 from hm_message where scope=$1 and (state in ('scheduled','queued','retry_wait') or state in ('dispatching','unknown'))),
 recent as (
 select count(*)::int admitted,
 count(*) filter(where m.state='failed')::int failed,
 count(*) filter(where a.sent is not null)::int sent,
 count(*) filter(where a.sent is not null and (e.delivery or m.state='delivered'))::int delivered,
 count(*) filter(where a.sent is not null and (e.bounce or m.state='bounced'))::int bounced,
 count(*) filter(where a.sent is not null and (e.complaint or m.state='complained'))::int complained,
 round(avg(extract(epoch from a.sent-m.initial_due)) filter(where a.sent>=m.initial_due),2)::float as dispatch_seconds,
 round(avg(extract(epoch from e.arrived-m.initial_due)) filter(where e.arrived>=m.initial_due and a.sent is not null and e.arrived<=now()),2)::float as delivery_seconds
 from hm_message m
 cross join lateral(select min(created) sent from hm_ledger where scope=$1 and message_id=m.id and outcome='debit') a
 cross join lateral(select min(occurred_at) filter(where kind='delivered') arrived,bool_or(kind='delivered') delivery,bool_or(kind in ('hard_bounce','soft_bounce')) bounce,bool_or(kind='complaint') complaint from hm_evidence where scope=$1 and message_id=m.id)e
 where m.scope=$1 and m.admitted>=now()-interval '24 hours' and m.admitted<=now())
 select backlog.*,recent.*,(select created from hm_ledger where scope=$1 and outcome='debit' order by created desc limit 1) last_sent from backlog,recent`,
    [s],
  );
  return summary as {
    pending: number;
    scheduled: number;
    uncertain: number;
    cancelling: number;
    oldest: Date | null;
    admitted: number;
    failed: number;
    sent: number;
    delivered: number;
    bounced: number;
    complained: number;
    dispatch_seconds: number | null;
    delivery_seconds: number | null;
    last_sent: Date | null;
  };
}
export async function usage(
  pool: Pool,
  s: string,
  q: Query,
  role: string,
  totalsOnly = false,
) {
  if ((totalsOnly || q.compare) && role !== "admin") throw new Denied();
  if (role === "editor") {
    if (
      (q.mode && q.mode !== "template") ||
      q.classification ||
      q.senderProfile ||
      q.export
    )
      throw new Denied();
    q = { ...q, mode: "template" };
  }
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
    const admin = role === "admin";
    const {
      rows: [stream],
    } = await db.query(
      "select history_from,last_api_at,last_feed_at from hm_stream where scope=$1",
      [s],
    );
    const historyOffset = q.basis === "admitted" ? 30 * 86400000 : 0;
    const earliest = new Date(
      Math.max(
        +asOf - 30 * 86400000,
        stream?.history_from ? +stream.history_from - historyOffset : -Infinity,
      ),
    );
    const report = await series(db, s, q, role, totalsOnly);
    const history =
      admin && !totalsOnly
        ? (
            await db.query(
              "select revision,actor,recorded,rules from hm_rules where scope=$1 order by revision desc limit 10",
              [s],
            )
          ).rows
        : [];
    const head = history[0];
    return {
      scope: s,
      asOf,
      earliest,
      ...q,
      ...report,
      partial: report.partial || Date.parse(q.start) < +earliest,
      revision:
        head?.revision ??
        (totalsOnly
          ? 0
          : (
              await db.query(
                "select coalesce(max(revision),0) as revision from hm_rules where scope=$1",
                [s],
              )
            ).rows[0].revision),
      ...(!totalsOnly &&
        !q.export &&
        ["admin", "operations"].includes(role) &&
        !!stream && {
          health: {
            api: stream.last_api_at,
            feed: stream.last_feed_at,
            ...(await health(db, s)),
          },
        }),
      history,
      rules: head ? await counters(db, rules.parse(head.rules)) : [],
    };
  });
}
