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
function queue(r: SesRoute): Inbox {
  const client = new SQSClient({
    region: r.region,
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
  poll: (signal: AbortSignal) => Promise<boolean>,
  signal: AbortSignal,
  heartbeat: (healthy: boolean) => Promise<boolean>,
) {
  let stopped = false;
  return async () => {
    try {
      const clean = await poll(signal);
      if (!clean || signal.aborted) stopped = true;
      if (!(await heartbeat(!stopped))) stopped = true;
    } catch (error) {
      stopped = true;
      await heartbeat(false);
      throw error;
    }
    if (stopped) throw Error("Intake needs review");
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
  return async (signal: AbortSignal) => {
    const messages = await inbox.receive(signal);
    const failures = new Set<string>();
    let healthy = true;
    for (const m of messages) {
      if (signal.aborted) break;
      let phase = "normalize";
      try {
        if (!m.Body || !m.ReceiptHandle) {
          healthy = false;
          obs?.feedback(app, "invalid");
          continue;
        }
        const evidence = await port.verifyAndNormalize({
          transport: "queue",
          queueRef: queueUrl(r),
          raw: Buffer.from(m.Body),
        });
        if (evidence.outcome !== "verified") {
          healthy = false;
          obs?.feedback(app, evidence.outcome);
          continue;
        }
        const item = evidence.events[0];
        if (!item || evidence.events.length !== 1) {
          healthy = false;
          obs?.feedback(app, "quarantine");
          continue;
        }
        phase = "persist";
        if (await store.feedback(app, item)) {
          phase = "acknowledge";
          await inbox.remove(m.ReceiptHandle, signal);
        } else healthy = false;
      } catch {
        failures.add(phase);
      }
    }
    if (failures.size)
      throw Error(
        "Incomplete feedback batch during " + [...failures].join(", "),
      );
    return healthy && !signal.aborted;
  };
}
