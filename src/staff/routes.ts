import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { scope, type App } from "../access/registry.js";
import { policy } from "../access/control.js";
import { candidate, head, rehearsal } from "../delivery/portability.js";
import { probeRoute } from "../delivery/zoho/rehearsal.js";
import { slug } from "../messaging/settings.js";
import { fingerprint, fullScope } from "../platform/plan.js";
import { Denied, reason } from "./common.js";
import { messagingPin } from "../storage/catalog.js";
import { scoped } from "./usage.js";

export const routeCheck = z.strictObject({
  action: z.literal("routeCheck"),
  profile: slug,
});
export const routeChange = z.strictObject({
  action: z.literal("routeChange"),
  confirm: fullScope,
  reason,
  profile: slug,
  revision: z.int().nonnegative().max(2147483646),
  target: z.enum(["sink", "zoho-test", "hold"]),
  candidate: z.string().regex(/^[a-f0-9]{64}$/),
});
const tariff = z.strictObject({
  currency: z.literal("USD"),
  recipientMicros: z.int(),
  kibMicros: z.int(),
  revision: z.string(),
});
export const comparison = z.strictObject({
  scope: fullScope,
  profile: slug,
  revision: z.int(),
  active: routeChange.shape.target,
  candidate: z.string(),
  gaps: z.array(z.string()),
  sample: z.strictObject({ sink: z.int(), zoho: z.int() }).nullable(),
  tariff,
  second: z.int(),
  day: z.int(),
  changedAt: z.iso.datetime().nullable(),
  checkedAt: z.iso.datetime(),
  quarantine: z.int(),
  delayed: z.boolean(),
  stale: z.boolean(),
  outdated: z.boolean(),
  locked: z.boolean(),
  totals: z.array(
    z.strictObject({
      provider: z.string(),
      messages: z.int(),
      pending: z.int(),
      unknown: z.int(),
      suppressed: z.int(),
      failed: z.int(),
      expired: z.int(),
      cancelled: z.int(),
      delivered: z.int(),
      complaints: z.int(),
      bounces: z.int(),
      disputed: z.int(),
      attempts: z.int(),
      accepted: z.int(),
      held: z.string(),
      debit: z.string(),
      oldest: z.int(),
      latency: z.int().nullable(),
    }),
  ),
});

function available(app: App, profile: string) {
  if (
    !rehearsal(app) ||
    !app.messaging?.senders.some((s) => s.profile === profile)
  )
    throw new Denied();
}
export async function compareRoutes(
  pool: Pool,
  app: App,
  profile: string,
  operator: Pool,
) {
  available(app, profile);
  const s = scope(app);
  const locked =
    !app.enabled ||
    (await scoped(
      operator,
      s,
      true,
      async (db) => (await policy(db, s)).paused,
    ));
  return scoped(pool, s, true, async (db) => {
    if (
      (
        await db.query(
          "select from hm_route where scope=$1 and profile='@' limit 1",
          [s],
        )
      ).rowCount
    )
      throw new Denied(409, "revision");
    const current = (
      await db.query(
        "select revision,target,recorded,plan from hm_route where scope=$1 and profile=$2 order by revision desc limit 1",
        [s, profile],
      )
    ).rows[0];
    const revision = current?.revision ?? 0;
    const { route, gaps, plan } = candidate(app, profile, revision + 1);
    const totals = await providerTotals(db, s, profile, null);
    const status = (
      await db.query(
        `select statement_timestamp() checked,
    (select count(*)::int from hm_webhook where scope=$1 and results && array['invalid','unmatched','conflict']) quarantine,
    delayed,policy_pin from hm_route_health`,
        [s],
      )
    ).rows[0];
    if (!status) throw new Denied(423);
    return comparison.parse({
      scope: s,
      profile,
      active: current?.target ?? "sink",
      revision,
      candidate: fingerprint(plan),
      gaps,
      sample:
        status.policy_pin === messagingPin(app)
          ? await probeRoute(app, profile, revision + 1)
          : null,
      tariff: route.tariff,
      second: route.second,
      day: route.day,
      changedAt: current?.recorded.toISOString() ?? null,
      checkedAt: status.checked.toISOString(),
      locked,
      delayed: status.delayed,
      outdated: status.policy_pin !== messagingPin(app),
      stale:
        current?.target === "zoho-test" &&
        fingerprint(current.plan) !==
          fingerprint(candidate(app, profile, revision).plan),
      quarantine: status.quarantine,
      totals,
    });
  });
}

