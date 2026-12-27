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
  provider: "sink" | "zoho-test";
  routeRevision: number;
  senderProfile: string;
};
export async function selectRoute(
  t: Tx,
  app: App,
  profile: string,
  base: Omit<RenderedMail, "attemptId" | "to">,
  all: readonly { to: RenderedMail["to"] }[],
) {
  if (!app.messaging?.portability) return;
  if (!rehearsal(app) || t.epoch !== undefined)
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
  let wireBytes = 0;
  for (const { to } of all) {
    wireBytes = Math.max(
      wireBytes,
      zohoBytes({ ...base, attemptId: opaque("att"), to }, route, +t.now),
    );
    if (!Number.isFinite(wireBytes)) throw new Problem(413, "oversized");
  }
  return { pin, wireBytes, source: sourceFor(route.agent, base.from.address) };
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
export async function blockedRoute(t: Tx, app: App, pin: Pin) {
  const { senderProfile, provider, routeRevision } = pin;
  const revision = { senderProfile, provider, routeRevision };
  if (!rehearsal(app) || t.epoch !== undefined) return { provider };
  const latest = await head(t.db, t.s, senderProfile);
  if (latest?.target === "hold") return { senderProfile };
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
