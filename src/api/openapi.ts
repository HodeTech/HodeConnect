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
export const validProblem = schema<{
  requestId: string;
  code: string;
  field?: string;
}>("Problem");

export function submission(body: unknown): Submission {
  if (!validate(body)) {
    // oneOf can report a root "not" or another branch's sender first.
    // Expose only known top-level names, never an arbitrary input key.
    for (const error of validate.errors ?? []) {
      const field = error.instancePath
        ? error.instancePath.split("/")[1]
        : error.keyword === "required"
          ? error.params.missingProperty
          : undefined;
      if (field === "sender" && error.keyword === "const") continue;
      if (
        field &&
        Object.hasOwn(spec.components.schemas.Submission.properties, field)
      )
        invalid(field);
    }
    invalid();
  }
  if (!isEmailValid(body.to.address, { allowUnicode: false })) invalid("to");
  if (body.sendAt && !Number.isFinite(Date.parse(body.sendAt)))
    invalid("sendAt");
  if (!Number.isFinite(Date.parse(body.expiresAt))) invalid("expiresAt");
  return body;
}
