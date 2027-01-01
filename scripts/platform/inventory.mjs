// The release owner signs the entire next inventory. No materialized credentials.
import { createHash, verify } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import {
  fingerprint,
  fullScope,
  validatePlan,
} from "../../dist/src/platform/plan.js";
import { portfolio } from "../../dist/src/platform/portfolio.js";
import { productNetwork } from "../product-network.mjs";
export const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const serial = z.int().positive();
export const roles = ["api", "worker", "intake"];
export function requireState(ok, reason = "Platform evidence mismatch") {
  if (!ok) throw new Error(reason);
}
export function pin(key) {
  requireState(key.type === "public" && key.asymmetricKeyType === "ed25519");
  return createHash("sha256")
    .update(key.export({ type: "spki", format: "der" }))
    .digest("hex");
}
export function authenticated(schema, packet, key, expected) {
  const { decision, signature } = z
    .strictObject({
      decision: schema,
      signature: z.string().regex(/^[a-zA-Z0-9_-]{86}$/),
    })
    .parse(packet);
  const bytes = Buffer.from(signature, "base64url");
  requireState(
    pin(key) === expected &&
      bytes.toString("base64url") === signature &&
      verify(null, Buffer.from(canonicalize(decision)), key, bytes),
    "Signature rejected",
  );
  return decision;
}
export const windowFields = {
  // PostgreSQL prints UUIDs in lowercase. Reject alternate spellings before
  // a signed operation can enter a journal it cannot subsequently resume.
  operation: z.uuid().lowercase(),
  issued: serial,
  until: serial,
};
export function inWindow(d, now) {
  requireState(
    Number.isSafeInteger(now) &&
      d.issued <= now &&
      now < d.until &&
      d.until - d.issued <= 3_600_000,
    "Approval expired or not yet valid",
  );
}
const boundary = z.strictObject({
  scope: fullScope,
  epoch: serial.max(2147483647),
  vault: hash,
  memoryMiB: serial,
});
export const inventory = z.strictObject({
  type: z.literal("hc.inventory.1"),
  environment: z.literal("production"),
  release: hash,
  root: hash,
  generation: serial.max(2147483647),
  previous: hash.nullable(),
  ...windowFields,
  applications: z.array(boundary).max(31),
  products: z.array(z.unknown()).max(31),
  assignments: z.array(z.unknown()).max(31),
  network: z.unknown().nullable(),
  trial: z
    .strictObject({
      operation: z.uuid().lowercase(),
      until: serial,
      platform: hash,
    })
    .optional(),
});
function inspectBound(packet, trust, historyDigest) {
  const root = validatePlan(trust.root);
  requireState(
    root.route === "management" &&
      root.solo &&
      !root.products &&
      root.solo.releaseKey === trust.owner &&
      ![trust.owner, root.solo.recoveryKey, root.trustRoot].includes(
        trust.witnessPin,
      ),
  );
  const d = authenticated(inventory, packet, trust.key, trust.owner);
  requireState(
    d.issued < d.until &&
      d.until - d.issued <= 3600000 &&
      d.root === fingerprint(root) &&
      d.release === hash.parse(trust.release),
  );
  const n = d.applications.length;
  requireState(
    (d.generation === 1) === (d.previous === null) &&
      (d.generation !== 1 ||
        (!n && fingerprint(d) === hash.parse(trust.genesis))) &&
      n === d.products.length &&
      n === d.assignments.length &&
      (n === 0) === (d.network === null),
  );
  if (d.trial)
    requireState(
      n === 1 &&
        d.trial.operation !== d.operation &&
        d.trial.until > d.issued &&
        d.trial.until <= d.issued + 3600000 &&
        d.trial.until <= d.until,
    );
  const packageData = { products: d.products, assignments: d.assignments };
  const group = n
    ? portfolio({ ...root, products: fingerprint(packageData) }, packageData)
    : null;
  if (d.trial) {
    const [app] = group.apps,
      deadline = d.trial.until;
    requireState(
      app.enabled &&
        app.route.type === "ses-production" &&
        !app.route.commercial &&
        !app.zoho &&
        app.messaging?.copies === false &&
        app.credentials.some((k) => k.scopes.includes("messages.write")) &&
        app.credentials.every(
          (k) =>
            k.apiVersion === 2 &&
            k.scopes.length === 1 &&
            !k.scopes.includes("templates.manage") &&
            !k.batch &&
            !k.notifications &&
            Date.parse(k.expiresAt) > d.issued &&
            Date.parse(k.expiresAt) <= deadline,
        ),
      "A trial requires expiring, single-operation v2 credentials",
    );
  }
  const wiring = group ? productNetwork(group, d.network) : null;
  const entries = (group?.plan.entries ?? []).map((e, i) => {
    const rule = d.applications[i];
    requireState(
      rule.scope === e.scope &&
        rule.vault ===
          fingerprint({
            release: d.release,
            scope: e.scope,
            epoch: rule.epoch,
          }),
    );
    const peer = d.network.peers.find((p) => p.scope === e.scope);
    return {
      id: e.id,
      scope: e.scope,
      epoch: rule.epoch,
      digest: fingerprint({
        rule,
        ...(d.trial && { trial: d.trial }),
        e,
        peer,
        endpoint: d.network.endpoint,
        publicKey: d.network.publicKey,
      }),
    };
  });
  const state = { decision: d, digest: fingerprint(d), entries, wiring };
  // Historical capacity is not today's admission budget. Resolve the exact
  // signed prior state even when removing scopes to meet a reduced budget.
  if (historyDigest !== undefined) {
    requireState(state.digest === historyDigest);
    return state;
  }
  const budget = z
    .strictObject({
      connections: serial,
      memoryMiB: serial,
      scopes: z.int().nonnegative(),
    })
    .parse(trust.available);
  requireState(
    n <= budget.scopes &&
      (group?.plan.connections.maximum ?? 0) <= budget.connections &&
      d.applications.reduce((a, x) => a + x.memoryMiB, 0) <= budget.memoryMiB,
    "Insufficient measured capacity",
  );
  return state;
}
export function inspect(packet, trust) {
  return inspectBound(packet, trust);
}
export function history(packet, trust, digest) {
  return inspectBound(packet, trust, hash.parse(digest));
}
// Hash public identifiers with a stable scope owner. A removed peer or token
// cannot be reintroduced even with a higher epoch or under another scope.
export function identities(state) {
  const out = new Map();
  if (!state) return out;
  for (const product of state.decision.products) {
    const [app] = product.registry,
      scope = product.plan.scopes[0];
    const peer = state.decision.network.peers.find((p) => p.scope === scope);
    const values = [
      peer.publicKey,
      app.workload,
      app.nextWorkload,
      ...app.credentials.map((c) => c.sha256),
      app.zoho?.sendDigest,
      app.zoho?.signatureDigest,
      app.zoho?.previousSignature?.digest,
    ];
    for (const value of values.filter(Boolean)) {
      const digest = fingerprint(value);
      requireState(!out.has(digest), "Duplicate scope identity");
      out.set(digest, scope);
    }
  }
  return out;
}
export function difference(old, next) {
  const before = new Map(old?.entries.map((x) => [x.id, x]) ?? []);
  const after = new Map(next.entries.map((x) => [x.id, x]));
  const changed = (map, x) => map.get(x.id)?.digest !== x.digest;
  const stop = [...before.values()].filter((x) => changed(after, x));
  const start = next.entries.filter((x) => changed(before, x));
  for (const e of start)
    requireState(
      !before.has(e.id) || e.epoch > before.get(e.id).epoch,
      "Expected a higher epoch",
    );
  return { stop, start };
}
const continuationSchema = z.strictObject({
  type: z.literal("hc.inventory.resume.1"),
  digest: hash,
  ...windowFields,
});
export function candidate(packet, trust, prior, now, continuation) {
  const next = inspect(packet, trust),
    d = next.decision;
  let authorization = d;
  if (continuation !== undefined) {
    authorization = authenticated(
      continuationSchema,
      continuation,
      trust.key,
      trust.owner,
    );
    requireState(
      authorization.digest === next.digest &&
        authorization.operation === d.operation &&
        authorization.issued >= d.until &&
        d.until > d.issued &&
        d.until - d.issued <= 3600000,
    );
  }
  inWindow(authorization, now);
  requireState(
    d.generation === (prior?.decision.generation ?? 0) + 1 &&
      d.previous === (prior?.digest ?? null),
  );
  if (d.trial)
    requireState(
      prior?.entries.length === 0 && (continuation || now < d.trial.until),
    );
  if (prior?.decision.trial) requireState(next.entries.length === 0);
  if (!prior)
    requireState(
      !next.entries.length && next.digest === hash.parse(trust.genesis),
      "Explicit signed empty inventory required",
    );
  return { next, delta: difference(prior, next), authorization };
}
export function units(entries, role) {
  z.enum(roles).parse(role);
  return entries.map(
    ({ id }) =>
      "hc-" +
      role +
      "@" +
      z
        .string()
        .regex(/^hc_[a-f0-9]{20}$/)
        .parse(id) +
      ".service",
  );
}
