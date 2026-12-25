import { readFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { validCapabilities } from "../../src/api/openapi.js";
import { plan, prepare, editorJSON, evaluate } from "./steps.js";

const contracts = new URL("../../../contracts/", import.meta.url);
const prose = z.string().trim().min(1).max(2048);
const dictionary = z.record(prose, prose);
const operation = z.strictObject({
  summary: prose,
  description: prose,
  responses: z.record(
    z.string(),
    z.strictObject({
      description: prose,
      content: z
        .strictObject({
          "application/json": z.strictObject({
            example: z.strictObject({
              project: prose,
              application: prose,
              recipientLimitPerHour: z.int().positive(),
            }),
          }),
        })
        .optional(),
    }),
  ),
  "x-hodeconnect-console": z.strictObject({
    hint: prose,
    permission: prose,
    fields: dictionary,
    usage: dictionary.optional(),
    variables: dictionary.optional(),
    before: z.record(z.string(), z.unknown()),
    after: z.record(z.string(), z.unknown()),
    beforeHint: prose.optional(),
    sandbox: z
      .strictObject({
        description: prose,
        success: prose,
        hint: prose,
        fields: dictionary,
        usage: dictionary,
        errors: dictionary,
      })
      .optional(),
    examples: dictionary.optional(),
  }),
});
// Support one root update. No general JSONPath, executable script, external
// document resolution, changes to paths, response shapes or authorization.
const overlay = z.strictObject({
  overlay: z.literal("1.0.0"),
  extends: z.literal("./openapi.yaml"),
  info: z.strictObject({ title: prose, version: prose }),
  actions: z.tuple([
    z.strictObject({
      target: z.literal("$"),
      update: z.strictObject({
        "x-hodeconnect-console": z.strictObject({
          authorization: prose,
          trace: prose,
          help: z.array(prose).min(1),
        }),
        paths: z.record(
          z.string(),
          z.partialRecord(z.enum(["get", "post"]), operation),
        ),
      }),
    }),
  ]),
});

function sameKeys(actual: object, expected: string[]) {
  if (
    Object.keys(actual).length !== expected.length ||
    expected.some((key) => !Object.hasOwn(actual, key))
  )
    throw new OverlayMismatch(
      "Console overlay missing " +
        expected.filter((k) => !Object.hasOwn(actual, k)).join(",") +
        " extra " +
        Object.keys(actual)
          .filter((k) => !expected.includes(k))
          .map((k) => k.replace(/[^a-zA-Z0-9./{}_-]/g, "?").slice(0, 60))
          .slice(0, 8)
          .join(","),
    );
}
export class OverlayMismatch extends Error {}
export function consoleContract(source: string) {
  const update = overlay.parse(parse(source)).actions[0].update;
  const spec = parse(readFileSync(new URL("openapi.yaml", contracts), "utf8"));
  sameKeys(update.paths, Object.keys(spec.paths));
  spec["x-hodeconnect-console"] = update["x-hodeconnect-console"];
  const variables = new Map<string, string>();
  collectVariables();
  for (const [path, methods] of Object.entries(update.paths)) {
    const base = spec.paths[path];
    sameKeys(
      methods,
      Object.keys(base).filter((key) => key !== "parameters"),
    );
    for (const [method, patch] of Object.entries(methods)) {
      if (!patch) throw new Error("Missing operation");
      applyOperation(path, method, patch);
    }
  }
  spec.paths = Object.fromEntries(
    Object.keys(update.paths).map((path) => [path, spec.paths[path]]),
  );
  return spec;

  function collectVariables() {
    for (const item of Object.values(update.paths))
      for (const op of Object.values(item)) {
        if (!op) throw new Error("Missing operation");
        for (const name of Object.keys(
          op["x-hodeconnect-console"].after.save ?? {},
        ))
          variables.set(name, "sample");
      }
  }
  function applyOperation(
    path: string,
    method: string,
    patch: z.infer<typeof operation>,
  ) {
    const op = spec.paths[path][method];
    const meta = patch["x-hodeconnect-console"];
    op.summary = patch.summary;
    op.description = patch.description;
    op["x-hodeconnect-console"] = meta;
    patchResponses();
    const { fields, samples } = requestExamples();
    checkResponses();
    for (const sample of samples)
      prepare(editorJSON(meta.before), fields, sample, variables, {
        now: 0,
        uuid: "sample",
      });

    function patchResponses() {
      sameKeys(
        patch.responses,
        Object.keys(op.responses).filter((key) => key !== "default"),
      );
      for (const [code, text] of Object.entries(patch.responses)) {
        op.responses[code].description = text.description;
        if (text.content) {
          if (op.operationId !== "getCapabilities" || code !== "200")
            throw new Error("Expected capabilities example");
          const example = Object.assign(
            op.responses[code].content["application/json"].example,
            text.content["application/json"].example,
          );
          if (!validCapabilities(example))
            throw new Error("Invalid capabilities example");
        }
      }
    }
    function requestExamples() {
      const fields: Record<string, string> = {
        "headers.Accept": "application/json",
      };
      for (const parameter of op.parameters ?? [])
        if (parameter.in === "query") fields["params." + parameter.name] = "";
      if (path.includes("{messageId}")) fields["params.messageId"] = "";
      const samples: (string | undefined)[] = [];
      if (op.requestBody) {
        fields["headers.Content-Type"] = "application/json";
        const examples = op.requestBody.content["application/json"].examples;
        sameKeys(meta.examples ?? {}, Object.keys(examples));
        for (const [name, summary] of Object.entries(meta.examples!)) {
          const { externalValue } = examples[name];
          if (!/^\.\/examples\/[a-z0-9-]+\.json$/.test(externalValue))
            throw new Error("Expected a local fixture");
          const body = readFileSync(new URL(externalValue, contracts), "utf8");
          examples[name] = { summary, value: JSON.parse(body) };
          samples.push(body);
        }
      } else {
        if (meta.examples) throw new Error("Unexpected request examples");
        samples.push(undefined);
      }
      return { fields, samples };
    }
    function checkResponses() {
      const program = plan(editorJSON(meta.after), variables);
      for (const code of Object.keys(op.responses).filter((k) =>
        /^2\d\d$/.test(k),
      )) {
        const response = op.responses[code];
        const body = response.content["application/json"].example;
        const headers = Object.fromEntries(
          Object.keys(response.headers ?? {}).map((name) => [
            name.toLowerCase(),
            "sample",
          ]),
        );
        if (
          !evaluate(
            program,
            { status: Number(code), body, headers },
            new Map(variables),
          ).every((r) => r.pass)
        )
          throw new OverlayMismatch(
            "Console example checks failed for " + op.operationId + " " + code,
          );
      }
    }
  }
}

export type AmazonContext = {
  scope: string;
  region: string;
  sender: string;
  daily: number;
};
export function consoleFiles(
  api: string,
  amazon?: AmazonContext,
  senderDefaults?: Record<string, string>,
) {
  // Only explicit model/download requests read files. Rebuild all inputs
  // together so editing a linked example never leaves stale cached bytes.
  return (path: string): [string, string] | undefined => {
    if (path !== "/model.json" && path !== "/openapi.yaml") return;
    const source = readFileSync(
      new URL("openapi.console.overlay.yaml", contracts),
      "utf8",
    );
    const spec = consoleContract(source);
    if (amazon) {
      const [, project, application, environment] = amazon.scope.split("/");
      const submit = spec.paths["/v1/messages"].post;
      const content = submit.requestBody.content["application/json"];
      const { incident } = content.examples;
      content.examples = { incident };
      incident.value.to = { address: "" };
      incident.value.template.locale = "tr-TR";
      const controls = submit["x-hodeconnect-console"];
      controls.examples = { incident: controls.examples.incident };
      const sandbox = controls.sandbox;
      if (!sandbox) throw new OverlayMismatch("Missing sandbox guide");
      submit.description = sandbox.description;
      submit.responses["202"].description = sandbox.success;
      controls.beforeHint = sandbox.hint;
      controls.fields = { ...sandbox.fields, ...sandbox.errors };
      controls.usage = sandbox.usage;
      spec.components.schemas.ConsoleProblem = {
        type: "object",
        required: ["code", "requestId"],
        properties: {
          code: {
            type: "string",
            enum: [
              "console_session_required",
              "recipient_not_allowed",
              "ses_busy",
              "ses_not_ready",
              "demo_contract_invalid",
              "demo_unavailable",
              "bad_request",
              "missing",
              "forbidden",
              "unsupported_media",
              "oversized",
            ],
          },
          requestId: { type: "string", format: "uuid" },
        },
      };
      spec["x-hodeconnect-console"].proxyProblem = {
        $ref: "#/components/schemas/ConsoleProblem",
      };
      const capabilities = spec.paths["/v1/capabilities"].get;
      Object.assign(capabilities["x-hodeconnect-console"].after.expect, {
        "body.project": project,
        "body.environment": environment,
        "body.application": application,
      });
      delete capabilities.responses["200"].content["application/json"].example;
      spec.servers = [{ url: api }];
    }
    return path === "/model.json"
      ? [
          "application/json",
          JSON.stringify({ api, spec, amazon, senderDefaults }),
        ]
      : ["application/yaml", stringify(spec, { lineWidth: 0 })];
  };
}
