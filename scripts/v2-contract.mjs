import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { parse } from "yaml";
import {
  notice,
  signatureContext,
  maxNoticeBytes,
  skewSeconds,
  path as callbackPath,
} from "../dist/src/notifications/protocol.js";
import { itemCodes, maxBytes, maxItems } from "../dist/src/shared/batch.js";
import { senderClass } from "../dist/src/messaging/settings.js";
import { request } from "../dist/src/messaging/submission.js";
import { origins } from "../dist/src/delivery/unsubscribe.js";
import { actions, asset, catalogQuery } from "../dist/src/messaging/library.js";
import { definition, direct } from "../dist/src/messaging/content.js";
const meta = JSON.parse(readFileSync("contracts/v2.console.json", "utf8"));
const shared = parse(readFileSync("contracts/openapi.yaml", "utf8")).components;
const schema = (s) => {
  const out = z.toJSONSchema(s, { io: "input", unrepresentable: "any" });
  delete out.$schema;
  return out;
};
const ref = (name) => ({ $ref: "#/components/schemas/" + name });
const object = (properties, optional = {}) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties: { ...properties, ...optional },
});
const str = { type: "string" },
  number = { type: "integer", minimum: 1 },
  array = (items) => ({ type: "array", items });
const json = (s) => ({ content: { "application/json": { schema: s } } });
const submission = schema(request);
submission.description =
  "The service also validates IDNA, BCP 47, byte limits, recipient uniqueness and policy. At most 128 recipients across all lists and 2 MiB aggregate sealed input. Timestamps use UTC seconds within 90 days of admission. Supply expiresAt unless discovery reports validitySeconds.";
for (const [field, description] of Object.entries({
  sender:
    "Choose an authorized profile and, when needed, an address from capabilities.",
  to: "Required destinations. Each receives an independently tracked envelope.",
  cc: "Visible copies require shared visibility and copy permission.",
  bcc: "Blind copies require shared visibility and copy permission.",
  visibility: "Individual by default. Shared exposes To and CC to recipients.",
  replyTo: "Reply profile configured for the selected sender.",
  sendAt: "UTC second. Requires scheduling permission.",
  expiresAt: "Exclusive UTC deadline. No retries extend it.",
  classification:
    "Optional approved key and version pair from capabilities.classifications for direct content only.",
  unsubscribe:
    "Required on marketing profiles and otherwise optional. A one-click POST needs one individual recipient and a listed HTTPS origin. The product manages consent.",
  content: "Application-supplied subject with text, HTML or both.",
  template:
    "Published contract with matching variables. Mutually exclusive with content.",
  attachments:
    "Scoped ready files. Only the qualified development sink accepts these.",
  labels: "Non-sensitive short dimensions.",
  reference:
    "Opaque application reference. Keep addresses and content out of this field.",
  channel: "Email is the only active channel.",
}))
  submission.properties[field].description = description;
