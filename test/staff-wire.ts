import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { Service } from "../src/staff/service.js";

const doc = JSON.parse(readFileSync("contracts/staff.openapi.json", "utf8"));
const success = doc.paths["/staff/v1/command"].post.responses[200];
const ajv = new Ajv2020({
  strict: false,
  ownProperties: true,
  inlineRefs: false,
});
formats.default(ajv, { mode: "full" });
ajv.addSchema({ components: doc.components }, "staff");
export const responseMap: Record<string, { $ref: string }> =
  success["x-command-responses"];
export function responseFor(action: string) {
  const ref = responseMap[action]?.$ref;
  const check = ref && ajv.getSchema("staff" + ref);
  if (!check) throw new Error("Missing staff response for " + action);
  return check;
}

// Check synthetic service results as the browser receives them. Do not
// serialize the private cookie or print the request or returned values.
export class CheckedService extends Service {
  static readonly failures = new Set<string>();
  override async execute(token: string, raw: unknown) {
    const result = await super.execute(token, raw);
    const {
      command: { action },
    } = raw as { command: { action: string } };
    const check = responseFor(action);
    // Wire semantics matter here. Dates become strings and absent fields
    // disappear, unlike an in-memory clone.
    const wire = JSON.stringify(result.body);
    if (!check(JSON.parse(wire))) {
      const error = check.errors?.[0];
      CheckedService.failures.add(
        action + " " + error?.instancePath + " " + error?.message,
      );
    }
    return result;
  }
}
