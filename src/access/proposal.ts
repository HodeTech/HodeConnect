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
export const proposal = z.strictObject({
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
  second: z.int().positive(),
  day: z.int().positive(),
  monthlyMicros: z.int().positive(),
});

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
