import type { DispatchResult, ProviderPort } from "../../contracts/provider.js";
import type { App } from "../access/registry.js";
import type { Store } from "../storage/store.js";
import type { Observability } from "../observability/metrics.js";
import { iso } from "../messages/model.js";
import { Sink } from "./sink.js";
export async function dispatch(
  store: Store,
  app: App,
  port: ProviderPort,
  obs?: Pick<Observability, "provider">,
) {
  const job = await store.claim(app, port.features.maxEncodedBytes);
  if (!job) return false;
  const { traceParent, ...mail } = job;
  const fence = await store.fence(app, mail.attemptId);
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
        AbortSignal.timeout(Math.min(10000, remaining)),
      );
    } catch {
      result = { outcome: "unknown", reason: "interrupted" };
    }
    measure?.(result);
  }
  await store.settle(app, mail, result);
  if (
    app.route.type === "sink" &&
    port instanceof Sink &&
    result.outcome === "accepted"
  ) {
    if (store.deployment) await store.confirmSink(app, mail.attemptId);
    else
      await store.feedback(app, {
        destination: mail.to.address,
        attemptId: mail.attemptId,
        receiptId: result.receiptId,
        eventKey: result.receiptId,
        occurredAt: iso(store.clock()),
        kind: "delivered",
      });
  }
  return true;
}