export async function changeRoute(
  pool: Pool,
  app: App,
  c: z.infer<typeof routeChange>,
  actor: string,
  operation: string,
) {
  if (!rehearsal(app)) throw new Denied();
  const s = scope(app);
  if (c.confirm !== s) throw new Denied();
  return scoped(pool, s, false, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [s]);
    const done = (
      await db.query(
        "select profile,revision,target,plan,actor from hm_route where scope=$1 and operation=$2",
        [s, operation],
      )
    ).rows[0];
    if (done) {
      if (
        done.actor !== actor ||
        done.profile !== c.profile ||
        done.revision !== c.revision + 1 ||
        done.target !== c.target ||
        fingerprint(done.plan) !== c.candidate
      )
        throw new Denied(409);
      return { revision: done.revision as number };
    }
    if (
      (
        await db.query(
          "select from hm_route where scope=$1 and profile='@' limit 1",
          [s],
        )
      ).rowCount
    )
      throw new Denied(409, "revision");
    available(app, c.profile);
    const { plan, gaps } = candidate(app, c.profile, c.revision + 1);
    const health = (
      await db.query("select delayed,policy_pin from hm_route_health")
    ).rows[0];
    if (!health) throw new Denied(423);
    if (
      health.policy_pin !== messagingPin(app) ||
      c.candidate !== fingerprint(plan)
    )
      throw new Denied(409, "revision");
    const current = await head(db, s, c.profile);
    if (
      (current?.revision ?? 0) !== c.revision ||
      c.target === (current?.target ?? "sink")
    )
      throw new Denied(409, "revision");
    const state = await policy(db, s);
    if (!app.enabled || state.paused || state.stopped) throw new Denied(423);
    if (
      c.target === "zoho-test" &&
      (gaps.length || !(await probeRoute(app, c.profile, c.revision + 1)))
    )
      throw new Denied(422, "route");
    if (c.target === "zoho-test" && health.delayed !== false)
      throw new Denied(423);
    await db.query(
      "insert into hm_route(scope,profile,revision,target,plan,actor,operation) values($1,$2,$3,$4,$5,$6,$7)",
      [s, c.profile, c.revision + 1, c.target, plan, actor, operation],
    );
    return { revision: c.revision + 1 };
  });
}

export async function providerTotals(
  db: PoolClient,
  s: string,
  profile: string | null,
  days: number | null,
) {
  // Aggregate attempts and delivery facts separately to avoid duplicate cost.
  return (
    await db.query(
      `select coalesce(m.v2->>'provider',case when m.v2->>'delivery'='provider' then 'ses' else 'sink' end) provider,count(*)::int messages,
    count(*) filter(where m.state in ('queued','scheduled','dispatching','retry_wait','submitted','delayed'))::int pending,
    count(*) filter(where m.state='unknown')::int unknown,
    count(*) filter(where m.state='suppressed')::int suppressed,count(*) filter(where m.state='failed')::int failed,
    count(*) filter(where m.state='expired')::int expired,count(*) filter(where m.state='cancelled')::int cancelled,
    count(*) filter(where e.delivered is not null)::int delivered,
    count(*) filter(where e.complaint)::int complaints,count(*) filter(where e.bounce)::int bounces,
    count(*) filter(where l.disputed or (l.accepted=0 and (e.delivered is not null or e.complaint or e.bounce or m.state in ('delivered','bounced','complained'))))::int disputed,
    sum(l.attempts)::int attempts,sum(l.accepted)::int accepted,coalesce(sum(l.held),0)::text held,coalesce(sum(l.debit),0)::text debit,
    greatest(0,extract(epoch from statement_timestamp()-min(x.changed) filter(where m.state in ('unknown','submitted','delayed'))))::int oldest,
    round(avg(extract(epoch from e.delivered-l.first)*1000) filter(where e.delivered>=l.first))::float8 latency
    from hm_usage_message m join hm_message x using(scope,id)
    cross join lateral(select count(*) attempts,count(*) filter(where outcome='debit') accepted,min(created) first,
    sum(micros) filter(where outcome is null) held,sum(micros) filter(where outcome='debit') debit
    ,bool_or(exists(select from hm_review r where r.scope=a.scope and r.attempt=a.attempt)) disputed
    from hm_ledger a where a.scope=m.scope and a.message_id=m.id) l
    cross join lateral(select min(received_at) filter(where kind='delivered') delivered,bool_or(kind='complaint') complaint,
    bool_or(kind in ('hard_bounce','soft_bounce')) bounce from hm_evidence where scope=m.scope and message_id=m.id)e
    where m.scope=$1 and m.v2 is not null
    and ($2::text is null or (m.v2->>'senderProfile'=$2 and m.v2?'provider'))
    and ($3::int is null or m.admitted >= statement_timestamp()-$3::int*interval '24 hours')
    group by 1 order by 1`,
      [s, profile, days],
    )
  ).rows;
}
