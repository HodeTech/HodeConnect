// Runs on the target host as one service-specific agent. No secrets on argv.
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  lstatSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { request } from "node:https";
import { join } from "node:path";
import { X509Certificate, createPrivateKey } from "node:crypto";
import { z } from "zod";
import { protectedFile } from "../dist/src/access/tls.js";
import { digest, randomToken, rights } from "../dist/src/access/registry.js";
import { decode } from "../dist/src/shared/json.js";
import { fileURLToPath } from "node:url";
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
const profile = z
  .strictObject({
    origin: z.string().regex(/^https:\/\/[a-z0-9.-]+(:8200)?$/),
    role: slug,
    name: z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/),
    kind: z.enum(["client", "server"]),
    rights: z
      .array(z.enum(rights))
      .min(1)
      .max(rights.length)
      .refine((items) => new Set(items).size === items.length)
      .optional(),
  })
  .refine((p) => !p.rights || p.kind === "client");
function post(origin, ca, path, body, token) {
  return new Promise((resolve, reject) => {
    const req = request(
      origin + path,
      {
        method: "POST",
        signal: AbortSignal.timeout(6000),
        minVersion: "TLSv1.3",
        ca,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "X-Vault-Token": token } : {}),
        },
      },
      (res) => {
        const bytes = [];
        let n = 0;
        res.on("error", reject);
        res.on("data", (b) => {
          if ((n += b.length) > 65536)
            res.destroy(new Error("Response too large"));
          else bytes.push(b);
        });
        res.on("end", () => {
          try {
            if (res.statusCode !== 200)
              throw new Error("Invalid machine state");
            resolve(decode(Buffer.concat(bytes)));
          } catch {
            reject(new Error("Agent unavailable"));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}
function versions(dir) {
  const target = join(dir, "versions");
  const info = lstatSync(target);
  if (!info.isDirectory() || info.uid !== process.getuid() || info.mode & 0o077)
    throw new Error("Expected a private versions directory");
  return target;
}
function verifyCertificate(cert, issuer, key, conf, client) {
  const start = Date.parse(cert.validFrom),
    end = Date.parse(cert.validTo);
  if (
    !cert.checkPrivateKey(createPrivateKey(protectedFile(key))) ||
    !cert.checkIssued(issuer) ||
    !cert.verify(issuer.publicKey) ||
    end > Date.parse(issuer.validTo) ||
    cert.ca ||
    cert.subjectAltName !== "DNS:" + conf.name ||
    cert.keyUsage?.join(",") !==
      (client ? "1.3.6.1.5.5.7.3.2" : "1.3.6.1.5.5.7.3.1") ||
    !(
      start <= Date.now() &&
      end > Date.now() + 1800000 &&
      end - start <= (client ? 86400000 : 8 * 86400000)
    )
  )
    throw new Error("Invalid machine state");
  return { start, end };
}
function saveCredentials(rights, draft, save) {
  for (const right of rights ?? [null]) {
    const folder = right ? join("rights", right) : "";
    if (right) mkdirSync(join(draft, folder), { recursive: true, mode: 0o700 });
    const bearer = randomToken();
    save(join(folder, "token"), bearer);
    save(join(folder, "verifier"), digest(bearer));
  }
}
export async function certificate(dir, mode, send = post) {
  z.enum(["enroll", "renew"]).parse(mode);
  const target = versions(dir);
  const read = (name) => protectedFile(join(dir, name));
  const conf = profile.parse(decode(read("profile.json")));
  const ca = read("bao-ca.pem");
  const pem = read("ca.pem");
  const issuer = new X509Certificate(read("issuer.pem"));
  const currentAuthority = (cert) =>
    cert.ca &&
    Date.parse(cert.validFrom) <= Date.now() &&
    Date.parse(cert.validTo) > Date.now();
  const peerAuthority = new X509Certificate(pem);
  if (!currentAuthority(issuer) || !currentAuthority(peerAuthority))
    throw new Error("Expected current issuing and peer authorities");
  const call = (path, body, token) =>
    send(conf.origin, ca, "/v1/" + path, body, token);
  // Wrapping tokens are consumed by the independent secret service exactly once.
  const initial = mode === "enroll";
  const token = initial
    ? (await call("sys/wrapping/unwrap", {}, read("wrap").toString().trim()))
        .data.secret_id
    : null;
  const session = initial
    ? (
        await call("auth/approle/login", {
          role_id: read("role-id").toString().trim(),
          secret_id: token,
        })
      ).auth.client_token
    : read("agent-token").toString().trim();
  if (!session) throw new Error("Invalid machine state");
  const draft = mkdtempSync(join(target, ".pending-"));
  try {
    const client = conf.kind === "client";
    const key = join(draft, client ? "client-key.pem" : "key.pem");
    writeFileSync(key, "", { flag: "wx", mode: 0o600 });
    const csr = execFileSync(
      "/usr/bin/openssl",
      [
        "req",
        "-new",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:P-256",
        "-nodes",
        "-subj",
        "/CN=" + conf.name,
        "-keyout",
        key,
      ],
      { stdio: ["ignore", "pipe", "ignore"], timeout: 5000 },
    ).toString();
    const answer = await call(
      "pki/sign/" + conf.role,
      {
        csr,
        common_name: conf.name,
        alt_names: conf.name,
        ttl: client ? "12h" : "168h",
      },
      session,
    );
    const cert = new X509Certificate(answer.data.certificate);
    const { start, end } = verifyCertificate(cert, issuer, key, conf, client);
    const save = (name, bytes) =>
      writeFileSync(join(draft, name), bytes, { flag: "wx", mode: 0o400 });
    save("ca.pem", pem);
    // The listener must retain its own issuer across server rotations even
    // when client certificates chain to a separate, independent authority.
    const chain =
      (client || issuer.fingerprint256 === peerAuthority.fingerprint256) &&
      issuer.checkIssued(issuer) &&
      issuer.verify(issuer.publicKey)
        ? cert.toString()
        : cert.toString() + "\n" + issuer.toString();
    save(client ? "client.pem" : "cert.pem", chain);
    const result = {
      certificate: cert.fingerprint256.replaceAll(":", "").toLowerCase(),
      expires: cert.validTo,
      renewAt: new Date((start + end) / 2).toISOString(),
    };
    if (client) saveCredentials(conf.rights, draft, save);
    save("status.json", JSON.stringify(result));
    renameSync(draft, join(target, result.certificate));
    return result;
  } catch (e) {
    rmSync(draft, { recursive: true, force: true });
    throw e;
  }
}
// The controller supplies a read-only copy of the last approved status.
// Reserve each renewal before contacting the CA. A crash after issuance
// leaves a hold for independent reconciliation, never an automatic promotion.
export async function renewIfDue(dir, send = post, now = Date.now()) {
  const status = z.strictObject({
    certificate: z.string().regex(/^[a-f0-9]{64}$/),
    expires: z.string(),
    renewAt: z.iso.datetime(),
  });
  const active = status.parse(
    decode(protectedFile(join(dir, "active", "status.json"))),
  );
  const expiry = Date.parse(active.expires),
    due = Date.parse(active.renewAt);
  if (!(due < expiry && now < expiry))
    throw new Error("Identity must be re-enrolled");
  if (now < due) return;
  const hold = join(versions(dir), ".renew-" + active.certificate);
  try {
    mkdirSync(hold, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const candidate = readCandidate(hold, status, active);
    if (Date.parse(candidate.expires) > now && expiry > now + 7200000) return;
    throw new Error("Publication overdue");
  }
  let candidate;
  let submitted = false;
  try {
    candidate = await certificate(dir, "renew", (...args) => {
      submitted = true;
      return send(...args);
    });
  } catch (e) {
    // An ambiguous PKI response or lost local write may follow issuance.
    // Preserve the marker until independent serial reconciliation.
    if (!submitted) rmSync(hold, { recursive: true, force: true });
    throw e;
  }
  writeFileSync(join(hold, "candidate.json"), JSON.stringify(candidate), {
    flag: "wx",
    mode: 0o400,
  });
  return candidate;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  try {
    const dir = process.env.HC_AGENT_DIR;
    const mode = z.enum(["enroll", "renew"]).parse(process.argv[2]);
    if (!dir?.startsWith("/")) throw new Error("Invalid machine state");
    const staged =
      mode === "renew" ? await renewIfDue(dir) : await certificate(dir, mode);
    if (staged) console.log("Staged identity requires verified publication");
  } catch {
    console.error("Identity renewal held");
    process.exitCode = 1;
  }
}

function readCandidate(hold, status, active) {
  let candidate;
  try {
    candidate = status.parse(
      decode(protectedFile(join(hold, "candidate.json"))),
    );
    if (
      candidate.certificate === active.certificate ||
      !Number.isFinite(Date.parse(candidate.expires)) ||
      Date.parse(candidate.renewAt) >= Date.parse(candidate.expires)
    )
      throw new Error("Invalid renewal candidate");
  } catch {
    throw new Error("Renewal uncertain. Reconcile issuance before retry");
  }
  return candidate;
}
