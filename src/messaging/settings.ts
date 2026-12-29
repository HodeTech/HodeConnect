import { z } from "zod";
import type { App } from "../access/registry.js";
// Bounds one admission and the lifetime of encrypted material, independently
// of operator-configured usage quotas.
export const horizonSeconds = 90 * 86400;
export const envelopeLimit = 128;
export const batchBytes = 2 * 1024 * 1024;
export const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
export const header = z
  .string()
  .min(1)
  .refine(
    (s) =>
      !/[\p{Cc}\p{Bidi_Control}\u200B\u2028\u2029\uFEFF]/u.test(s) &&
      s.isWellFormed(),
  )
  .describe(
    "Single line. No control characters, bidi controls, zero width space or BOM.",
  );
export const classification = z.strictObject({
  key: slug,
  version: z.string().regex(/^[1-9]\d{0,8}$/),
});
export const senderClass = z.enum([
  "identity",
  "notification",
  "transactional",
  "marketing",
]);
export const settings = z.strictObject({
  revision: z.int().positive(),
  defaultProfile: slug.optional(),
  defaultAddress: z.email().optional(),
  validitySeconds: z.int().positive().max(horizonSeconds).optional(),
  copies: z.boolean(),
  portability: z.literal(true).optional(),
  schedule: z.boolean(),
  managed: z.boolean(),
  assets: z.boolean().optional(),
  assetStorageBytes: z.int().positive().optional(),
  classifications: z.array(classification).max(256).optional(),
  senders: z
    .array(
      z.strictObject({
        profile: slug,
        address: z.email(),
        name: header.optional(),
        transport: z.enum(["accounts", "alerts", "billing"]),
        class: senderClass,
        reply: z.record(slug, z.email()).optional(),
      }),
    )
    .min(1),
});
export function assertSettings(a: App) {
  const v = a.messaging;
  if (!v) return;
  if (
    v.portability &&
    (a.route.type !== "sink" || a.environment !== "development" || a.workload)
  )
    throw new Error(
      "Provider rehearsal requires the combined development sink",
    );
  if (v.assets && (a.route.type !== "sink" || a.environment !== "development"))
    throw new Error("Attachments require the combined development sink");
  const seen = new Set<string>();
  for (const x of v.senders) {
    const aliases =
      "aliases" in a.route ? a.route.aliases?.[x.transport] : undefined;
    const id = JSON.stringify([x.profile, x.address.toLowerCase()]);
    if (
      seen.has(id) ||
      !(x.address === a.from[x.transport] || aliases?.includes(x.address)) ||
      Object.values(x.reply ?? {}).some((y) => y !== a.support)
    )
      throw new Error("Unapproved sender or reply target");
    seen.add(id);
  }
  if (v.defaultProfile || v.defaultAddress) {
    const defaults = v.senders.filter(
      (s) =>
        (!v.defaultProfile || s.profile === v.defaultProfile) &&
        (!v.defaultAddress || s.address === v.defaultAddress),
    );
    if (defaults.length !== 1)
      throw new Error("Missing or ambiguous default sender");
  }
  if (!["sink", "ses-production"].includes(a.route.type))
    throw new Error("Unqualified v2 route");
}
