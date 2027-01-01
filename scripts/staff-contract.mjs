import { writeFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { staffResponses } from "./staff-responses.mjs";
import { z } from "zod";
import { commercialRights } from "../dist/src/access/commercial.js";
import { templateAction } from "../dist/src/platform/plan.js";
import { destination } from "../dist/src/messaging/submission.js";
import { envelope } from "../dist/src/staff/service.js";
const scope = "hodetech/sample/backend/development";
const operation = "664700d4-ef1a-411e-9883-dd98fbd01083",
  target = "664700d4-ef1a-411e-9883-dd98fbd01088";
const examples = Object.fromEntries(
  [
    { action: "applicationStatus" },
    { action: "stop", confirm: scope, reason: "OPS-101", revision: "2" },
    {
      action: "probe",
      confirm: scope,
      reason: "OPS-102",
      revision: "2",
      key: "a".repeat(64),
    },
    {
      action: "certificate",
      confirm: scope,
      reason: "OPS-103",
      revision: "2",
      key: "b".repeat(64),
    },
    {
      action: "applicationSave",
      subject: scope,
      confirm: scope,
      revision: 0,
      reason: "OPS-3",
      submit: false,
      spec: {
        name: "Sample",
        team: "Platform",
        backup: "Operations",
        purpose: "Newsletter",
        provision: {
          senders: [
            {
              profile: "news",
              address: "news@example.org",
              class: "marketing",
            },
          ],
          rights: [...commercialRights],
        },
        route: "sink",
        grants: [],
        keys: [],
        copies: false,
        apiVersion: 2,
      },
    },
    {
      action: "usage",
      start: "2026-12-01T00:00:00Z",
      end: "2026-12-03T00:00:00Z",
      interval: "hour",
      basis: "sent",
      zone: "UTC",
    },
    { action: "simulate", rules: [] },
    {
      action: "quota",
      revision: 0,
      confirm: scope,
      reason: "OPS-34",
      rules: [],
    },
    { action: "designRead", op: { action: "list" } },
    {
      action: "designWrite",
      confirm: scope,
      reason: "OPS-35",
      op: { action: "publish", key: "report", contractVersion: 1, revision: 1 },
    },
    {
      action: "trialSend",
      confirm: scope,
      reason: "OPS-36",
      intent: target,
      body: {
        to: [{ address: "reader@example.org" }],
        content: { subject: "Report", text: "Ready" },
      },
    },
    { action: "controls" },
    { action: "pause", revision: "0", confirm: scope, reason: "OPS-104" },
    {
      action: "revoke",
      revision: "0",
      key: "b".repeat(64),
      confirm: scope,
      reason: "OPS-105",
    },
    { action: "overview", days: 7 },
    { action: "trace", days: 7, recipient: "reader@example.org" },
    { action: "find", id: "msg_" + "a".repeat(24) },
    {
      action: "trial",
      body: {
        to: [{ address: "reader@example.org" }],
        content: { subject: "Report", text: "Ready" },
      },
    },
    { action: "profile" },
    { action: "extend" },
    { action: "members", status: "all", search: "" },
    { action: "approvals" },
    { action: "audit" },
    {
      action: "request",
      target,
      revision: 0,
      role: "support",
      reason: "OPS-12",
      until: null,
    },
    { action: "decide", target, revision: 1, approve: true, reason: "OPS-12" },
    { action: "accept", target, scope, revision: 1 },
    {
      action: "assign",
      target,
      role: "support",
      until: null,
      revision: 0,
      reason: "OPS-18",
    },
    {
      action: "requestRole",
      target,
      role: "operations",
      revision: 1,
      reason: "OPS-19",
    },
    { action: "withdraw", target, revision: 1, reason: "OPS-20" },
    { action: "decline", target, scope, revision: 1 },
    { action: "cancel", target, revision: 1, reason: "OPS-21" },
    { action: "suspend", target, revision: 1, reason: "OPS-22" },
    { action: "remove", target, revision: 1, reason: "OPS-23" },
    { action: "report", finance: true, days: 7 },
    { action: "switch", scope },
    { action: "close", target },
    { action: "result", id: target },
    { action: "providers", days: 7 },
    {
      action: "providerSave",
      reason: "OPS-12",
      confirm: scope,
      revision: 0,
      baseline: "a".repeat(64),
      config: {
        primary: "primary",
        overrides: [],
        zoho: { name: "EU", senders: ["a".repeat(64)] },
      },
    },
    {
      action: "providerCheck",
      alternate: true,
      slot: "a".repeat(64),
      revision: 1,
      expiresAt: "2030-01-01T00:05:00Z",
    },
    {
      action: "providerTest",
      alternate: true,
      slot: "a".repeat(64),
      revision: 1,
      expiresAt: "2030-01-01T00:05:00Z",
      reason: "OPS-12",
      confirm: scope,
    },
    { action: "routeCheck", profile: "receipts" },
    {
      action: "routeChange",
      profile: "receipts",
      target: "zoho-test",
      candidate: "a".repeat(64),
      confirm: scope,
      reason: "OPS-12",
      revision: 0,
    },
  ].map((command, i) => [
    command.action,
    {
      value: envelope.parse({
        scope,
        command,
        ...("confirm" in command ||
        "target" in command ||
        ["switch", "extend"].includes(command.action)
          ? {
              operation:
                operation.slice(0, -2) + i.toString(16).padStart(2, "0"),
            }
          : {}),
      }),
    },
  ]),
);
for (const name of ["accept", "decline"])
  examples[name + "WithoutMembership"] = {
    value: envelope.parse({ ...examples[name].value, scope: null }),
  };
const responses = {
  200: {
    description:
      "Use command.action to select x-command-responses. A repeated operation can return a compact receipt or its stored state. A 200 response alone does not imply application.",
    content: {
      "application/json": {
        examples: {
          request: {
            value: {
              state: "approved",
              revision: 1,
              id: target,
              membership: 0,
              previous: null,
              role: "support",
            },
          },
          extend: { value: { state: "applied" } },
          result: { value: { state: "pending", result: null } },
          trialSend: {
            value: {
              id: "sub_" + "b".repeat(24),
              recipients: [{ messageId: "msg_" + "a".repeat(24) }],
            },
          },
          applicationSave: {
            value: { phase: "draft", revision: 1, digest: "a".repeat(64) },
          },
        },
      },
    },
  },
};
for (const [status, description] of Object.entries({
  400: "Invalid JSON",
  401: "Sign in",
  403: "Permission denied or fresh sign-in required",
  404: "No visible record",
  409: "Operation or membership conflict",
  412: "Refresh revision",
  413: "Body too large",
  422: "Invalid command",
  423: "Writes held. Field publication identifies a commercial binding lock until expiry, including check mode and paused delivery.",
  429: "Retry later",
  503: "Unavailable, reconcile any write",
}))
  responses[status] = {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["error"],
          additionalProperties: false,
          properties: {
            error: { const: Number(status) },
            field: { type: "string" },
          },
        },
        example: {
          error: Number(status),
          ...(["403", "409", "422", "423"].includes(status)
            ? {
                field: {
                  403: "reauth",
                  409: "last",
                  422: "day",
                  423: "publication",
                }[status],
              }
            : {}),
        },
      },
    },
  };
