import { isDeepStrictEqual } from "node:util";
import { syntheticCapacity } from "./capacity.js";
import { digest, scope, type App } from "./registry.js";

export function groups(app: App, from: string) {
  const r = app.route;
  const org = app.organization + "/" + app.environment;
  return {
    organization: org,
    provider:
      r.type === "sink" ? "sink/" + org : "ses/" + r.account + "/" + r.region,
    project: org + "/" + app.project,
    sender: org + "/" + digest(from.toLowerCase()),
    application: scope(app),
  };
}
export function trustDomains(app: App) {
  const { organization, provider } = groups(app, "");
  return ["org/" + organization, "provider/" + provider];
}

export const capacityKey = (
  sender: { address: string; class: string },
  provider?: string,
) =>
  (provider === "zoho" ? "zoho-" : "") +
  "v2-" +
  // Schema 015 has three physical capacity lanes. Commercial scopes
  // exclusively use the non-priority billing lane and their own sender.
  (sender.class === "marketing" ? "transactional" : sender.class) +
  "-" +
  digest(sender.address.toLowerCase());
export function profileLimits(app: App) {
  const profiles: Record<string, unknown> = {};
  for (const [profile, from] of Object.entries(app.from))
    if (from) profiles[profile] = capacity(app, from)?.limits;
  for (const sender of app.messaging?.senders ?? []) {
    profiles[capacityKey(sender)] = capacity(app, sender.address)?.limits;
    if (app.zoho?.senders.includes(sender.address))
      profiles[capacityKey(sender, "zoho")] = capacity(
        app,
        sender.address,
        "zoho",
      )?.limits;
  }
  return profiles;
}
export function capacity(app: App, from: string, provider?: string) {
  const policy =
    app.capacity ?? (app.route.type === "sink" ? syntheticCapacity : undefined);
  if (!policy) return;
  const g = groups(app, from);
  const limits = Object.fromEntries(
    (Object.keys(g) as (keyof typeof g)[]).map((k) => [
      k + "/" + g[k],
      { ...policy[k], tariff: policy.tariff },
    ]),
  );
  if (provider === "zoho") {
    const link = app.zoho;
    if (!link?.senders.includes(from)) return;
    delete limits["provider/" + g.provider];
    limits["provider/zoho/" + link.accountPool] = {
      ...link.provider,
      tariff: link.tariff,
    };
    return { limits, tariff: link.tariff };
  }
  return { limits, tariff: policy.tariff };
}

// Each shared technical bucket must leave room for all approved applications.
// Count an application only once per shared sender, even with multiple profiles.
type Share = { app: App; identity: boolean; regular: boolean };
function senderBuckets(app: App, address: string) {
  const buckets = groups(app, address);
  const keys = (["organization", "project", "provider", "sender"] as const).map(
    (k) => k + "/" + buckets[k],
  );
  if (app.zoho?.senders.includes(address))
    keys.push("provider/zoho/" + app.zoho.accountPool);
  return keys;
}
function allocations(apps: App[]) {
  const groupsByBucket = new Map<string, Map<string, Share>>();
  for (const app of apps) {
    if (app.route.type !== "ses-production") continue;
    for (const sender of app.messaging?.senders ?? []) {
      const keys = senderBuckets(app, sender.address);
      for (const key of keys) {
        const group = groupsByBucket.get(key) ?? new Map<string, Share>();
        const share = group.get(scope(app)) ?? {
          app,
          identity: false,
          regular: false,
        };
        share[sender.class === "identity" ? "identity" : "regular"] = true;
        group.set(scope(app), share);
        groupsByBucket.set(key, group);
      }
    }
  }
  return groupsByBucket;
}
function validatePool(shares: Share[]) {
  const first = shares[0]!.app.zoho!;
  for (const { app } of shares) {
    if (
      !isDeepStrictEqual(app.zoho?.provider, first.provider) ||
      !isDeepStrictEqual(app.zoho!.tariff, first.tariff)
    )
      throw new Error("Inconsistent Zoho pool limits or tariff");
  }
  return first.provider;
}
function reservedSlots(shares: Share[], authSlots: number) {
  // hm_reserve counts identity traffic against the same rolling total.
  // Every other mixed application can spend its entire share on identity
  // before the last ordinary send. Only guaranteed unused slots count.
  let unused = 0,
    lastOrdinary = authSlots;
  for (const { app, identity, regular } of shares) {
    const slots = app.capacity!.application.authSlots;
    if (!identity) unused += slots;
    if (regular) lastOrdinary = Math.min(lastOrdinary, identity ? slots : 0);
  }
  return { unused, lastOrdinary };
}
export function assertAllocations(apps: App[]) {
  for (const [name, group] of allocations(apps)) {
    if (group.size < 2) continue;
    const k = name.split("/")[0] as
      "organization" | "project" | "provider" | "sender";
    const shares = [...group.values()];
    const plans = shares.map(({ app }) => app.capacity!);
    const shared = name.startsWith("provider/zoho/")
      ? validatePool(shares)
      : plans[0]![k];
    const { unused, lastOrdinary } = reservedSlots(shares, shared.authSlots);
    for (const field of [
      "second",
      "day",
      "concurrent",
      "monthlyMicros",
    ] as const) {
      const total = plans.reduce((n, p) => n + p.application[field], 0);
      if (
        total > shared[field] ||
        (field !== "monthlyMicros" &&
          total - unused - lastOrdinary > shared[field] - shared.authSlots)
      )
        throw new Error(
          "Shared capacity allocation exceeded: " + k + "/" + field,
        );
    }
  }
}
