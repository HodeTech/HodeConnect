import { X509Certificate } from "node:crypto";
import { join } from "node:path";
import { once } from "node:events";
import { digest, type App } from "../../access/registry.js";
import { protectedFile } from "../../access/tls.js";
import type { Store } from "../../storage/store.js";
import { liveRoute } from "../directory.js";
import { ZohoTransport } from "./send.js";
import { webhookServer } from "./webhook.js";

// Each role sees only its own mount. No endpoint or key passes through staff.
function material(dir: string, name: string, expected: string) {
  const text = protectedFile(join(dir, name), 4096)
    .toString("utf8")
    .replace(/\r?\n$/, "");
  if (!text || digest(text) !== expected)
    throw new Error("Unapproved provider material");
  return text;
}
export function zohoWorker(app: App, dir: string) {
  const key = material(dir, "zoho-send", app.zoho!.sendDigest);
  ZohoTransport.sender(liveRoute(app, 1), key);
  return (revision: number) =>
    ZohoTransport.sender(liveRoute(app, revision), key);
}
export async function listenForZoho(app: App, dir: string, store: Store) {
  const link = app.zoho!;
  const key = material(dir, "zoho-signature", link.signatureDigest);
  const prior = link.previousSignature;
  const rotatedAt = prior ? Date.parse(prior.rotatedAt) : 0;
  const previous =
    prior && Date.now() < rotatedAt + 300000
      ? {
          previous: {
            rotatedAt,
            key: Buffer.from(
              material(dir, "zoho-signature-previous", prior.digest),
            ),
          },
        }
      : {};
  const cert = protectedFile(join(dir, "zoho-cert.pem"), 65536, true);
  const leaf = new X509Certificate(cert);
  const current = () =>
    +leaf.validFromDate <= Date.now() && Date.now() < +leaf.validToDate;
  if (!current()) throw new Error("Invalid webhook certificate lifetime");
  const server = webhookServer(
    {
      cert,
      key: protectedFile(join(dir, "zoho-key.pem")),
    },
    link,
    { current: Buffer.from(key), ...previous },
    async (batch) => {
      await store.zohoFeedback(app, batch);
    },
  );
  server.listen(link.webhookPort, "127.0.0.1");
  await once(server, "listening");
  server.on("error", () => {
    console.error("Provider intake listener unavailable");
    if (server.listening) server.close();
  });
  return Object.assign(server, {
    healthy: () => server.listening && current(),
  });
}
