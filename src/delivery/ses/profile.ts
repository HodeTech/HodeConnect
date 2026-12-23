import { approvedSession, verifyCanary } from "../canary.js";
import { protectedFile } from "../../access/tls.js";
import { decode } from "../../shared/json.js";
import { canonicalize } from "json-canonicalize";
import { digest, type App } from "../../access/registry.js";
import { catalogDigest, published } from "../../messages/catalog.js";

// Used after schema and catalog validation. Rotate credentials independently.
// Delayed evidence keeps its original route identifier across profile changes.
export function sesProfile({ credentials: _credentials, ...profile }: App) {
  const { route, catalog, from, support, accountOrigin } = profile;
  if (
    route.type === "sink" ||
    profile.environment !==
      (route.type === "ses-canary" ? "production" : "staging") ||
    !profile.enabled ||
    !profile.workload ||
    !profile.sharedSafety ||
    !profile.capacity ||
    !catalog ||
    !Object.keys(from).length ||
    (route.type === "ses-test" &&
      (catalog.products.some((p) => p.allowCopies) ||
        from.accounts !== undefined ||
        Object.keys(from).length !== 1 ||
        catalog.grants.filter((grant) => grant.state === "active").length !==
          1)) ||
    (from.billing && !accountOrigin) ||
    Object.keys(from).some(
      (sender) => !published(catalog, sender as keyof typeof from).length,
    )
  )
    throw new Error("Incomplete SES profile");
  return digest(
    canonicalize({
      profile,
      catalog: catalogDigest(catalog, from, support, accountOrigin, route),
    }),
  );
}

export function verifySesProfiles(apps: App[], approved: string | undefined) {
  // Profile digests are opaque. Consume each approval exactly once.
  const approvals = approved ? approved.split(",") : [];
  const remaining = new Set(approvals);
  const required = apps.filter(
    (app) => app.enabled && app.route.type !== "sink",
  );
  if (
    required.length !== approvals.length ||
    !required.every((app) => remaining.delete(sesProfile(app)))
  )
    throw new Error("SES profile review required");
}

export function verifySesStartup(
  apps: App[],
  mode: string,
  env: NodeJS.ProcessEnv,
) {
  const prod = apps.find((a) => a.route.type === "ses-canary");
  if (prod) {
    if (
      apps.length !== 1 ||
      env.HC_PRIVATE !== "yes" ||
      !["api", "worker", "intake"].includes(mode) ||
      env.HC_ALLOW_SES_TEST ||
      env.HC_ALLOW_SIMULATOR ||
      env.HC_SES_PROFILES ||
      !env.HC_CANARY_REVIEW
    )
      throw Error("Production route not authorized");
    const pins = verifyCanary(
      prod,
      decode(protectedFile(env.HC_CANARY_REVIEW)),
      Number(env.HC_EPOCH),
    );
    if (mode === "api") {
      if (env.HC_CANARY_SESSION)
        throw Error("API must not receive provider credentials");
      return;
    }
    if (!env.HC_CANARY_SESSION) throw Error("Missing production session");
    return approvedSession(
      decode(protectedFile(env.HC_CANARY_SESSION)),
      mode === "worker" ? pins.worker : pins.intake,
    );
  }
  if (env.HC_CANARY_REVIEW || env.HC_CANARY_SESSION)
    throw Error("Canary settings require dedicated production");
  const simulator = apps.some((a) => a.route.type === "ses-simulator");
  const test = apps.some((a) => a.route.type === "ses-test");
  if (
    ((simulator || test) && (env.HC_PRIVATE !== "yes" || mode === "all")) ||
    (simulator && env.HC_ALLOW_SIMULATOR !== "yes") ||
    (test && env.HC_ALLOW_SES_TEST !== "yes") ||
    // SDK clients in a process share a credential chain.
    ((test || simulator) &&
      mode !== "api" &&
      apps.filter((a) => a.route.type !== "sink").length !== 1) ||
    (mode === "intake" && !simulator && !test)
  )
    throw new Error("SES route not authorized");
  if (mode !== "intake") verifySesProfiles(apps, env.HC_SES_PROFILES);
}
