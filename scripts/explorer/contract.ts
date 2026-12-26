import { readFileSync } from "node:fs";
import { stringify } from "yaml";
import { plan, prepare } from "./steps.js";
const contract = new URL("../../../contracts/v2.openapi.json", import.meta.url);
// Documentation and declarative before/after rules are part of the public contract.
// The server still independently restricts paths, methods, headers and credentials.
export function consoleContract(source: string) {
  const spec = JSON.parse(source);
  if (spec.info.version !== "2.0.0")
    throw new Error("Expected the email contract");
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!path.startsWith("/v2/")) throw new Error("Unexpected operation");
    for (const op of Object.values(
      item as Record<string, Record<string, unknown>>,
    )) {
      if (!op.operationId) continue;
      const guide = op["x-hodeconnect-console"] as {
        before: object;
        after: object;
      };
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
