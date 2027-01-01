import { z } from "zod";
import { fingerprint, type Plan } from "./plan.js";
const time = z.iso.datetime();
const service = z.strictObject({
  expected: z.int().min(0).max(31),
  running: z.int().min(0).max(31),
  observed: time,
  healthy: z.boolean(),
});
export const statusReport = z.strictObject({
  generation: z.int().positive(),
  image: z.string().regex(/^[a-f0-9]{64}$/),
  environment: z.literal("production"),
  api: service,
  worker: service,
  intake: service,
  backup: time.nullable(),
  alarm: time.nullable(),
  provider: time.nullable(),
  operation: z.uuid(),
  phase: z.enum([
    "committed",
    "prepare",
    "close",
    "install",
    "verify",
    "witness",
  ]),
});
export type StatusReport = z.infer<typeof statusReport>;
export const statusResponse = statusReport
  .extend({ verified: z.boolean(), checkedAt: time })
  .nullable();
// Local-only pins. Equal application counts do not identify the installed portfolio.
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const collectedReport = statusReport.extend({
  management: digest,
  portfolio: digest.nullable(),
});
const inventoryMarker = statusReport.pick({
  generation: true,
  operation: true,
});
export function collectedStatus(
  raw: unknown,
  marker: unknown,
  root: Plan,
  expected: number,
  now = Date.now(),
) {
  const result = collectedReport.safeParse(raw);
  const active = inventoryMarker.safeParse(marker);
  if (
    !result.success ||
    !active.success ||
    result.data.generation !== active.data.generation ||
    result.data.operation !== active.data.operation
  )
    return null;
  const { management, portfolio, ...report } = result.data;
  const { products, ...plan } = root;
  if (management !== fingerprint(plan) || portfolio !== (products ?? null))
    return null;
  return status(report, root.image, expected, now);
}
export function status(
  raw: unknown,
  image: string,
  expected: number,
  now = Date.now(),
) {
  const parsed = statusReport.safeParse(raw);
  if (!parsed.success || parsed.data.image !== image) return null;
  const data = parsed.data;
  if (
    [
      data.api.observed,
      data.worker.observed,
      data.intake.observed,
      data.backup,
      data.alarm,
      data.provider,
    ].some((at) => at && Date.parse(at) > now)
  )
    return null;
  const verified =
    data.phase === "committed" &&
    [data.api, data.worker, data.intake].every(
      (s) =>
        s.healthy &&
        s.expected === expected &&
        s.running === expected &&
        now - Date.parse(s.observed) < 30000,
    );
  return { ...data, verified, checkedAt: new Date(now).toISOString() };
}
