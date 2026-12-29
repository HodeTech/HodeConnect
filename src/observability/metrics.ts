import { commercial } from "../access/commercial.js";
import { itemCodes } from "../shared/batch.js";
import { binding, followsRenewals } from "../access/binding.js";
import { syntheticCapacity } from "../access/capacity.js";
import { SpanKind, type Span } from "@opentelemetry/api";
import {
  Registry,
  Counter,
  Gauge,
  Histogram,
  collectDefaultMetrics,
} from "@prometheus-io/client";
import { type App, digest, scope } from "../access/registry.js";
import { type Kind, type State } from "../messages/model.js";
import { type Signals, type Role } from "./signals.js";
import type { DispatchResult, FeedbackKind } from "../../contracts/provider.js";

export type RequestReason =
  "budget" | "paused" | "commercial" | "quota" | "throttled";
export type Loop = "sweep" | "dispatch" | "feedback";
export type Transition = {
  kind: Kind;
  state: State;
  profile: string;
  parent: string | null;
  due?: number;
};
function itemReason(code?: string) {
  return code === "throttled" ? "throttled" : "quota";
}
export function service(app: App) {
  return digest(scope(app)).slice(0, 16);
}
const labels = (app: App) => ({
  service_id: service(app),
  environment: app.environment,
  provider: app.route.type,
});
const unidentified = {
  service_id: "unknown",
  environment: "unknown",
  provider: "unknown",
};
const identity = ["service_id", "environment", "provider"] as const;
const buckets = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 2, 5, 10, 30, 60,
];
const elapsed = (start: number) => (performance.now() - start) / 1000;

