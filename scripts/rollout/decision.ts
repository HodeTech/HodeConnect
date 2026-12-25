import { z } from "zod";
import { registryPin } from "../../src/delivery/canary.js";
import type { App } from "../../src/access/registry.js";

// Evidence comparison never grants a lease. Count and correlate every receipt.
const id = z.string().min(1).regex(/^\S+$/);
const evidence = z.object({
  registry: z.string(),
  from: z.int().nonnegative(),
  through: z.int().nonnegative(),
  gaps: z.literal(0),
  disputes: z.literal(0),
  pager: z.literal(true),
  verified: z.literal(true),
  healthy: z.literal(true),
  product: z.array(id).max(25),
  provider: z.array(id).max(25),
  ledger: z
    .array(
      z.object({
        id,
        receipt: id,
        micros: z.int().positive(),
        state: z.literal("delivered"),
      }),
    )
    .max(25),
});
export function assess(app: App, input: unknown, now: number) {
  const result = evidence.safeParse(input);
  if (!result.success) return "freeze";
  const observed = result.data;
  const route = app.route;
  if (
    route.type !== "ses-canary" ||
    observed.registry !== registryPin(app) ||
    !Number.isSafeInteger(now) ||
    observed.from > Date.parse(route.opens) ||
    observed.through < Date.parse(route.opens) ||
    observed.through > now ||
    now - observed.through > 30000
  )
    return "freeze";
  const { product, ledger, provider } = observed;
  const ids = new Set(product),
    receipts = new Set(provider);
  const spent = ledger.reduce((sum, a) => sum + a.micros, 0);
  const consistent =
    ledger.length === route.maxAttempts &&
    ids.size === ledger.length &&
    receipts.size === ledger.length &&
    product.length === ledger.length &&
    provider.length === ledger.length &&
    ledger.every(
      (a) =>
        a.id !== a.receipt && ids.delete(a.id) && receipts.delete(a.receipt),
    );
  if (!consistent || !Number.isSafeInteger(spent) || spent > route.budgetMicros)
    return "freeze";
  return observed.through >=
    Date.parse(route.closes) + route.observeMinutes * 60000
    ? "review-one-service"
    : "observe";
}

const trialList = z.array(
  z.object({
    locale: z.enum(["tr-TR", "en-US"]),
    issued: z.int().nonnegative(),
    deadline: z.int().nonnegative(),
    dispatch: z.int().nonnegative().nullable(),
    ready: z.int().nonnegative(),
    id,
    retryId: id,
  }),
);
export function qualifyIdentity(
  input: unknown,
  peak: number,
  invalidated: boolean,
  paged: boolean,
) {
  const checked = trialList.safeParse(input);
  if (!checked.success) return { pass: false, p95: Infinity };
  const trials = checked.data;
  const delays = trials
    .map((t) => (t.dispatch ?? Infinity) - t.ready)
    .sort((x, y) => x - y);
  const p95 = delays[Math.ceil(delays.length * 0.95) - 1] ?? Infinity;
  const pass =
    Number.isSafeInteger(peak) &&
    peak > 0 &&
    paged === true &&
    invalidated === true &&
    p95 < 2000 &&
    ["tr-TR", "en-US"].every((locale) =>
      trials.some((t) => t.locale === locale),
    ) &&
    trials.length >= peak &&
    new Set(trials.map((t) => t.id)).size === trials.length &&
    trials.every(
      (t) =>
        t.deadline === t.issued + 300000 &&
        t.dispatch !== null &&
        !!t.id &&
        t.retryId === t.id &&
        t.ready >= t.issued &&
        t.dispatch >= t.ready &&
        t.dispatch < t.deadline,
    );
  return { pass, p95 };
}
