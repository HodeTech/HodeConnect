// Shared with the Worker. Never copy free-form labels, annotations or bodies into signals.
export const route = "/v1/signals";
export const sources = ["a", "b", "watchdog"];
export const names = [
  "PlatformInventoryMissing",
  "PlatformSupervisorMissing",
  "PlatformScopeMissing",
  "PlatformDependencyStale",
  "PairScrapeMissing",
  "PairResourcePressure",
  "PairDiskCritical",
  "PairHostSignalsMissing",
  "PlatformChangePending",
];
const exact = (x, keys) =>
  Object.keys(x).length === keys.length &&
  keys.every((key) => Object.hasOwn(x, key));
export function validSignal(x, now) {
  if (
    !x ||
    !Number.isSafeInteger(x.at) ||
    x.at < now - 15000 ||
    x.at > now + 5000
  )
    return false;
  if (x.kind === "pulse")
    return (
      (x.side === "a" || x.side === "b") && exact(x, ["at", "kind", "side"])
    );
  if (x.side !== "b") return false;
  if (x.kind === "watchdog") return exact(x, ["at", "kind", "side"]);
  return (
    x.kind === "incident" &&
    exact(x, ["at", "changed", "group", "kind", "name", "open", "side"]) &&
    Number.isSafeInteger(x.changed) &&
    x.changed > 0 &&
    x.changed <= x.at + 5000 &&
    names.includes(x.name) &&
    typeof x.open === "boolean" &&
    typeof x.group === "string" &&
    /^[a-f0-9]{32}$/.test(x.group)
  );
}
export const signedBytes = (host, body) =>
  new TextEncoder().encode(
    ["hc.alarm.1", "POST", host, route, body].join("\n"),
  );
export const hostPattern =
  /^hc-pair-alerts\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/;
export function validPublicKey(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value))
    return false;
  const raw = atob(value);
  return btoa(raw) === value && raw !== "\0".repeat(32);
}
