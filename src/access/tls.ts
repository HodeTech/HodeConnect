import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  type Stats,
} from "node:fs";
import { dirname, join } from "node:path";
import type { ServerOptions } from "node:https";
import { TLSSocket } from "node:tls";
import type { IncomingMessage } from "node:http";
import { Problem } from "../messages/model.js";

function trusted(stats: Stats) {
  return (
    (stats.uid === 0 || stats.uid === process.getuid?.()) &&
    (stats.mode & 0o022) === 0
  );
}
export function protectedFile(
  path: string,
  maxBytes = 65536,
  publicCertificate = false,
) {
  const dir = lstatSync(dirname(path));
  if (!dir.isDirectory() || !trusted(dir))
    throw new Error("Expected restricted mount");
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stats = fstatSync(fd);
    if (
      !stats.isFile() ||
      !trusted(stats) ||
      stats.size > maxBytes ||
      (!publicCertificate && (stats.mode & 0o077) !== 0)
    )
      throw new Error("Expected restricted secret file");
    const data = readFileSync(fd);
    if (data.length !== stats.size) throw new Error("Unstable mount");
    return data;
  } finally {
    closeSync(fd);
  }
}
export function tlsConfig(dir: string): ServerOptions {
  return {
    ca: protectedFile(join(dir, "ca.pem"), 65536, true),
    cert: protectedFile(join(dir, "cert.pem"), 65536, true),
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
