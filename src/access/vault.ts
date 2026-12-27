import { v1Namespace } from "../shared/protocol.js";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  hkdfSync,
  timingSafeEqual,
} from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { Problem } from "../messages/model.js";
import { decode } from "../shared/json.js";
export const opaque = (name: string) =>
  name + "_" + randomBytes(18).toString("base64url");
export class Vault {
  constructor(
    private readonly secret: Buffer | null,
    readonly version = 0,
    private readonly payloadKeys: ReadonlyMap<number, Buffer> = new Map(),
  ) {
    if (secret && secret.length !== 32)
      throw new Error("A 32 byte master secret is required");
  }
  private readonly intake = new Map<string, Buffer>();
  // Provision once outside the intake process. Never mount a root or a
  // payload reader in a process responsible only for correlating evidence.
  intakeMaterial(scope: string) {
    const recipient = this.key(scope, "recipient").toString("base64url");
    return {
      check: this.key(scope, "key-check").toString("base64url"),
      recipient,
      binding: this.tag(scope, "key-check", recipient),
    };
  }
  static forIntake(
    keys: Record<string, { check: string; recipient: string; binding: string }>,
  ) {
    const vault = new Vault(null);
    for (const [scope, pair] of Object.entries(keys)) {
      vault.intake.set(
        scope + "/key-check",
        Buffer.from(pair.check, "base64url"),
      );
      vault.intake.set(
        scope + "/recipient",
        Buffer.from(pair.recipient, "base64url"),
      );
      if (vault.tag(scope, "key-check", pair.recipient) !== pair.binding)
        throw new Error("Intake key mismatch");
    }
    return vault;
  }
  private key(scope: string, label: string) {
    if (!this.secret) {
      const key = this.intake.get(scope + "/" + label);
      if (!key) throw new Error("Key unavailable to intake");
      return key;
    }
    return Buffer.from(
      hkdfSync(
        "sha256",
        this.secret,
        Buffer.from(scope),
        v1Namespace + "-v1/" + label,
        32,
      ),
    );
  }
  tag(scope: string, label: string, data: unknown) {
    return createHmac("sha256", this.key(scope, label))
      .update(canonicalize(data))
      .digest("base64url");
  }
  // Bind one scope and one purpose. Never give staff a payload key or lookup root.
  static recipientLookup(scope: string, material: string) {
    const key = Buffer.from(material, "base64url");
    if (key.length !== 32 || key.toString("base64url") !== material)
      throw new Error("Invalid search key");
    const vault = new Vault(null);
    vault.intake.set(scope + "/recipient", key);
    return (address: string, legacy = false) =>
      vault.recipient(scope, legacy ? address : address.toLowerCase());
  }
  recipient(scope: string, address: string) {
    const split = address.lastIndexOf("@");
    return this.tag(
      scope,
      "recipient",
      address.slice(0, split + 1) + address.slice(split + 1).toLowerCase(),
    );
  }
  private payloadKey(scope: string, version: number) {
    if (version === 0) return this.key(scope, "payload");
    const secret = this.payloadKeys.get(version);
    if (secret?.length !== 32) throw new Error("Payload reader missing");
    return Buffer.from(
      hkdfSync(
        "sha256",
        secret,
        Buffer.from(scope),
        v1Namespace + "-v1/payload/" + version,
        32,
      ),
    );
  }
  verifier(scope: string, version: number) {
    return createHmac("sha256", this.payloadKey(scope, version))
      .update(v1Namespace + "-payload-check")
      .digest("base64url");
  }
  seal(scope: string, id: string, data: unknown) {
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      this.payloadKey(scope, this.version),
      iv,
    );
    cipher.setAAD(Buffer.from(id));
    const body = Buffer.concat([
      cipher.update(canonicalize(data), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }
  open(scope: string, id: string, raw: Buffer, version = this.version) {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.payloadKey(scope, version),
      raw.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(raw.subarray(12, 28));
    return decode(
      Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]),
    );
  }
  cursor(scope: string, pos: string) {
    return pos + "_" + this.tag(scope, "feed", pos);
  }
  position(scope: string, cursor: string) {
    const pos = cursor.split("_")[0];
    if (pos && /^(0|[1-9]\d{0,17})$/.test(pos)) {
      const expected = Buffer.from(this.cursor(scope, pos));
      if (
        expected.length === Buffer.byteLength(cursor) &&
        timingSafeEqual(expected, Buffer.from(cursor))
      )
        return pos;
    }
    throw new Problem(400, "bad_request", "after");
  }
}