// Never pass an incoming URL, exception object, body or header to a recorder.
function readOperation(url: string) {
  if (url === "/v2/templates") return "templates";
  if (url === "/v2/extensions") return "extensions";
  if (url === "/v2/capabilities") return "capabilities";
  if (url.startsWith("/v2/assets/")) return "asset";
  if (url === "/v2/events") return "events";
  if (/^\/v2\/messages\/[^/]+(?:\/delivery)?$/.test(url)) return "status";
  return "other";
}
function postOperation(endpoint: string) {
  if (endpoint === "/v2/submissions/batch") return "batch";
  if (endpoint === "/v2/submissions/lookup") return "status";
  if (endpoint === "/v2/submissions/cancel") return "cancel";
  if (endpoint === "/v2/messages/validate") return "validate";
  if (endpoint === "/v2/assets") return "asset";
  return undefined;
}
function operation(method: string | undefined, path: string | undefined) {
  const endpoint = path?.split("?")[0] ?? "";
  if (method === "GET" && endpoint.startsWith("/v2/templates/"))
    return "templates";
  if (method === "POST") {
    const action = postOperation(endpoint);
    if (action) return action;
  }
  if (method === "GET") return readOperation(endpoint);
  if (method === "POST") {
    if (endpoint === "/v2/template-library") return "library";
    if (endpoint === "/v2/messages") return "submit";
    if (/^\/v2\/messages\/[^/]+\/cancel$/.test(endpoint)) return "cancel";
  }
  return "other";
}
export const trafficClasses = ["accounts", "alerts", "billing"] as const;
export const dispositions = ["held", "debit", "release"] as const;
export interface Snapshot {
  observed: number;
  classes: Record<
    (typeof trafficClasses)[number],
    { ready: number; oldest: number }
  >;
  ledger: Record<
    (typeof dispositions)[number],
    { attempts: number; micros: number }
  > | null;
  daily: number;
  opening: number;
  reviews: boolean;
  template_failure: boolean;
  delivery_failure: boolean;
  quarantined: number;
  quarantine_age: number;
  suppressed: boolean;
  ready: number;
  oldest: number;
  auth: number;
  unknown: number;
  held: number;
  awaiting: number;
  paused: boolean;
  commercialReady?: boolean;
  commercialExpected?: boolean;
}
export class Observability {
  readonly registry = new Registry();
  private readonly registers = [this.registry];
  private counter<T extends string>(
    name: string,
    help: string,
    labelNames: readonly T[],
  ) {
    return new Counter<T>({
      name: "hodeconnect_" + name,
      help,
      labelNames: [...labelNames],
      registers: this.registers,
    });
  }
  private gauge<T extends string>(
    name: string,
    help: string,
    labelNames: readonly T[],
  ) {
    return new Gauge<T>({
      name: "hodeconnect_" + name,
      help,
      labelNames: [...labelNames],
      registers: this.registers,
    });
  }
  private histogram<T extends string>(
    name: string,
    help: string,
    labelNames: readonly T[],
    boundaries = buckets,
  ) {
    return new Histogram<T>({
      name: "hodeconnect_" + name,
      help,
      labelNames: [...labelNames],
      buckets: boundaries,
      registers: this.registers,
    });
  }
  private readonly dropped = this.counter(
    "instrumentation_errors_total",
    "Local instrumentation exceptions",
    [],
  );
  private readonly batchItems = this.counter(
    "batch_items_total",
    "Batch item responses including replays",
    ["status", "reason"],
  );
  private readonly http = this.counter(
    "http_requests_total",
    "Request handler completions by result",
    [...identity, "operation", "status", "status_family", "reason"],
  );
  private readonly libraryDuration = this.histogram(
    "template_library_duration_seconds",
    "Editor handler time by result family",
    ["status_family"],
  );
  private readonly duration = this.histogram(
    "http_request_duration_seconds",
    "Handler time through result preparation. Capabilities includes template discovery.",
    [...identity, "operation", "status_family"],
    // Keep the dense HTTP dimensions within the per-process sample budget.
    [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
  );
  private readonly tx = this.histogram(
    "transaction_duration_seconds",
    "Connection acquisition through transaction end",
    ["result"],
  );
  private readonly dbWait = this.histogram(
    "pool_acquire_seconds",
    "Time waiting for a runtime connection",
    [],
  );
  private readonly mutations = this.counter(
    "transitions_total",
    "Durable state transitions observed after commit",
    [...identity, "state", "profile"],
  );
  private readonly replays = this.counter(
    "replays_total",
    "Exact replays without new admission",
    identity,
  );
  private readonly waits = this.histogram(
    "queue_wait_seconds",
    "Time from current due time to dispatch commit acknowledgement",
    [...identity, "profile"],
  );
  private readonly dispatchTime = this.histogram(
    "provider_duration_seconds",
    "Duration of one provider call",
    [...identity],
  );
  private readonly results = this.counter(
    "provider_attempts_total",
    "Transport calls by immediate result",
    [...identity, "outcome"],
  );
  private readonly intake = this.counter(
    "feedback_total",
    "Incoming evidence by disposition",
    [...identity, "result"],
  );
  private readonly timingMissing = this.counter(
    "feedback_time_unavailable_total",
    "New evidence without a usable event timestamp",
    identity,
  );
  private readonly swept = this.counter(
    "sweep_rows_total",
    "Committed rows processed in retention",
    [...identity, "action"],
  );
  private readonly lag = this.histogram(
    "feedback_lag_seconds",
    "Age of newly persisted evidence at commit",
    identity,
  );
  private readonly loops = this.counter(
    "worker_cycles_total",
    "Worker cycles by result",
    [...identity, "task", "result"],
  );
  private readonly success = this.gauge(
    "worker_last_success_timestamp_seconds",
    "Last successful loop or zero",
    [...identity, "task"],
  );
  private readonly snapshotAt = this.gauge(
    "snapshot_timestamp_seconds",
    "Last successful queue sample or zero",
    identity,
  );
  private readonly queue = this.gauge(
    "queue_ready",
    "Eligible by schedule and deadline, including paused scopes",
    identity,
  );
  private readonly oldest = this.gauge(
    "queue_oldest_seconds",
    "Oldest ready job across classes",
    identity,
  );
  private readonly auth = this.gauge(
    "auth_oldest_seconds",
    "Oldest ready authentication job",
    identity,
  );
  private readonly unknown = this.gauge(
    "unknown_oldest_seconds",
    "Age of oldest unresolved handoff",
    identity,
  );
  private readonly holds = this.gauge(
    "unknown_messages",
    "Current ambiguous handoffs",
    identity,
  );
  private readonly awaiting = this.gauge(
    "feedback_oldest_seconds",
    "Age since oldest submitted or delayed transition",
    identity,
  );
  private readonly commercialExpected = this.gauge(
    "commercial_expected",
    "Enabled commercial scope configured for active service",
    identity,
  );
  private readonly commercialReady = this.gauge(
    "commercial_ready",
    "Commercial lifecycle and control readiness at last observation",
    identity,
  );
  private readonly pause = this.gauge(
    "paused",
    "Scope dispatch stop in effect",
    identity,
  );
  private readonly classSize = this.gauge(
    "class_ready",
    "Jobs ready by time and traffic class",
    [...identity, "profile"],
  );
  private readonly classAge = this.gauge(
    "class_oldest_seconds",
    "Oldest ready job by traffic class",
    [...identity, "profile"],
  );
  private readonly inventory = this.gauge(
    "scope_expected",
    "Configured scope requires a worker snapshot",
    identity,
  );
  private readonly ledgerComplete = this.gauge(
    "ledger_complete",
    "Scoped estimate covers the entire requested period",
    identity,
  );
  private readonly ledgerCount = this.gauge(
    "ledger_attempts",
    "Unresolved attempts or this UTC month's settled attempts by dispatch date",
    [...identity, "disposition"],
  );
  private readonly ledgerMicros = this.gauge(
    "ledger_usd_micros",
    "All holds or this UTC month's estimated USD micro-units by dispatch date",
    [...identity, "disposition"],
  );
  private readonly utilization = this.gauge(
    "application_utilization_ratio",
    "Estimated application use relative to configured cap",
    [...identity, "window"],
  );
  private readonly deliveryFailure = this.gauge(
    "delivery_failure_recent",
    "A non-template or archived envelope failed in the last 15 minutes",
    identity,
  );
  private readonly quarantineAge = this.gauge(
    "asset_quarantine_oldest_seconds",
    "Oldest unexpired asset waiting for inspection in seconds",
    identity,
  );
  private readonly quarantineCount = this.gauge(
    "asset_quarantine_count",
    "Unexpired assets waiting for inspection",
    identity,
  );
  private readonly templateFailure = this.gauge(
    "template_failure_recent",
    "A managed v2 envelope failed in the last 15 minutes",
    identity,
  );
  private readonly restriction = this.gauge(
    "scope_restricted",
    "Review records or local recipient restrictions exist",
    [...identity, "reason"],
  );
  private readonly eligible = this.gauge(
    "dispatch_configured",
    "Enabled, priced and unpaused. Individual authorization still required",
    identity,
  );
  private readonly db = this.gauge(
    "database_up",
    "Last independent database check succeeded",
    [],
  );
  private readonly pending = this.gauge(
    "pool_waiting",
    "Runtime pool waiters at last probe",
    [],
  );
  private readonly renewing = new Set<App>();
  private readonly bindingGeneration = this.gauge(
    "binding_generation",
    "Signed provider generation loaded by this process",
    identity,
  );
  private readonly bindingExpiry = this.gauge(
    "binding_expiry_timestamp_seconds",
    "Expiry of the signed provider generation loaded by this process",
    identity,
  );
  private readonly available = this.gauge(
    "ready",
    "Current process readiness",
    [],
  );
  private readonly last = new Map<string, number>();
  private bindingOk = true;
  private dbOk = 0;
  private started = false;
  private draining = false;
  constructor(
    readonly role: Role,
    private readonly signals?: Signals,
    defaults = true,
  ) {
    this.registry.setDefaultLabels({ role });
    if (signals) this.registry.registerMetric(signals.exportFailures);
    if (defaults)
      collectDefaultMetrics({
        register: this.registry,
        prefix: "hodeconnect_",
      });
    this.registerHttp(unidentified);
    if (role === "api" || role === "all") {
      for (const status of [
        "202",
        ...Object.keys(itemCodes).filter((x) => x !== "429"),
      ])
        this.batchItems.inc({ status, reason: "normal" }, 0);
      for (const reason of ["quota", "throttled"])
        this.batchItems.inc({ status: "429", reason }, 0);
    }
    this.db.set(0);
    this.available.set(0);
  }
  private registerHttp(tags: typeof unidentified, isCommercial = false) {
    // Include the first server error in a low-volume observation window.
    for (const operation of [
      "submit",
      "batch",
      "asset",
      "validate",
      "status",
      "capabilities",
      "extensions",
      "templates",
      "library",
      "cancel",
      "events",
    ]) {
      const failure = {
        ...tags,
        operation,
        status: "503",
        status_family: "5xx",
      };
      this.http.inc({ ...failure, reason: "normal" }, 0);
      // A changed commercial witness may reject any scoped operation.
      if (isCommercial) this.http.inc({ ...failure, reason: "commercial" }, 0);
      this.http.inc(
        {
          ...tags,
          operation,
          status: operation === "submit" ? "202" : "200",
          status_family: "2xx",
          reason: "normal",
        },
        0,
      );
    }
    for (const reason of ["paused", "budget"] as const)
      this.http.inc(
        {
          ...tags,
          operation: "submit",
          status: "503",
          status_family: "5xx",
          reason,
        },
        0,
      );
    this.http.inc(
      {
        ...tags,
        operation: "submit",
        status: "429",
        status_family: "4xx",
        reason: "quota",
      },
      0,
    );
  }
  // Monitoring is never allowed to turn a successful business commit into a failure.
  private record<T>(fn: () => T): T | undefined {
    try {
      return fn();
    } catch {
      try {
        this.dropped.inc();
      } catch {
        /* Monitoring must stay best-effort. */
      }
      return undefined;
    }
  }
  request(method: string | undefined, url: string | undefined, id: string) {
    const op = operation(method, url);
    const start = performance.now();
    const attrs = { "hc.operation": op, "hc.request_id": id };
    const span = this.record(() =>
      this.signals?.begin("http." + op, SpanKind.SERVER, attrs),
    );
    return {
      span,
      item: (status: number, code?: string) =>
        this.record(() =>
          this.batchItems.inc({
            status: String(status),
            reason: status === 429 ? itemReason(code) : "normal",
          }),
        ),
      finish: (
        status: number,
        app?: App,
        reason: RequestReason | "normal" = "normal",
      ) =>
        this.record(() => {
          const tags = {
            ...(app ? labels(app) : unidentified),
            operation: op,
            status_family: Math.floor(status / 100) + "xx",
          };
          this.http.inc({ ...tags, status: String(status), reason });
          // Keep separate counters and spans. Both grant discovery reads
          // share the existing latency distribution and its bucket budget.
          if (op === "library")
            this.libraryDuration.observe(
              { status_family: tags.status_family },
              elapsed(start),
            );
          else
            this.duration.observe(
              op === "templates"
                ? { ...tags, operation: "capabilities" }
                : tags,
              elapsed(start),
            );
          this.signals?.finish(
            span,
            "http.completed",
            { ...attrs, "http.response.status_code": status },
            status >= 500,
          );
        }),
    };
  }
  acquired(start: number) {
    this.record(() => this.dbWait.observe(elapsed(start)));
  }
  transaction(start: number, result: "commit" | "rollback" | "error") {
    this.record(() => this.tx.observe({ result }, elapsed(start)));
  }
  register(app: App) {
    if ((this.role === "api" || this.role === "worker") && followsRenewals(app))
      this.renewing.add(app);
    const tags = labels(app);
    this.inventory.set(tags, 1);
    if (this.role === "api" || this.role === "all")
      this.registerHttp(tags, commercial(app.route));
    for (const outcome of ["accepted", "unknown", "not_accepted"])
      this.results.inc({ ...tags, outcome }, 0);
    // The first increase after a scrape must include a one-shot transition.
    // v2 selects traffic class independently from the transport mailbox.
    for (const profile of app.messaging
      ? trafficClasses
      : Object.keys(app.from))
      for (const state of [
        "scheduled",
        "queued",
        "dispatching",
        "retry_wait",
        "unknown",
        "submitted",
        "delayed",
        "delivered",
        "bounced",
        "complained",
        "suppressed",
        "failed",
        "expired",
        "cancelled",
      ] satisfies State[])
        this.mutations.inc({ ...tags, profile, state }, 0);
  }
  replay(app: App) {
    this.record(() => this.replays.inc(labels(app)));
  }
  transition(app: App, event: Transition, committedAt: number) {
    this.record(() => {
      const { state, kind, parent } = event;
      const profile = ["accounts", "billing", "alerts"].includes(event.profile)
        ? event.profile
        : "other";
      const tags = { ...labels(app), profile };
      this.mutations.inc({ ...tags, state });
      if (event.due !== undefined)
        this.waits.observe(tags, Math.max(0, committedAt - event.due) / 1000);
      const attrs = { ...tags, state, kind };
      const span = this.signals?.begin(
        "message." + state,
        SpanKind.CONSUMER,
        attrs,
        parent,
      );
      this.signals?.finish(
        span,
        "message.transition",
        attrs,
        state === "unknown" || state === "failed",
      );
    });
  }
  provider(app: App, parent: string | null) {
    const start = performance.now();
    const tags = this.record(() => labels(app));
    if (!tags) return;
    const span: Span | undefined = this.record(() =>
      this.signals?.begin("provider.send", SpanKind.CLIENT, tags, parent),
    );
    return (result: DispatchResult) =>
      this.record(() => {
        this.dispatchTime.observe(tags, elapsed(start));
        this.results.inc({ ...tags, outcome: result.outcome });
        this.signals?.finish(
          span,
          "provider.result",
          { ...tags, outcome: result.outcome },
          result.outcome !== "accepted",
        );
      });
  }
  feedback(
    app: App,
    result: FeedbackKind | "duplicate" | "unmatched" | "invalid" | "quarantine",
    age?: number,
  ) {
    this.record(() => {
      this.intake.inc({ ...labels(app), result });
      if (age !== undefined) {
        if (Number.isFinite(age) && age >= 0)
          this.lag.observe(labels(app), age);
        else this.timingMissing.inc(labels(app));
      }
    });
  }
  sweep(
    app: App,
    action: "resolved" | "events" | "messages" | "assets",
    count: number,
  ) {
    this.record(() => this.swept.inc({ ...labels(app), action }, count));
  }
  expect(app: App, task: Loop) {
    for (const result of ["complaint", "invalid", "quarantine", "unmatched"])
      this.intake.inc({ ...labels(app), result }, 0);
    this.last.set(service(app) + task, 0);
    this.success.set({ ...labels(app), task }, 0);
  }
  cycle(app: App, task: Loop, ok: boolean) {
    this.record(() => {
      const tags = { ...labels(app), task };
      this.loops.inc({ ...tags, result: ok ? "success" : "error" });
      if (ok) {
        this.last.set(service(app) + task, Date.now());
        this.success.set(tags, Date.now() / 1000);
      } else this.signals?.finish(undefined, "worker.error", tags, true);
    });
  }
  database(up: boolean, waiting: number) {
    this.record(() => {
      this.dbOk = up ? Date.now() : 0;
      this.db.set(Number(up));
      this.pending.set(waiting);
    });
  }
  snapshot(app: App, s?: Snapshot) {
    this.record(() => {
      const tag = labels(app);
      this.snapshotAt.set(tag, 0);
      this.eligible.set(tag, 0);
      if (commercial(app.route)) {
        this.commercialExpected.set(
          tag,
          Number(s?.commercialExpected === true),
        );
        this.commercialReady.set(tag, Number(s?.commercialReady === true));
      }
      if (!s) {
        this.signals?.finish(
          undefined,
          "worker.error",
          { ...tag, task: "snapshot" },
          true,
        );
        return;
      }
      for (const profile of trafficClasses) {
        const row = s.classes[profile];
        this.classSize.set({ ...tag, profile }, row.ready);
        this.classAge.set({ ...tag, profile }, row.oldest);
      }
      const limit = (
        app.capacity ??
        (app.route.type === "sink" ? syntheticCapacity : undefined)
      )?.application;
      this.eligible.set(
        tag,
        Number(
          Boolean(
            limit &&
            app.enabled &&
            !s.paused &&
            (!commercial(app.route) || s.commercialReady === true) &&
            s.ledger,
          ),
        ),
      );
      this.deliveryFailure.set(tag, Number(s.delivery_failure));
      this.quarantineAge.set(tag, s.quarantine_age);
      this.quarantineCount.set(tag, s.quarantined);
      this.templateFailure.set(tag, Number(s.template_failure));
      this.restriction.set({ ...tag, reason: "review" }, Number(s.reviews));
      this.restriction.set(
        { ...tag, reason: "suppression" },
        Number(s.suppressed),
      );
      this.ledgerComplete.set(tag, Number(s.ledger !== null));
      for (const disposition of dispositions) {
        const row = s.ledger?.[disposition];
        if (row) {
          this.ledgerCount.set({ ...tag, disposition }, row.attempts);
          this.ledgerMicros.set({ ...tag, disposition }, row.micros);
        } else {
          this.ledgerCount.remove({ ...tag, disposition });
          this.ledgerMicros.remove({ ...tag, disposition });
        }
      }
      if (limit && s.ledger) {
        this.utilization.set(
          { ...tag, window: "month" },
          (s.opening + s.ledger.held.micros + s.ledger.debit.micros) /
            limit.monthlyMicros,
        );
        this.utilization.set({ ...tag, window: "day" }, s.daily / limit.day);
      } else {
        this.utilization.remove({ ...tag, window: "month" });
        this.utilization.remove({ ...tag, window: "day" });
      }
      this.queue.set(tag, s.ready);
      this.oldest.set(tag, s.oldest);
      this.auth.set(tag, s.auth);
      this.unknown.set(tag, s.unknown);
      this.holds.set(tag, s.held);
      this.awaiting.set(tag, s.awaiting);
      this.pause.set(tag, Number(s.paused));
      this.snapshotAt.set(tag, s.observed);
    });
  }
  startedServing() {
    this.started = true;
  }
  bindingHealth(ok: boolean) {
    this.bindingOk = ok;
  }
  ready(now = Date.now()) {
    let current = this.bindingOk;
    for (const app of this.renewing) {
      const tags = labels(app);
      const leaf = binding(app)?.leaf;
      const end = leaf ? Date.parse(leaf.expires) : 0;
      this.bindingGeneration.set(tags, leaf?.generation ?? 0);
      this.bindingExpiry.set(tags, end / 1000);
      // Adoption uses database time, but the API checks the lease locally.
      if (!leaf || !(Date.parse(leaf.notBefore) <= now && now < end))
        current = false;
    }
    const up =
      current &&
      this.started &&
      !this.draining &&
      this.dbOk > 0 &&
      now >= this.dbOk &&
      now - this.dbOk < 15000 &&
      [...this.last.values()].every(
        (t) => t > 0 && now >= t && now - t < 45000,
      );
    this.available.set(Number(up));
    return up;
  }
  drain() {
    this.draining = true;
    this.ready();
  }
  async close() {
    await this.signals?.close();
  }
}
