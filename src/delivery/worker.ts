import type { DispatchResult, ProviderPort } from "../../contracts/provider.js";
import type { App } from "../access/registry.js";
import type { Store } from "../storage/store.js";
import type { Observability } from "../observability/metrics.js";
import { Sink } from "./sink.js";
export async function dispatch(
  store: Store,
  app: App,
  port: ProviderPort,
  obs?: Pick<Observability, "provider">,
  target?: string,
) {
  const job = await store.claim(app, port.features.maxEncodedBytes, target);
  if (!job) return false;
  const { traceParent, secondary, ...mail } = job;
  let fence;
  let access = Infinity;
  try {
    if (secondary) {
      if (app.route.type !== "sink" || !(port instanceof Sink))
        throw Error("Missing pinned adapter");
      port = new Sink("other");
    }
    fence = await store.fence(app, mail.attemptId);
    if (fence) {
      access = Math.floor(fence.access - (performance.now() - fence.start));
      if (access <= 0) throw Error("Expired dispatch policy");
    }
  } catch (error) {
    // Only this caller knows that sendOnce has never started.
    try {
      await store.releaseUnsent(app, mail.attemptId);
    } catch {
      // Keep an unresolved hold for recovery if the database is unavailable.
      console.error("Unable to release unsent attempt");
    }
    throw error;
  }
  const remaining = fence
    ? Math.floor(fence.remaining - (performance.now() - fence.start))
    : Date.parse(mail.expiresAt) - store.clock();
  let result: DispatchResult;
  if (remaining <= 0) {
    result = { outcome: "not_accepted", reason: "policy" };
  } else {
    const measure = obs?.provider(app, traceParent);
    try {
      result = await port.sendOnce(
        mail,
        AbortSignal.timeout(Math.min(10000, remaining, access)),
        fence ? Date.parse(mail.expiresAt) - remaining : undefined,
      );
    } catch {
      result = { outcome: "unknown", reason: "interrupted" };
    }
    measure?.(result);
  }
  if (
    app.route.type === "sink" &&
    port instanceof Sink &&
    result.outcome === "accepted"
  ) {
    await store.settleSink(app, mail, result.receiptId);
  } else await store.settle(app, mail, result);
  return true;
}
