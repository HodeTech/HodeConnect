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

export const capacityKey = (sender: { address: string; class: string }) =>
  "v2-" + sender.class + "-" + digest(sender.address.toLowerCase());
export function profileLimits(app: App) {
  const profiles: Record<string, unknown> = {};
  for (const [profile, from] of Object.entries(app.from))
    if (from) profiles[profile] = capacity(app, from)?.limits;
  for (const sender of app.messaging?.senders ?? [])
    profiles[capacityKey(sender)] = capacity(app, sender.address)?.limits;
  return profiles;
}
export function capacity(app: App, from: string) {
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
  return { limits, tariff: policy.tariff };
}
