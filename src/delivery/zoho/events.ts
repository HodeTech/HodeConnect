import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { isEmailValid } from "@hapi/address";
import { z } from "zod";
import type {
  EvidenceResult,
  Feedback,
  Incoming,
} from "../../../contracts/provider.js";
import { decode } from "../../shared/json.js";

export const webhookLimit = 256 * 1024;
const windowMs = 300_000;
export const attempt = z.string().regex(/^att_[A-Za-z0-9_-]{24}$/);
export const identifier = z.string().regex(/^[A-Za-z0-9._:-]{1,256}$/);
export const address = z
  .string()
  .max(254)
  .refine((x) => isEmailValid(x, { allowUnicode: false }));
const box = z.object({ address });
const single = z.tuple([z.object({ email_address: box })]);
const item = z.object({
  request_id: identifier,
  email_info: z.object({
    client_reference: attempt,
    is_smtp_trigger: z.literal(false),
    from: box,
    to: single,
    cc: z.tuple([]).optional(),
    bcc: z.tuple([]).optional(),
  }),
  event_data: z.object({
    object: z.string(),
    details: z.object({
      time: z
        .union([z.int().positive(), z.iso.datetime({ offset: true })])
        .optional(),
      to: z.union([address, z.tuple([address])]).optional(),
    }),
  }),
});
const envelope = z.object({
  mailagent_key: identifier,
  webhook_request_id: identifier,
  event_name: z.string(),
  event_message: z.unknown(),
});
export type AgentFact = Feedback & { source: string };
export type EvidenceBatch = {
  requestHash: string;
  payloadHash: string;
  items: readonly (AgentFact | null)[];
};
export type Agent = Readonly<{ agent: string; senders: readonly string[] }>;
export type Rotation = {
  current: Buffer;
  previous?: { key: Buffer; rotatedAt: number };
};

export function signingKeys(input: Rotation): Rotation {
  const { previous } = input;
  if (
    !Buffer.isBuffer(input.current) ||
    input.current.length < 32 ||
    (previous &&
      (!Buffer.isBuffer(previous.key) ||
        previous.key.length < 32 ||
        !Number.isSafeInteger(previous.rotatedAt) ||
        previous.key.equals(input.current)))
  )
    throw new Error("Invalid webhook rotation");
  return {
    current: Buffer.from(input.current),
    ...(previous && {
      previous: {
        key: Buffer.from(previous.key),
        rotatedAt: previous.rotatedAt,
      },
    }),
  };
}

const hash = (input: Uint8Array | string) =>
  createHash("sha256").update(input).digest("hex");
export const sourceFor = (agent: string, from: string) =>
  "zoho:" + hash(agent) + ":" + hash(JSON.stringify([agent, from]));
function signature(value: string, now: number) {
  if (value.length > 160 || !Number.isSafeInteger(now)) return;
  const fields = new Map<string, string>();
  for (const part of value.split(";")) {
    const at = part.indexOf("=");
    const key = part.slice(0, at).trim();
    if (at < 1 || fields.has(key)) return;
    fields.set(key, part.slice(at + 1));
  }
  const ts = fields.get("ts") ?? "";
  if (
    fields.size !== 3 ||
    fields.get("s-algorithm") !== "HmacSHA256" ||
    !/^\d{13}$/.test(ts) ||
    Math.abs(now - Number(ts)) > windowMs
  )
    return;
  const mac = decodeURIComponent(fields.get("s") ?? "");
  const bytes = Buffer.from(mac, "base64");
  if (bytes.length === 32 && bytes.toString("base64") === mac) return bytes;
}
function signed(input: Incoming, keys: Rotation, now: number) {
  if (
    input.transport !== "https" ||
    !input.raw.length ||
    input.raw.length > webhookLimit
  )
    return false;
  const bytes = signature(input.headers["producer-signature"] ?? "", now);
  if (!bytes) return false;
  const match = (key: Buffer) =>
    key.length >= 32 &&
    timingSafeEqual(
      bytes,
      createHmac("sha256", key).update(input.raw).digest(),
    );
  const old = keys.previous;
  return (
    match(keys.current) ||
    !!(
      old &&
      now >= old.rotatedAt &&
      now - old.rotatedAt < windowMs &&
      match(old.key)
    )
  );
}
const kinds = new Map<string, Feedback["kind"]>([
  ["hardbounce", "hard_bounce"],
  ["softbounce", "soft_bounce"],
  ["delivered", "delivered"],
  ["email_delivered", "delivered"],
  ["fbl_complaint", "complaint"],
  ["hard_bounce", "hard_bounce"],
  ["soft_bounce", "soft_bounce"],
]);
function kind(name: string) {
  return kinds.get(name);
}
function fact(
  raw: unknown,
  name: string,
  agent: Agent,
  now: number,
): AgentFact | null {
  const parsed = item.safeParse(raw);
  if (!parsed.success) return null;
  const {
    email_info: mail,
    event_data: data,
    request_id: receiptId,
  } = parsed.data;
  const event = kind(name);
  const sender = agent.senders.find(
    (s) => s.toLowerCase() === mail.from.address.toLowerCase(),
  );
  if (!event || event !== kind(data.object) || !sender) return null;
  const destination = mail.to[0].email_address.address;
  const { to, time } = data.details;
  if (
    to &&
    (typeof to === "string" ? to : to[0]).toLowerCase() !==
      destination.toLowerCase()
  )
    return null;
  const instant = typeof time === "string" ? Date.parse(time) : (time ?? null);
  if (
    instant !== null &&
    (!Number.isFinite(instant) || instant < 1e12 || instant > now + windowMs)
  )
    return null;
  const attemptId = mail.client_reference;
  return {
    source: sourceFor(agent.agent, sender),
    attemptId,
    receiptId,
    destination,
    kind: event,
    occurredAt: instant === null ? null : new Date(instant).toISOString(),
    // A redelivery can have a new webhook_request_id and different diagnostics.
    eventKey: hash(JSON.stringify([agent.agent, attemptId, receiptId, event])),
  };
}

// Zoho signs the original bytes, not the timestamp. Never use the header
// clock as event time or a replacement for durable replay protection.
export function verifyBatch(
  input: Incoming,
  agent: Agent,
  keys: Rotation,
  now = Date.now(),
): EvidenceBatch | undefined {
  try {
    if (!signed(input, keys, now)) return;
    const payloadHash = hash(input.raw);
    const parsed = envelope.safeParse(decode(input.raw));
    if (!parsed.success || parsed.data.mailagent_key !== agent.agent) return;
    const {
      event_message: messages,
      event_name: name,
      webhook_request_id: id,
    } = parsed.data;
    const values = Array.isArray(messages) ? messages : [messages];
    if (!values.length || values.length > 64) return;
    return {
      requestHash: hash(JSON.stringify([agent.agent, id])),
      payloadHash,
      items: values.map((m) => fact(m, name, agent, now)),
    };
  } catch {
    return;
  }
}
export function normalized(batch: EvidenceBatch | undefined): EvidenceResult {
  if (!batch) return { outcome: "invalid" };
  const events = batch.items.filter((e): e is AgentFact => !!e);
  return events.length === batch.items.length
    ? { outcome: "verified", events }
    : { outcome: "quarantine" };
}
