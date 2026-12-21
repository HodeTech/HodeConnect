import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  decode,
  Problem,
  submission,
  validKey,
  validId,
  validCursor,
} from "./contract.js";
import {
  type App,
  type Right,
  authenticate,
  capabilities,
} from "./settings.js";
import { Store } from "./store.js";
import { opaque } from "./vault.js";

const max = 32768;
function bad(): never {
  throw new Problem(400, "bad_request");
}
async function body(req: IncomingMessage) {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] ?? "",
    ) ||
    req.headers["content-encoding"]
  )
    throw new Problem(415, "unsupported_media");
  if (Number(req.headers["content-length"]) > max)
    throw new Problem(413, "oversized");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) bad();
    size += chunk.length;
    if (size > max) throw new Problem(413, "oversized");
    chunks.push(chunk);
  }
  return submission(decode(Buffer.concat(chunks)));
}
async function route(
  req: IncomingMessage,
  res: ServerResponse,
  apps: App[],
  store: Store,
) {
  for (const header of [
    "authorization",
    "content-type",
    "idempotency-key",
    "content-encoding",
    "host",
  ]) {
    if ((req.headersDistinct[header]?.length ?? 0) > 1) bad();
  }
  for (const k of [
    "x-organization",
    "x-tenant-id",
    "x-project-id",
    "x-application-id",
    "x-environment",
    "x-provider",
  ])
    if (req.headers[k] !== undefined) bad();
  const caller = authenticate(apps, req.headers.authorization, store.clock());
  const { app, key } = caller;
  const need = (right: Right) => {
    if (!key.scopes.includes(right)) throw new Problem(403, "forbidden");
  };
  const raw = req.url ?? "";
  if (!raw.startsWith("/") || raw.includes("#")) bad();
  const [path, query] = raw.split("?", 2);
  if (
    raw.indexOf("?") !== raw.lastIndexOf("?") ||
    (query !== undefined && path !== "/v1/events")
  )
    bad();
  const post = req.method === "POST";
  const get = req.method === "GET";
  const intent = req.headers["idempotency-key"];
  if (post && path === "/v1/messages") {
    need("messages.write");
    if (!validKey(intent)) bad();
    const payload = await body(req);
    authenticate(apps, req.headers.authorization, store.clock());
    const result = await store.submit(app, payload, intent);
    res.statusCode = 202;
    res.setHeader("Location", "/v1/messages/" + result.id);
    return result;
  }
  if (
    intent !== undefined ||
    req.headers["transfer-encoding"] ||
    Number(req.headers["content-length"] ?? 0) > 0
  )
    bad();
  if (get && path === "/v1/capabilities") return capabilities(caller);
  if (get && path === "/v1/events") {
    need("events.read");
    const params = new URLSearchParams(query);
    for (const k of params.keys())
      if (!["after", "limit"].includes(k) || params.getAll(k).length !== 1)
        bad();
    const limit = params.get("limit") ?? "50";
    const after = params.get("after") ?? undefined;
    if (
      !/^([1-9][0-9]?|100)$/.test(limit) ||
      (after !== undefined && !validCursor(after))
    )
      bad();
    return store.events(app, after, Number(limit));
  }
  const match = /^\/v1\/messages\/([^/]+)(\/cancel)?$/.exec(path ?? "");
  const id = match?.[1];
  if (validId(id)) {
    if (get && !match?.[2]) {
      need("messages.read");
      return store.get(app, id);
    }
    if (post && match?.[2]) {
      need("messages.cancel");
      return store.cancel(app, id);
    }
  }
  throw new Problem(404, "missing");
}
export function server(apps: App[], store: Store) {
  return createServer(
    { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 8192 },
    async (req, res) => {
      const requestId = opaque("req");
      res.setHeader("X-Request-Id", requestId);
      res.setHeader("Content-Type", "application/json");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      try {
        res.end(JSON.stringify(await route(req, res, apps, store)));
      } catch (error) {
        const p =
          error instanceof Problem ? error : new Problem(503, "unavailable");
        if (!req.complete) {
          res.setHeader("Connection", "close");
          req.resume();
        }
        if (p.status === 503)
          console.error("HodeMail request failed", requestId);
        if (p.status === 401) res.setHeader("WWW-Authenticate", "Bearer");
        if (p.retryAfter) res.setHeader("Retry-After", p.retryAfter);
        res.statusCode = p.status;
        res.end(JSON.stringify({ code: p.code, requestId, field: p.field }));
      }
    },
  );
}
