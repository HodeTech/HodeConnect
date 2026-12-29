import { commercial } from "../access/commercial.js";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import {
  configuration,
  directory,
  effective,
  gaps,
  linkHealth,
  live,
  permittedSlot,
  primaryPlan,
  senderSlot,
  slot,
  type Configuration,
  type Snapshot,
} from "../delivery/directory.js";
import { rehearsal, candidate } from "../delivery/portability.js";
import { scope, type App } from "../access/registry.js";
import { policy } from "../access/control.js";
import { capacitySchema, syntheticCapacity } from "../access/capacity.js";
import { fingerprint, fullScope } from "../platform/plan.js";
import { messagingPin } from "../storage/catalog.js";
import { comparison, providerTotals } from "./routes.js";
import { Denied, reason } from "./common.js";
import { scoped } from "./usage.js";
const revision = z.int().nonnegative().max(2147483646);
const approval = { confirm: fullScope, reason };
export const providers = z.strictObject({
  action: z.literal("providers"),
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
});
export const providerSave = z.strictObject({
  action: z.literal("providerSave"),
  ...approval,
  revision,
  baseline: slot,
  config: configuration,
});
const probe = {
  slot,
  revision,
  alternate: z.boolean().optional(),
  expiresAt: z.iso.datetime({ precision: 0 }),
};
export const providerCheck = z.strictObject({
  action: z.literal("providerCheck"),
  ...probe,
});
export const providerTest = z.strictObject({
  action: z.literal("providerTest"),
  ...approval,
  ...probe,
});
const connection = z.strictObject({
  region: z.string(),
  tariff: capacitySchema.shape.tariff,
  second: z.int(),
  day: z.int(),
});
export const providerReport = z.strictObject({
  scope: fullScope,
  revision: z.int(),
  baseline: slot,
  config: configuration,
  previous: configuration.nullable(),
  checkedAt: z.iso.datetime(),
  changedAt: z.iso.datetime().nullable(),
  synthetic: z.boolean(),
  testing: z.boolean(),
  tlsAt: z.iso.datetime().nullable(),
  sesTls: z.boolean().nullable(),
  zohoTls: z.boolean().nullable(),
  locked: z.boolean(),
  outdated: z.boolean(),
  stale: z.boolean(),
  delayed: z.boolean(),
  ready: z.boolean(),
  quarantine: z.int(),
  senders: z.array(
    z.strictObject({
      profile: z.string(),
      address: z.string(),
      slot,
      gaps: z.array(z.string()),
    }),
  ),
  primary: connection,
  alternative: connection
    .extend({ testOnly: z.boolean(), expires: z.iso.datetime().nullable() })
    .nullable(),
  totals: comparison.shape.totals,
  tests: z.array(
    z.strictObject({
      id: z.string(),
      state: z.string(),
      provider: z.string(),
      at: z.iso.datetime(),
    }),
  ),
});
function available(app: App) {
  if (!live(app) && !rehearsal(app)) throw new Denied();
}
function senders(app: App) {
  return app.messaging!.senders.map((s) => ({
    profile: s.profile,
    address: s.address,
    slot: senderSlot(s),
    gaps: gaps(app, s),
  }));
}
async function legacyConfig(db: PoolClient, app: App, config: Configuration) {
  const s = scope(app);
  let legacyStale = false;
  // Upgrade the original development rehearsal on the first atomic change.

  const old = (
    await db.query(
      "select distinct on(profile) profile,target,revision,plan from hm_route where scope=$1 and profile<>'@' order by profile,revision desc",
      [s],
    )
  ).rows;
  for (const row of old) {
    if (
      row.target === "sink" ||
      !app.messaging!.senders.some((x) => x.profile === row.profile)
    )
      continue;
    let hold = row.target === "hold";
    if (!hold) {
      const expected = candidate(app, row.profile, row.revision);
      if (
        expected.gaps.length ||
        fingerprint(row.plan) !== fingerprint(expected.plan)
      ) {
        legacyStale = true;
        hold = true;
      }
    }
    if (!hold)
      config.zoho ??= {
        name: "Zoho CPaaS",
        senders: senders(app)
          .filter((x) => !x.gaps.length)
          .map((x) => x.slot),
      };
    config.overrides.push({
      profile: row.profile,
      use: hold ? "hold" : "zoho",
    });
  }
  return legacyStale;
}
function canonical(config: Configuration) {
  const value = structuredClone(config);
  value.zoho?.senders.sort();
  value.overrides.sort((a, b) =>
    (a.profile + "/" + (a.slot ?? "")).localeCompare(
      b.profile + "/" + (b.slot ?? ""),
    ),
  );
  return fingerprint(value);
}
async function current(db: PoolClient, app: App) {
  const s = scope(app);
  const saved = await directory(db, s);
  const config = saved?.config ?? primaryPlan();
  const legacyStale =
    !saved && rehearsal(app) && (await legacyConfig(db, app, config));
  const pin = messagingPin(app);
  const revision = saved?.revision ?? 0;
  const stale = legacyStale || (!!saved && saved.policy !== pin);
  return {
    config,
    revision,
    stale,
    previous: stale ? null : (saved?.previous ?? null),
    baseline: fingerprint([s, pin, revision, config]),
  };
}
export async function readProviders(
  pool: Pool,
  operator: Pool,
  app: App,
  days: number,
  testing: boolean,
) {
  available(app);
  const s = scope(app),
    lab = rehearsal(app),
    base = app.capacity ?? syntheticCapacity;
  const locked = await scoped(operator, s, true, async (db) => {
    const state = await policy(db, s);
    return !app.enabled || state.paused || state.stopped;
  });
  return scoped(pool, s, true, async (db) => {
    const health = await linkHealth(db, app);
    const info = await current(db, app);
    const { checked, recorded, quarantine } = (
      await db.query(
        `select statement_timestamp() checked,
   (select recorded from hm_route where scope=$1 and profile='@' order by revision desc limit 1) recorded,
   (select count(*)::int from hm_webhook where scope=$1 and results && array['invalid','unmatched','conflict']) quarantine`,
        [s],
      )
    ).rows[0];
    const tests = (
      await db.query(
        `select id,state,v2->>'provider' provider,admitted from hm_usage_message where scope=$1 and v2->>'probe'='true' order by admitted desc limit 5`,
        [s],
      )
    ).rows;
    const alt = app.zoho;
    return providerReport.parse({
      ...info,
      ...health,
      scope: s,
      synthetic: lab,
      locked,
      testing,
      senders: senders(app),
      checkedAt: checked.toISOString(),
      changedAt: recorded?.toISOString() ?? null,
      quarantine,
      primary: {
        region: app.route.type === "sink" ? "local" : app.route.region,
        tariff: base.tariff,
        second: base.provider.second,
        day: base.provider.day,
      },
      alternative:
        alt || lab
          ? {
              testOnly: alt?.approved.delivery === "test-only",
              region: alt?.region ?? "local",
              tariff: alt?.tariff ?? base.tariff,
              second: alt?.provider.second ?? base.provider.second,
              day: alt?.provider.day ?? base.provider.day,
              expires: alt?.approvedUntil ?? null,
            }
          : null,
      totals: await providerTotals(db, s, null, days),
      tests: tests.map(({ id, provider, state, admitted }) => ({
        id,
        provider,
        state,
        at: admitted.toISOString(),
      })),
    });
  });
}
function validateConnection(
  app: App,
  config: Configuration,
  seen: Set<string>,
) {
  const list = app.messaging!.senders;
  if (config.zoho) {
    if (!app.zoho && !rehearsal(app)) throw new Denied(422, "zoho");
    for (const id of config.zoho.senders) {
      if (
        seen.has(id) ||
        !list.some((s) => senderSlot(s) === id && !gaps(app, s).length)
      )
        throw new Denied(422, "senders");
      seen.add(id);
    }
  }
}
export function validateProviders(app: App, config: Configuration) {
  if (
    commercial(app.route) &&
    (config.primary !== "primary" ||
      config.zoho ||
      config.overrides.some((x) => x.use !== "primary"))
  )
    throw new Denied(422, "route");
  const list = app.messaging!.senders;
  const seen = new Set<string>();
  validateConnection(app, config, seen);
  for (const rule of config.overrides) {
    const key = rule.profile + "/" + (rule.slot ?? "");
    if (
      seen.has(key) ||
      !list.some(
        (s) =>
          s.profile === rule.profile &&
          (!rule.slot || rule.slot === senderSlot(s)),
      )
    )
      throw new Denied(422, "overrides");
    seen.add(key);
  }
  const use =
    config.primary === "zoho" || config.overrides.some((r) => r.use === "zoho");
  if (use && (!config.zoho || app.zoho?.approved.delivery === "test-only"))
    throw new Denied(422, "zoho");
  for (const s of list)
    if (
      effective(config, s.profile, senderSlot(s)) === "zoho" &&
      !permittedSlot(app, config, s)
    )
      throw new Denied(422, "overrides");
  return use;
}
export async function saveProviders(
  pool: Pool,
  app: App,
  c: z.infer<typeof providerSave>,
  actor: string,
  operation: string,
) {
  available(app);
  const s = scope(app);
  if (c.confirm !== s) throw new Denied();
  return scoped(pool, s, false, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [s]);
    const done = (
      await db.query(
        "select profile,revision,actor,plan from hm_route where scope=$1 and operation=$2",
        [s, operation],
      )
    ).rows[0];
    if (done) {
      if (
        done.profile !== "@" ||
        done.revision !== c.revision + 1 ||
        done.actor !== actor ||
        fingerprint(done.plan.config) !== fingerprint(c.config)
      )
        throw new Denied(409);
      return { revision: done.revision as number };
    }
    const before = await current(db, app),
      health = await linkHealth(db, app);
    if (
      health.outdated ||
      before.revision !== c.revision ||
      before.baseline !== c.baseline ||
      (!before.stale && canonical(before.config) === canonical(c.config))
    )
      throw new Denied(409, "revision");
    const state = await policy(db, s);
    if (!app.enabled || state.paused || state.stopped) throw new Denied(423);
    const usesZoho = validateProviders(app, c.config);
    if (usesZoho && (!health.ready || health.delayed)) {
      // A degraded provider must not prevent moving some or all affected senders away.
      if (
        before.stale ||
        app.messaging!.senders.some(
          (x) =>
            effective(c.config, x.profile, senderSlot(x)) === "zoho" &&
            effective(before.config, x.profile, senderSlot(x)) !== "zoho",
        )
      )
        throw new Denied(423);
    }
    const plan: Snapshot = {
      config: c.config,
      previous: before.stale ? null : before.config,
      policy: messagingPin(app)!,
    };
    await db.query(
      "insert into hm_route(scope,profile,revision,target,plan,actor,operation) values($1,'@',$2,'providers',$3,$4,$5)",
      [s, c.revision + 1, plan, actor, operation],
    );
    return { revision: c.revision + 1 };
  });
}
