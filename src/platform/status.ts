import { z } from "zod";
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
  .extend({ verified: z.boolean() })
  .nullable();
export function status(
  raw: unknown,
  image: string,
  expected: number,
  now = Date.now(),
) {
  const parsed = statusReport.safeParse(raw);
  if (!parsed.success || parsed.data.image !== image) return null;
  const data = parsed.data;
  const verified =
    data.phase === "committed" &&
    [data.api, data.worker, data.intake].every(
      (s) =>
        s.healthy &&
        s.expected === expected &&
        s.running === expected &&
        Date.parse(s.observed) <= now &&
        now - Date.parse(s.observed) <= 30000,
    );
  return { ...data, verified };
}
