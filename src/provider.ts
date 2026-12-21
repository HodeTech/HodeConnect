import {
  SESv2Client,
  SendEmailCommand,
  SESv2ServiceException,
} from "@aws-sdk/client-sesv2";
import {
  SQSClient,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from "@aws-sdk/client-sqs";
import { z } from "zod";
import type {
  DispatchResult,
  EvidenceResult,
  FeedbackKind,
  Incoming,
  ProviderFeatures,
  ProviderPort,
  RenderedMail,
} from "../contracts/provider.js";
import { type App, type SesRoute, digest } from "./settings.js";
import { Store, simulatorAddress } from "./store.js";
import { decode, iso } from "./contract.js";
import { opaque } from "./vault.js";

const features: ProviderFeatures = {
  purposes: ["authentication", "alert", "transactional"],
  events: [
    "accepted",
    "delivered",
    "delayed",
    "hard_bounce",
    "soft_bounce",
    "complaint",
    "rejected",
    "suppressed",
  ],
  maxEncodedBytes: 131072,
  maxAttachmentBytes: 0,
  supportsInlineImages: false,
  supportsOneClickUnsubscribe: false,
  canDisableTracking: true,
  canLookupAttempt: false,
  providerDedupWindowSeconds: null,
};
export class Sink implements ProviderPort {
  readonly features = features;
  async sendOnce(): Promise<DispatchResult> {
    return { outcome: "accepted", receiptId: opaque("fake") };
  }
  async verifyAndNormalize(): Promise<EvidenceResult> {
    return { outcome: "invalid" };
  }
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
}

const envelope = z.object({
  Type: z.literal("Notification"),
  TopicArn: z.string(),
  Message: z.string(),
});
const time = z.iso.datetime();
const event = z.object({
  eventType: z.enum([
    "Send",
    "Delivery",
    "DeliveryDelay",
    "Complaint",
    "Bounce",
    "Reject",
    "Rendering Failure",
  ]),
  mail: z.object({
    messageId: z.string().min(1).max(256),
    sendingAccountId: z.string(),
    timestamp: time,
    destination: z.tuple([z.string()]),
    tags: z.object({
      "ses:configuration-set": z.tuple([z.string()]),
      hm_attempt: z.tuple([z.string().regex(/^att_[A-Za-z0-9_-]{24}$/)]),
    }),
  }),
});
function classify(
  data: unknown,
  type: z.infer<typeof event>["eventType"],
  address: string,
): FeedbackKind {
  const email = z.object({ emailAddress: z.literal(address) });
  switch (type) {
    case "Send":
      return "accepted";
    case "Delivery":
      z.object({
        delivery: z.object({ recipients: z.tuple([z.literal(address)]) }),
      }).parse(data);
      return "delivered";
    case "DeliveryDelay":
      z.object({
        deliveryDelay: z.object({ delayedRecipients: z.tuple([email]) }),
      }).parse(data);
      return "delayed";
    case "Complaint":
      z.object({
        complaint: z.object({ complainedRecipients: z.tuple([email]) }),
      }).parse(data);
      return "complaint";
    case "Bounce": {
      const { bounce } = z
        .object({
          bounce: z.object({
            bounceType: z.enum(["Permanent", "Transient", "Undetermined"]),
            bounceSubType: z.string(),
            bouncedRecipients: z.tuple([email]),
          }),
        })
        .parse(data);
      if (
        [
          "Suppressed",
          "OnAccountSuppressionList",
          "OnTenantSuppressionList",
        ].includes(bounce.bounceSubType)
      )
        return "suppressed";
      return bounce.bounceType === "Permanent" ? "hard_bounce" : "soft_bounce";
    }
    case "Reject":
    case "Rendering Failure":
      return "rejected";
  }
}
export function queueUrl(r: SesRoute) {
  return `https://sqs.${r.region}.amazonaws.com/${r.account}/${r.queue}`;
}
type Send = (
  cmd: SendEmailCommand,
  signal: AbortSignal,
) => Promise<{ MessageId?: string | undefined }>;
function transport(r: SesRoute): Send {
  const client = new SESv2Client({
    region: r.region,
    maxAttempts: 1,
    ignoreConfiguredEndpointUrls: true,
  });
  return (cmd, signal) => client.send(cmd, { abortSignal: signal });
}
// This adapter can send only to the fixed AWS mailbox simulator addresses.
export class Simulator implements ProviderPort {
  readonly features = features;
  constructor(
    private readonly route: SesRoute,
    private readonly send: Send = transport(route),
  ) {}
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
  async sendOnce(
    mail: RenderedMail,
    signal: AbortSignal,
  ): Promise<DispatchResult> {
    if (!simulatorAddress(mail.to.address))
      return { outcome: "not_accepted", reason: "policy" };
    const content = (Data: string) => ({ Data, Charset: "UTF-8" });
    // Encode the optional display name as one or more RFC 2047 encoded words.
    const name = mail.to.displayName
      ?.match(/.{1,10}/gsu)
      ?.map(
        (chunk) => "=?UTF-8?B?" + Buffer.from(chunk).toString("base64") + "?=",
      )
      .join(" ");
    const to = name ? `${name} <${mail.to.address}>` : mail.to.address;
    const cmd = new SendEmailCommand({
      FromEmailAddress: mail.from.address,
      Destination: { ToAddresses: [to] },
      ...(mail.replyTo ? { ReplyToAddresses: [mail.replyTo.address] } : {}),
      Content: {
        Simple: {
          Subject: content(mail.subject),
          Body: { Html: content(mail.html), Text: content(mail.text) },
        },
      },
      ConfigurationSetName: this.route.configurationSet,
      EmailTags: [{ Name: "hm_attempt", Value: mail.attemptId }],
    });
    try {
      const receiptId = (await this.send(cmd, signal)).MessageId;
      if (receiptId) return { outcome: "accepted", receiptId };
    } catch (error) {
      if (
        error instanceof SESv2ServiceException &&
        error.$metadata.httpStatusCode === 429 &&
        error.name === "TooManyRequestsException"
      )
        return { outcome: "not_accepted", reason: "throttled" };
      if (
        error instanceof SESv2ServiceException &&
        error.name === "MessageRejected" &&
        error.$metadata.httpStatusCode === 400
      )
        return { outcome: "not_accepted", reason: "policy" };
    }
    return {
      outcome: "unknown",
      reason: signal.aborted ? "timeout" : "ambiguous_response",
    };
  }
  // Internal only. Trust requires an authenticated SQS read AND restrictive AWS policies.
  async verifyAndNormalize(input: Incoming): Promise<EvidenceResult> {
    const r = this.route;
    if (
      input.transport !== "queue" ||
      input.queueRef !== queueUrl(r) ||
      input.raw.byteLength > 262144
    )
      return { outcome: "invalid" };
    try {
      const outer = envelope.parse(decode(input.raw));
      if (outer.TopicArn !== `arn:aws:sns:${r.region}:${r.account}:${r.topic}`)
        return { outcome: "invalid" };
      const data = decode(Buffer.from(outer.Message));
      const { eventType, mail } = event.parse(data);
      const destination = mail.destination[0];
      if (
        !simulatorAddress(destination) ||
        mail.sendingAccountId !== r.account ||
        mail.tags["ses:configuration-set"][0] !== r.configurationSet
      )
        return { outcome: "invalid" };
      const kind = classify(data, eventType, destination);
      const attemptId = mail.tags.hm_attempt[0];
      const eventKey = digest(
        JSON.stringify([attemptId, mail.messageId, kind]),
      );
      const timestamp = z.object({ timestamp: time });
      const nested = z.record(z.string(), z.unknown()).parse(data);
      const key =
        eventType === "DeliveryDelay"
          ? "deliveryDelay"
          : eventType.toLowerCase();
      const occurrence = timestamp.safeParse(nested[key]);
      return {
        outcome: "verified",
        events: [
          {
            kind,
            attemptId,
            receiptId: mail.messageId,
            destination,
            eventKey,
            occurredAt: occurrence.data?.timestamp ?? mail.timestamp,
          },
        ],
      };
    } catch {
      return { outcome: "quarantine" };
    }
  }
}
export function poller(store: Store, app: App, r: SesRoute, port: Simulator) {
  const client = new SQSClient({
    region: r.region,
    ignoreConfiguredEndpointUrls: true,
  });
  const QueueUrl = queueUrl(r);
  return async (signal: AbortSignal) => {
    const result = await client.send(
      new ReceiveMessageCommand({
        QueueUrl,
        MaxNumberOfMessages: 10,
        WaitTimeSeconds: 10,
      }),
      { abortSignal: signal },
    );
    for (const m of result.Messages ?? []) {
      if (!m.Body || !m.ReceiptHandle) continue;
      const evidence = await port.verifyAndNormalize({
        transport: "queue",
        queueRef: QueueUrl,
        raw: Buffer.from(m.Body),
      });
      if (evidence.outcome !== "verified") continue;
      const item = evidence.events[0];
      if (
        item &&
        evidence.events.length === 1 &&
        (await store.feedback(app, item))
      ) {
        await client.send(
          new DeleteMessageCommand({
            QueueUrl,
            ReceiptHandle: m.ReceiptHandle,
          }),
          { abortSignal: signal },
        );
      }
    }
  };
}
export async function dispatch(store: Store, app: App, port: ProviderPort) {
  const mail = await store.claim(app);
  if (!mail) return false;
  const remaining = Date.parse(mail.expiresAt) - store.clock();
  let result: DispatchResult;
  if (
    remaining <= 0 ||
    Buffer.byteLength(JSON.stringify(mail)) > port.features.maxEncodedBytes
  ) {
    result = { outcome: "not_accepted", reason: "policy" };
  } else {
    try {
      result = await port.sendOnce(
        mail,
        AbortSignal.timeout(Math.min(10000, remaining)),
      );
    } catch {
      result = { outcome: "unknown", reason: "interrupted" };
    }
  }
  await store.settle(app, mail, result);
  if (
    app.route.type === "sink" &&
    port instanceof Sink &&
    result.outcome === "accepted"
  ) {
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
