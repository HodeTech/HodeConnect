import { z } from "zod";
import { isEmailValid } from "@hapi/address";
import type { App } from "../access/registry.js";
import { artifacts } from "../messages/catalog.js";
import { features } from "./features.js";
import { engineRevision } from "../messages/engine.js";
import { canonicalize } from "json-canonicalize";
import { createHash } from "node:crypto";

export function productionMailbox(value: string) {
  const domain = value.split("@")[1]?.toLowerCase();
  return (
    !!domain &&
    isEmailValid(value, { allowUnicode: false }) &&
    !/[\s*?]/.test(value) &&
    !/(^|\.)(?:(?:example|localhost|invalid|test|simulator)(?:\.|$)|(?:internal|local|home\.arpa)$|amazonses\.com$)/.test(
      domain,
    )
  );
}
export const mailbox = z.email().max(254).refine(productionMailbox);
export const canary = {
  type: z.literal("ses-canary"),
  version: z.int().positive(),
  from: mailbox.refine((v) => v.split("@")[1]!.split(".").length >= 3),
  allowlist: z
    .array(mailbox)
    .min(1)
    .max(25)
    .refine((xs) => new Set(xs.map((x) => x.toLowerCase())).size === xs.length),
  opens: z.iso.datetime(),
  closes: z.iso.datetime(),
  observeMinutes: z.int().min(5).max(1440),
  maxAttempts: z.int().positive().max(25),
  budgetMicros: z.int().positive(),
};
export type Canary = Extract<App["route"], { type: "ses-canary" }>;
export function inWindow(route: Canary, now: number) {
  return now >= Date.parse(route.opens) && now < Date.parse(route.closes);
}
export function checkCanary(a: App) {
  const r = a.route,
    cap = a.capacity?.application,
    c = a.catalog;
  if (
    r.type !== "ses-canary" ||
    a.environment !== "production" ||
    !a.workload ||
    !a.sharedSafety ||
    cap?.authSlots !== 0 ||
    cap.concurrent !== 1 ||
    cap.day !== r.maxAttempts ||
    (
      ["provider", "application", "organization", "project", "sender"] as const
    ).some((k) => {
      const limit = a.capacity![k],
        price = a.capacity!.tariff;
      return (
        limit.day - limit.authSlots < r.maxAttempts ||
        limit.monthlyMicros <
          r.maxAttempts *
            (price.recipientMicros +
              Math.ceil(features.maxEncodedBytes / 1024) * price.kibMicros)
      );
    }) ||
    cap.monthlyMicros > r.budgetMicros ||
    !c ||
    c.generation !== r.version ||
    c.products.some((p) => p.sender !== "alerts" || p.allowCopies) ||
    c.grants.length !== 1 ||
    c.grants[0]?.state !== "active" ||
    a.from.alerts !== r.from ||
    Object.keys(a.from).length !== 1 ||
    a.accountOrigin ||
    a.support ||
    r.opens.slice(0, 7) !== r.closes.slice(0, 7) ||
    Date.parse(r.closes) <= Date.parse(r.opens) ||
    Date.parse(r.closes) - Date.parse(r.opens) > 3600000 ||
    r.maxAttempts > r.allowlist.length ||
    a.credentials.some((k) => k.scopes.length !== 1)
  )
    throw new Error("Invalid production isolation");
}
const hash = (x: unknown) =>
  createHash("sha256").update(canonicalize(x)).digest("hex");
export function releaseArtifacts(app: App) {
  // A v2 transport review covers the resolved policy, including the set of
  // permitted senders. Only mixed applications also need legacy artifacts.
  const c = app.catalog;
  if (app.messaging)
    return hash({
      format: "email-v2",
      organization: app.organization,
      project: app.project,
      app: app.app,
      from: app.from,
      messaging: app.messaging,
      support: app.support ?? null,
      legacy: c
        ? { artifacts: artifacts(c), grants: c.grants, engineRevision }
        : null,
    });
  if (!c) throw new Error("Missing reviewed content");
  return hash({
    organization: app.organization,
    project: app.project,
    app: app.app,
    artifacts: artifacts(c),
    grants: c.grants,
    engineRevision,
    from: app.from,
  });
}
const pin = z.string().regex(/^[0-9a-f]{64}$/);
export const review = z.strictObject({
  registry: pin,
  sessions: z
    .strictObject({ worker: pin, intake: pin })
    .refine((v) => v.worker !== v.intake),
  m2c: pin,
  m3: pin,
  epoch: z.int().positive(),
  nonProduction: z.strictObject({
    accounts: z.array(z.string().regex(/^\d{12}$/)).min(1),
    credentials: z.array(pin).min(1),
    workloads: z.array(pin).min(1),
    testRecipients: z.array(z.email()),
  }),
  approved: z.strictObject({
    isolation: z.literal(true),
    staging: z.literal(true),
    restore: z.literal(true),
    pager: z.literal(true),
    optIn: z.literal(true),
    previousSenderStopped: z.literal(true),
  }),
});
export function registryPin(app: App) {
  return hash(app);
}
// The release owner supplies this independently of the registry. No token,
// private address or credential verifier is included in a diagnostic.
export function verifyCanary(app: App, input: unknown, epoch: number) {
  checkCanary(app);
  const result = review.safeParse(input);
  if (!result.success || app.route.type !== "ses-canary")
    throw new Error("Missing canary review");
  const p = result.data,
    blocked = p.nonProduction;
  if (
    p.epoch !== epoch ||
    p.registry !== registryPin(app) ||
    p.m2c !== releaseArtifacts(app) ||
    p.m3 !== p.m2c ||
    blocked.accounts.includes(app.route.account) ||
    blocked.workloads.includes(app.workload!) ||
    app.credentials.some((k) => blocked.credentials.includes(k.sha256)) ||
    app.route.allowlist.some((x) =>
      blocked.testRecipients.some((y) => x.toLowerCase() === y.toLowerCase()),
    )
  )
    throw new Error("Canary review mismatch");
  return p.sessions;
}

const session = z.strictObject({
  accessKeyId: z.string().regex(/^ASIA[A-Z0-9]{16}$/),
  secretAccessKey: z.string().min(32),
  sessionToken: z.string().min(32),
  expiresAt: z.iso.datetime(),
});
export function sessionPin(value: unknown) {
  return hash(value);
}
export function approvedSession(raw: unknown, expected: string) {
  const parsed = session.safeParse(raw);
  if (
    !parsed.success ||
    sessionPin(parsed.data) !== expected ||
    Date.parse(parsed.data.expiresAt) <= Date.now()
  )
    throw new Error("Unapproved production session");
  const { expiresAt, ...credentials } = parsed.data;
  return { ...credentials, expiration: new Date(expiresAt) };
}
export type Session =
  | ReturnType<typeof approvedSession>
  | (() => Promise<ReturnType<typeof approvedSession>>);
export function sessionOptions(r: App["route"], credentials?: Session) {
  if (r.type === "ses-production") {
    if (typeof credentials !== "function")
      throw new Error("Renewable session required");
    return { credentials };
  }
  if (r.type !== "ses-canary") return {};
  if (!credentials || typeof credentials === "function")
    throw new Error("Dedicated session required");
  return { credentials };
}
