import { isDeepStrictEqual } from "node:util";
import { sessionOptions, type Session } from "../canary.js";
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
import { inWindow } from "../canary.js";
import { allowedRecipient } from "../routing.js";
import { horizonSeconds } from "../../messaging/settings.js";
import { permitsUnsubscribe } from "../unsubscribe.js";
import { rawAlert } from "./copies.js";
import { normalize } from "./events.js";

// SES errors can contain mailboxes, content or account identifiers. Only emit
// bounded diagnostics for an operator's named test. Never infer a safe retry.
const knownErrors = new Set([
  "AccessDenied",
  "AccessDeniedException",
  "AccountSuspendedException",
  "BadRequestException",
  "LimitExceededException",
  "MailFromDomainNotVerifiedException",
  "MessageRejected",
  "NotFoundException",
  "SendingPausedException",
  "TooManyRequestsException",
  "ExpiredTokenException",
  "InvalidSignatureException",
  "UnrecognizedClientException",
]);
function diagnostic(error: unknown) {
  if (!(error instanceof SESv2ServiceException)) return "client_or_transport";
  const status = error.$metadata.httpStatusCode;
  const name = error.name;
  return [
    typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
      ? status
      : "no_status",
    knownErrors.has(name) ? name : "other_service_error",
  ].join(" ");
}

