import { createServer } from "node:https";
import type { IncomingMessage } from "node:http";
import {
  verifyBatch,
  signingKeys,
  identifier,
  webhookLimit,
  type Agent,
  type Rotation,
  type EvidenceBatch,
} from "./events.js";

async function receive(
  req: IncomingMessage,
  agent: Agent,
  keys: Rotation,
  commit: (batch: EvidenceBatch) => Promise<void>,
) {
  if (req.url !== "/events" || req.method !== "POST") return 404;
  if (
    req.headers["content-encoding"] !== undefined ||
    req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !==
      "application/json"
  )
    return 415;
  const signatures = req.headersDistinct["producer-signature"];
  if (signatures?.length !== 1) return 401;
  const chunks: Buffer[] = [];
  let bytes = 0;
  // Keep the socket alive long enough to send 413. Every response closes it.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > webhookLimit) return 413;
    chunks.push(chunk);
  }
  const verified = verifyBatch(
    {
      transport: "https",
      headers: { "producer-signature": signatures[0]! },
      raw: Buffer.concat(chunks),
    },
    agent,
    keys,
  );
  if (!verified) return 401;
  await commit(verified);
  return 200;
}

// One Agent per listener. No shared API routes, request logging or payload echoes.
export function webhookServer(
  tls: { key: Buffer; cert: Buffer },
  agent: Agent,
  keys: Rotation,
  commit: (batch: EvidenceBatch) => Promise<void>,
) {
  const source = {
    agent: identifier.parse(agent.agent),
    senders: [...agent.senders],
  };
  if (!source.senders.length) throw new Error("Missing webhook sender");
  const rotation = signingKeys(keys);
  const server = createServer(
    {
      ...tls,
      minVersion: "TLSv1.2",
      maxHeaderSize: 8192,
      handshakeTimeout: 5000,
      headersTimeout: 5000,
      requestTimeout: 10000,
      connectionsCheckingInterval: 1000,
    },
    async (req, res) => {
      const status = await receive(req, source, rotation, commit).catch(
        () => 503,
      );
      if (!req.complete) req.resume();
      res
        .writeHead(status, { Connection: "close", "Cache-Control": "no-store" })
        .end();
    },
  );
  server.maxConnections = 32;
  server.setTimeout(10000);
  return server;
}
