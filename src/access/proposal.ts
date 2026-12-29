import { senderClass } from "../messaging/settings.js";
import { commercial, commercialRights } from "./commercial.js";
import { z } from "zod";
const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[\p{L}\p{M}\p{N} ._()-]+$/u);
const rights = z.enum([
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
  "templates.manage",
]);
const unique = <T>(v: T[]) => new Set(v).size === v.length;
const provision = z
  .strictObject({
    senders: z
      .array(
        z.strictObject({
          profile: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
          address: z.email().max(254),
          class: senderClass,
        }),
      )
      .min(1)
      .refine((rows) =>
        unique(rows.map((r) => r.profile + "/" + r.address.toLowerCase())),
      ),
    rights: z.array(rights).nonempty().refine(unique),
  })
  .refine(
    (p) =>
      !p.senders.some((s) => s.class === "marketing") ||
      (p.senders.every((s) => s.class === "marketing") &&
        commercialRights.every((r) => p.rights.includes(r))),
  );
export function matchesProvision(app: App, desired: z.infer<typeof provision>) {
  const configured = app.messaging?.senders;
  return (
    configured?.length === desired.senders.length &&
    desired.senders.every((row) =>
      configured.some(
        (x) =>
          x.address === row.address &&
          x.profile === row.profile &&
          x.class === row.class,
      ),
    ) &&
    desired.rights.every((r) =>
      app.credentials.some(
        (c) => c.apiVersion === 2 && !c.notifications && c.scopes.includes(r),
      ),
    )
  );
}
export const proposal = z
  .strictObject({
    name: label,
    team: label,
    backup: label,
    purpose: label,
    grants: z.array(z.string().max(192)).max(32).refine(unique),
    keys: z.array(rights).max(5).refine(unique),
    copies: z.boolean(),
    route: z.enum([
      "sink",
      "sink-secondary",
      "ses-canary",
      "ses-production",
      "ses-simulator",
      "ses-test",
      "ses-sandbox",
    ]),
    provision: provision.optional(),
    apiVersion: z.literal(2).optional(),
    second: z.int().positive().optional(),
    day: z.int().positive().optional(),
    monthlyMicros: z.int().positive().optional(),
  })
  .refine((s) =>
    s.apiVersion === 2
      ? (!s.provision ||
          s.keys.every((key) => s.provision!.rights.includes(key))) &&
        !s.grants.length &&
        s.day === undefined &&
        s.second === undefined &&
        s.monthlyMicros === undefined
      : !s.provision && !!s.day && !!s.second && !!s.monthlyMicros,
  );

// A marketing grant must be visible in the archived staff proposal, even
// when all other v2 applications may inherit their installed sender list.
export function commercialProposal(app: App, spec: z.infer<typeof proposal>) {
  if (!commercial(app.route)) return true;
  return (
    spec.apiVersion === 2 &&
    spec.route === app.route.type &&
    !spec.copies &&
    !!spec.provision &&
    matchesProvision(app, spec.provision) &&
    commercialRights.every((r) => spec.keys.includes(r))
  );
}
export function flexible(app: App) {
  return (
    !!app.messaging &&
    app.credentials.length > 0 &&
    app.credentials.every((c) => c.apiVersion === 2)
  );
}

import type { Locale } from "../messages/engine.js";
import type { App } from "./registry.js";
export function grantId(
  app: App,
  base: string,
  locale: Locale,
  id: string,
  version: number,
) {
  const g = app.catalog?.grants.find(
    (x) =>
      x.template === base && x.state === "active" && x.locales.includes(locale),
  );
  const product = app.catalog?.products.find((x) => x.revision === base);
  return g && product
    ? [g.brand, base, product.version, locale, id, version].join("/")
    : undefined;
}
