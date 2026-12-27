import { createPrivateKey, X509Certificate } from "node:crypto";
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

// Read the same protected directory as startup. Only the server leaf may
// rotate in-place. Changing the issuer, SAN or client trust requires restart.
export function serverRenewal(
  initial: ServerOptions,
  apply: (options: ServerOptions) => void,
) {
  const chain = (value: unknown) =>
    String(value).match(
      /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g,
    ) ?? [];
  const [leaf, authority] = chain(initial.cert);
  const issuer = new X509Certificate(authority ?? (initial.ca as Buffer));
  let active = new X509Certificate(leaf!);
  function checkLeaf(cert: X509Certificate, now: number) {
    if (
      !cert.subjectAltName ||
      !issuer.ca ||
      !cert.checkIssued(issuer) ||
      !cert.verify(issuer.publicKey) ||
      cert.ca ||
      cert.keyUsage?.join(",") !== "1.3.6.1.5.5.7.3.1" ||
      Date.parse(issuer.validFrom) > now ||
      Date.parse(cert.validFrom) > now ||
      Date.parse(cert.validTo) <= now ||
      Date.parse(cert.validTo) > Date.parse(issuer.validTo) ||
      Date.parse(cert.validTo) - Date.parse(cert.validFrom) > 8 * 86400000
    )
      throw new Error("Unapproved server rotation");
  }
  checkLeaf(active, Date.now());
  return (candidate: ServerOptions, now = Date.now()) => {
    const [pem, ca, ...extra] = chain(candidate.cert);
    const cert = new X509Certificate(pem!);
    if (!Buffer.from(initial.ca as Buffer).equals(candidate.ca as Buffer))
      throw new Error("Client trust changed");
    if (
      extra.length ||
      (ca &&
        new X509Certificate(ca).fingerprint256 !== issuer.fingerprint256) ||
      !!authority !== !!ca ||
      !cert.checkPrivateKey(createPrivateKey(candidate.key as Buffer))
    )
      throw new Error("Incomplete server rotation");
    if (cert.fingerprint256 === active.fingerprint256) return false;
    checkLeaf(cert, now);
    if (
      cert.subjectAltName !== active.subjectAltName ||
      Date.parse(cert.validTo) <= Date.parse(active.validTo)
    )
      throw new Error("Unapproved server rotation");
    apply({ ...initial, cert: candidate.cert, key: candidate.key });
    active = cert;
    return true;
  };
}
