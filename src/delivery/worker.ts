import { commercial } from "../access/commercial.js";
import type {
  DispatchResult,
  ProviderPort,
  RenderedMail,
} from "../../contracts/provider.js";
import type { App } from "../access/registry.js";
import type { Store } from "../storage/store.js";
import type { Observability } from "../observability/metrics.js";
import type { Pin } from "./portability.js";
import { rehearsalPort } from "./zoho/rehearsal.js";
import { Sink } from "./sink.js";
function secondaryPort(app: App, port: ProviderPort) {
  if (app.route.type !== "sink" || !(port instanceof Sink))
    throw new Error("Missing pinned adapter");
  return new Sink("other");
}
function availableAccess(fence: Awaited<ReturnType<Store["fence"]>>) {
  if (!fence) return Infinity;
  const remaining = Math.floor(
    fence.access - (performance.now() - fence.start),
  );
  if (remaining <= 0) throw new Error("Expired dispatch policy");
  return remaining;
}
async function releaseUnsent(store: Store, app: App, mail: RenderedMail) {
  // Only this caller knows that sendOnce has never started.
  try {
    await store.releaseUnsent(app, mail);
  } catch {
    // Keep an unresolved hold for recovery if the database is unavailable.
    console.error("Unable to release unsent attempt");
  }
}
export type DispatchPort =
  | ProviderPort
  | {
      features: ProviderPort["features"];
      prepare(): Promise<ProviderPort>;
    };
function selectPort(
  store: Store,
  app: App,
  port: ProviderPort,
  secondary: boolean,
  pin: Pin | undefined,
  alternative?: (revision: number) => ProviderPort,
) {
  let rehearsal: ReturnType<typeof rehearsalPort> | undefined;
  if (pin?.provider === "zoho") {
    if (
      !alternative ||
      !app.zoho ||
      store.deployment?.role !== "worker" ||
      secondary
    )
      throw new Error("Missing pinned provider");
    port = alternative(pin.routeRevision);
  } else if (pin?.provider === "zoho-test") {
    if (!(port instanceof Sink) || secondary || store.deployment)
      throw new Error("Missing rehearsal transport");
    rehearsal = rehearsalPort(app, pin);
    port = rehearsal.port;
  } else if (secondary) port = secondaryPort(app, port);
  return { port, rehearsal };
}
function requireHandoff(app: App, port: ProviderPort) {
  // A released reservation would still consume rolling rate capacity.
  // Commercial scopes have only this primary port.
  if (
    commercial(app.route) &&
    (!port.features.purposes.includes("marketing") ||
      !port.features.supportsOneClickUnsubscribe ||
      !port.features.canDisableTracking)
  )
    throw new Error("Unsupported commercial handoff");
}
function settleDispatch(
  store: Store,
  app: App,
  job: RenderedMail,
  mail: RenderedMail,
  port: ProviderPort,
  result: DispatchResult,
  rehearsal?: ReturnType<typeof rehearsalPort>,
) {
  if (result.outcome === "accepted") {
    if (app.route.type === "sink" && port instanceof Sink)
      return store.settleSink(app, mail, result.receiptId);
    if (rehearsal)
      return store.settleRehearsal(
        app,
        mail,
        result.receiptId,
        rehearsal.feedback(store.clock()),
      );
  }
  return store.settle(app, job, result);
}
export async function dispatch(
  store: Store,
  app: App,
  source: DispatchPort,
  obs?: Pick<Observability, "provider">,
  target?: string,
  alternative?: (revision: number) => ProviderPort,
) {
  // Avoid reopening the transport session after the inventory trial expires.
  // The database also enforces its own clock and the shorter spend window.
  const trial = store.deployment?.trial;
  if (trial && store.clock() >= trial.until) return false;
  // A committed reservation consumes rolling quota even when released.
  // Pin credentials first. No other work may rotate this serial worker's port.
  let port = "prepare" in source ? await source.prepare() : source;
  requireHandoff(app, port);
  const job = await store.claim(app, port.features.maxEncodedBytes, target);
  if (!job) return false;
  const { traceParent, secondary, pin, ...mail } = job;
  let rehearsal: ReturnType<typeof rehearsalPort> | undefined;
  let fence;
  let access: number;
  try {
    if (trial && (pin?.provider !== "ses" || secondary))
      throw new Error("Trial route mismatch");
    ({ port, rehearsal } = selectPort(
      store,
      app,
      port,
      !!secondary,
      pin,
      alternative,
    ));
    requireHandoff(app, port);
    fence = await store.fence(app, mail.attemptId, mail);
    access = availableAccess(fence);
  } catch (error) {
    await releaseUnsent(store, app, job);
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
        fence || rehearsal ? Date.parse(mail.expiresAt) - remaining : undefined,
      );
    } catch {
      result = { outcome: "unknown", reason: "interrupted" };
    }
    measure?.(result);
  }
  await settleDispatch(store, app, job, mail, port, result, rehearsal);
  return true;
}
