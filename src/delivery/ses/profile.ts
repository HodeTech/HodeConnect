import { continuousStartup } from "./production.js";
import { approvedSession, verifyCanary } from "../canary.js";
import { protectedFile } from "../../access/tls.js";
import { decode } from "../../shared/json.js";
import { canonicalize } from "json-canonicalize";
import { digest, type App } from "../../access/registry.js";
import { catalogDigest, published } from "../../messages/catalog.js";
import { flexible } from "../../access/proposal.js";

// Used after schema and catalog validation. Rotate credentials independently.
// Delayed evidence keeps its original route identifier across profile changes.
export function sesProfile(app: App) {
  const { credentials: _credentials, ...profile } = app;
  const { route, catalog, from, support, accountOrigin } = profile;
  const direct = route.type === "ses-production" && flexible(app);
  if (
    route.type === "sink" ||
    profile.environment !==
      (route.type === "ses-canary" || route.type === "ses-production"
        ? "production"
        : "staging") ||
    (!profile.enabled && route.type !== "ses-production") ||
    !profile.workload ||
    !profile.sharedSafety ||
    !profile.capacity ||
    (!direct && !catalog) ||
    !Object.keys(from).length ||
    ((route.type === "ses-test" || route.type === "ses-sandbox") &&
      (!catalog ||
        catalog.products.some((p) => p.allowCopies) ||
        from.accounts !== undefined ||
        Object.keys(from).length !== 1 ||
        catalog.grants.filter((grant) => grant.state === "active").length !==
          1)) ||
    (!direct && from.billing && !accountOrigin) ||
    (!direct &&
      catalog &&
      Object.keys(from).some(
        (sender) => !published(catalog, sender as keyof typeof from).length,
      ))
  )
    throw new Error("Incomplete SES profile");
  return digest(
    canonicalize({
      profile,
      catalog: catalog
        ? catalogDigest(catalog, from, support, accountOrigin, route)
        : null,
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
  const continuous = apps.find((a) => a.route.type === "ses-production");
  if (
    continuous ||
    env.HC_PRODUCTION_REVIEW !== undefined ||
    env.HC_PRODUCTION_SESSION !== undefined
  ) {
    if (!continuous || apps.length !== 1)
      throw new Error("Dedicated production required");
    return continuousStartup(continuous, mode, env, sesProfile(continuous));
  }
  const sandbox = apps.some((a) => a.route.type === "ses-sandbox");
  if (sandbox || env.HC_ALLOW_SES_SANDBOX !== undefined) {
    if (
      !sandbox ||
      apps.length !== 1 ||
      env.HC_ALLOW_SES_SANDBOX !== "yes" ||
      env.HC_PRIVATE !== "yes" ||
      env.HC_ALLOW_SES_TEST ||
      env.HC_ALLOW_SIMULATOR ||
      env.HC_CANARY_SESSION ||
      env.HC_CANARY_REVIEW ||
      !["api", "intake", "worker"].includes(mode) ||
      (mode === "worker" && env.HC_CONSOLE_DISPATCH !== "on-demand") ||
      !apps[0]?.from.alerts ||
      apps[0].route.type !== "ses-sandbox" ||
      apps[0].route.region !== "eu-north-1"
    )
      throw new Error("Local sandbox console required");
    verifySesProfiles(apps, env.HC_SES_PROFILES);
    return;
  }
  const prod = apps.find((a) => a.route.type === "ses-canary");
  if (prod) return verifyProduction(prod, apps.length, mode, env);
  verifyStaging(apps, mode, env);
}
function verifyProduction(
  prod: App,
  count: number,
  mode: string,
  env: NodeJS.ProcessEnv,
) {
  if (
    count !== 1 ||
    env.HC_PRIVATE !== "yes" ||
    !["api", "worker", "intake"].includes(mode) ||
    env.HC_ALLOW_SES_TEST ||
    env.HC_ALLOW_SIMULATOR ||
    env.HC_SES_PROFILES ||
    !env.HC_CANARY_REVIEW
  )
    throw new Error("Production route not authorized");
  const pins = verifyCanary(
    prod,
    decode(protectedFile(env.HC_CANARY_REVIEW)),
    Number(env.HC_EPOCH),
  );
  if (mode === "api") {
    if (env.HC_CANARY_SESSION)
      throw new Error("API must not receive provider credentials");
    return;
  }
  if (!env.HC_CANARY_SESSION) throw new Error("Missing production session");
  return approvedSession(
    decode(protectedFile(env.HC_CANARY_SESSION)),
    mode === "worker" ? pins.worker : pins.intake,
  );
}
function verifyStaging(apps: App[], mode: string, env: NodeJS.ProcessEnv) {
  if (env.HC_CANARY_REVIEW || env.HC_CANARY_SESSION)
    throw new Error("Canary settings require dedicated production");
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
