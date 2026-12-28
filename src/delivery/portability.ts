import { isDeepStrictEqual } from "node:util";
import type { PoolClient } from "pg";
import type { RenderedMail } from "../../contracts/provider.js";
import { scope, digest, type App } from "../access/registry.js";
import { syntheticCapacity } from "../access/capacity.js";
import { Problem } from "../messages/model.js";
import { fingerprint } from "../platform/plan.js";
import { composeZoho, zohoFeatures, zohoRoute } from "./zoho/send.js";
import { sourceFor } from "./zoho/events.js";
import { opaque } from "../access/vault.js";
import type { Tx } from "../storage/transaction.js";

import {
  directory,
  live,
  effective,
  primaryPlan,
  linkHealth,
  permittedSlot,
  senderSlot,
  liveRoute,
} from "./directory.js";
import { messagingPin } from "../storage/catalog.js";
export type Target = "sink" | "zoho-test" | "hold";
type Head = { revision: number; target: Target; plan: unknown };
export function rehearsal(app: App) {
  return (
    app.environment === "development" &&
    app.route.type === "sink" &&
    !app.workload &&
    !!app.messaging?.portability
  );
}
export const agentName = (app: App) => digest("zoho-test/" + scope(app));
export function candidate(app: App, profile: string, revision: number) {
  const v = app.messaging;
  if (!v || !rehearsal(app)) throw new Problem(403, "forbidden");
  const selected = v.senders.filter((s) => s.profile === profile);
  if (!selected.length) throw new Problem(422, "sender_unavailable", "/sender");
  const capacity = app.capacity ?? syntheticCapacity;
  const route = zohoRoute.parse({
    agent: agentName(app),
    revision,
    region: "com",
    senders: selected.map((s) => s.address),
    ...(app.support && { reply: app.support }),
    tracking: "disabled",
    savedContent: false,
    feedback: "signed",
    retentionDays: 0,
    second: capacity.provider.second,
    day: capacity.provider.day,
    tariff: capacity.tariff,
    // No live credential. This path is strictly in-process and network free.
    expiresAt: "9999-12-31T23:59:59Z",
  });
  const gaps = [
    ...(selected.some((s) => s.class !== "transactional") ? ["class"] : []),
    ...(v.copies ? ["copies"] : []),
    ...(v.assets ? ["files"] : []),
    ...("oneClickOrigins" in app.route && app.route.oneClickOrigins?.length
      ? ["unsubscribe"]
      : []),
  ];
  const plan = {
    agent: route.agent,
    region: route.region,
    profile,
    senders: route.senders.map(digest),
    policy: fingerprint([app.messaging, app.route, capacity]),
    revision,
    tracking: route.tracking,
    savedContent: route.savedContent,
    retentionDays: route.retentionDays,
    feedback: route.feedback,
    second: route.second,
    day: route.day,
    tariff: route.tariff,
    features: zohoFeatures,
  };
  return { route, plan, gaps };
}
export async function head(db: PoolClient, s: string, profile: string) {
  return (
    await db.query<Head>(
      "select revision,target,plan from hm_route where scope=$1 and profile=$2 order by revision desc limit 1",
      [s, profile],
    )
  ).rows[0];
}
export async function feedbackDelayed(t: Tx) {
  return (
    (
      await t.db.query(
        `select from hm_message where scope=$1 and v2->>'provider'='zoho-test'
 and state in ('submitted','unknown','delayed') and changed<=$2::timestamptz-
 case when state='unknown' then interval '120 seconds' else interval '300 seconds' end limit 1`,
        [t.s, t.now],
      )
    ).rowCount !== 0
  );
}
export type Pin = {
  provider: "sink" | "zoho-test" | "ses" | "zoho";
  slot?: string;
  originSlot?: string;
  probe?: boolean;
  alternate?: boolean;
  routeRevision: number;
  senderProfile: string;
};
// A fixed delivery probe may exercise the other linked account before a
// cutover. A hold always wins. Product callers cannot set this flag.
function destination(
  plan: ReturnType<typeof primaryPlan>,
  profile: string,
  id: string,
  alternate: boolean,
) {
  const saved = effective(plan, profile, id);
  if (!alternate || saved === "hold") return saved;
  return saved === "primary" ? "zoho" : "primary";
}
function providerFor(app: App, primary: boolean): Pin["provider"] {
  if (primary) return live(app) ? "ses" : "sink";
  return live(app) ? "zoho" : "zoho-test";
}
async function selectedDirectory(
  t: Tx,
  app: App,
  profile: string,
  address: string,
  alternate: boolean,
) {
  const current = await directory(t.db, t.s);
  if (!current && !live(app)) return;
  if (current && current.policy !== messagingPin(app))
    throw new Problem(503, "unavailable");
  const id = senderSlot({ profile, address });
  const config = current?.config ?? primaryPlan();
  const routeRevision = current?.revision ?? 0;
  const use = destination(config, profile, id, alternate);
  if (use === "hold")
    throw new Problem(503, "unavailable", undefined, 30, "paused");
  const provider = providerFor(app, use === "primary");
  const pin: Pin = {
    senderProfile: profile,
    slot: id,
    routeRevision,
    provider,
    ...(alternate && { alternate: true }),
  };
  if (use === "primary") return { pin };
  const sender = app.messaging!.senders.find(
    (s) => s.profile === profile && s.address === address,
  );
  const health = await linkHealth(t.db, app);
  if (
    (app.zoho?.approved.delivery === "test-only" && !alternate) ||
    !sender ||
    !permittedSlot(app, config, sender) ||
    health.outdated ||
    health.delayed ||
    (rehearsal(app) && (await feedbackDelayed(t))) ||
    !health.ready
  )
    throw new Problem(503, "unavailable");
  return {
    pin,
    route: live(app)
      ? liveRoute(app, routeRevision)
      : candidate(app, profile, routeRevision).route,
  };
}
function pinned(
  pin: Pin,
  route: ReturnType<typeof liveRoute> | undefined,
  base: Omit<RenderedMail, "attemptId" | "to">,
  all: readonly { to: RenderedMail["to"] }[],
  now: number,
) {
  if (!route) return { pin, wireBytes: 0 };
  let wireBytes = 0;
  for (const { to } of all) {
    wireBytes = Math.max(
      wireBytes,
      zohoBytes({ ...base, attemptId: opaque("att"), to }, route, now),
    );
    if (!Number.isFinite(wireBytes)) throw new Problem(413, "oversized");
  }
  return { pin, wireBytes, source: sourceFor(route.agent, base.from.address) };
}
export async function selectRoute(
  t: Tx,
  app: App,
  profile: string,
  base: Omit<RenderedMail, "attemptId" | "to">,
  all: readonly { to: RenderedMail["to"] }[],
  alternate = false,
) {
  if (!app.messaging?.portability && !live(app)) return;
  if (live(app) ? !t.epoch : !rehearsal(app) || t.epoch !== undefined)
    throw new Problem(503, "unavailable");
  const decision = await selectedDirectory(
    t,
    app,
    profile,
    base.from.address,
    alternate,
  );
  if (decision) return pinned(decision.pin, decision.route, base, all, +t.now);
  if (alternate || !rehearsal(app) || t.epoch !== undefined)
    throw new Problem(503, "unavailable");
  const current = await head(t.db, t.s, profile);
  if (current?.target === "hold")
    throw new Problem(503, "unavailable", undefined, 30, "paused");
  const pin: Pin = {
    provider: current?.target ?? "sink",
    routeRevision: current?.revision ?? 0,
    senderProfile: profile,
  };
  if (!current || pin.provider === "sink") return { pin, wireBytes: 0 };
  const { route, plan, gaps } = candidate(app, profile, current.revision);
  if (
    gaps.length ||
    !isDeepStrictEqual(plan, current.plan) ||
    (await feedbackDelayed(t))
  )
    throw new Problem(503, "unavailable");
  return pinned(pin, route, base, all, +t.now);
}
export function zohoBytes(
  mail: RenderedMail,
  route: ReturnType<typeof candidate>["route"],
  now: number,
) {
  const body = composeZoho(mail, route, now);
  return body ? Buffer.byteLength(body) : Infinity;
}

