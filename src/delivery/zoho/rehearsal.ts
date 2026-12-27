import { randomBytes, createHmac } from "node:crypto";
import type { RenderedMail } from "../../../contracts/provider.js";
import type { App } from "../../access/registry.js";
import { opaque } from "../../access/vault.js";
import { ZohoTransport } from "./send.js";
import { candidate, type Pin } from "../portability.js";
import type { Store } from "../../storage/store.js";
import { verifyBatch } from "./events.js";

// Only reached from the combined development sink. Simulate the provider
// over the serialized wire body, then run the same signed intake and ledger.
export function rehearsalPort(app: App, pin: Pin) {
  const { route } = candidate(app, pin.senderProfile, pin.routeRevision);
  const receipt = opaque("zoho");
  const key = randomBytes(32);
  let message:
    | {
        from: RenderedMail["from"];
        to: { email_address: RenderedMail["to"] }[];
        client_reference: string;
      }
    | undefined;
  const port = new ZohoTransport(route, async (body) => {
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
  async function deliver(store: Store) {
    if (!message) throw new Error("Missing synthetic handoff");
    const now = store.clock();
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
    await store.zohoFeedback(app, batch);
  }
  return { port, deliver };
}
