import { z } from "zod";
import { createHash } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { scope, registry } from "../access/registry.js";

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const environment = z.enum(["development", "staging", "production"]);
export const fullScope = z
  .string()
  .regex(/^(?:[a-z][a-z0-9-]{0,47}\/){3}(?:development|staging|production)$/)
  .refine((value) => {
    const parts = value.split("/");
    return (
      parts.length === 4 &&
      parts.slice(0, 3).every((p) => slug.safeParse(p).success) &&
      environment.safeParse(parts[3]).success
    );
  });
export const staffRole = z.enum([
  "admin",
  "approver",
  "operations",
  "finance",
  "support",
  "editor",
]);
export type StaffRole = z.infer<typeof staffRole>;
const editing = [
  "list",
  "head",
  "version",
  "history",
  "preview",
  "create",
  "save",
  "publish",
  "disable",
  "delete",
] as const;
export const templateAction = (action: string) =>
  (editing as readonly string[]).includes(action);
const operations = [
  "report",
  "usage",
  "find",
  "controls",
  "pause",
  "revoke",
  "stop",
  "probe",
  "certificate",
] as const;
const requests = ["requestRole", "withdraw"] as const;
const review = ["decide", "approvals", "audit"] as const;
export const capabilities = {
  admin: [
    "members",
    "trace",
    "providers",
    "providerSave",
    "providerCheck",
    "providerTest",
    "routeCheck",
    "routeChange",
    "simulate",
    "quota",
    "designRead",
    "designWrite",
    "trial",
    "trialSend",
    "request",
    "assign",
    "cancel",
    "remove",
    "suspend",
    ...review,
    ...operations,
    ...editing,
  ],
  approver: review,
  operations: [...operations, ...requests],
  support: ["find", ...requests],
  finance: ["report", "usage", ...requests],
  editor: [
    "usage",
    "designRead",
    "designWrite",
    "trial",
    "trialSend",
    ...editing,
    ...requests,
  ],
} as const satisfies Record<StaffRole, readonly string[]>;
export function permitted(role: StaffRole, action: string, target: string) {
  return (
    fullScope.safeParse(target).success &&
    (!(
      role === "editor" ||
      templateAction(action) ||
      action === "routeChange" ||
      action === "routeCheck" ||
      action === "trial" ||
      action === "trialSend"
    ) ||
      target.endsWith("/development")) &&
    (capabilities[role] as readonly string[]).includes(action)
  );
}

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const host = z
  .string()
  .max(253)
  .regex(/^(?:[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
const schema = z.strictObject({
  version: z.literal(1),
  placement: z.enum(["single", "private"]).optional(),
  solo: z
    .strictObject({
      ownerId: z.int().positive(),
      adminSubject: hash,
      releaseKey: hash,
      recoveryKey: hash,
    })
    .optional(),
  environment,
  project: z.string().regex(/^[1-9]\d{0,17}$/),
  region: z.enum(["hel1", "fsn1", "nbg1"]),
  domain: host,
  destinations: z
    .array(z.strictObject({ scope: fullScope, domain: host }))
    .max(32)
    .optional(),
  scopes: z.array(fullScope).min(1).max(32),
  database: slug,
  issuer: z
    .string()
    .regex(/^https:\/\/[a-z0-9.-]+\/realms\/[a-z][a-z0-9-]{0,47}$/),
  client: slug,
  acr: z.literal("hc-webauthn"),
  trustRoot: hash,
  secretsVersion: z.int().positive(),
  generation: z.uuid().toLowerCase(),
  monitor: host,
  schema: z.strictObject({ service: z.literal(15), staff: z.literal(4) }),
  image: hash,
  registry: hash,
  route: z.enum(["sink", "ses-canary", "ses-production", "management"]),
  products: hash.optional(),
  onboarding: z
    .strictObject({
      second: z.int().positive().max(10000),
      day: z.int().positive().max(10000000),
      monthlyMicros: z.int().positive(),
    })
    .optional(),
});
export type Plan = z.infer<typeof schema>;
export function fingerprint(value: unknown) {
  return createHash("sha256").update(canonicalize(value)).digest("hex");
}
export function validatePlan(value: unknown) {
  const p = schema.parse(value);
  const production = p.environment === "production";
  if (
    p.destinations?.some(
      (d) =>
        d.domain === p.domain ||
        d.scope.endsWith("/" + p.environment) ||
        !p.scopes.some(
          (s) =>
            s.slice(0, s.lastIndexOf("/")) ===
            d.scope.slice(0, d.scope.lastIndexOf("/")),
        ),
    ) ||
    (p.solo &&
      (p.placement !== "single" ||
        p.environment === "development" ||
        new Set([p.solo.releaseKey, p.solo.recoveryKey, p.trustRoot]).size !==
          3)) ||
    production !== (p.route !== "sink") ||
    (p.products && (!p.solo || p.route !== "management")) ||
    (p.route === "management") !== !!p.onboarding ||
    (p.route === "management" &&
      (p.placement !== "single" ||
        !p.scopes[0]?.endsWith("/management/production") ||
        p.registry !== fingerprint([]) ||
        !!p.destinations?.length)) ||
    (production && p.scopes.length !== 1) ||
    new Set(p.scopes).size !== p.scopes.length ||
    p.scopes.some((s) => !s.endsWith("/" + p.environment)) ||
    !host.safeParse(new URL(p.issuer).hostname).success ||
    new URL(p.issuer).href !== p.issuer ||
    new Set([p.domain, p.monitor, new URL(p.issuer).hostname]).size !== 3
  )
    throw new Error("Environment mismatch");
  return p;
}
// Independent, read-only machine identity supplied outside the candidate bundle.
const identity = z.strictObject({
  environment,
  project: schema.shape.project,
  database: slug,
  plan: hash,
  image: hash,
  secretsVersion: z.int().positive(),
  trustRoot: hash,
});
export function bind(value: unknown, observed: unknown, input: unknown) {
  const p = validatePlan(value),
    i = identity.parse(observed);
  if (
    i.plan !== fingerprint(p) ||
    i.image !== p.image ||
    i.project !== p.project ||
    i.environment !== p.environment ||
    i.database !== p.database ||
    i.secretsVersion !== p.secretsVersion ||
    i.trustRoot !== p.trustRoot
  )
    throw new Error("Unapproved deployment");
  if (p.route === "management") {
    z.tuple([]).parse(input);
    return p;
  }
  const apps = registry(input);
  if (
    fingerprint(apps) !== p.registry ||
    new Set(apps.map(scope)).size !== p.scopes.length ||
    apps.length !== p.scopes.length ||
    apps.some(
      (a) =>
        !a.workload || a.route.type !== p.route || !p.scopes.includes(scope(a)),
    )
  )
    throw new Error("Unapproved deployment");
  return p;
}
export function isolate(values: unknown[]) {
  const plans = values.map(validatePlan);
  if (plans.length < 2) throw new Error("Expected independent environments");
  for (const key of [
    "environment",
    "project",
    "database",
    "client",
    "issuer",
    "trustRoot",
    "generation",
    "registry",
  ] as const)
    if (new Set(plans.map((p) => p[key])).size !== plans.length)
      throw new Error("Shared " + key);
  const hosts = plans.flatMap((p) => [
    p.domain,
    p.monitor,
    new URL(p.issuer).hostname,
  ]);
  if (new Set(hosts).size !== hosts.length) throw new Error("Shared hostname");
  for (const p of plans)
    for (const d of p.destinations ?? [])
      if (
        !plans.some(
          (target) =>
            target.domain === d.domain && target.scopes.includes(d.scope),
        )
      )
        throw new Error("Unknown destination");
  return plans;
}

const size = z.string().regex(/^[a-z][a-z0-9-]{1,31}$/);
const base = z.strictObject({
  environment,
  project: schema.shape.project,
  location: schema.shape.region,
  snapshot: schema.shape.project,
  network: z
    .string()
    .regex(/^10\.(?:0|[1-9]\d?|1\d\d|2[0-4]\d|25[0-5])\.0\.0\/16$/)
    .refine((x) => x !== "10.238.0.0/16"),
  monthly_cents: z.int().positive(),
  ceiling_cents: z.int().positive(),
  owner: slug,
  approval_until: z.iso.datetime(),
});
// Keep single-host checks aligned with the independently usable OpenTofu input.
const peer = z.cidrv4().refine((cidr) => {
  if (!cidr.endsWith("/32")) return false;
  const [first, second] = cidr.split(".").map(Number);
  if (first === undefined || second === undefined) return false;
  if ([0, 10, 127].includes(first) || first >= 224) return false;
  if (first === 169) return second !== 254;
  if (first === 172) return second < 16 || second > 31;
  if (first === 192) return second !== 168;
  if (first === 100) return second < 64 || second > 127;
  return true;
});
const single = base.omit({ snapshot: true }).extend({
  size: z.enum(["cx23", "cx33"]),
  name: z.string().regex(/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/),
  staff: peer,
  admin: peer,
  link: peer,
  product: peer.nullable(),
  egress: peer,
});
export const inventory = z.strictObject({
  installation: z
    .union([
      single.extend({
        mode: z.literal("adopt"),
        server_id: z.int().positive(),
        snapshot: z.null().optional(),
      }),
      single.extend({
        mode: z.literal("new"),
        server_id: z.null().optional(),
        snapshot: base.shape.snapshot,
      }),
      base.extend({
        sizes: z.strictObject({
          gateway: size,
          panel: size,
          application: size,
          database: size,
        }),
      }),
    ])
    .refine(
      (v) =>
        (!("product" in v) ||
          v.product !== null ||
          v.environment === "production") &&
        v.monthly_cents <= v.ceiling_cents &&
        Date.parse(v.approval_until) > Date.now(),
    ),
});
export function stateBinding(env: NodeJS.ProcessEnv) {
  if (
    Object.keys(env).some((k) => /^(?:TF|TOFU)_CLI_ARGS/.test(k)) ||
    !env.TF_ENCRYPTION?.trim() ||
    !env.HCLOUD_TOKEN?.trim()
  )
    throw new Error("Unbound runner");
  const endpoints = ["ADDRESS", "LOCK_ADDRESS", "UNLOCK_ADDRESS"].map((key) => {
    const url = new URL(env["TF_HTTP_" + key] ?? "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      url.search
    )
      throw new Error("Invalid backend");
    return url.href;
  });
  return fingerprint({ endpoints, encryption: fingerprint(env.TF_ENCRYPTION) });
}
