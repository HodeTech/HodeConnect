// Frozen loopback harness for the pre-cutover ledger, schema and delivery tests.
// No application, console or release entry point imports this adapter.
import type { IncomingMessage, ServerResponse } from "node:http";
import { Problem } from "../../src/messages/model.js";
import type { Caller, Right } from "../../src/access/registry.js";
import type { Store } from "../../src/storage/store.js";
import { submission, validKey } from "../../src/api/openapi.js";
import { libraryRoute } from "./library.js";
import {
  transport,
  body,
  checkHeaders,
  eventPage,
  messageRoute,
  requireEmpty,
  route,
} from "../../src/api/http.js";

function bad(): never {
  throw new Problem(400, "bad_request");
}
function parseTarget(req: IncomingMessage) {
  const raw = req.url ?? "";
  if (!raw.startsWith("/") || raw.includes("#")) bad();
  const [path, query] = raw.split("?", 2);
  if (raw.indexOf("?") !== raw.lastIndexOf("?")) bad();
  const ticket = req.headers["x-hodeconnect-probe"];
  if (
    ticket !== undefined &&
    (typeof ticket !== "string" ||
      req.method !== "GET" ||
      !["/v1/capabilities", "/v1/templates"].includes(path ?? "") ||
      (ticket === "pending"
        ? path !== "/v1/capabilities"
        : !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
            ticket,
          )))
  )
    bad();
  return { path, query, ticket };
}

async function archived(
  req: IncomingMessage,
  res: ServerResponse,
  caller: Caller,
  store: Store,
  parent?: string,
) {
  if (req.url?.startsWith("/v2/"))
    return route(req, res, caller, store, parent);
  const current = checkHeaders(req, caller);
  if (caller.key.apiVersion) throw new Problem(403, "forbidden");
  const need = (right: Right) => {
    if (!caller.key.scopes.includes(right)) throw new Problem(403, "forbidden");
  };
  const { path, query, ticket } = parseTarget(req);
  if (
    path === "/v1/template-library" ||
    path?.startsWith("/v1/template-library/")
  ) {
    if (!current) throw new Problem(403, "forbidden");
    return libraryRoute(req, res, caller, store, () => body(req));
  }
  if (query !== undefined && path !== "/v1/events") bad();
  if (req.method === "POST" && path === "/v1/messages") {
    need("messages.write");
    const intent = req.headers["idempotency-key"];
    if (!validKey(intent)) bad();
    const payload = submission(await body(req));
    const result = await store.submit(caller, payload, intent, parent);
    res.statusCode = 202;
    res.setHeader("Location", "/v1/messages/" + result.id);
    return result;
  }

  return readOrCancel(req, res, caller, store, need, { path, query, ticket });
}

async function readOrCancel(
  req: IncomingMessage,
  res: ServerResponse,
  caller: Caller,
  store: Store,
  need: (right: Right) => void,
  { path, query, ticket }: ReturnType<typeof parseTarget>,
) {
  requireEmpty(req);
  if (req.method === "GET") {
    if (typeof ticket === "string") {
      const templates = path === "/v1/templates";
      const { id, response: result } = await store.probe(
        caller,
        ticket,
        templates,
      );
      res.setHeader("X-HodeConnect-Probe", id);
      return result;
    }
    if (path === "/v1/capabilities") return store.describe(caller);
    if (path === "/v1/templates") {
      need("messages.write");
      return store.templates(caller);
    }
    if (path === "/v1/events") {
      need("events.read");
      return eventPage(query, store, caller);
    }
  }
  return messageRoute(
    path?.replace(/^\/v1\//, "/v2/"),
    req.method,
    store,
    caller,
    need,
  );
}
export const server = transport(archived);