for (const code of [429, 503])
  responses[code].headers = {
    "Retry-After": { required: true, schema: { type: "integer", const: 30 } },
  };
responses[200].headers = {
  "Set-Cookie": {
    description: "Session rotated or cleared when applicable",
    schema: { type: "string" },
  },
};
const redirect = {
  responses: {
    303: {
      headers: {
        Location: {
          required: true,
          schema: { type: "string", format: "uri-reference" },
        },
        "Set-Cookie": { required: true, schema: { type: "string" } },
      },
      description:
        "Continue in the browser. Callback redirects to / on success or /#login-failed after authentication failure.",
    },
  },
};
const schema = {
  ...z.toJSONSchema(envelope, { io: "input" }),
  if: {
    properties: {
      command: {
        properties: {
          action: {
            enum: [
              "close",
              "applicationSave",
              "designWrite",
              "trialSend",
              "quota",
              "routeChange",
              "providerSave",
              "providerTest",
              "extend",
              "switch",
              "request",
              "assign",
              "requestRole",
              "withdraw",
              "decline",
              "decide",
              "accept",
              "cancel",
              "suspend",
              "remove",
              "pause",
              "revoke",
              "stop",
              "certificate",
              "probe",
              "create",
              "save",
              "publish",
              "disable",
              "delete",
            ],
          },
        },
      },
    },
  },
  then: { required: ["operation"] },
  else: { not: { required: ["operation"] } },
};
// The archived test harness shares the internal envelope parser only.
for (const group of schema.properties.command.anyOf) {
  for (const variant of group.oneOf) {
    if (variant.properties.action.const === "trace") {
      variant.anyOf = [{ required: ["sender"] }, { required: ["recipient"] }];
      Object.assign(
        variant.properties.recipient,
        z.toJSONSchema(destination, { io: "input", target: "openapi-3.0" }),
      );
      variant.description =
        "Administrator only. Exact mailbox or configured sender. Both filters must match when supplied. Recipient search requires a mounted scope-specific lookup key.";
    }
  }
  group.oneOf = group.oneOf.filter(
    ({ properties: { action } }) =>
      !(action.enum ?? [action.const]).every(templateAction),
  );
  for (const variant of group.oneOf) {
    const { properties } = variant;
    const action = properties.action.const;
    if (action === "trial" || action === "trialSend")
      properties.body = { $ref: "#/components/schemas/Submission" };
    if (action === "designRead" || action === "designWrite") {
      for (const variant of properties.op.oneOf) {
        if (variant.properties.definition)
          variant.properties.definition = {
            $ref: "#/components/schemas/Design",
          };
      }
    }
    if (action !== "applicationSave") continue;
    const spec = properties.spec;
    spec.description =
      "Marketing senders require a dedicated application, four separate rights (write, read, cancel and events), no copies, and sink in development or ses-production in production. On submission an empty keys list is reserved for closed creation (subject differs from session scope). Installed commercial publication requires all four keys. The server checks scope equality. An unexpired check or active commercial binding holds edits, including drafts, with 423 publication so renewals can read the archived request.";
    spec.required.push("apiVersion");
    spec.properties.keys.uniqueItems = true;
    spec.properties.grants.maxItems = 0;
    for (const key of ["day", "second", "monthlyMicros"])
      delete spec.properties[key];
    const commercialSender = { properties: { class: { const: "marketing" } } };
    const requiredRights = {
      uniqueItems: true,
      allOf: commercialRights.map((right) => ({ contains: { const: right } })),
    };
    properties.spec = {
      ...spec,
      if: {
        required: ["provision"],
        properties: {
          provision: {
            properties: { senders: { contains: commercialSender } },
          },
        },
      },
      then: {
        properties: {
          route: { enum: ["sink", "ses-production"] },
          copies: { const: false },
          provision: {
            properties: {
              senders: { items: commercialSender },
              rights: requiredRights,
            },
          },
        },
      },
    };
    variant.allOf = [
      {
        if: { properties: { spec: properties.spec.if } },
        then: {
          oneOf: [
            ["development", "sink"],
            ["production", "ses-production"],
          ].map(([environment, route]) => ({
            properties: {
              subject: { pattern: "/" + environment + "$" },
              spec: { properties: { route: { const: route } } },
            },
          })),
          if: { properties: { submit: { const: true } } },
          then: {
            properties: {
              spec: {
                properties: {
                  keys: { anyOf: [{ maxItems: 0 }, requiredRights] },
                },
              },
            },
          },
        },
      },
    ];
  }
}
schema.if.properties.command.properties.action.enum =
  schema.if.properties.command.properties.action.enum.filter(
    (x) => !templateAction(x),
  );
