import { registryPin } from "../../src/delivery/canary.js";
import type { App } from "../../src/access/registry.js";

// Evidence comparison never grants a lease. Count and correlate every receipt.
type RecordSet = {
  registry: string;
  from: number;
  through: number;
  gaps: number;
  disputes: number;
  product: string[];
  ledger: { id: string; receipt: string; micros: number; state: string }[];
  provider: string[];
  pager: boolean;
  verified: boolean;
  healthy: boolean;
};
export function assess(app: App, observed: RecordSet, now: number) {
  const route = app.route;
  if (
    route.type !== "ses-canary" ||
    observed.registry !== registryPin(app) ||
    observed.gaps !== 0 ||
    observed.disputes !== 0 ||
    ![observed.from, observed.through, now].every(Number.isSafeInteger) ||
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
        a.id &&
        a.receipt &&
        ids.delete(a.id) &&
        receipts.delete(a.receipt) &&
        a.state === "delivered" &&
        Number.isSafeInteger(a.micros) &&
        a.micros > 0,
    );
  if (
    !consistent ||
    spent > route.budgetMicros ||
    !observed.pager ||
    !observed.verified ||
    !observed.healthy
  )
    return "freeze";
  return observed.through >=
    Date.parse(route.closes) + route.observeMinutes * 60000
    ? "review-one-service"
    : "observe";
}

export function qualifyIdentity(
  trials: {
    locale: string;
    issued: number;
    deadline: number;
    dispatch: number | null;
    ready: number;
    id: string;
    retryId: string;
  }[],
  peak: number,
  invalidated: boolean,
  paged: boolean,
) {
  const delays = trials
    .map((t) => (t.dispatch ?? Infinity) - t.ready)
    .sort((x, y) => x - y);
  const p95 = delays[Math.ceil(delays.length * 0.95) - 1] ?? Infinity;
  const pass =
    Number.isSafeInteger(peak) &&
    peak > 0 &&
    paged &&
    invalidated &&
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
