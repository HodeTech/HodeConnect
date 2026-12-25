import { capacitySchema } from "./capacity.js";
import { catalogSchema, checkCatalog, published } from "../messages/catalog.js";
import { templates } from "../messages/templates.js";
import { createHash, timingSafeEqual, randomBytes } from "node:crypto";
import { z } from "zod";
import { Problem, iso } from "../messages/model.js";
import { canary, checkCanary } from "../delivery/canary.js";
import { testMailbox } from "../delivery/routing.js";

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
const address = z.email().max(254);
const rights = [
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
const channel = z.discriminatedUnion("type", [
  z.strictObject({ ...canary, ...ses }),
  z.strictObject({ type: z.literal("sink") }),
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
const application = z.strictObject({
  organization: slug,
  project: slug,
  app: slug,
  environment: z.enum(["development", "staging", "production"]),
  enabled: z.boolean(),
  limitPerMinute: z.int().positive().max(10000),
  recipientLimitPerHour: z.int().positive().max(1000),
  route: channel,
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
function validateDelivery(a: App, unique: (value: string) => void) {
  if (!Object.keys(a.from).length || (a.from.billing && !a.accountOrigin))
    throw new Error("Incomplete sender profiles");
  if (a.catalog) checkCatalog(a.catalog, scope(a), a.from);
  const r = a.route;
  if (a.environment === "production" || r.type === "ses-canary") checkCanary(a);
  if (
    (r.type === "ses-test" || r.type === "ses-sandbox") &&
    a.catalog?.products.some((p) => p.allowCopies)
  )
    throw new Error("Named mailbox tests must be single recipient");
  if (r.type !== "sink") {
    if (a.enabled && (!a.capacity || !a.sharedSafety))
      throw new Error("SES requires approved capacity and shared restrictions");
    if (r.type !== "ses-canary" && a.environment !== "staging")
      throw new Error("Only staging may use SES");
    for (const k of ["queue", "topic", "configurationSet"] as const)
      unique([k, r.account, r.region, r[k]].join("/"));
  }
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
    if (a.workload) unique(a.workload);
    for (const c of a.credentials) {
      unique(c.sha256);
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
    validateDelivery(a, unique);
  }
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
