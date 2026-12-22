import { readFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { validCapabilities } from "../../src/api/openapi.js";
import { plan, prepare, editorJSON } from "./steps.js";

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
    throw Error("Console overlay and OpenAPI disagree");
}
export function consoleContract(source: string) {
  const update = overlay.parse(parse(source)).actions[0].update;
  const spec = parse(readFileSync("contracts/openapi.yaml", "utf8"));
  sameKeys(update.paths, Object.keys(spec.paths));
  spec["x-hodeconnect-console"] = update["x-hodeconnect-console"];
  const variables = new Map<string, string>();
  for (const item of Object.values(update.paths))
    for (const op of Object.values(item)) {
      if (!op) throw Error("Missing operation");
      for (const name of Object.keys(
        op["x-hodeconnect-console"].after.save ?? {},
      ))
        variables.set(name, "sample");
    }
  for (const [path, methods] of Object.entries(update.paths)) {
    const base = spec.paths[path];
    sameKeys(
      methods,
      Object.keys(base).filter((key) => key !== "parameters"),
    );
    for (const [method, patch] of Object.entries(methods)) {
      if (!patch) throw Error("Missing operation");
      const op = base[method];
      const meta = patch["x-hodeconnect-console"];
      op.summary = patch.summary;
      op.description = patch.description;
      op["x-hodeconnect-console"] = meta;
      sameKeys(
        patch.responses,
        Object.keys(op.responses).filter((key) => key !== "default"),
      );
      for (const [code, text] of Object.entries(patch.responses)) {
        op.responses[code].description = text.description;
        if (text.content) {
          if (op.operationId !== "getCapabilities" || code !== "200")
            throw Error("Expected capabilities example");
          const example = Object.assign(
            op.responses[code].content["application/json"].example,
            text.content["application/json"].example,
          );
          if (!validCapabilities(example))
            throw Error("Invalid capabilities example");
        }
      }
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
            throw Error("Expected a local fixture");
          const body = readFileSync(
            "contracts/" + externalValue.slice(2),
            "utf8",
          );
          examples[name] = { summary, value: JSON.parse(body) };
          samples.push(body);
        }
      } else {
        if (meta.examples) throw Error("Unexpected request examples");
        samples.push(undefined);
      }
      plan(editorJSON(meta.after), variables);
      for (const sample of samples)
        prepare(editorJSON(meta.before), fields, sample, variables, {
          now: 0,
          uuid: "sample",
        });
    }
  }
  spec.paths = Object.fromEntries(
    Object.keys(update.paths).map((path) => [path, spec.paths[path]]),
  );
  return spec;
}

export function consoleFiles(api: string) {
  let previous: string | undefined;
  const files = new Map<string, [string, string]>();
  return (path: string) => {
    if (path !== "/model.json" && path !== "/openapi.yaml") return;
    const source = readFileSync(
      "contracts/openapi.console.overlay.yaml",
      "utf8",
    );
    if (source !== previous) {
      const spec = consoleContract(source);
      const yaml = stringify(spec, { lineWidth: 0 });
      files.set("/model.json", [
        "application/json",
        JSON.stringify({ api, spec }),
      ]);
      files.set("/openapi.yaml", ["application/yaml", yaml]);
      previous = source;
    }
    return files.get(path);
  };
}
