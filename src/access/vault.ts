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
    private readonly secret: Buffer,
    readonly version = 0,
    private readonly payloadKeys: ReadonlyMap<number, Buffer> = new Map(),
  ) {
    if (secret.length !== 32)
      throw Error("A 32 byte master secret is required");
  }
  private key(scope: string, label: string) {
    return Buffer.from(
      hkdfSync(
        "sha256",
        this.secret,
        Buffer.from(scope),
        "hodemail-v1/" + label,
        32,
      ),
    );
  }
  tag(scope: string, label: string, data: unknown) {
    return createHmac("sha256", this.key(scope, label))
      .update(canonicalize(data))
      .digest("base64url");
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
    if (secret?.length !== 32) throw Error("Payload reader missing");
    return Buffer.from(
      hkdfSync(
        "sha256",
        secret,
        Buffer.from(scope),
        "hodemail-v1/payload/" + version,
        32,
      ),
    );
  }
  verifier(scope: string, version: number) {
    return createHmac("sha256", this.payloadKey(scope, version))
      .update("hodemail-payload-check")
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
    if (pos && /^(0|[1-9][0-9]{0,17})$/.test(pos)) {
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
