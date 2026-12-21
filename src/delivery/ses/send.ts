import {
  SESv2Client,
  SendEmailCommand,
  SESv2ServiceException,
} from "@aws-sdk/client-sesv2";
import type {
  DispatchResult,
  EvidenceResult,
  Incoming,
  ProviderPort,
  RenderedMail,
} from "../../../contracts/provider.js";
import type { SesRoute } from "../../access/registry.js";
import { features } from "../features.js";
import { simulatorAddress } from "../routing.js";
import { normalize } from "./events.js";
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
    return normalize(this.route, input);
  }
}
