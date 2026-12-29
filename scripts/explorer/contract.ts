import { readFileSync } from "node:fs";
import { z } from "zod";
import { stringify } from "yaml";
import { plan, prepare } from "./steps.js";
const contract = new URL("../../../contracts/v2.openapi.json", import.meta.url);
const text = z.string().trim().min(1);
const labels = z.record(text, text).refine((x) => Object.keys(x).length > 0);
const common = z.strictObject({
  errors: labels,
  authorization: text,
  trace: text,
  help: z.array(text).nonempty(),
});
const metadata = z.strictObject({
  hint: text,
  permission: text,
  fields: labels,
  before: z.record(text, z.unknown()),
  after: z.record(text, z.unknown()),
  examples: labels.optional(),
});
function readGuide(op: Record<string, unknown>) {
  const guide = metadata.parse(op["x-hodeconnect-console"]);
  for (const p of z
    .array(z.object({ in: text, name: text }))
    .parse(op.parameters)) {
    if (
      ["query", "path"].includes(p.in) &&
      !Object.hasOwn(guide.fields, p.name)
    )
      throw new Error("Missing console field");
  }
  if (op.requestBody) {
    const parsed = z
      .object({
        content: z.object({
          "application/json": z.object({
            examples: z.record(
              text,
              z.object({ summary: text, value: z.object({}) }),
            ),
          }),
        }),
      })
      .parse(op.requestBody);
    const samples = parsed.content["application/json"].examples;
    if (
      !guide.examples ||
      Object.keys(samples).length !== Object.keys(guide.examples).length ||
      Object.entries(samples).some(
        ([id, v]) => guide.examples?.[id] !== v.summary,
      )
    )
      throw new Error("Missing console example");
  }
  return guide;
}
// Documentation and declarative before/after rules are part of the public contract.
// The server still independently restricts paths, methods, headers and credentials.
export function consoleContract(source: string) {
  const spec = JSON.parse(source);
  if (spec.info.version !== "2.1.0")
    throw new Error("Expected the email contract");
  common.parse(spec["x-hodeconnect-console"]);
  const ids = new Set<string>();
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!path.startsWith("/v2/")) throw new Error("Unexpected operation");
    for (const op of Object.values(
      item as Record<string, Record<string, unknown>>,
    )) {
      const id = text.parse(op.operationId);
      if (ids.has(id)) throw new Error("Duplicate operation");
      ids.add(id);
      const guide = readGuide(op);
      plan(JSON.stringify(guide.after), new Map());
      if (Object.keys(guide.before).length)
        prepare(
          JSON.stringify(guide.before),
          {},
          '{"reference":"example"}',
          new Map(),
          { uuid: "sample", now: 0 },
        );
    }
  }
  return spec;
}
export function consoleFiles(api: string, editing: boolean) {
  return (path: string): [string, string] | undefined => {
    if (path !== "/model.json" && path !== "/openapi.yaml") return;
    const spec = consoleContract(readFileSync(contract, "utf8"));
    if (path === "/openapi.yaml") return ["application/yaml", stringify(spec)];
    delete spec.paths["/v2/assets"];
    delete spec.paths["/v2/assets/{assetId}"];
    if (!editing) delete spec.paths["/v2/template-library"];
    return ["application/json", JSON.stringify({ api, spec })];
  };
}