const product = JSON.parse(readFileSync("contracts/v2.openapi.json", "utf8"));
const { schemas, byAction, success } = staffResponses(product, schema);
const checkedAt = "2027-01-01T00:00:05.000Z";
const idle = {
  expected: 0,
  running: 0,
  observed: "2027-01-01T00:00:00.000Z",
  healthy: true,
};
const overview = { start: idle.observed, end: checkedAt, apps: [] };
schemas.OverviewResponse.examples = [
  overview,
  { ...overview, platform: null },
  {
    ...overview,
    platform: {
      operation: "8900cae7-3c08-4858-90aa-e09900bbdd5b",
      generation: 1,
      image: "a".repeat(64),
      environment: "production",
      phase: "committed",
      api: idle,
      worker: idle,
      intake: idle,
      verified: true,
      checkedAt,
      alarm: null,
      backup: null,
      provider: null,
    },
  },
];
responses[200].content["application/json"].schema = success;
responses[200]["x-command-responses"] = byAction;
const doc = {
  openapi: "3.1.0",
  info: {
    title: "HodeConnect private staff",
    version: "1.7.0",
    description:
      "Check closed sender class enums for marketing before updating clients.",
  },
  components: {
    schemas,
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "__Host-hc" },
    },
  },
  paths: {
    "/staff/v1/login": {
      get: {
        responses: {
          ...redirect.responses,
          403: responses[403],
          429: responses[429],
          503: responses[503],
        },
      },
    },
    "/staff/v1/callback": { get: redirect },
    "/staff/v1/command": {
      post: {
        description:
          "Only administrators in the management scope receive platform health on overview. Null means unavailable or rejected. checkedAt is server UTC. Expire after 30 seconds from the oldest role observation, including request time. A null or unverified report cannot authorize actions. Same-origin browser requests only. Use X-CSRF for every action except profile. Limit 40000 UTF-8 bytes, or 552 KiB for authenticated designRead, designWrite and providerSave. Forwarded trial messages and design operations must fit their REST v2 endpoint.",
        security: [{ session: [] }],
        parameters: [
          {
            in: "header",
            name: "Origin",
            required: true,
            description: "Exact HTTPS origin of the staff portal",
            schema: { type: "string", format: "uri" },
          },
          {
            in: "header",
            name: "X-Staff",
            required: true,
            schema: { const: "1" },
          },
          {
            in: "header",
            name: "X-CSRF",
            description:
              "Omit only for profile bootstrap. Use the profile value on every subsequent request.",
            "x-required-except-actions": ["profile"],
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              examples,
              schema,
            },
          },
        },
        responses,
      },
    },
  },
};
const file = "contracts/staff.openapi.json";
const bytes = JSON.stringify(doc, null, 2) + "\n";
if (process.argv[2] === "write") writeFileSync(file, bytes);
else assert.equal(readFileSync(file, "utf8"), bytes);