// Per-profile holds stop old and new work. A changed target alone is never a
// reason to redirect the queue. Missing feedback blocks just the affected Agent.
type Directory = Awaited<ReturnType<typeof directory>>;
function bindingMismatch(t: Tx, app: App) {
  return live(app) ? !t.epoch : !rehearsal(app) || t.epoch !== undefined;
}
function revisionOf(pin: Pin) {
  const { senderProfile, provider, routeRevision } = pin;
  return {
    senderProfile,
    provider,
    routeRevision,
    ...(pin.slot && { slot: pin.slot }),
  };
}
async function originalPlan(
  t: Tx,
  app: App,
  current: Directory,
  revision: number,
) {
  if (!revision) return primaryPlan();
  if (!current || current.revision < revision) return;
  const old =
    current.revision === revision
      ? current
      : await directory(t.db, t.s, revision);
  if (old && old.policy === messagingPin(app)) return old.config;
}
async function directoryBlock(t: Tx, app: App, pin: Pin, current: Directory) {
  const { senderProfile, provider, routeRevision } = pin;
  const revision = revisionOf(pin);
  const id = pin.slot!;
  const sender = app.messaging?.senders.find(
    (s) => senderSlot(s) === id && s.profile === senderProfile,
  );
  if (!sender || bindingMismatch(t, app)) return revision;
  if (
    current &&
    (current.policy !== messagingPin(app) ||
      effective(current.config, senderProfile, id) === "hold")
  )
    return { slot: id };
  const plan = await originalPlan(t, app, current, routeRevision);
  if (!plan || (pin.alternate && !pin.probe)) return revision;
  const use = destination(plan, senderProfile, id, !!pin.alternate);
  if (use === "hold" || provider !== providerFor(app, use === "primary"))
    return revision;
  if (use === "primary") return;
  if (
    (app.zoho?.approved.delivery === "test-only" && !pin.probe) ||
    !permittedSlot(app, plan, sender)
  )
    return revision;
  const health = await linkHealth(t.db, app);
  if (
    health.outdated ||
    health.delayed ||
    !health.ready ||
    (rehearsal(app) && (await feedbackDelayed(t)))
  )
    return { provider };
}
function legacyHold(app: App, current: Directory, pin: Pin) {
  if (!current) return;
  const { senderProfile, originSlot } = pin;
  if (originSlot)
    return effective(current.config, senderProfile, originSlot) === "hold"
      ? { originSlot }
      : undefined;
  // Pre-address jobs cannot identify which sender a queued message used.
  if (
    app.messaging?.senders.some(
      (s) =>
        s.profile === senderProfile &&
        effective(current.config, senderProfile, senderSlot(s)) === "hold",
    )
  )
    return revisionOf(pin);
}
export async function blockedRoute(t: Tx, app: App, pin: Pin) {
  const { senderProfile, provider, routeRevision } = pin;
  const current = await directory(t.db, t.s);
  if (pin.slot) return directoryBlock(t, app, pin, current);
  const hold = legacyHold(app, current, pin);
  if (hold) return hold;
  const revision = revisionOf(pin);
  if (!rehearsal(app) || t.epoch !== undefined) return { provider };
  const latest = await head(t.db, t.s, senderProfile);
  if (!current && latest?.target === "hold") return { senderProfile };
  if ((latest?.revision ?? 0) < routeRevision) return revision;
  if (provider === "sink") return;
  if (provider !== "zoho-test" || !routeRevision) return revision;
  if (!app.messaging?.senders.some((s) => s.profile === senderProfile))
    return { senderProfile };
  const { plan, gaps } = candidate(app, pin.senderProfile, pin.routeRevision);
  const stored = (
    await t.db.query(
      "select plan from hm_route where scope=$1 and profile=$2 and revision=$3 and target='zoho-test'",
      [t.s, pin.senderProfile, pin.routeRevision],
    )
  ).rows[0];
  if (gaps.length || !isDeepStrictEqual(stored?.plan, plan)) return revision;
  if (await feedbackDelayed(t)) return { provider };
}
