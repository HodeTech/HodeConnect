import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { parse } from "yaml";
import { request } from "../dist/src/messaging/submission.js";
import { actions, asset, catalogQuery } from "../dist/src/messaging/library.js";
import { definition } from "../dist/src/messaging/content.js";
const v1 = parse(readFileSync("contracts/openapi.yaml", "utf8")).components;
const schema = (s) => {
  const out = z.toJSONSchema(s, { io: "input", unrepresentable: "any" });
  delete out.$schema;
  return out;
};
const ref = (name) => ({ $ref: "#/components/schemas/" + name });
const object = (properties, optional = {}) => ({
  type: "object",
  required: Object.keys(properties),
  properties: { ...properties, ...optional },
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
submission.allOf = [
  {
    if: { anyOf: [{ required: ["cc"] }, { required: ["bcc"] }] },
    then: {
      properties: { visibility: { const: "shared" } },
      required: ["visibility"],
    },
  },
];
const key = {
  ...v1.parameters.IdempotencyKey,
  description:
    "Opaque per-intent key. Reuse the original key and body only within the retentionDays window reported by capabilities.",
};
const scope = {
  name: "X-HodeConnect-Expected-Scope",
  in: "header",
  required: true,
  schema: v1.schemas.Scope,
};
const slug = submission.properties.template.properties.key;
const subId = { type: "string", pattern: "^sub_[a-zA-Z0-9_-]{24}$" };
const selection = {
  oneOf: [
    object(
      {
        mode: { const: "direct" },
        senderProfile: slug,
        policyRevision: number,
      },
      { resolvedLocale: str },
    ),
    object({
      mode: { const: "template" },
      senderProfile: slug,
      policyRevision: number,
      key: slug,
      contractVersion: number,
      contentVersion: number,
      requestedLocale: str,
      resolvedLocale: str,
    }),
  ],
};
const receipt = object({
  id: subId,
  acceptedAt: v1.schemas.Time,
  expiresAt: v1.schemas.Time,
  selection: ref("Selection"),
  recipients: {
    ...array(
      object({
        role: { enum: ["to", "cc", "bcc"] },
        index: { type: "integer", minimum: 0 },
        messageId: v1.schemas.MessageId,
        state: { enum: ["scheduled", "queued", "suppressed"] },
        revision: { const: 1 },
      }),
    ),
    minItems: 1,
  },
});
const cancellation = {
  ...object({ cancelled: { const: true } }),
  additionalProperties: false,
};
const boolean = { type: "boolean" };
const queryFields = schema(catalogQuery).properties;
const catalog = object(
  {
    scope: v1.schemas.Scope,
    templates: array(
      object(
        {
          key: slug,
          contractVersion: number,
          contentVersion: number,
          revision: number,
          action: { const: "publish" },
          name: str,
          class: str,
          variables: { type: "object" },
          locales: array(str),
          defaultLocale: str,
        },
        {
          profiles: array(slug),
          fallbacks: { type: "object", additionalProperties: array(str) },
        },
      ),
    ),
    more: boolean,
  },
  { nextCursor: queryFields.after },
);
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
      Selection: selection,
      Catalog: catalog,
      Intent: { ...object({ key: key.schema }), additionalProperties: false },
      Problem: object({ code: str, requestId: str }, { field: str }),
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
      default: {
        description: "Request error",
        headers: {
          "Retry-After": {
            description: "Minimum delay in seconds, when supplied",
            schema: number,
          },
        },
        ...json(ref("Problem")),
      },
    },
  };
  if (body) entry.requestBody = { required: true, ...json(ref(body)) };
  data.paths["/v2/" + path] = { [method]: entry };
}
const query = (name, schema) => ({ in: "query", name, schema });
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
  object(
    {
      apiVersion: { const: 2 },
      scope: v1.schemas.Scope,
      credentialExpiresAt: { type: "string", format: "date-time" },
      policyRevision: number,
      rights: array(str),
      content: array({ enum: ["direct", "template"] }),
      senders: array(
        object(
          {
            profile: slug,
            address: str,
            class: { enum: ["identity", "notification", "transactional"] },
            replyProfiles: array(slug),
          },
          { name: str },
        ),
      ),
      copies: boolean,
      assets: boolean,
      schedule: boolean,
      retentionDays: number,
      quota: object({
        revision: { type: "integer", minimum: 0 },
        mode: { enum: ["off", "warn", "enforce"] },
      }),
    },
    { defaultProfile: slug, defaultAddress: str, validitySeconds: number },
  ),
  undefined,
  [{ in: "header", name: "X-HodeConnect-Probe", schema: str }],
);
add("templates", "templates", "messages.write", ref("Catalog"), undefined, [
  query("q", queryFields.q),
  query("after", queryFields.after),
]);
add(
  "templates/{key}/{contractVersion}",
  "template",
  "messages.write",
  ref("Catalog"),
  undefined,
  [
    param("key", slug),
    param("contractVersion", { ...number, maximum: 2147483647 }),
  ],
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
    selection: ref("Selection"),
    recipientCount: number,
  }),
  "Submission",
);
add(
  "submissions/lookup",
  "lookup",
  "messages.read",
  { oneOf: [ref("Receipt"), cancellation] },
  "Intent",
);
add(
  "submissions/cancel",
  "cancelSubmission",
  "messages.cancel",
  {
    oneOf: [
      object({
        id: subId,
        recipientCount: number,
        results: { ...array(common("Message")), minItems: 1 },
      }),
      cancellation,
    ],
  },
  "Intent",
);
add("messages/{id}", "status", "messages.read", common("Message"), undefined, [
  param("id", v1.schemas.MessageId),
]);
add(
  "messages/{id}/cancel",
  "cancel",
  "messages.cancel",
  common("Message"),
  undefined,
  [param("id", v1.schemas.MessageId)],
);
add("events", "events", "events.read", common("EventPage"), undefined, [
  query("after", v1.schemas.Cursor),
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
