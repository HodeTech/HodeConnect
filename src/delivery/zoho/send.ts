import https from "node:https";
import { Readable } from "node:stream";
import { z } from "zod";
import type {
  ProviderFeatures,
  ProviderPort,
  Incoming,
  Mailbox,
  RenderedMail,
  DispatchResult,
} from "../../../contracts/provider.js";
import { features } from "../features.js";
import { decode } from "../../shared/json.js";
import { capacitySchema } from "../../access/capacity.js";
import { header } from "../../messaging/settings.js";
import {
  address as mailboxAddress,
  attempt,
  identifier,
  normalized,
  signingKeys,
  verifyBatch,
  type Rotation,
} from "./events.js";

// An approved candidate is supplied by the server. Secret material is
// process-local and never part of the revision, request or queue.
const senderAddress = z.email().and(mailboxAddress);
export const zohoRoute = z.strictObject({
  agent: identifier,
  revision: z.int().positive(),
  region: z.enum(["com", "eu"]),
  senders: z.array(senderAddress).min(1),
  reply: senderAddress.optional(),
  tracking: z.literal("disabled"),
  savedContent: z.literal(false),
  retentionDays: z.int().nonnegative(),
  feedback: z.literal("signed"),
  second: capacitySchema.shape.provider.shape.second,
  day: capacitySchema.shape.provider.shape.day,
  tariff: capacitySchema.shape.tariff,
  expiresAt: z.iso.datetime(),
});
export type ZohoRoute = z.infer<typeof zohoRoute>;
export const zohoFeatures: ProviderFeatures = {
  ...features,
  purposes: ["transactional"],
  events: ["delivered", "hard_bounce", "soft_bounce", "complaint"],
};
const mailbox = (b: Mailbox) => ({
  address: b.address,
  ...(b.displayName !== undefined && { name: b.displayName }),
});
function valid(b: Mailbox) {
  return (
    b.address.length <= 254 &&
    mailboxAddress.safeParse(b.address).success &&
    (b.displayName === undefined || header.safeParse(b.displayName).success)
  );
}
export function composeZoho(mail: RenderedMail, route: ZohoRoute, now: number) {
  const v = mail.version2;
  if (
    !v ||
    mail.tracking !== "disabled" ||
    mail.purpose !== "transactional" ||
    !(Date.parse(mail.expiresAt) > now && Date.parse(route.expiresAt) > now) ||
    !attempt.safeParse(mail.attemptId).success ||
    !header.safeParse(mail.subject).success ||
    !valid(mail.from) ||
    !route.senders.includes(mail.from.address) ||
    !valid(mail.to) ||
    (mail.replyTo &&
      (!valid(mail.replyTo) || mail.replyTo.address !== route.reply)) ||
    (mail.visible &&
      (mail.visible.cc.length ||
        mail.visible.to.address !== mail.to.address ||
        mail.visible.to.displayName !== mail.to.displayName)) ||
    v.extraTo.length ||
    v.files.length ||
    v.unsubscribe !== undefined ||
    !["text", "html", "both"].includes(v.parts) ||
    (v.parts !== "html") !== !!mail.text ||
    (v.parts !== "text") !== !!mail.html
  )
    return;
  const body = JSON.stringify({
    from: mailbox(mail.from),
    to: [{ email_address: mailbox(mail.to) }],
    ...(mail.replyTo && { reply_to: [mailbox(mail.replyTo)] }),
    client_reference: mail.attemptId,
    subject: mail.subject,
    ...(mail.text && { textbody: mail.text }),
    ...(mail.html && { htmlbody: mail.html }),
    track_opens: false,
    track_clicks: false,
  });
  if (Buffer.byteLength(body) <= zohoFeatures.maxEncodedBytes) return body;
}