submission.examples = [
  {
    to: [{ address: "reader@example.org" }],
    content: { subject: "Report", text: "Ready" },
  },
  {
    sender: { profile: "news" },
    to: [{ address: "reader@example.org" }],
    content: {
      subject: "Update",
      text: "News. Unsubscribe at https://example.org/out/unique-test-token",
    },
    unsubscribe: {
      url: "https://example.org/out/unique-test-token",
      oneClick: true,
    },
  },
  {
    to: [{ address: "reader@example.org" }],
    content: {
      subject: "Rapor hazır",
      text: "Raporunuzu uygulamada açabilirsiniz.",
    },
    classification: { key: "report", version: "2" },
    unsubscribe: {
      url: "https://example.org/out/opaque-token",
      oneClick: true,
    },
  },
];
submission.oneOf = [{ required: ["content"] }, { required: ["template"] }];
submission.properties.content.anyOf = [
  { required: ["text"] },
  { required: ["html"] },
];
submission.allOf = [
  { if: { required: ["classification"] }, then: { required: ["content"] } },
  {
    if: { required: ["unsubscribe"] },
    then: {
      properties: { to: { maxItems: 1 }, visibility: { const: "individual" } },
      not: { anyOf: [{ required: ["cc"] }, { required: ["bcc"] }] },
    },
  },
  {
    if: { anyOf: [{ required: ["cc"] }, { required: ["bcc"] }] },
    then: {
      properties: { visibility: { const: "shared" } },
      required: ["visibility"],
    },
  },
];
const key = {
  ...shared.parameters.IdempotencyKey,
  description:
    "Opaque per-intent key. Reuse the original key and body only within the retentionDays window reported by capabilities.",
};
const scope = {
  name: "X-HodeConnect-Expected-Scope",
  in: "header",
  required: true,
  schema: shared.schemas.Scope,
};
const slug = submission.properties.template.properties.key;
const subId = { type: "string", pattern: "^sub_[a-zA-Z0-9_-]{24}$" };
const language = {
  type: "string",
  maxLength: 255,
  pattern: "^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$",
};
const selection = {
  oneOf: [
    object(
      {
        mode: { const: "direct" },
        senderProfile: slug,
        policyRevision: number,
      },
      { resolvedLocale: language },
    ),
    object({
      mode: { const: "template" },
      senderProfile: slug,
      policyRevision: number,
      key: slug,
      contractVersion: number,
      contentVersion: number,
      requestedLocale: language,
      resolvedLocale: language,
    }),
  ],
};
const receipt = object({
  id: subId,
  acceptedAt: shared.schemas.Time,
  expiresAt: shared.schemas.Time,
  selection: ref("Selection"),
  recipients: {
    ...array(
      object({
        role: { enum: ["to", "cc", "bcc"] },
        index: { type: "integer", minimum: 0 },
        messageId: shared.schemas.MessageId,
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
queryFields.after.pattern = String.raw`^[a-z][a-z0-9_-]{0,63}\.(?:[1-9][0-9]{0,8}|1[0-9]{9}|20[0-9]{8}|21[0-3][0-9]{7}|214[0-6][0-9]{6}|2147[0-3][0-9]{5}|21474[0-7][0-9]{4}|214748[0-2][0-9]{3}|2147483[0-5][0-9]{2}|21474836[0-3][0-9]|214748364[0-7])$`;
const catalog = object(
  {
    scope: shared.schemas.Scope,
    templates: array(
      object(
        {
          key: slug,
          contractVersion: number,
          contentVersion: number,
          revision: number,
          action: { const: "publish" },
          name: str,
          class: {
            enum: senderClass.options,
          },
          variables: { type: "object" },
          locales: array(language),
          defaultLocale: language,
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
const common = ref;
const managed = structuredClone(catalog);
const summary = managed.properties.templates.items;
summary.properties.action = {
  enum: ["draft", "publish", "disable", "archive"],
};
summary.properties.publishedVersion = { oneOf: [number, { type: "null" }] };
summary.required.push("publishedVersion");
const stamp = { type: "string", format: "date-time" };
const preview = schema(direct);
preview.required.push("locale");
preview.anyOf = [{ required: ["text"] }, { required: ["html"] }];
const library = {
  oneOf: [
    managed,
    preview,
    object({
      history: array(
        object({
          revision: number,
          content: number,
          actor: str,
          action: summary.properties.action,
          recorded: stamp,
        }),
      ),
      more: boolean,
    }),
    object({ definition: ref("Design") }),
    object({
      key: slug,
      contractVersion: number,
      contentVersion: number,
      revision: number,
      action: summary.properties.action,
    }),
  ],
};
const errors =
  "bad_request unauthenticated forbidden missing cursor_expired conflict too_late oversized unsupported_media invalid_message quota_exceeded quota_request_too_large sender_unavailable template_unavailable invalid_asset asset_unavailable locale_unavailable contract_changed cancelled throttled unavailable".split(
    " ",
  );
const data = {
  openapi: "3.1.0",
  info: {
    title: "HodeConnect email",
    version: "2.2.0",
    description:
      "Check closed sender class enums for marketing before updating clients. Product backends use the assigned private HTTPS origin, client certificate, bearer credential and expected scope together. Only the disposable loopback lab omits mTLS. Requests are limited to 32 KiB except template-library (544 KiB).",
  },
  security: [{ bearer: [], clientCertificate: [] }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer" },
      clientCertificate: { type: "mutualTLS" },
    },
    headers: {
      RequestId: {
        description:
          "Opaque identifier of this HTTP request. Matches requestId in an error response.",
        required: true,
        schema: str,
      },
    },
    schemas: {
      Submission: submission,
      Receipt: receipt,
      Selection: selection,
      Catalog: catalog,
      Intent: { ...object({ key: key.schema }), additionalProperties: false },
      Problem: {
        ...object({ code: { enum: errors }, requestId: str }, { field: str }),
        additionalProperties: false,
      },
      TemplateResult: library,
      TemplateCommand: schema(actions),
      Asset: {
        ...schema(asset),
        description:
          "Development sink only. The full base64 JSON body must fit 32 KiB. Match filename extension and signature to the media type. Expiry must be in the future and at most 90 days away.",
      },
      Design: {
        ...schema(definition),
        description:
          "Maximum variable depth 5. Require unconditional fields, guard optional paths, use existing translations for fallback targets and static attribute-free markup for managed HTML. Preview excludes recipients and attachments.",
      },
    },
  },
  paths: {},
};
// Inline the shared response components for offline consumers.
function bundle(name) {
  if (Object.hasOwn(data.components.schemas, name)) return;
  const entry = shared.schemas[name];
  if (!entry) throw new Error("Missing response " + name);
  data.components.schemas[name] = entry;
  for (const [, child] of JSON.stringify(entry).matchAll(
    /#\/components\/schemas\/(\w+)/g,
  ))
    bundle(child);
}
bundle("Message");
bundle("EventPage");
const translations = data.components.schemas.Design.properties.translations;
translations.minProperties = 1;
translations.propertyNames = language;
const designFields = data.components.schemas.Design.properties;
designFields.fallbacks.propertyNames = language;
designFields.brand.properties.logo.pattern = String.raw`^(?:https://[^\s]+|cid:[a-zA-Z0-9_-]+)$`;
translations.additionalProperties.properties.blocks.items.properties.url.pattern = String.raw`^(?:https://[^\s]+|cid:[a-zA-Z0-9_-]+|\{\{[a-zA-Z][a-zA-Z0-9_.]*\}\})$`;
submission.properties.attachments.uniqueItems = true;
for (const field of ["to", "cc", "bcc"])
  submission.properties[field].uniqueItems = true;
data.components.schemas.Asset.examples = [
  {
    name: "receipt.pdf",
    type: "application/pdf",
    data: "JVBERi0xLjQKJSVFT0YK",
    expiresAt: "2030-01-01T00:00:00Z",
  },
];
translations.additionalProperties.anyOf = ["blocks", "text", "html"].map(
  (k) => ({ required: [k] }),
);
for (const operation of data.components.schemas.TemplateCommand.anyOf ??
  data.components.schemas.TemplateCommand.oneOf) {
  if (operation.properties.definition)
    operation.properties.definition = ref("Design");
  if (operation.properties.after)
    operation.properties.after = queryFields.after;
}
const requestIdHeader = {
  "X-Request-Id": { $ref: "#/components/headers/RequestId" },
};
function add(path, id, right, res, body, params = []) {
  const docs = meta.operations[id];
  const guide = docs["x-hodeconnect-console"];
  if (guide.permission !== right)
    throw new Error("Permission mismatch for " + id);
  const status = id === "submit" ? 202 : 200;
  const method = body || id === "cancel" ? "post" : "get";
  const entry = {
    operationId: id,
    description: docs.description + " Gereken yetki: " + right + ".",
    parameters: [scope, ...params],
    responses: {
      [status]: {
        description: status === 202 ? "Accepted" : "OK",
        headers: requestIdHeader,
        ...json(res),
      },
      default: {
        description: "Request error",
        headers: {
          ...requestIdHeader,
          "Retry-After": {
            description: "Minimum delay in seconds, when supplied",
            schema: number,
          },
        },
        ...json(ref("Problem")),
      },
    },
  };
  const statuses = [400, 401, 403, 429, 503];
  if (!["batch", "extensions"].includes(id)) statuses.push(404);
  if (body) statuses.push(413, 415);
  if (body && id !== "batch") statuses.push(422);
  if (
    [
      "submit",
      "library",
      "lookup",
      "cancel",
      "cancelSubmission",
      "capabilities",
      "validate",
    ].includes(id) ||
    path.endsWith("/cancel")
  )
    statuses.push(409);
  if (id === "events") statuses.push(410);
  for (const status of statuses) {
    const description = meta.common.errors[status];
    entry.responses[status] = { $ref: "#/components/responses/Error" + status };
    data.components.responses ??= {};
    data.components.responses["Error" + status] = {
      description,
      ...json(ref("Problem")),
      headers: {
        ...requestIdHeader,
        ...(status === 401 && {
          "WWW-Authenticate": { required: true, schema: { const: "Bearer" } },
        }),
        ...([429, 503].includes(status) && {
          "Retry-After": {
            description: "Minimum delay in seconds",
            required: status === 429,
            schema: number,
          },
        }),
      },
    };
  }
  if (id === "capabilities")
    entry.responses[200].headers = {
      ...requestIdHeader,
      "X-HodeConnect-Probe": {
        description: "UUID issued for pending and echoed on completion",
        schema: shared.parameters.Probe.schema.oneOf[1],
      },
    };

  if (body) entry.requestBody = { required: true, ...json(ref(body)) };
  entry.summary = docs.summary;
  entry["x-hodeconnect-console"] = guide;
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
  "Geçerli kimlik",
  object(
    {
      apiVersion: { const: 2 },
      scope: shared.schemas.Scope,
      credentialExpiresAt: { type: "string", format: "date-time" },
      policyRevision: number,
      rights: {
        ...array({
          enum: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
            "templates.manage",
          ],
        }),
        minItems: 1,
        uniqueItems: true,
      },
      content: array({ enum: ["direct", "template"] }),
      senders: array(
        object(
          {
            profile: slug,
            address: { type: "string", format: "email" },
            class: {
              enum: senderClass.options,
            },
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
    {
      classifications: {
        ...array(submission.properties.classification),
        minItems: 1,
        maxItems: 256,
      },
      oneClickOrigins: schema(origins.unwrap()),
      defaultProfile: slug,
      defaultAddress: { type: "string", format: "email" },
      validitySeconds: { ...number, maximum: 7776000 },
    },
  ),
  undefined,
  [
    {
      ...shared.parameters.Probe,
      description:
        "Start with pending, then repeat capabilities with the returned UUID using the same credential.",
    },
  ],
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
  ref("TemplateResult"),
  "TemplateCommand",
);
add(
  "assets",
  "upload",
  "messages.write",
  object({
    assetId: { type: "string", pattern: "^asset_[a-zA-Z0-9_-]{24}$" },
    state: { const: "quarantine" },
    expiresAt: stamp,
  }),
  "Asset",
);
add(
  "assets/{assetId}",
  "assetStatus",
  "messages.write",
  object({
    assetId: { type: "string", pattern: "^asset_[a-zA-Z0-9_-]{24}$" },
    state: { enum: ["quarantine", "ready", "revoked", "expired"] },
    expiresAt: stamp,
  }),
  undefined,
  [param("assetId", { type: "string", pattern: "^asset_[a-zA-Z0-9_-]{24}$" })],
);
data.components.schemas.Batch = object({
  items: {
    ...array(
      object({
        key: ref("IntentKey"),
        message: {
          description:
            "Supply a Submission. A present value is checked per item, including null or malformed content (422). Omitting message rejects the whole envelope (400).",
          "x-hodeconnect-item-schema": ref("Submission"),
        },
      }),
    ),
    minItems: 1,
    maxItems,
    description:
      "Unique keys per list. Invalid message content fails just that item. Each submission retains its original atomic recipient set.",
  },
});
data.components.schemas.IntentKey = {
  ...data.components.schemas.Intent.properties.key,
  description:
    "One durable intent key per item. Preserve the original key and message for reconciliation and bounded retries.",
};
const index = { type: "integer", minimum: 0, maximum: maxItems - 1 };
const itemError = object(
  {
    index,
    status: { enum: Object.keys(itemCodes).map(Number) },
    code: { enum: Object.values(itemCodes).flat() },
  },
  { field: str, retryAfter: number },
);
itemError.oneOf = Object.entries(itemCodes).map(([status, codes]) => ({
  properties: { status: { const: Number(status) }, code: { enum: codes } },
  ...(status === "429"
    ? { required: ["retryAfter"] }
    : { not: { required: ["retryAfter"] } }),
}));
data.components.schemas.BatchResponse = object({
  results: {
    ...array({
      oneOf: [
        object({ index, status: { const: 202 }, receipt: ref("Receipt") }),
        itemError,
      ],
    }),
    minItems: 1,
    maxItems,
    description:
      "One result per input in order, indexed from zero. A 202 receipt confirms admission only. Reconcile each original key on a missing or invalid response.",
  },
});
data.components.schemas.Extensions = object({
  notifications: {
    oneOf: [{ type: "null" }, { type: "string", pattern: "^[a-f0-9]{64}$" }],
    description:
      "Approved notification plan digest for a dedicated events.read credential. Null unless configured.",
  },
  scope: shared.schemas.Scope,
  batch: {
    description:
      "Null unless this writer may submit a batch. maxBytes applies to the entire UTF-8 body.",
    oneOf: [
      { type: "null" },
      object({ maxItems: { const: maxItems }, maxBytes: { const: maxBytes } }),
    ],
  },
});
add("extensions", "extensions", "Geçerli kimlik", ref("Extensions"));
add(
  "submissions/batch",
  "batch",
  "messages.write",
  ref("BatchResponse"),
  "Batch",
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
add(
  "messages/{id}/delivery",
  "delivery",
  "messages.read",
  object(
    {
      id: shared.schemas.MessageId,
      state: shared.schemas.Message.properties.state,
      cancellationRequested: boolean,
    },
    { providerAcceptedAt: stamp, deliveredAt: stamp },
  ),
  undefined,
  [param("id", shared.schemas.MessageId)],
);
add("messages/{id}", "status", "messages.read", common("Message"), undefined, [
  param("id", shared.schemas.MessageId),
]);
add(
  "messages/{id}/cancel",
  "cancel",
  "messages.cancel",
  common("Message"),
  undefined,
  [param("id", shared.schemas.MessageId)],
);
add("events", "events", "events.read", common("EventPage"), undefined, [
  query("after", shared.schemas.Cursor),
  query("limit", { ...number, maximum: 100, default: 50 }),
]);

data["x-hodeconnect-console"] = meta.common;
for (const methods of Object.values(data.paths))
  for (const op of Object.values(methods)) {
    const { examples } = meta.operations[op.operationId];
    const guide = op["x-hodeconnect-console"];
    if (examples) {
      const values =
        typeof examples === "string"
          ? meta.operations[examples].examples
          : examples;
      op.requestBody.content["application/json"].examples = values;
      guide.examples = Object.fromEntries(
        Object.entries(values).map(([id, item]) => [id, item.summary]),
      );
    }
  }
// Keep regex end anchors strict in validators whose $ accepts a trailing LF.
function strengthen(node) {
  if (!node || typeof node !== "object") return;
  if (node.description?.startsWith?.("Single line."))
    node.pattern = String.raw`^[^\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+$`;
  if (node.description?.startsWith?.("BCP 47")) node.pattern = language.pattern;
  if (node.propertyNames?.pattern?.startsWith?.(String.raw`^[A-Za-z]\w`))
    node.propertyNames.not = {
      enum: Object.getOwnPropertyNames(Object.prototype),
    };
  if (node.pattern?.endsWith?.("$")) node.pattern += String.raw`(?![\s\S])`;
  for (const child of Object.values(node)) strengthen(child);
}
const batchOp = data.paths["/v2/submissions/batch"].post;
batchOp["x-forbidden-headers"] = ["Idempotency-Key"];
batchOp.responses[200].content["application/json"].example = {
  results: [
    {
      index: 0,
      status: 202,
      receipt: {
        id: "sub_" + "a".repeat(24),
        acceptedAt: "2030-02-03T10:00:00Z",
        expiresAt: "2030-02-03T10:10:00Z",
        selection: {
          mode: "direct",
          senderProfile: "alerts",
          policyRevision: 1,
        },
        recipients: [
          {
            role: "to",
            index: 0,
            messageId: "msg_abcdefghijklmn0123456789",
            state: "queued",
            revision: 1,
          },
        ],
      },
    },
    { index: 1, status: 422, field: "/to", code: "invalid_message" },
  ],
};
data.paths["/v2/extensions"].get.responses[200].content[
  "application/json"
].example = {
  scope: "example/mail/backend/development",
  batch: { maxItems, maxBytes },
  notifications: null,
};
const vector = JSON.parse(
  readFileSync("contracts/notification-vector.json", "utf8"),
);
data.components.schemas.Notification = schema(notice);
data.webhooks = {
  deliveryEvent: {
    head: {
      operationId: "preflightNotification",
      summary:
        "Confirm acceptance of the relay certificate without delivering an event",
      description:
        "HEAD " +
        callbackPath +
        " over the same mutually authenticated TLS connection policy as POST. Return the SHA-256 digest of the authorized peer leaf certificate (DER) from the TLS stack. Do not enqueue work.",
      security: [{ clientCertificate: [] }],
      responses: {
        204: {
          description: "Client certificate accepted",
          headers: {
            "X-HodeConnect-Client-SHA256": {
              required: true,
              schema: { type: "string", pattern: "^[a-f0-9]{64}$" },
            },
          },
        },
        403: { description: "Client certificate refused" },
        default: { description: "Preflight failed" },
      },
    },
    post: {
      operationId: "receiveNotification",
      "x-hodeconnect-signature": {
        path: callbackPath,
        algorithm: "Ed25519",
        encoding: "base64url-unpadded",
        prefixUtf8: signatureContext,
        payload: "original-body-bytes",
        keyId: "SHA-256 SPKI DER lowercase hex",
        issuedAt: "Unix seconds",
        skewSeconds,
        maxBytes: maxNoticeBytes,
        vector,
      },
      summary: "Optional signed event notification",
      description:
        "POST " +
        callbackPath +
        " on the approved product endpoint only. Verify Ed25519 over the documented context and original bytes, then deduplicate and persist before acknowledging. Pull is authoritative.",
      security: [{ clientCertificate: [] }],
      parameters: [
        {
          name: "X-HodeConnect-Signature",
          in: "header",
          required: true,
          schema: { type: "string", pattern: "^[A-Za-z0-9_-]{86}$" },
        },
      ],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: ref("Notification"),
            example: JSON.parse(vector.rawBody),
          },
        },
      },
      responses: {
        204: { description: "Persisted or already processed" },
        400: { description: "Malformed notification" },
        403: { description: "Identity or signature refused" },
        413: { description: "Notification exceeds size limit" },
        429: { description: "Temporary refusal" },
        503: { description: "Temporary inability to persist the notification" },
        default: { description: "Delivery not acknowledged" },
      },
    },
  },
};
strengthen(data.components.schemas);
strengthen(data.paths);
strengthen(data.webhooks);
const file = "contracts/v2.openapi.json";
const output =
  JSON.stringify(data, null, 2).replaceAll(
    "#/$defs/",
    "#/components/schemas/Design/$defs/",
  ) + "\n";
if (process.argv.includes("--write")) writeFileSync(file, output);
else if (readFileSync(file, "utf8") !== output)
  throw new Error("Run node scripts/v2-contract.mjs --write");
