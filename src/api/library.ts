import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse } from "yaml";
import type { Caller } from "../access/registry.js";
import { Problem } from "../messages/model.js";
import type { Store } from "../storage/store.js";
import type { Command } from "../storage/editor.js";

const { components } = parse(
  readFileSync(
    new URL("../../../contracts/templates.openapi.yaml", import.meta.url),
    "utf8",
  ),
);
const ajv = new Ajv2020({ strict: false, ownProperties: true });
function check<A extends Command["action"]>(action: A, name: string) {
  type Input = Omit<Extract<Command, { action: A }>, "action" | "expected">;
  const valid = ajv.compile<Input>({
    components,
    $ref: "#/components/schemas/" + name,
  });
  return (value: unknown) => {
    if (!valid(value)) throw new Problem(422, "invalid_template");
    return { ...value, action };
  };
}
const create = check("create", "Create");
const preview = check("preview", "Preview");
const save = check("save", "Save");
const publish = check("publish", "Publish");

function bad(): never {
  throw new Problem(400, "bad_request");
}
function number(value: string) {
  if (!/^[1-9][0-9]{0,9}$/.test(value) || Number(value) > 2147483647) bad();
  return Number(value);
}
function expected(req: IncomingMessage) {
  const value = req.headers["if-match"];
  if (value === undefined) throw new Problem(428, "revision_required");
  const m = /^"([0-9]+)"$/.exec(value);
  if (!m) bad();
  return number(m[1]!);
}
async function command(
  req: IncomingMessage,
  body: () => Promise<unknown>,
): Promise<Command> {
  const [path, query] = req.url!.split("?");
  const [, id, suffix, version] =
    /^\/v1\/template-library(?:\/((?:custom\.)?[a-z][a-z0-9-]{0,47})(?:\/(versions|history|publish|disable|preview)(?:\/([0-9]+))?)?)?$/.exec(
      path!,
    ) ?? [];
  const get = req.method === "GET",
    post = req.method === "POST",
    del = req.method === "DELETE";
  if (
    (!id && path !== "/v1/template-library") ||
    (version && suffix !== "versions")
  )
    bad();
  if (query !== undefined && !(get && suffix === "history")) bad();
  if (
    (get || suffix === "preview" || !id) &&
    req.headers["if-match"] !== undefined
  )
    bad();
  if (
    (!post || suffix === "disable") &&
    (req.headers["transfer-encoding"] ||
      Number(req.headers["content-length"] ?? 0) > 0)
  )
    bad();
  if (!id) {
    if (get) return { action: "list" };
    if (post) return create(await body());
  } else if (get) {
    if (!suffix) return { action: "get", id };
    if (suffix === "history") {
      if (query === undefined) return { action: "history", id };
      if (!query.startsWith("before=")) bad();
      return { action: "history", id, before: number(query.slice(7)) };
    }
    if (suffix === "versions" && version)
      return { action: "version", id, version: number(version) };
  } else if (del && !suffix)
    return { action: "delete", id, expected: expected(req) };
  else if (post && !version) {
    if (suffix === "preview") return { ...preview(await body()), id };
    if (suffix === "versions")
      return { expected: expected(req), ...save(await body()), id };
    if (suffix === "publish")
      return { expected: expected(req), ...publish(await body()), id };
    if (suffix === "disable")
      return { action: "disable", id, expected: expected(req) };
  }
  throw new Problem(404, "missing");
}

export async function libraryRoute(
  req: IncomingMessage,
  res: ServerResponse,
  caller: Caller,
  store: Store,
  body: () => Promise<unknown>,
) {
  if (
    !req.headers["x-hodemail-expected-scope"] ||
    !caller.key.scopes.includes("templates.manage")
  )
    throw new Problem(403, "forbidden");
  if (req.headers["idempotency-key"] !== undefined) bad();
  const result = await store.library(caller, await command(req, body));
  if ("revision" in result) res.setHeader("ETag", '"' + result.revision + '"');
  return result;
}
