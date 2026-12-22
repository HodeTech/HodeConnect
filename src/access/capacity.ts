import { z } from "zod";
const ceiling = z
  .strictObject({
    second: z.int().positive().max(10000),
    day: z.int().positive().max(10000000),
    concurrent: z.int().positive().max(10000),
    authSlots: z.int().nonnegative(),
    monthlyMicros: z.int().positive(),
  })
  .refine((c) => c.authSlots < Math.min(c.concurrent, c.second, c.day));
export const capacitySchema = z.strictObject({
  tariff: z.strictObject({
    revision: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
    currency: z.literal("USD"),
    recipientMicros: z.int().positive().max(1000000000),
    kibMicros: z.int().nonnegative().max(1000000000),
  }),
  organization: ceiling,
  provider: ceiling,
  sender: ceiling,
  project: ceiling,
  application: ceiling,
});
const ceilingFixture = {
  second: 1000,
  day: 1000000,
  concurrent: 100,
  authSlots: 5,
  monthlyMicros: 1000000000,
};
export const syntheticCapacity = capacitySchema.parse({
  tariff: {
    revision: "sink-v1",
    currency: "USD",
    recipientMicros: 100,
    kibMicros: 1,
  },
  organization: ceilingFixture,
  provider: ceilingFixture,
  sender: ceilingFixture,
  project: ceilingFixture,
  application: ceilingFixture,
});
