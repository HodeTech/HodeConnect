import { Counter } from "@prometheus-io/client";
import {
  trace,
  ROOT_CONTEXT,
  SpanStatusCode,
  SpanKind,
  type Span,
  type Attributes,
  isSpanContextValid,
} from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  TracerProvider,
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  type SpanExporter,
} from "@opentelemetry/sdk-trace";
import {
  LoggerProvider,
  BatchLogRecordProcessor,
  type LogRecordExporter,
} from "@opentelemetry/sdk-logs";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";

import { createRequire } from "node:module";
const release: { version: string } = createRequire(import.meta.url)(
  "../../../package.json",
);
export type Role = "api" | "worker" | "intake" | "all";
const batch = {
  scheduledDelayMillis: 1000,
  exportTimeoutMillis: 2000,
  maxQueueSize: 512,
  maxExportBatchSize: 64,
};
export function encodeParent(span?: Span) {
  const c = span?.spanContext();
  if (!c || !isSpanContextValid(c)) return undefined;
  return `00-${c.traceId}-${c.spanId}-${c.traceFlags & 1 ? "01" : "00"}`;
}
function parent(raw: string | null | undefined) {
  const parts = /^00-([a-f0-9]{32})-([a-f0-9]{16})-(0[01])$/.exec(raw ?? "");
  if (!parts) return ROOT_CONTEXT;
  const c = {
    traceId: parts[1]!,
    spanId: parts[2]!,
    traceFlags: Number(parts[3]),
    isRemote: true,
  };
  return isSpanContextValid(c)
    ? trace.setSpanContext(ROOT_CONTEXT, c)
    : ROOT_CONTEXT;
}
export class Signals {
  readonly failures = { traces: 0, logs: 0 };
  readonly exportFailures = new Counter({
    name: "hodeconnect_export_failures_total",
    help: "Failed OTLP export batches",
    registers: [],
    labelNames: ["signal"],
  });
  private failed(signal: keyof Signals["failures"]) {
    this.failures[signal]++;
    this.exportFailures.inc({ signal });
  }
  private readonly traces: TracerProvider;
  private readonly logs: LoggerProvider;
  constructor(
    role: Role,
    spans: SpanExporter,
    logs: LogRecordExporter,
    ratio = 1,
  ) {
    if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1)
      throw new Error("Invalid sampling rate");
    for (const signal of ["traces", "logs"])
      this.exportFailures.inc({ signal }, 0);
    const resource = resourceFromAttributes({
      "service.name": "hodeconnect",
      "service.namespace": "hodetech",
      "service.version": release.version,
      "hodeconnect.role": role,
    });
    this.traces = new TracerProvider({
      resource,
      sampler: new ParentBasedSampler({
        root: new TraceIdRatioBasedSampler(ratio),
      }),
      spanProcessors: [
        new BatchSpanProcessor({
          ...batch,
          exporter: {
            export: (items, done) =>
              spans.export(items, (result) => {
                if (result.code !== 0) this.failed("traces");
                done(result);
              }),
            shutdown: () => spans.shutdown(),
            forceFlush: () => spans.forceFlush?.() ?? Promise.resolve(),
          },
        }),
      ],
    });
    this.logs = new LoggerProvider({
      resource,
      processors: [
        new BatchLogRecordProcessor({
          ...batch,
          exporter: {
            export: (items, done) =>
              logs.export(items, (result) => {
                if (result.code !== 0) this.failed("logs");
                done(result);
              }),
            shutdown: () => logs.shutdown(),
            forceFlush: () => logs.forceFlush(),
          },
        }),
      ],
    });
  }
  static local(role: Role, container: boolean, ratio: number) {
    const url = container
      ? "http://collector:4318/v1/"
      : "http://127.0.0.1:4318/v1/";
    return new Signals(
      role,
      new OTLPTraceExporter({ url: url + "traces", timeoutMillis: 1500 }),
      new OTLPLogExporter({ url: url + "logs", timeoutMillis: 1500 }),
      ratio,
    );
  }
  begin(
    name: string,
    kind: SpanKind,
    attributes: Attributes,
    carrier?: string | null,
  ) {
    return this.traces
      .getTracer("hodeconnect")
      .startSpan(name, { kind, attributes }, parent(carrier));
  }
  finish(
    span: Span | undefined,
    name: string,
    attributes: Attributes,
    failed = false,
  ) {
    const context = span ? trace.setSpan(ROOT_CONTEXT, span) : ROOT_CONTEXT;
    span?.setAttributes(attributes);
    if (failed) span?.setStatus({ code: SpanStatusCode.ERROR });
    span?.end();
    this.logs.getLogger("hodeconnect").emit({
      context,
      body: name,
      severityNumber: failed ? 17 : 9,
      severityText: failed ? "ERROR" : "INFO",
      attributes,
    });
  }
  async flush() {
    const results = await Promise.allSettled([
      this.traces.forceFlush(),
      this.logs.forceFlush(),
    ]);
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
  }
  async close() {
    await Promise.allSettled([this.traces.shutdown(), this.logs.shutdown()]);
  }
}