const success = z.strictObject({
  request_id: identifier,
  message: z.literal("OK"),
  data: z.tuple([
    z.strictObject({
      code: z.literal("EM_104"),
      message: z.literal("OK"),
      additional_info: z.tuple([
        z.strictObject({
          to: z.strictObject({
            email_address: z.strictObject({
              address: mailboxAddress.optional(),
              name: z.string().optional(),
            }),
          }),
        }),
      ]),
    }),
  ]),
});
const invalid = z.strictObject({
  message: z.literal("error"),
  data: z.strictObject({
    error_code: z.literal("TM_3004"),
    message: z.literal("Invalid request"),
  }),
});
const ambiguous = { outcome: "unknown", reason: "ambiguous_response" } as const;
async function result(
  res: Response,
  to: string,
  signal: AbortSignal,
): Promise<DispatchResult> {
  if (!res.body) return ambiguous;
  const reader = res.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  if (signal.aborted) {
    cancel();
    return ambiguous;
  }
  signal.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 16384) return ambiguous;
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
  const value = decode(Buffer.concat(chunks));
  if (res.status === 400 && invalid.safeParse(value).success)
    return { outcome: "not_accepted", reason: "invalid_content" };
  const ok = success.safeParse(value);
  if (res.status !== 201 || !ok.success) return ambiguous;
  const address = ok.data.data[0].additional_info[0].to.email_address.address;
  return address !== undefined && address.toLowerCase() !== to.toLowerCase()
    ? ambiguous
    : { outcome: "accepted", receiptId: ok.data.request_id };
}

export const endpoints = {
  com: "https://cpaas.zoho.com/v1.1/email",
  eu: "https://cpaas.zoho.eu/v1.1/email",
} as const satisfies Record<ZohoRoute["region"], string>;
type Post = (
  body: string,
  signal: AbortSignal,
  region: ZohoRoute["region"],
) => Promise<Response>;
export class ZohoTransport implements ProviderPort {
  readonly features = zohoFeatures;
  readonly #route: ZohoRoute;
  readonly #post: Post;
  readonly #keys: Rotation | undefined;
  constructor(route: ZohoRoute, post: Post, keys?: Rotation) {
    this.#route = zohoRoute.parse(route);
    this.#post = post;
    this.#keys = keys && signingKeys(keys);
  }
  // No ambient key or implicit live client, and no caller-selected URLs.
  static sender(route: ZohoRoute, apiKey: string) {
    if (!/^[!-~]{1,1024}$/.test(apiKey))
      throw new Error("Invalid Agent credential");
    return new ZohoTransport(
      route,
      (body, signal, region) =>
        new Promise((resolve, reject) => {
          // Exactly one request. No redirect, SDK retry or multiplexed retry.
          const req = https.request(
            endpoints[region],
            {
              method: "POST",
              agent: false,
              rejectUnauthorized: true,
              minVersion: "TLSv1.2",
              servername: new URL(endpoints[region]).hostname,
              signal,
              headers: {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(body),
                authorization: "Zoho-enczapikey " + apiKey,
              },
            },
            (res) => {
              if (res.statusCode !== 201 && res.statusCode !== 400) {
                res.destroy();
                resolve(new Response(null, { status: 502 }));
                return;
              }
              resolve(
                new Response(
                  Readable.toWeb(res) as ReadableStream<Uint8Array>,
                  { status: res.statusCode },
                ),
              );
            },
          );
          req.on("error", reject);
          req.end(body);
        }),
    );
  }
  async sendOnce(
    mail: RenderedMail,
    signal: AbortSignal,
    now = Date.now(),
  ): Promise<DispatchResult> {
    const started = performance.now();
    const body = composeZoho(mail, this.#route, now);
    const remaining =
      Math.min(
        10000,
        Date.parse(this.#route.expiresAt) - now,
        Date.parse(mail.expiresAt) - now,
      ) - Math.ceil(performance.now() - started);
    if (!body || signal.aborted || remaining <= 0)
      return { outcome: "not_accepted", reason: "policy" };
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(remaining)]);
    const onAbort = Promise.withResolvers<DispatchResult>();
    const stop = () =>
      onAbort.resolve({ outcome: "unknown", reason: "timeout" });
    deadline.addEventListener("abort", stop, { once: true });
    try {
      const post = this.#post(body, deadline, this.#route.region).then((res) =>
        result(res, mail.to.address, deadline),
      );
      return await Promise.race([post, onAbort.promise]);
    } catch {
      return deadline.aborted
        ? { outcome: "unknown", reason: "timeout" }
        : ambiguous;
    } finally {
      deadline.removeEventListener("abort", stop);
    }
  }
  // Production senders have no verification keys. Only the separate intake accepts evidence.
  async verifyAndNormalize(input: Incoming) {
    return normalized(
      this.#keys ? verifyBatch(input, this.#route, this.#keys) : undefined,
    );
  }
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
}
