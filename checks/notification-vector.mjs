// Verify the published bytes without a build or the service encoder.
import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const { webhooks } = JSON.parse(
  readFileSync("contracts/v2.openapi.json", "utf8"),
);
const { prefixUtf8, vector } =
  webhooks.deliveryEvent.post["x-hodeconnect-signature"];
assert.equal(
  prefixUtf8,
  "HodeConnect notifications/1\nPOST /hodeconnect/events\n",
);
const { publicKeySpkiBase64, rawBody, signature } = vector;
const spki = Buffer.from(publicKeySpkiBase64, "base64");
const key = createPublicKey({ key: spki, format: "der", type: "spki" });
assert.equal(key.asymmetricKeyType, "ed25519");
assert.equal(
  createHash("sha256").update(spki).digest("hex"),
  JSON.parse(rawBody).keyId,
);
const bytes = Buffer.from(signature, "base64url");
assert.equal(bytes.toString("base64url"), signature);
assert.ok(verify(null, Buffer.from(prefixUtf8 + rawBody), key, bytes));
