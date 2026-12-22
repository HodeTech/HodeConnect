import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ServerOptions } from "node:https";
import { TLSSocket } from "node:tls";
import type { IncomingMessage } from "node:http";
import { Problem } from "../messages/model.js";

export function protectedFile(path: string) {
  const stats = statSync(path);
  if (!stats.isFile() || stats.size > 65536 || (stats.mode & 0o077) !== 0)
    throw Error("Expected restricted secret file");
  return readFileSync(path);
}
export function tlsConfig(dir: string): ServerOptions {
  return {
    ca: readFileSync(join(dir, "ca.pem")),
    cert: readFileSync(join(dir, "cert.pem")),
    key: protectedFile(join(dir, "key.pem")),
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: "TLSv1.3",
    handshakeTimeout: 5000,
  };
}
export function workload(req: IncomingMessage) {
  const socket = req.socket;
  if (!(socket instanceof TLSSocket) || !socket.authorized)
    throw new Problem(401, "unauthenticated");
  const peer = socket.getPeerCertificate();
  const from = Date.parse(peer.valid_from),
    until = Date.parse(peer.valid_to),
    now = Date.now();
  if (!(from <= now && now < until && until - from <= 86400000))
    throw new Problem(401, "unauthenticated");
  return peer.fingerprint256.replaceAll(":", "").toLowerCase();
}
