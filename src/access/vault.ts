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
  constructor(private readonly secret: Buffer) {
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
  seal(scope: string, id: string, data: unknown) {
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      this.key(scope, "payload"),
      iv,
    );
    cipher.setAAD(Buffer.from(id));
    const body = Buffer.concat([
      cipher.update(canonicalize(data), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }
  open(scope: string, id: string, raw: Buffer) {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key(scope, "payload"),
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
