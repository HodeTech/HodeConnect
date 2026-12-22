import { z } from "zod";
import type {
  EvidenceResult,
  FeedbackKind,
  Incoming,
} from "../../../contracts/provider.js";
import { type SesRoute, digest } from "../../access/registry.js";
import { simulatorAddress } from "../routing.js";
import { decode } from "../../shared/json.js";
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
      z.object({ send: z.strictObject({}) }).parse(data);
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
    case "Complaint": {
      const { complaint } = z
        .object({
          complaint: z.object({
            complainedRecipients: z.tuple([email]),
            complaintSubType: z
              .enum(["OnAccountSuppressionList", "OnTenantSuppressionList"])
              .nullish(),
          }),
        })
        .parse(data);
      return complaint.complaintSubType ? "suppressed" : "complaint";
    }
    case "Bounce": {
      const { bounce } = z
        .object({
          bounce: z.object({
            bounceType: z.enum(["Permanent", "Transient", "Undetermined"]),
            bounceSubType: z.string().trim().min(1),
            bouncedRecipients: z.tuple([email]),
          }),
        })
        .parse(data);
      if (
        [
          "Suppressed",
          "EmailValidationSuppressed",
          "OnAccountSuppressionList",
          "OnTenantSuppressionList",
        ].includes(bounce.bounceSubType)
      ) {
        if (bounce.bounceType !== "Permanent")
          throw Error("Inconsistent suppression");
        return "suppressed";
      }
      if (
        bounce.bounceSubType === "AutoReply" &&
        bounce.bounceType !== "Transient"
      )
        throw Error("Inconsistent auto reply");
      return bounce.bounceType === "Permanent" ? "hard_bounce" : "soft_bounce";
    }
    case "Reject":
      z.object({
        reject: z.object({ reason: z.literal("Bad content") }),
      }).parse(data);
      return "rejected";
    case "Rendering Failure":
      z.object({
        failure: z.object({
          templateName: z.string().trim().min(1),
          errorMessage: z.string().trim().min(1),
        }),
      }).parse(data);
      return "rejected";
  }
}
export function queueUrl(r: SesRoute) {
  return `https://sqs.${r.region}.amazonaws.com/${r.account}/${r.queue}`;
}

export function normalize(r: SesRoute, input: Incoming): EvidenceResult {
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
    const eventKey = digest(JSON.stringify([attemptId, mail.messageId, kind]));
    const timestamp = z.object({ timestamp: time });
    const nested = z.record(z.string(), z.unknown()).parse(data);
    const key =
      eventType === "DeliveryDelay" ? "deliveryDelay" : eventType.toLowerCase();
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
          occurredAt:
            occurrence.data?.timestamp ??
            (eventType === "Send" ? mail.timestamp : null),
        },
      ],
    };
  } catch {
    return { outcome: "quarantine" };
  }
}
