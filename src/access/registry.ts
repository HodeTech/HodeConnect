import { assertCommercial, assertSeparateSenders } from "./commercial.js";
import { origins } from "../delivery/unsubscribe.js";
import {
  settings,
  assertSettings,
  slug as profileName,
} from "../messaging/settings.js";
import { capacitySchema } from "./capacity.js";
import { catalogSchema, checkCatalog, published } from "../messages/catalog.js";
import { templates } from "../messages/templates.js";
import { createHash, timingSafeEqual, randomBytes } from "node:crypto";
import { z } from "zod";
import { isEmailValid } from "@hapi/address";
import { Problem, iso } from "../messages/model.js";
import { canary, checkCanary, mailbox } from "../delivery/canary.js";
import { testMailbox } from "../delivery/routing.js";

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
const address = z
  .email()
  .max(254)
  .refine((v) => isEmailValid(v, { allowUnicode: false }));
export const rights = [
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
  "templates.manage",
] as const;
export type Right = (typeof rights)[number];
const ses = {
  region: z.string().regex(/^(?!cn-)[a-z]{2}-[a-z]+-\d+$/),
  account: z.string().regex(/^\d{12}$/),
  configurationSet: slug,
  topic: slug,
  queue: slug,
};
const aliases = (mail: typeof address) => {
  const choices = z.array(mail).min(1).max(15).optional();
  return z
    .strictObject({ accounts: choices, alerts: choices, billing: choices })
    .optional();
};
const channel = z.discriminatedUnion("type", [
  z.strictObject({ ...canary, ...ses }),
  z.strictObject({
    ...ses,
    type: z.literal("ses-production"),
    region: z.literal("eu-north-1"),
    version: z.int().positive(),
    from: z.strictObject({
      accounts: mailbox.optional(),
      alerts: mailbox.optional(),
      billing: mailbox.optional(),
    }),
    support: mailbox.optional(),
    aliases: aliases(mailbox),
    oneClickOrigins: origins,
    commercial: z.literal(true).optional(),
  }),
  z.strictObject({
    type: z.literal("sink"),
    aliases: aliases(address),
    oneClickOrigins: origins,
    commercial: z.literal(true).optional(),
  }),
  z.strictObject({ type: z.literal("ses-simulator"), ...ses }),
  z.strictObject({ type: z.literal("ses-sandbox"), ...ses }),
  z.strictObject({
    type: z.literal("ses-test"),
    ...ses,
    allowlist: z
      .array(address.refine(testMailbox))
      .min(1)
      .max(10)
      .refine((entries) => new Set(entries).size === entries.length),
  }),
]);
const pin = z.string().regex(/^[a-f0-9]{64}$/);
// Signed deployment inventory. Never accept agent credentials or URLs here.
const alternative = z.strictObject({
  agent: z.string().regex(/^[A-Za-z0-9._:-]{1,256}$/),
  region: z.enum(["eu", "com"]),
  senders: z.array(address).nonempty(),
  accountPool: pin,
  provider: capacitySchema.shape.provider,
  tariff: capacitySchema.shape.tariff,
  webhookPort: z.int().min(1024).max(65535),
  sendDigest: pin,
  signatureDigest: pin,
  previousSignature: z
    .strictObject({ digest: pin, rotatedAt: z.iso.datetime() })
    .optional(),
  retentionDays: z.int().nonnegative(),
  approvedUntil: z.iso.datetime(),
  approved: z.strictObject({
    processing: z.literal(true),
    dns: z.literal(true),
    feedback: z.literal(true),
    trackingDisabled: z.literal(true),
    savedContentDisabled: z.literal(true),
    delivery: z.union([z.literal(true), z.literal("test-only")]),
  }),
});
const application = z.strictObject({
  zoho: alternative.optional(),
  deliveryTest: z
    .strictObject({ recipient: address, credential: pin })
    .optional(),
  organization: slug,
  project: slug,
  app: slug,
  environment: z.enum(["development", "staging", "production"]),
  enabled: z.boolean(),
  messaging: settings.optional(),
  limitPerMinute: z.int().positive().max(10000).optional(),
  recipientLimitPerHour: z.int().positive().max(1000).optional(),
  route: channel,
  nextWorkload: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  workload: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  sharedSafety: z.boolean().optional(),
  capacity: capacitySchema.optional(),
  catalog: catalogSchema.optional(),
  from: z.strictObject({
    accounts: address.optional(),
    alerts: address.optional(),
    billing: address.optional(),
  }),
  support: address.optional(),
  accountOrigin: z
    .url({ protocol: /^https$/ })
    .refine((v) => new URL(v).origin === v)
    .optional(),
  credentials: z
    .array(
      z.strictObject({
        apiVersion: z.literal(2).optional(),
        batch: z.literal(true).optional(),
        notifications: pin.optional(),
        profiles: z.array(profileName).nonempty().optional(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        scopes: z.array(z.enum(rights)).min(1),
        expiresAt: z.iso
          .datetime()
          .refine((value) => Number.isFinite(Date.parse(value))),
      }),
    )
    .min(1),
});
export const reviewProfile = application.omit({ credentials: true });
export type App = z.infer<typeof application>;
export type SesRoute = Exclude<App["route"], { type: "sink" }>;
export const scope = (a: App) =>
  [a.organization, a.project, a.app, a.environment].join("/");
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");
function checkProduction(a: App) {
  const r = a.route;
  if (
    r.type !== "ses-production" ||
    a.environment !== "production" ||
    !a.workload ||
    !a.sharedSafety ||
    !a.capacity ||
    (a.credentials.some((c) => !c.apiVersion) &&
      (!a.catalog ||
        a.catalog.generation !== r.version ||
        !a.catalog.grants.some((g) => g.state === "active"))) ||
    (a.messaging !== undefined && a.messaging.revision !== r.version) ||
    a.credentials.some((k) => k.scopes.length !== 1) ||
    (["alerts", "accounts", "billing"] as const).some(
      (k) => a.from[k] !== r.from[k],
    ) ||
    a.support !== r.support ||
    (a.support && !a.from.billing && a.credentials.some((c) => !c.apiVersion))
  )
    throw new Error("Invalid continuous production isolation");
}
function validateAliases(app: App) {
  const route = app.route;
  if (!("aliases" in route) || !route.aliases) return;
  // Legacy writers can select any alias of a transport slot. Adding a
  // separate v2 profile must not expand the v1 sender set.
  const legacy = app.credentials.some((c) => c.apiVersion !== 2);
  if (
    (!app.catalog && (legacy || !app.messaging)) ||
    !Object.keys(route.aliases).length
  )
    throw new Error("Sender aliases require an approved catalog");
  for (const profile of ["alerts", "billing", "accounts"] as const) {
    const list = route.aliases[profile];
    if (!list) continue;
    const primary = app.from[profile];
    const domain = primary?.split("@")[1]?.toLowerCase();
    if (
      !primary ||
      !domain ||
      (legacy && (!app.catalog || !published(app.catalog, profile).length)) ||
      list.some((v) => v.split("@")[1]?.toLowerCase() !== domain) ||
      new Set([primary, ...list].map((v) => v.toLowerCase())).size !==
        list.length + 1
    )
      throw new Error("Invalid sender aliases");
  }
}
function validateDelivery(a: App, unique: (value: string) => void) {
  if (
    !Object.keys(a.from).length ||
    (a.from.billing &&
      !a.accountOrigin &&
      a.credentials.some((c) => !c.apiVersion))
  )
    throw new Error("Incomplete sender profiles");
  if (a.catalog) checkCatalog(a.catalog, scope(a), a.from);
  validateAliases(a);
  const r = a.route;
  if (r.type === "ses-production") checkProduction(a);
  else if (a.environment === "production" || r.type === "ses-canary")
    checkCanary(a);
  else if (r.type !== "sink" && a.environment !== "staging")
    throw new Error("Only staging may use SES");
  if (
    (r.type === "ses-test" || r.type === "ses-sandbox") &&
    a.catalog?.products.some((p) => p.allowCopies)
  )
    throw new Error("Named mailbox tests must be single recipient");
  if (r.type !== "sink") {
    if (a.enabled && (!a.capacity || !a.sharedSafety))
      throw new Error("SES requires approved capacity and shared restrictions");
    for (const k of ["queue", "topic", "configurationSet"] as const)
      unique([k, r.account, r.region, r[k]].join("/"));
  }
}

function validateCredential(a: App, c: App["credentials"][number]) {
  if (
    c.notifications &&
    (c.apiVersion !== 2 ||
      c.scopes.length !== 1 ||
      c.scopes[0] !== "events.read")
  )
    throw new Error("Notifications require an isolated v2 reader");
  if (
    c.batch &&
    (c.apiVersion !== 2 ||
      !c.scopes.includes("messages.write") ||
      a.deliveryTest?.credential === c.sha256)
  )
    throw new Error("Batch requires a v2 writer");
  if (
    c.profiles &&
    (c.apiVersion !== 2 ||
      c.scopes.length !== 1 ||
      c.scopes[0] !== "messages.write" ||
      new Set(c.profiles).size !== c.profiles.length ||
      c.profiles.some(
        (name) => !a.messaging?.senders.some((s) => s.profile === name),
      ))
  )
    throw new Error("Invalid writer profiles");
  if (c.apiVersion === 2) {
    if (
      !a.messaging ||
      (c.scopes.includes("templates.manage") &&
        (!a.messaging.managed || c.scopes.length !== 1))
    )
      throw new Error("Invalid v2 credential");
    return;
  }
  if (
    c.scopes.includes("templates.manage") &&
    (c.scopes.length !== 1 ||
      !a.catalog ||
      a.route.type !== "sink" ||
      a.environment !== "development")
  )
    throw new Error(
      "Template editor requires a separate development catalog credential",
    );
}
function validateAgent(a: App, unique: (value: string) => void) {
  const zc = a.zoho;
  if (zc) {
    if (zc.approved.delivery === "test-only" && !a.deliveryTest)
      throw new Error("Missing fixed test destination");
    unique("agent/" + zc.agent);
    unique("port/" + zc.webhookPort);
    unique(zc.sendDigest);
    unique(zc.signatureDigest);
    if (zc.previousSignature) unique(zc.previousSignature.digest);
    if (
      new Set(zc.senders.map((address) => address.toLowerCase())).size !==
        zc.senders.length ||
      zc.senders.some(
        (address) => !a.messaging!.senders.some((x) => x.address === address),
      )
    )
      throw new Error("Unregistered provider sender");
  }
}
function validateProviders(a: App, unique: (value: string) => void) {
  if (a.zoho || a.deliveryTest) {
    const lab =
      a.environment === "development" &&
      a.route.type === "sink" &&
      !a.workload &&
      a.messaging?.portability &&
      !a.zoho &&
      a.deliveryTest?.recipient === "probe@example.org";
    if (
      (!lab && a.route.type !== "ses-production") ||
      !a.messaging ||
      a.credentials.some((c) => c.apiVersion !== 2)
    )
      throw new Error("Invalid v2 provider installation");
    validateAgent(a, unique);
    if (
      a.deliveryTest &&
      !a.credentials.some(
        (c) =>
          c.sha256 === a.deliveryTest!.credential &&
          c.scopes.length === 1 &&
          c.scopes[0] === "messages.write",
      )
    )
      throw new Error("Missing delivery test credential");
  }
}
function validateReadersAndLimits(a: App) {
  if (
    a.credentials.some((c) => !c.apiVersion) &&
    (!a.limitPerMinute || !a.recipientLimitPerHour)
  )
    throw new Error("v1 needs explicit limits");
  if (
    a.credentials.some((k) => k.notifications) &&
    !a.credentials.some(
      (k) =>
        k.apiVersion === 2 &&
        !k.notifications &&
        k.scopes.includes("events.read"),
    )
  )
    throw new Error("Notification relay needs an independent product reader");
}
export function registry(input: unknown): App[] {
  const apps = z.array(application).min(1).parse(input);
  if (apps.length !== 1 && apps.some((a) => a.environment === "production"))
    throw new Error("Dedicated production process required");
  const seen = new Set<string>();
  const unique = (value: string) => {
    if (seen.has(value))
      throw new Error("Duplicate application, credential or provider binding");
    seen.add(value);
  };
  for (const a of apps) {
    unique(scope(a));
    assertSettings(a);
    assertCommercial(a);
    validateProviders(a, unique);
    validateReadersAndLimits(a);
    if (a.workload) unique(a.workload);
    if (a.nextWorkload) {
      if (a.route.type !== "ses-production" || !a.workload)
        throw new Error("Invalid workload succession");
      unique(a.nextWorkload);
    }
    for (const c of a.credentials) {
      unique(c.sha256);
      validateCredential(a, c);
    }
    validateDelivery(a, unique);
  }
  assertSeparateSenders(apps);
  return apps;
}
export function authenticate(
  apps: App[],
  authorization: string | undefined,
  now: number,
) {
  const token = /^Bearer ([a-z\d_-]{43})$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new Problem(401, "unauthenticated");
  const hash = Buffer.from(digest(token), "hex");
  for (const app of apps) {
    const key = app.credentials.find(
      (candidate) =>
        timingSafeEqual(hash, Buffer.from(candidate.sha256, "hex")) &&
        Date.parse(candidate.expiresAt) > now,
    );
    if (!key) continue;
    if (!app.enabled) throw new Problem(403, "forbidden");
    return { app, key };
  }
  throw new Problem(401, "unauthenticated");
}
export type Caller = ReturnType<typeof authenticate> & { peer?: string };
export function capabilities(
  { app, key }: Caller,
  defaults?: ReadonlySet<string>,
) {
  return {
    organization: app.organization,
    project: app.project,
    application: app.app,
    environment: app.environment,
    scopes: [...new Set(key.scopes)],
    credentialExpiresAt: iso(Date.parse(key.expiresAt)),
    limitPerMinute: app.limitPerMinute,
    recipientLimitPerHour: app.recipientLimitPerHour,
    templates: (["accounts", "alerts", "billing"] as const)
      .filter((sender) => app.from[sender])
      .map((sender) => ({
        sender,
        ...templates[sender],
        locales: app.catalog
          ? published(app.catalog, sender, defaults)
          : (["en-US", "tr-TR"] as const),
        schedule: sender === "billing",
        replyProfiles: sender === "billing" && app.support ? ["support"] : [],
      }))
      .filter((t) => t.locales.length > 0),
  };
}
