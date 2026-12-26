import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { parse } from "yaml";
import { request } from "../dist/src/messaging/submission.js";
import { actions, asset } from "../dist/src/messaging/library.js";
import { definition } from "../dist/src/messaging/content.js";
const v1 = parse(readFileSync("contracts/openapi.yaml", "utf8")).components;
const schema = (s) => {
  const out = z.toJSONSchema(s, { io: "input", unrepresentable: "any" });
  delete out.$schema;
  return out;
};
const ref = (name) => ({ $ref: "#/components/schemas/" + name });
const object = (properties) => ({
  type: "object",
  required: Object.keys(properties),
  properties,
});
const str = { type: "string" },
  number = { type: "integer", minimum: 1 },
  array = (items) => ({ type: "array", items });
const json = (s) => ({ content: { "application/json": { schema: s } } });
const submission = schema(request);
submission.oneOf = [{ required: ["content"] }, { required: ["template"] }];
submission.properties.content.anyOf = [
  { required: ["text"] },
  { required: ["html"] },
];
const key = v1.parameters.IdempotencyKey;
const scope = {
  name: "X-HodeConnect-Expected-Scope",
  in: "header",
  required: true,
  schema: str,
};
const receipt = object({
  id: str,
  acceptedAt: str,
  expiresAt: str,
  selection: object({
    mode: { enum: ["direct", "template"] },
    senderProfile: str,
    policyRevision: number,
  }),
  recipients: array(
    object({
      role: { enum: ["to", "cc", "bcc"] },
      index: { type: "integer", minimum: 0 },
      messageId: str,
      state: str,
      revision: number,
    }),
  ),
});
const common = (name) => ({
  $ref: "./openapi.yaml#/components/schemas/" + name,
});
const data = {
  openapi: "3.1.0",
  info: { title: "HodeConnect email", version: "2.0.0" },
  security: [{ bearer: [], clientCertificate: [] }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer" },
      clientCertificate: { type: "mutualTLS" },
    },
    schemas: {
      Submission: submission,
      Receipt: receipt,
      Intent: object({ key: key.schema }),
      Problem: object({ code: str, requestId: str }),
      TemplateCommand: schema(actions),
      Asset: schema(asset),
      Design: schema(definition),
    },
  },
  paths: {},
};
for (const operation of data.components.schemas.TemplateCommand.anyOf ??
  data.components.schemas.TemplateCommand.oneOf) {
  if (operation.properties.definition)
    operation.properties.definition = ref("Design");
}
function add(path, id, right, res = {}, body, params = []) {
  const status = id === "submit" ? 202 : 200;
  const method = body || id === "cancel" ? "post" : "get";
  const entry = {
    operationId: id,
    description: right,
    parameters: [scope, ...params],
    responses: {
      [status]: {
        description: status === 202 ? "Accepted" : "OK",
        ...json(res),
      },
      default: { description: "Request error", ...json(ref("Problem")) },
    },
  };
  if (body) entry.requestBody = { required: true, ...json(ref(body)) };
  data.paths["/v2/" + path] = { [method]: entry };
}
const query = (name) => ({ in: "query", name, schema: str });
const param = (name, schema = str) => ({
  in: "path",
  name,
  required: true,
  schema,
});
add(
  "capabilities",
  "capabilities",
  "Verify scope and effective rights",
  object({
    apiVersion: { const: 2 },
    scope: str,
    rights: array(str),
    content: array(str),
    senders: array({ type: "object" }),
    quota: { type: "object" },
  }),
  undefined,
  [{ in: "header", name: "X-HodeConnect-Probe", schema: str }],
);
add(
  "templates",
  "templates",
  "messages.write",
  object({ templates: array({ type: "object" }) }),
  undefined,
  [query("q"), query("after")],
);
add(
  "templates/{key}/{contractVersion}",
  "template",
  "messages.write",
  object({ templates: array({ type: "object" }) }),
  undefined,
  [param("key"), param("contractVersion", number)],
);
add(
  "template-library",
  "library",
  "templates.manage",
  { type: "object" },
  "TemplateCommand",
);
add(
  "assets",
  "upload",
  "messages.write, qualified asset handling",
  object({ assetId: str, state: str, expiresAt: str }),
  "Asset",
);
add("messages", "submit", "messages.write", ref("Receipt"), "Submission", [
  key,
]);
add(
  "messages/validate",
  "validate",
  "messages.write",
  object({
    valid: { const: true },
    selection: { type: "object" },
    recipientCount: number,
  }),
  "Submission",
);
add(
  "submissions/lookup",
  "lookup",
  "messages.read",
  { oneOf: [ref("Receipt"), object({ cancelled: { const: true } })] },
  "Intent",
);
add(
  "submissions/cancel",
  "cancelSubmission",
  "messages.cancel",
  {
    oneOf: [
      object({ id: str, results: array(common("Message")) }),
      object({ cancelled: { const: true } }),
    ],
  },
  "Intent",
);
add("messages/{id}", "status", "messages.read", common("Message"), undefined, [
  param("id"),
]);
add(
  "messages/{id}/cancel",
  "cancel",
  "messages.cancel",
  common("Message"),
  undefined,
  [param("id")],
);
add("events", "events", "events.read", common("EventPage"), undefined, [
  query("after"),
  { name: "limit", in: "query", schema: { ...number, maximum: 100 } },
]);
const file = "contracts/v2.openapi.json";
const output =
  JSON.stringify(data, null, 2).replaceAll(
    "#/$defs/",
    "#/components/schemas/Design/$defs/",
  ) + "\n";
if (process.argv.includes("--write")) writeFileSync(file, output);
else if (readFileSync(file, "utf8") !== output)
  throw new Error("Run node scripts/v2-contract.mjs --write");
