import {
  createHash,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
import { isIPv4 } from "node:net";
import { z } from "zod";
import { canonicalize } from "json-canonicalize";
import { decode } from "../shared/json.js";

const pin = z.string().regex(/^[a-f0-9]{64}$/);
const pins = z
  .array(pin)
  .min(1)
  .max(2)
  .refine((xs) => new Set(xs).size === xs.length);
const scope = z
  .string()
  .regex(/^(?:[a-z][a-z0-9-]{0,47}\/){3}(?:development|staging|production)$/);
const endpoint = z.strictObject({
  name: z
    .string()
    .max(253)
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+internal$/),
  address: z
    .string()
    .refine(
      (x) =>
        isIPv4(x) &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.0\.0\.1$)/.test(x),
    ),
  port: z.int().min(1).max(65535),
  serverKeys: pins,
});
const identity = {
  scope,
  subscription: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  generation: z.uuid(),
};
export const manifest = z
  .strictObject({
    ...identity,
    api: endpoint.extend({
      name: z
        .string()
        .max(253)
        .regex(/^(?:[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
    }),
    target: endpoint,
    signers: pins,
    validUntil: z.iso.datetime({ precision: 0 }),
  })
  .refine(
    (x) =>
      (x.scope.endsWith("/development") ||
        ![x.api.address, x.target.address].includes("127.0.0.1")) &&
      (x.api.address !== x.target.address || x.api.port !== x.target.port),
  );
export type Plan = z.output<typeof manifest>;
export type Endpoint = Plan["target"];
export const bindingDigest = (plan: Plan) =>
  createHash("sha256").update(canonicalize(plan)).digest("hex");
export function keyId(key: KeyObject) {
  const pub = key.type === "public" ? key : createPublicKey(key);
  return createHash("sha256")
    .update(pub.export({ type: "spki", format: "der" }))
    .digest("hex");
}
const event = z.object({
  eventId: z.string().regex(/^evt_[A-Za-z0-9_-]{16,64}$/),
  recordedAt: z.iso.datetime({ precision: 0 }),
  kind: z.enum([
    "admission",
    "dispatch",
    "feedback",
    "cancellation",
    "expiry",
    "policy",
    "reconciliation",
  ]),
  message: z.object({
    id: z.string().regex(/^msg_[A-Za-z0-9_-]{16,64}$/),
    revision: z.int().positive(),
    state: z.enum([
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
    ]),
  }),
});
export const cursor = z.string().regex(/^[A-Za-z0-9_-]{16,512}$/);
// Projection deliberately drops reference, address, content and any future fields.
export const page = z.strictObject({
  items: z.array(event).max(1),
  nextCursor: cursor,
});
export const notice = z.strictObject({
  ...identity,
  version: z.literal(1),
  keyId: pin,
  issuedAt: z.int().positive(),
  event: event.strict().extend({ message: event.shape.message.strict() }),
});
export const path = "/hodeconnect/events";
export const signatureContext =
  "HodeConnect notifications/1\nPOST " + path + "\n";
export const maxNoticeBytes = 4096,
  skewSeconds = 300;
const context = Buffer.from(signatureContext);
export function signed(
  plan: Plan,
  item: z.output<typeof event>,
  privateKey: KeyObject,
  now: number,
) {
  const id = keyId(privateKey);
  if (
    privateKey.type !== "private" ||
    privateKey.asymmetricKeyType !== "ed25519" ||
    !Number.isFinite(now) ||
    !plan.signers.includes(id) ||
    Date.parse(plan.validUntil) <= now
  )
    throw new Error("Signing authorization expired");
  const { scope, subscription, generation } = plan;
  const body = Buffer.from(
    JSON.stringify(
      notice.parse({
        version: 1,
        scope,
        subscription,
        generation,
        keyId: id,
        issuedAt: Math.floor(now / 1000),
        event: event.parse(item),
      }),
    ),
  );
  return {
    body,
    signature: sign(null, Buffer.concat([context, body]), privateKey).toString(
      "base64url",
    ),
  };
}

// Receiver helper. Persist the generation-scoped event ID and wakeup in one
// transaction before acknowledging. Do not authorize business effects here.
export function verifyNotice(
  body: Buffer,
  signature: string,
  expected: Pick<
    Plan,
    "scope" | "generation" | "subscription" | "signers" | "validUntil"
  >,
  keys: readonly KeyObject[],
  now = Date.now(),
) {
  try {
    if (
      body.length > maxNoticeBytes ||
      keys.length > 2 ||
      !Number.isFinite(Date.parse(expected.validUntil)) ||
      now >= Date.parse(expected.validUntil) ||
      !/^[A-Za-z0-9_-]{86}$/.test(signature) ||
      !Number.isFinite(now)
    )
      return;
    const signatureBytes = Buffer.from(signature, "base64url");
    if (signatureBytes.toString("base64url") !== signature) return;
    const data = notice.parse(decode(body));
    if (
      data.scope !== expected.scope ||
      data.subscription !== expected.subscription ||
      data.generation !== expected.generation ||
      Math.abs(Math.floor(now / 1000) - data.issuedAt) > skewSeconds ||
      !expected.signers.includes(data.keyId)
    )
      return;
    const key = keys.find(
      (k) =>
        k.type === "public" &&
        k.asymmetricKeyType === "ed25519" &&
        keyId(k) === data.keyId,
    );
    if (
      key &&
      verify(null, Buffer.concat([context, body]), key, signatureBytes)
    )
      return data;
  } catch {
    return;
  }
}
