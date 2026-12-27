import { canonicalize } from "json-canonicalize";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import formatPlugin from "ajv-formats";
import { validateRecipients } from "../messages/recipients.js";
import {
  type Sender,
  type Admission,
  type Message,
  type Event,
  type Submission,
  invalid,
  Problem,
} from "../messages/model.js";
import { parse } from "yaml";

// Frozen record and catalog schemas. Product endpoints use the messaging module.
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
type Request = Omit<
  Submission,
  "sender" | "expectedScope" | "senderAddress"
> & {
  channel?: "email";
  sender:
    | Sender
    | {
        organization: string;
        project: string;
        application: string;
        environment: string;
        profile: Sender;
        address?: string;
      };
};
const validate = schema<Request>("Submission");
const validTemplate = ajv.compile<Submission["template"]>({
  components: spec.components,
  $ref: "#/components/schemas/Submission/properties/template",
});
export function previewInput(input: unknown) {
  if (!validTemplate(input))
    throw new Problem(422, "invalid_template", "variables");
  return input;
}
const validSender = ajv.compile({
  components: spec.components,
  $ref: "#/components/schemas/Submission/properties/sender",
});
export const validTemplateList = schema<unknown>("TemplateList");
export const validAdmission = schema<Admission>("Admission");
export const maxCopiesPerList: number =
  spec.components.schemas.CopyList.maxItems;
const variables = new Map<string, object>();
for (const entry of spec.components.schemas.Submission.properties.template
  .oneOf) {
  const name = entry.$ref.split("/").at(-1);
  const {
    key,
    version,
    variables: shape,
  } = spec.components.schemas[name].properties;
  const properties = Object.fromEntries(
    Object.entries(shape.properties).map(([field, rule]) => {
      if (rule && typeof rule === "object" && "$ref" in rule) {
        const { $ref, ...annotations } = rule;
        const target = String($ref).split("/").at(-1)!;
        const resolved = spec.components.schemas[target];
        if (!resolved || resolved.$ref)
          throw new Error("Invalid variable schema");
        return [field, { ...resolved, ...annotations }];
      }
      return [field, rule];
    }),
  );
  variables.set(key.const + "/" + version.const, { ...shape, properties });
}
export function variableSchema(key: string, version: number) {
  const shape = variables.get(key + "/" + version);
  if (!shape) throw new Error("Missing template contract");
  return structuredClone(shape);
}
export const validMessage = schema<Message>("Message");
export const validEvent = schema<Event>("Event");
const product = JSON.parse(
  readFileSync(
    new URL("../../../contracts/v2.openapi.json", import.meta.url),
    "utf8",
  ),
).components.schemas;
export const validId = ajv.compile<string>(product.MessageId);
export const validCursor = ajv.compile<string>(product.Cursor);
export const validKey = ajv.compile<string>(product.Intent.properties.key);
export const validCapabilities = schema<unknown>("Capabilities");
export const validProblem = schema<{
  requestId: string;
  code: string;
  field?: string;
}>("Problem");

const senderBranches = new Map<string, number>();
for (const [
  index,
  branch,
] of spec.components.schemas.Submission.oneOf.entries()) {
  const variants = branch.properties.sender.oneOf;
  const name = variants.find((v: { const?: string }) => v.const)?.const;
  if (
    !name ||
    senderBranches.has(name) ||
    !variants.some(
      (v: { properties?: { profile?: { const?: string } } }) =>
        v.properties?.profile?.const === name,
    )
  )
    throw new Error("Invalid sender schema");
  senderBranches.set(name, index);
}
function invalidSubmission(body: unknown): never {
  // Ignore errors from unrelated branches of the sender/template union.
  // Expose only known top-level names, never an arbitrary input key.
  const input = body as Partial<Request> | null;
  if (input && Object.hasOwn(input, "sender") && !validSender(input.sender))
    invalid("sender");
  const sender =
    typeof input?.sender === "string" ? input.sender : input?.sender?.profile;
  const selected = senderBranches.get(sender ?? "") ?? -1;
  return invalidField(selected, input?.sender !== undefined);
}
function invalidField(selected: number, hasSender: boolean): never {
  for (const error of validate.errors ?? []) {
    const branch = /^#\/components\/schemas\/Submission\/oneOf\/(\d+)\//.exec(
      error.schemaPath,
    );
    if (branch && Number(branch[1]) !== selected) continue;
    let field = error.instancePath.split("/")[1];
    if (!error.instancePath && error.keyword === "required")
      field = error.params.missingProperty;
    if (field === "sender" && hasSender) continue;
    if (
      field &&
      Object.hasOwn(spec.components.schemas.Submission.properties, field)
    )
      invalid(field);
  }
  invalid();
}

export function submission(body: unknown): Submission {
  if (!validate(body)) invalidSubmission(body);
  // The original email intent has no channel field. Both wire spellings
  // must resolve to its existing fingerprint, including on a v1 replay.
  const { sender, channel: _email, ...message } = body;
  const normalized: Submission =
    typeof sender === "string"
      ? { ...message, sender }
      : {
          ...message,
          sender: sender.profile,
          ...(sender.address && { senderAddress: sender.address }),
          expectedScope: [
            sender.organization,
            sender.project,
            sender.application,
            sender.environment,
          ].join("/"),
        };
  validateRecipients(normalized);
  if (body.sendAt && !Number.isFinite(Date.parse(body.sendAt)))
    invalid("sendAt");
  if (!Number.isFinite(Date.parse(body.expiresAt))) invalid("expiresAt");
  return normalized;
}
