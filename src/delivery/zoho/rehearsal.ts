import { randomBytes, createHmac } from "node:crypto";
import type { RenderedMail } from "../../../contracts/provider.js";
import type { App } from "../../access/registry.js";
import { opaque } from "../../access/vault.js";
import { ZohoTransport } from "./send.js";
import { candidate, type Pin } from "../portability.js";

import { encodedBytes, estimate } from "../../storage/accounting.js";
import { verifyBatch } from "./events.js";

// Only reached from the combined development sink. Simulate the provider
// over the serialized wire body, then run the same signed intake and ledger.
export function rehearsalPort(app: App, pin: Pin) {
  const { route } = candidate(app, pin.senderProfile, pin.routeRevision);
  const receipt = opaque("zoho");
  const key = randomBytes(32);
  let wireBytes = 0;
  let message:
    | {
        from: RenderedMail["from"];
        to: { email_address: RenderedMail["to"] }[];
        client_reference: string;
      }
    | undefined;
  const port = new ZohoTransport(route, async (body) => {
    wireBytes = Buffer.byteLength(body);
    message = JSON.parse(body);
    return Response.json(
      {
        message: "OK",
        request_id: receipt,
        data: [
          {
            code: "EM_104",
            message: "OK",
            additional_info: [{ to: message!.to[0] }],
          },
        ],
      },
      { status: 201 },
    );
  });
  function feedback(now: number) {
    if (!message) throw new Error("Missing synthetic handoff");
    const raw = Buffer.from(
      JSON.stringify({
        mailagent_key: route.agent,
        webhook_request_id: opaque("hook"),
        event_name: "delivered",
        event_message: [
          {
            request_id: receipt,
            email_info: {
              is_smtp_trigger: false,
              from: message.from,
              to: message.to,
              client_reference: message.client_reference,
            },
            event_data: { object: "delivered", details: { time: now } },
          },
        ],
      }),
    );
    const signature = encodeURIComponent(
      createHmac("sha256", key).update(raw).digest("base64"),
    );
    const batch = verifyBatch(
      {
        transport: "https",
        headers: {
          "producer-signature":
            "ts=" + now + ";s=" + signature + ";s-algorithm=HmacSHA256",
        },
        raw,
      },
      route,
      { current: key },
      now,
    );
    if (!batch) throw new Error("Synthetic feedback failed");
    return batch;
  }
  return { port, feedback, wireBytes: () => wireBytes };
}

// Fixed, in-memory sample only. No browser-supplied recipient, credentials,
// database writes or live provider call is involved in this check.
export async function probeRoute(app: App, profile: string, revision: number) {
  const senders = app.messaging?.senders.filter((s) => s.profile === profile);
  if (!senders?.length) return null;
  const worst = { sink: 0, zoho: 0 };
  for (const sender of senders) {
    const cost = await probeSender(app, sender, revision);
    if (!cost) return null;
    worst.sink = Math.max(worst.sink, cost.sink);
    worst.zoho = Math.max(worst.zoho, cost.zoho);
  }
  return worst;
}
async function probeSender(
  app: App,
  sender: NonNullable<App["messaging"]>["senders"][number],
  revision: number,
) {
  const profile = sender.profile;
  const { route, gaps } = candidate(app, profile, revision);
  if (gaps.length) return null;
  const probe = rehearsalPort(app, {
    provider: "zoho-test",
    routeRevision: revision,
    senderProfile: profile,
  });
  const mail: RenderedMail = {
    attemptId: opaque("att"),
    from: {
      address: sender.address,
      ...(sender.name && { displayName: sender.name }),
    },
    to: { address: "probe@example.org" },
    purpose: "transactional",
    tracking: "disabled",
    subject: "HodeConnect",
    text: "Synthetic",
    html: "<p>Synthetic</p>",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    version2: {
      parts: "both",
      transport: sender.transport,
      extraTo: [],
      files: [],
    },
  };
  const mime = encodedBytes(mail);
  if (mime > probe.port.features.maxEncodedBytes) return null;
  const result = await probe.port.sendOnce(mail, AbortSignal.timeout(1000));
  if (result.outcome !== "accepted") return null;
  const event = probe.feedback(Date.now()).items[0];
  if (
    event?.receiptId !== result.receiptId ||
    event.attemptId !== mail.attemptId ||
    event.kind !== "delivered" ||
    event.destination !== mail.to.address
  )
    return null;
  return {
    sink: estimate(route.tariff, mime),
    zoho: estimate(route.tariff, Math.max(mime, probe.wireBytes())),
  };
}
