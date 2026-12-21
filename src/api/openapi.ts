import { canonicalize } from "json-canonicalize";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import formatPlugin from "ajv-formats";
import { isEmailValid } from "@hapi/address";
import {
  type Message,
  type Event,
  type Submission,
  invalid,
} from "../messages/model.js";
import { parse } from "yaml";

// Compile the same OpenAPI schemas that clients use. No coercion or property stripping.
const spec = parse(
  readFileSync(
    new URL("../../../contracts/openapi.yaml", import.meta.url),
    "utf8",
  ),
);
export const runtimeContractDigest = createHash("sha256")
  .update(canonicalize(spec))
  .digest("hex");
const ajv = new Ajv2020({
  strict: false,
  ownProperties: true,
  validateFormats: true,
});
formatPlugin.default(ajv, { mode: "full" });
function schema<T>(name: string) {
  return ajv.compile<T>({
    components: spec.components,
    $ref: "#/components/schemas/" + name,
  });
}
const validate = schema<Submission>("Submission");
export const validMessage = schema<Message>("Message");
export const validEvent = schema<Event>("Event");
export const validId = schema<string>("MessageId");
export const validCursor = schema<string>("Cursor");
export const validKey = ajv.compile<string>(
  spec.components.parameters.IdempotencyKey.schema,
);
export const validCapabilities = schema<unknown>("Capabilities");

export function submission(body: unknown): Submission {
  if (!validate(body)) {
    const field = validate.errors?.[0]?.instancePath.split("/")[1];
    invalid(
      field &&
        [
          "sender",
          "replyTo",
          "to",
          "template",
          "sendAt",
          "expiresAt",
          "reference",
          "labels",
        ].includes(field)
        ? field
        : undefined,
    );
  }
  if (!isEmailValid(body.to.address, { allowUnicode: false })) invalid("to");
  if (body.sendAt && !Number.isFinite(Date.parse(body.sendAt)))
    invalid("sendAt");
  if (!Number.isFinite(Date.parse(body.expiresAt))) invalid("expiresAt");
  return body;
}
