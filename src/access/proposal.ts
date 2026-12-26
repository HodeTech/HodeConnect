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
    apiVersion: z.literal(2).optional(),
    second: z.int().positive().optional(),
    day: z.int().positive().optional(),
    monthlyMicros: z.int().positive().optional(),
  })
  .refine((s) =>
    s.apiVersion === 2
      ? !s.grants.length &&
        s.day === undefined &&
        s.second === undefined &&
        s.monthlyMicros === undefined
      : !!s.day && !!s.second && !!s.monthlyMicros,
  );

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
