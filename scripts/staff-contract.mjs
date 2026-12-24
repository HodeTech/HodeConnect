import { writeFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { z } from "zod";
import { envelope } from "../dist/src/staff/service.js";
const scope = "hodetech/sample/backend/development";
const operation = "664700d4-ef1a-411e-9883-dd98fbd01083",
  target = "664700d4-ef1a-411e-9883-dd98fbd01088";
const examples = Object.fromEntries(
  [
    { action: "profile" },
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
    { action: "accept", target, scope, revision: 2 },
    { action: "switch", scope },
    { action: "close", target },
    { action: "result", id: target },
  ].map((command, i) => [
    command.action,
    {
      value: envelope.parse({
        scope: command.action === "accept" ? null : scope,
        command,
        ...("target" in command || command.action === "switch"
          ? { operation: operation.slice(0, -1) + i }
          : {}),
      }),
    },
  ]),
);
const responses = {
  200: {
    description: "Profile, page, session, action or operation result",
    content: {
      "application/json": {
        schema: { type: "object" },
        example: { state: "requested", revision: 1, id: target },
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
  423: "Writes held",
  429: "Retry later",
  503: "Unavailable, reconcile any write",
}))
  responses[status] = {
    description,
    content: { "application/json": { example: { error: Number(status) } } },
  };
const redirect = {
  responses: {
    303: { description: "Continue in the browser at the fixed destination" },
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
              "extend",
              "switch",
              "request",
              "decide",
              "accept",
              "cancel",
              "suspend",
              "remove",
              "pause",
              "revoke",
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
const doc = {
  openapi: "3.1.0",
  info: { title: "HodeConnect private staff", version: "1.0.0" },
  components: {
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "__Host-hc" },
    },
  },
  paths: {
    "/staff/v1/login": {
      get: {
        responses: {
          ...redirect.responses,
          429: responses[429],
          503: responses[503],
        },
      },
    },
    "/staff/v1/callback": { get: redirect },
    "/staff/v1/command": {
      post: {
        security: [{ session: [] }],
        parameters: [
          {
            in: "header",
            name: "X-Staff",
            required: true,
            schema: { const: "1" },
          },
          {
            in: "header",
            name: "X-CSRF",
            description: "Use the profile value on every subsequent request",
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
