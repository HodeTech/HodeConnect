// Offline release tooling imports the parser. Only this executable invokes
// the signed AWS helper, as an isolated broker for one role.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, readFileSync, lstatSync } from "node:fs";
import { createHash, X509Certificate, createPrivateKey } from "node:crypto";
import { z } from "zod";
import { decode } from "../dist/src/shared/json.js";
import { protectedFile } from "../dist/src/access/tls.js";
import { approvedSession, sessionPin } from "../dist/src/delivery/canary.js";
import { validSessionLifetime } from "../dist/src/delivery/ses/production.js";
const authorization = z.strictObject({
  account: z.string().regex(/^\d{12}$/),
  purpose: z.enum(["worker", "intake"]),
  trustAnchor: z.uuid(),
  profile: z.uuid(),
  role: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  certificate: z.string().regex(/^[a-f0-9]{64}$/),
  binary: z.string().regex(/^[a-f0-9]{64}$/),
});
export function session(raw) {
  const { Version, AccessKeyId, SecretAccessKey, SessionToken, Expiration } =
    raw;
  if (Version !== 1) throw new Error("Invalid role session");
  const data = {
    accessKeyId: AccessKeyId,
    secretAccessKey: SecretAccessKey,
    sessionToken: SessionToken,
    expiresAt: Expiration,
  };
  const pin = sessionPin(data);
  const left = +approvedSession(data, pin).expiration - Date.now();
  if (!validSessionLifetime(left)) throw new Error("Invalid role session");
  return { pin, data };
}
function prepare() {
  const dir = process.env.HC_ROLE_DIR;
  if (!dir?.startsWith("/")) throw new Error("Invalid role session");
  const auth = authorization.parse(
    decode(protectedFile(join(dir, "decision"))),
  );
  const binary = "/usr/local/bin/aws_signing_helper",
    certificate = join(dir, "aws.crt"),
    key = join(dir, "aws.key");
  const cert = new X509Certificate(protectedFile(certificate));
  const target = lstatSync(join(dir, "sessions"));
  if (
    !target.isDirectory() ||
    (target.mode & 0o777) !== 0o700 ||
    target.uid !== process.getuid() ||
    cert.ca ||
    Date.parse(cert.validTo) - Date.parse(cert.validFrom) > 86400000 ||
    !cert.checkPrivateKey(createPrivateKey(protectedFile(key))) ||
    !(
      Date.parse(cert.validFrom) <= Date.now() &&
      Date.now() < Date.parse(cert.validTo)
    )
  )
    throw new Error("Invalid role session");
  if (
    process.argv[2] !== auth.purpose ||
    auth.certificate !==
      cert.fingerprint256.replaceAll(":", "").toLowerCase() ||
    auth.binary !==
      createHash("sha256").update(readFileSync(binary)).digest("hex")
  )
    throw new Error("Invalid role session");
  const arn = "arn:aws:rolesanywhere:eu-north-1:" + auth.account + ":";
  const result = execFileSync(
    binary,
    [
      "credential-process",
      "--certificate",
      certificate,
      "--private-key",
      key,
      "--trust-anchor-arn",
      arn + "trust-anchor/" + auth.trustAnchor,
      "--profile-arn",
      arn + "profile/" + auth.profile,
      "--role-arn",
      "arn:aws:iam::" + auth.account + ":role/" + auth.role,
      "--session-duration",
      "3600",
    ],
    {
      env: {},
      timeout: 15000,
      maxBuffer: 65536,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  const { pin, data } = session(decode(result));
  writeFileSync(join(dir, "sessions", pin), JSON.stringify(data), {
    flag: "wx",
    mode: 0o400,
  });
  console.log(
    JSON.stringify({ purpose: auth.purpose, pin, expires: data.expiresAt }),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    prepare();
  } catch {
    console.error("Role session unavailable");
    process.exitCode = 1;
  }
}
