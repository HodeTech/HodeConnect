import { sessionOptions, type Session } from "../canary.js";
import {
  SQSClient,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from "@aws-sdk/client-sqs";
import type { ProviderPort } from "../../../contracts/provider.js";
import type { App, SesRoute } from "../../access/registry.js";
import type { Store } from "../../storage/store.js";
import type { Observability } from "../../observability/metrics.js";
import { queueUrl } from "./events.js";

export interface Inbox {
  receive(
    signal: AbortSignal,
  ): Promise<
    readonly { Body?: string | undefined; ReceiptHandle?: string | undefined }[]
  >;
  remove(handle: string, signal: AbortSignal): Promise<void>;
}
export function queue(r: SesRoute, session?: Session): Inbox {
  const client = new SQSClient({
    region: r.region,
    ...sessionOptions(r, session),
    ignoreConfiguredEndpointUrls: true,
  });
  const QueueUrl = queueUrl(r);
  return {
    async receive(signal) {
      const result = await client.send(
        new ReceiveMessageCommand({
          QueueUrl,
          MaxNumberOfMessages: 10,
          WaitTimeSeconds: 10,
        }),
        { abortSignal: signal },
      );
      return result.Messages ?? [];
    },
    async remove(ReceiptHandle, signal) {
      await client.send(new DeleteMessageCommand({ QueueUrl, ReceiptHandle }), {
        abortSignal: signal,
      });
    },
  };
}

// Keep consuming late evidence, but never turn a failed cycle green on
// an empty receive, even when the first failure could not reach PostgreSQL.
export function guardedPoll(
  poll: (signal: AbortSignal, stop: () => Promise<void>) => Promise<boolean>,
  signal: AbortSignal,
  heartbeat: (healthy: boolean) => Promise<boolean>,
) {
  let stopped = false;
  let recorded = false;
  const stop = async () => {
    stopped = true;
    if (!recorded) {
      await heartbeat(false);
      recorded = true;
    }
  };
  return async () => {
    // A lost database connection can leave the previous heartbeat eligible.
    // Retry outstanding stops before blocking on another long receive.
    if (stopped && !recorded) await stop();
    try {
      const clean = await poll(signal, stop);
      if (!clean || signal.aborted || stopped) await stop();
      else if (!(await heartbeat(true))) {
        stopped = true;
        recorded = true;
      }
    } catch (error) {
      await stop();
      throw error;
    }
    if (stopped) throw new Error("Intake needs review");
  };
}

export function poller(
  store: Pick<Store, "feedback">,
  app: App,
  r: SesRoute,
  port: Pick<ProviderPort, "verifyAndNormalize">,
  obs?: Pick<Observability, "feedback">,
  inbox: Inbox = queue(r),
) {
  async function normalize({
    Body: body,
    ReceiptHandle: handle,
  }: Awaited<ReturnType<Inbox["receive"]>>[number]) {
    if (!body || !handle) {
      obs?.feedback(app, "invalid");
      return;
    }
    const evidence = await port.verifyAndNormalize({
      transport: "queue",
      queueRef: queueUrl(r),
      raw: Buffer.from(body),
    });
    if (evidence.outcome !== "verified") {
      obs?.feedback(app, evidence.outcome);
      return;
    }
    const item = evidence.events[0];
    if (!item || evidence.events.length !== 1) {
      obs?.feedback(app, "quarantine");
      return;
    }
    return { item, handle };
  }
  return async (signal: AbortSignal, stop?: () => Promise<void>) => {
    const messages = await inbox.receive(signal);
    const failures = new Set<string>();
    let healthy = true;
    for (const m of messages) {
      if (signal.aborted) break;
      let phase = "normalize";
      const wasHealthy = healthy;
      try {
        const entry = await normalize(m);
        if (!entry) {
          healthy = false;
          continue;
        }
        phase = "persist";
        if (await store.feedback(app, entry.item)) {
          phase = "acknowledge";
          await inbox.remove(entry.handle, signal);
        } else healthy = false;
      } catch {
        healthy = false;
        failures.add(phase);
      } finally {
        // Fence dispatch before a later item can wait on storage or SQS.
        if (wasHealthy && !healthy) await stop?.();
      }
    }
    if (failures.size)
      throw new Error(
        "Incomplete feedback batch during " + [...failures].join(", "),
      );
    return healthy && !signal.aborted;
  };
}
