import { canonicalize } from "json-canonicalize";
import { digest, type App } from "../../access/registry.js";
import { catalogDigest, published } from "../../messages/catalog.js";

// Used after schema and catalog validation. Rotate credentials independently.
// Delayed evidence keeps its original route identifier across profile changes.
export function simulatorProfile({
  credentials: _credentials,
  ...profile
}: App) {
  const { route, catalog, from, support, accountOrigin } = profile;
  if (
    route.type !== "ses-simulator" ||
    profile.environment !== "staging" ||
    !profile.enabled ||
    !profile.workload ||
    !profile.sharedSafety ||
    !profile.capacity ||
    !catalog ||
    !Object.keys(from).length ||
    (from.billing && !accountOrigin) ||
    Object.keys(from).some(
      (sender) => !published(catalog, sender as keyof typeof from).length,
    )
  )
    throw Error("Incomplete simulator profile");
  return digest(
    canonicalize({
      profile,
      catalog: catalogDigest(catalog, from, support, accountOrigin, route),
    }),
  );
}

export function verifySimulatorProfiles(
  apps: App[],
  approved: string | undefined,
) {
  const expected = apps
    .filter((a) => a.enabled && a.route.type === "ses-simulator")
    .map(simulatorProfile)
    .sort();
  if (
    expected.length &&
    approved?.split(",").sort().join(",") !== expected.join(",")
  )
    throw Error("Simulator profile review required");
}
