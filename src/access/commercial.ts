import type { App, Right } from "./registry.js";

export const lifecycleRights = [
  "messages.read",
  "messages.cancel",
  "events.read",
] as const;
export const commercialRights = [
  "messages.write",
  ...lifecycleRights,
] as const satisfies readonly Right[];
export function commercial(route: App["route"]) {
  return "commercial" in route && route.commercial === true;
}

// The grant is deliberately redundant. Adding a sender to an existing scope
// must never promote its unrestricted writers or provider to commercial use.
export function assertCommercial(app: App) {
  const { route, messaging: v, credentials } = app;
  if (!commercial(route)) {
    if (v?.senders.some((s) => s.class === "marketing"))
      throw new Error("Commercial route required");
    return;
  }
  if (
    !(
      (route.type === "sink" && app.environment === "development") ||
      (route.type === "ses-production" && app.environment === "production")
    ) ||
    !route.oneClickOrigins?.length ||
    !app.sharedSafety ||
    app.deliveryTest ||
    app.zoho ||
    app.catalog ||
    !v ||
    v.schedule ||
    v.copies ||
    v.assets ||
    v.portability ||
    v.senders.some((s) => s.class !== "marketing") ||
    credentials.some(
      (c) =>
        c.apiVersion !== 2 ||
        c.scopes.length !== 1 ||
        (c.scopes.includes("messages.write") && !c.profiles?.length),
    ) ||
    !commercialRights.every((right) =>
      credentials.some((c) => !c.notifications && c.scopes.includes(right)),
    )
  )
    throw new Error("Incomplete or mixed commercial scope");
}

// Also run over the complete installation. Production registries are parsed
// one at a time and cannot see their neighbours.
export function assertSeparateSenders(apps: App[]) {
  const domains = new Map<string, boolean>();
  const project = (a: App) =>
    [a.organization, a.environment, a.project].join("/");
  const shared = new Set(apps.filter((a) => commercial(a.route)).map(project));
  for (const app of apps) {
    if (shared.has(project(app)) && !app.sharedSafety)
      throw new Error("Commercial projects require shared restrictions");
    const dedicated = commercial(app.route);
    for (const address of Object.values(app.from)) {
      if (!address) continue;
      const domain = address.split("@")[1]!.toLowerCase();
      if (domains.has(domain) && domains.get(domain) !== dedicated)
        throw new Error("Commercial traffic requires a separate sender domain");
      domains.set(domain, dedicated);
    }
  }
}
