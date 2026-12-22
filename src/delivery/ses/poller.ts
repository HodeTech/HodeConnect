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
    let failed = false,
      healthy = true;
    for (const m of messages) {
      if (signal.aborted) break;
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
        if (await store.feedback(app, item))
          await inbox.remove(m.ReceiptHandle, signal);
        else healthy = false;
      } catch {
        failed = true;
      }
    }
    if (failed) throw Error("Incomplete feedback batch");
    return healthy && !signal.aborted;
  };
}