// Provider text is untrusted and may contain addresses, ARNs and message content.
// A hint can help inspect a test grant. It never determines settlement.
function denialHint(error: unknown, route: SesRoute, mail: RenderedMail) {
  const base = diagnostic(error);
  if (
    !(error instanceof SESv2ServiceException) ||
    typeof error.message !== "string"
  )
    return base;
  const message = error.message;
  // SES may open a quoted ARN with a backtick and close it with an apostrophe.
  const resource = /on resource:?\s+(\S+)/
    .exec(message)?.[1]
    ?.replace(/^[`'"]|[`'"]$/g, "");
  const prefix = "arn:aws:ses:" + route.region + ":" + route.account + ":";
  const identity = prefix + "identity/";
  const matches = (address: string) =>
    resource === identity + address ||
    resource === identity + address.split("@")[1];
  const sender = matches(mail.from.address);
  const recipient = matches(mail.to.address);
  const hints = [base];
  if (message.includes("ses:ApplyTrackingConfigurationOverrides"))
    hints.push("tracking-override");
  if (resource === prefix + "configuration-set/" + route.configurationSet)
    hints.push("configuration-set");
  else if (sender && recipient) hints.push("shared-identity");
  else if (sender) hints.push("sender-identity");
  else if (recipient) hints.push("recipient-identity");
  if (message.includes("because no session policy allows"))
    hints.push("session-policy");
  else if (message.includes("because no identity-based policy allows"))
    hints.push("identity-policy");
  else if (message.includes("with an explicit deny in"))
    hints.push("explicit-deny");
  return hints.join(" ");
}
type Send = (
  cmd: SendEmailCommand,
  signal: AbortSignal,
) => Promise<{ MessageId?: string | undefined }>;
type ManagedSend = Send & { close?: () => void };
function transport(r: SesRoute, session?: Session): ManagedSend {
  const client = new SESv2Client({
    region: r.region,
    ...sessionOptions(r, session),
    maxAttempts: 1,
    ignoreConfiguredEndpointUrls: true,
  });
  const send: Send = (cmd, signal) => client.send(cmd, { abortSignal: signal });
  return Object.assign(send, { close: () => client.destroy() });
}
function retryDelay(error: SESv2ServiceException, now: number) {
  const value = Object.entries(error.$response?.headers ?? {}).find(
    ([key]) => key.toLowerCase() === "retry-after",
  )?.[1];
  const raw = typeof value === "string" ? value.trim() : undefined;
  if (typeof raw !== "string" || raw.length > 64) return undefined;
  if (/^\d+$/.test(raw)) return Math.min(Number(raw), horizonSeconds);
  const date = new Date(raw);
  if (!Number.isFinite(+date) || date.toUTCString() !== raw) return undefined;
  return Math.min(horizonSeconds, Math.max(0, Math.ceil((+date - now) / 1000)));
}
// A later rejection cannot disprove an earlier handoff. Only a recognized
// client response with one attempt and a request id settles a refusal.
function refusal(
  error: unknown,
  now: number,
): Extract<DispatchResult, { outcome: "not_accepted" }> | undefined {
  if (
    !(error instanceof SESv2ServiceException) ||
    error.$fault !== "client" ||
    error.$metadata.attempts !== 1 ||
    !error.$metadata.requestId
  )
    return;
  const {
    name,
    $metadata: { httpStatusCode: status },
  } = error;
  if (status === 429 && name === "TooManyRequestsException") {
    const retryAfterSeconds = retryDelay(error, now);
    return {
      outcome: "not_accepted",
      reason: "throttled",
      ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
    };
  }
  if (
    (status === 400 &&
      [
        "MessageRejected",
        "BadRequestException",
        "MailFromDomainNotVerifiedException",
        "AccountSuspendedException",
        "SendingPausedException",
        "LimitExceededException",
      ].includes(name)) ||
    (status === 404 && name === "NotFoundException")
  )
    return { outcome: "not_accepted", reason: "policy" };
  if (
    status === 403 &&
    [
      "AccessDeniedException",
      "ExpiredTokenException",
      "InvalidSignatureException",
      "UnrecognizedClientException",
    ].includes(name)
  )
    return { outcome: "not_accepted", reason: "permission" };
}
function permittedV2(route: SesRoute, mail: RenderedMail, now: number) {
  const v = mail.version2!;
  return (
    route.type === "ses-production" &&
    (route.commercial === true) === (mail.purpose === "marketing") &&
    (!route.commercial || !!v.unsubscribe) &&
    // Local asset support does not grant provider qualification. Never
    // silently discard a file or expose another recipient by guessing To.
    (v.unsubscribe === undefined ||
      (!mail.visible && permitsUnsubscribe(route, v.unsubscribe))) &&
    v.files.length === 0 &&
    (mail.visible !== undefined || v.extraTo.length === 0) &&
    (v.parts === "text" || v.parts === "html" || v.parts === "both") &&
    (v.parts === "html" || mail.text.length > 0) &&
    (v.parts === "text" || mail.html.length > 0) &&
    Date.parse(mail.expiresAt) > now &&
    (mail.from.address === route.from[v.transport] ||
      !!route.aliases?.[v.transport]?.includes(mail.from.address)) &&
    (!mail.replyTo || mail.replyTo.address === route.support) &&
    [
      ...v.extraTo,
      ...(mail.visible ? [mail.visible.to, ...mail.visible.cc] : []),
    ].every((x) => allowedRecipient(route, x.address))
  );
}
function permitted(route: SesRoute, mail: RenderedMail, now: number) {
  if (!allowedRecipient(route, mail.to.address)) return false;
  if (mail.version2) return permittedV2(route, mail, now);
  if (
    mail.purpose === "marketing" ||
    (route.type === "ses-production" && route.commercial)
  )
    return false;
  if (route.type === "ses-canary")
    return (
      !mail.visible &&
      !mail.replyTo &&
      mail.purpose === "alert" &&
      mail.from.address === route.from &&
      inWindow(route, now) &&
      Date.parse(mail.expiresAt) > now &&
      Date.parse(mail.expiresAt) <= Date.parse(route.closes)
    );
  if (route.type === "ses-production") {
    const unexpired = Date.parse(mail.expiresAt) > now;
    const sender = {
      authentication: "accounts",
      transactional: "billing",
      alert: "alerts",
    } as const;
    if (
      (mail.from.address !== route.from[sender[mail.purpose]] &&
        !route.aliases?.[sender[mail.purpose]]?.includes(mail.from.address)) ||
      !unexpired ||
      (mail.replyTo &&
        (mail.purpose !== "transactional" ||
          mail.replyTo.address !== route.support))
    )
      return false;
  }
  if (!mail.visible) return true;
  return (
    (route.type === "ses-simulator" || route.type === "ses-production") &&
    mail.purpose === "alert" &&
    !mail.replyTo &&
    /^[!-~]+@[a-z0-9.-]+$/i.test(mail.from.address) &&
    [mail.visible.to, ...mail.visible.cc].every((box) =>
      allowedRecipient(route, box.address),
    )
  );
}

function emailCommand(mail: RenderedMail, route: SesRoute) {
  const content = (Data: string) => ({ Data, Charset: "UTF-8" });
  return new SendEmailCommand({
    FromEmailAddress: mail.from.address,
    Destination: { ToAddresses: [mail.to.address] },
    ConfigurationOverrides: {
      Tracking: {
        OpenTrackingEnabled: "DISABLED",
        ClickTrackingEnabled: "DISABLED",
      },
    },
    ...(mail.replyTo && !mail.visible && !mail.version2
      ? { ReplyToAddresses: [mail.replyTo.address] }
      : {}),
    Content:
      mail.visible || mail.version2
        ? {
            Raw: {
              Data: rawAlert(mail, mail.visible ?? { to: mail.to, cc: [] }),
            },
          }
        : {
            Simple: {
              Subject: content(mail.subject),
              Body: { Html: content(mail.html), Text: content(mail.text) },
            },
          },
    ConfigurationSetName: route.configurationSet,
    EmailTags: [{ Name: "hm_attempt", Value: mail.attemptId }],
  });
}

function transportFeatures(route: SesRoute): ProviderPort["features"] {
  if (route.type === "ses-production" && route.commercial)
    return {
      ...features,
      purposes: ["marketing"],
      supportsOneClickUnsubscribe: true,
    };
  return route.type === "ses-production" && route.oneClickOrigins?.length
    ? { ...features, supportsOneClickUnsubscribe: true }
    : features;
}
export class SesTransport implements ProviderPort {
  readonly features: ProviderPort["features"];
  static deployed(r: SesRoute, session?: Session) {
    if (r.type !== "ses-production" || typeof session !== "function")
      return new SesTransport(r, transport(r, session));
    // Keep SDK connection pooling, but bind each send to one verified session.
    // The signing provider never reopens rotating files after the final fence.
    let active:
      | { credentials: Awaited<ReturnType<typeof session>>; port: SesTransport }
      | undefined;
    return {
      features: transportFeatures(r),
      close() {
        active?.port.close();
        active = undefined;
      },
      async prepare() {
        const credentials = await session();
        if (!active || !isDeepStrictEqual(active.credentials, credentials)) {
          const previous = active;
          active = {
            credentials,
            port: new SesTransport(
              r,
              transport(r, () => Promise.resolve(credentials)),
            ),
          };
          previous?.port.close();
        }
        return active.port;
      },
    };
  }
  constructor(
    private readonly route: SesRoute,
    private readonly send: ManagedSend = transport(route),
  ) {
    this.features = transportFeatures(route);
  }
  close() {
    this.send.close?.();
  }
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
  async sendOnce(
    mail: RenderedMail,
    signal: AbortSignal,
    now = Date.now(),
  ): Promise<DispatchResult> {
    if (!permitted(this.route, mail, now))
      return { outcome: "not_accepted", reason: "policy" };
    const cmd = emailCommand(mail, this.route);
    let detail = "missing_receipt";
    try {
      const receiptId = (await this.send(cmd, signal)).MessageId;
      if (receiptId) return { outcome: "accepted", receiptId };
    } catch (error) {
      const rejected = refusal(error, now);
      if (
        (this.route.type === "ses-test" || this.route.type === "ses-sandbox") &&
        rejected?.reason === "permission"
      )
        console.error(
          "SES mailbox handoff denied",
          denialHint(error, this.route, mail),
        );
      if (rejected) return rejected;
      if (this.route.type === "ses-test" || this.route.type === "ses-sandbox")
        detail = diagnostic(error);
    }
    if (this.route.type === "ses-test" || this.route.type === "ses-sandbox")
      console.error(
        "SES mailbox handoff unknown",
        signal.aborted ? "aborted" : detail,
      );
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
