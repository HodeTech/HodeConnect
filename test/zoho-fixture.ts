import type { RenderedMail } from "../contracts/provider.js";
import { opaque } from "../src/access/vault.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import type { ZohoRoute } from "../src/delivery/zoho/send.js";
import { createHmac } from "node:crypto";

export const now = Date.now();
export const route: ZohoRoute = {
  agent: "synthetic-agent",
  region: "com",
  revision: 1,
  senders: ["service@example.org"],
  reply: "support@example.org",
  tracking: "disabled",
  savedContent: false,
  retentionDays: 0,
  feedback: "signed",
  second: 10,
  day: 100,
  tariff: syntheticCapacity.tariff,
  expiresAt: new Date(now + 600000).toISOString(),
};
export const mail: RenderedMail = {
  attemptId: opaque("att"),
  from: { address: route.senders[0]!, displayName: "Örnek" },
  to: { address: "reader@example.org" },
  replyTo: { address: route.reply! },
  purpose: "transactional",
  tracking: "disabled",
  subject: "Örnek 🔔",
  text: "試験\n{{name}}",
  html: "<p>試験</p>",
  expiresAt: route.expiresAt,
  version2: { parts: "both", transport: "billing", extraTo: [], files: [] },
};
export function envelope(
  m = mail,
  kind = "delivered",
  receipt = "example.1",
  agent = route.agent,
) {
  return {
    mailagent_key: agent,
    webhook_request_id: opaque("web"),
    event_name: kind,
    event_message: [
      {
        request_id: receipt,
        email_info: {
          is_smtp_trigger: false,
          client_reference: m.attemptId,
          from: m.from,
          to: [{ email_address: m.to }],
        },
        event_data: { object: kind, details: { time: now } },
      },
    ],
  };
}
export function signed(body: unknown, key: Buffer, ts = now) {
  const raw = Buffer.from(
    typeof body === "string" ? body : JSON.stringify(body),
  );
  const mac = encodeURIComponent(
    createHmac("sha256", key).update(raw).digest("base64"),
  );
  return {
    transport: "https" as const,
    headers: {
      "producer-signature":
        "ts=" + ts + ";s=" + mac + ";s-algorithm=HmacSHA256",
    },
    raw,
  };
}
