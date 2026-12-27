import { z } from "zod";
import { fingerprint, validatePlan, type Plan } from "./plan.js";
import { fleet } from "./fleet.js";
import { registry, scope } from "../access/registry.js";
import { assertAllocations } from "../access/domains.js";
import { flexible } from "../access/proposal.js";

const packageSchema = z.strictObject({
  products: z.array(z.unknown()).min(1).max(31),
  assignments: z.array(z.unknown()),
});
// Only the staff installation consumes the aggregate. Each runtime retains
// a single application, independent primary identity and operator binding.
export function portfolio(root: Plan, raw: unknown) {
  const input = packageSchema.parse(raw);
  if (
    root.route !== "management" ||
    !root.solo ||
    root.products !== fingerprint(input)
  )
    throw new Error("Unapproved product inventory");
  const plan = fleet(input.products, input.assignments);
  const destinations = new Map<string, string>();
  const databaseHost = "db." + root.domain;
  if (
    root.monitor === databaseHost ||
    new URL(root.issuer).hostname === databaseHost
  )
    throw new Error("Invalid management database hostname");
  const reserved = new Set([
    root.domain,
    root.monitor,
    new URL(root.issuer).hostname,
    databaseHost,
    ...plan.entries.map(({ host }) => host.slice("api.".length)),
  ]);
  const apps = input.products.map((item) => {
    const data = z
      .object({ plan: z.unknown(), registry: z.unknown() })
      .parse(item);
    const p = validatePlan(data.plan);
    const app = registry(data.registry)[0]!;
    const s = scope(app);
    if (
      !flexible(app) ||
      p.route !== "ses-production" ||
      p.project !== root.project ||
      p.region !== root.region ||
      p.image !== root.image ||
      p.database !== root.database ||
      p.placement !== root.placement ||
      p.trustRoot !== root.trustRoot ||
      p.issuer !== root.issuer ||
      p.client === root.client ||
      p.generation === root.generation ||
      !p.solo ||
      fingerprint(p.solo) !== fingerprint(root.solo) ||
      root.scopes.includes(s) ||
      p.domain === root.monitor ||
      p.domain === databaseHost ||
      p.monitor === root.domain ||
      p.monitor === databaseHost ||
      reserved.has("api." + p.domain) ||
      !s.startsWith(root.scopes[0]!.split("/").slice(0, 2).join("/") + "/")
    )
      throw new Error("Product outside installation");
    for (const d of p.destinations ?? []) {
      if (reserved.has(d.domain) || destinations.has(d.scope))
        throw new Error("Invalid product destination");
      destinations.set(d.scope, d.domain);
    }
    return app;
  });
  assertAllocations(apps);
  return {
    apps,
    // The product gateway accepts only each product's VPN peer. The
    // colocated studio uses the signed API port with the same TLS identity.
    targets: new Map(
      plan.entries.map(({ scope, host, port }) => [
        scope,
        { hostname: "127.0.0.1", port, servername: host },
      ]),
    ),
    plan,
    staff: {
      ...root,
      destinations: Array.from(destinations, ([scope, domain]) => ({
        scope,
        domain,
      })),
      scopes: [...root.scopes, ...plan.entries.map((e) => e.scope)],
    },
  };
}
