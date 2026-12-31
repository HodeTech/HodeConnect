// Each root-managed /etc/hc/instances/<id>/<role>/ directory contains a
// restricted registry, scope.json, secrets/, binding/ (except intake), tls/
// (API), telemetry/ and a root-written environment file with witness pins.
// review.json and session.json (worker/intake only) are private files. Never put
// credentials in the environment. systemd copies just this unit's permit.
import { experiment } from "../../dist/src/platform/trial.js";
import { z } from "zod";
import { hash, requireState, roles, serial } from "./inventory.mjs";
import { fingerprint, fullScope } from "../../dist/src/platform/plan.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { scope, registry } from "../../dist/src/access/registry.js";
const idSchema = z.string().regex(/^hc_[a-f0-9]{20}$/);
const port = z.int().min(1024).max(65535);
const mounted = z.strictObject({
  digest: hash,
  epoch: serial.max(2147483647),
  port,
  metrics: port,
});
export function permitFor(current, entry, role, until) {
  const product = current.decision.products.find(
    (p) => p.plan.scopes[0] === entry.scope,
  );
  requireState(product, "Missing permit scope");
  return {
    ...(role === "worker" &&
      current.decision.trial && {
        trial: {
          operation: current.decision.trial.operation,
          inventory: current.digest,
          until: current.decision.trial.until,
        },
      }),
    runtime: current.decision.release + "." + product.plan.image,
    id: entry.id,
    scope: entry.scope,
    registry: fingerprint(product.registry),
    role,
    until,
    digest: entry.digest,
    epoch: entry.epoch,
    port: product.port,
    metrics: product.metrics[role],
  };
}
export function launchSettings(role, id, grant, descriptor, apps, now) {
  const p = mounted
    .extend({
      id: idSchema,
      runtime: z.string().regex(/^[a-f0-9]{64}\.[a-f0-9]{64}$/),
      trial: experiment.optional(),
      scope: fullScope,
      registry: hash,
      role: z.enum(roles),
      until: serial,
    })
    .parse(grant);
  // The independently provisioned descriptor pins the entire trial restriction.
  // A lost or altered permit must never fall back to a normal worker launch.
  const { trialPin, ...m } = mounted
    .extend({ trialPin: hash.optional() })
    .parse(descriptor);
  requireState(
    (!p.trial || (role === "worker" && now < p.trial.until)) &&
      trialPin === (p.trial ? fingerprint(p.trial) : undefined),
  );
  requireState(
    p.id === id &&
      p.role === role &&
      now < p.until &&
      p.until - now <= 30000 &&
      Object.keys(m).every((k) => m[k] === p[k]),
  );
  requireState(
    p.registry === fingerprint(apps) &&
      apps.length === 1 &&
      scope(registry(apps)[0]) === p.scope,
  );
  const dir = "/etc/hc/instances/" + id + "/" + role + "/";
  return {
    ...(p.trial && { HC_TRIAL: JSON.stringify(p.trial) }),
    HC_PRIVATE: "yes",
    HC_PRODUCTION_REVIEW: dir + "review.json",
    ...(role !== "api" && { HC_PRODUCTION_SESSION: dir + "session.json" }),
    HC_MODE: role,
    HC_EPOCH: String(m.epoch),
    HC_PORT: String(m.port),
    HC_REGISTRY: dir + "registry",
    HC_OBSERVABILITY: "local",
    HC_METRICS_PORT: String(m.metrics),
    HC_METRICS_TOKEN_FILE: dir + "telemetry/token",
    HC_METRICS_TLS_DIR: dir + "telemetry",
    HC_SECRETS_DIR: dir + "secrets",
    ...(role === "api" && { HC_API_TLS_DIR: dir + "tls" }),
    ...(role !== "intake" && { HC_BINDING_DIR: dir + "binding" }),
  };
}
async function launch() {
  requireState(process.argv.length === 4);
  const role = z.enum(roles).parse(process.argv[2]),
    id = idSchema.parse(process.argv[3]);
  const dir = "/etc/hc/instances/" + id + "/" + role + "/";
  const read = (path) => decode(protectedFile(path, 1048576));
  const grant = read(process.env.CREDENTIALS_DIRECTORY + "/permit");
  const values = launchSettings(
    role,
    id,
    grant,
    read(dir + "scope.json"),
    read(dir + "registry"),
    Date.now(),
  );
  if (process.env.HC_LIVE_DIR !== undefined) {
    const live = "/run/hc-live/" + id + "/" + role + "/";
    requireState(role !== "api" && process.env.HC_LIVE_DIR === live);
    values.HC_PRODUCTION_REVIEW = live + "session-review.json";
    values.HC_PRODUCTION_SESSION = values.HC_PRODUCTION_REVIEW;
  }
  for (const name of ["HC_PRODUCTION_REVIEW", "HC_PRODUCTION_SESSION"]) {
    if (process.env[name] !== undefined)
      requireState(process.env[name] === values[name]);
  }
  requireState(
    /^\/opt\/hc-runtime\/[a-f0-9]{64}$/.test(process.cwd()) &&
      process.env.HC_TRIAL === undefined &&
      grant.runtime === process.env.HC_RUNTIME,
  );
  Object.assign(process.env, values);
  await import(process.cwd() + "/dist/src/main.js");
}
if (import.meta.main)
  await launch().catch(() => {
    console.error("Scope launch rejected");
    process.exitCode = 1;
  });
