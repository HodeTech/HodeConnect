import { catalogQuery } from "../messaging/library.js";
import { createServer as secureServer } from "node:https";
import { binding, matchPeer } from "../access/binding.js";
import { tlsConfig, workload } from "../access/tls.js";
import { scopeHeader, previousScopeHeader } from "../shared/protocol.js";
import { libraryRoute } from "./library.js";
import { Traffic } from "./traffic.js";
import { encodeParent } from "../observability/signals.js";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { submission, validKey, validId, validCursor } from "./openapi.js";
import { Problem } from "../messages/model.js";
import { decode } from "../shared/json.js";
import type { Observability } from "../observability/metrics.js";
import {
  type App,
  type Right,
  authenticate,
  scope,
} from "../access/registry.js";
import { Store } from "../storage/store.js";
import { opaque } from "../access/vault.js";

const max = 32768;
function bad(): never {
  throw new Problem(400, "bad_request");
}
async function body(req: IncomingMessage) {
  if (
    !/^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?$/i.test(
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
  return decode(Buffer.concat(chunks));
}
function checkHeaders(
  req: IncomingMessage,
  caller: ReturnType<typeof authenticate>,
) {
  for (const header of [
    "authorization",
    "x-hodeconnect-probe",
    "content-type",
    "idempotency-key",
    "content-encoding",
    "host",
    scopeHeader,
    previousScopeHeader,
    "if-match",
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
  const current = req.headers[scopeHeader],
    previous = req.headers[previousScopeHeader];
  if (current !== undefined && previous !== undefined) bad();
  const expected = current ?? previous;
  if (
    (caller.app.environment === "production" || binding(caller.app)) &&
    !current
  )
    throw new Problem(403, "forbidden");
  if (expected !== undefined && expected !== scope(caller.app))
    throw new Problem(403, "forbidden");
  return current;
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
      !["/v1/capabilities", "/v1/templates", "/v2/capabilities"].includes(
        path ?? "",
      ) ||
      (ticket === "pending"
        ? path !== "/v1/capabilities" && path !== "/v2/capabilities"
        : !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
            ticket,
          )))
  )
    bad();
  return { path, query, ticket };
}
function eventPage(
  query: string | undefined,
  store: Store,
  caller: ReturnType<typeof authenticate>,
) {
  const params = new URLSearchParams(query);
  for (const k of params.keys())
    if (!["after", "limit"].includes(k) || params.getAll(k).length !== 1) bad();
  const limit = params.get("limit") ?? "50";
  const after = params.get("after") ?? undefined;
  if (
    !/^([1-9]\d?|100)$/.test(limit) ||
    (after !== undefined && !validCursor(after))
  )
    bad();
  return store.events(caller, after, Number(limit));
}
function messageRoute(
  path: string | undefined,
  method: string | undefined,
  store: Store,
  caller: ReturnType<typeof authenticate>,
  need: (right: Right) => void,
) {
  const get = method === "GET",
    post = method === "POST";
  const match = /^\/v[12]\/messages\/([^/]+)(\/cancel)?$/.exec(path ?? "");
  const id = match?.[1];
  if (validId(id)) {
    if (get && !match?.[2]) {
      need("messages.read");
      return store.get(caller, id);
    }
    if (post && match?.[2]) {
      need("messages.cancel");
      return store.cancel(caller, id);
    }
  }
  throw new Problem(404, "missing");
}
async function readRoute(
  res: ServerResponse,
  store: Store,
  caller: ReturnType<typeof authenticate>,
  need: (right: Right) => void,
  target: ReturnType<typeof parseTarget>,
) {
  const { path, query, ticket } = target;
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
  if (path === "/v2/capabilities") return store.describeV2(caller);
  if (path === "/v2/templates") {
    const params = new URLSearchParams(query);
    for (const k of params.keys()) if (params.getAll(k).length !== 1) bad();
    const filters = catalogQuery.safeParse(Object.fromEntries(params));
    if (!filters.success) bad();
    return store.templatesV2(caller, filters.data);
  }
  const detail =
    /^\/v2\/templates\/([a-z][a-z0-9_-]{0,63})\/([1-9]\d{0,9})$/.exec(
      path ?? "",
    );
  if (detail) {
    const contractVersion = Number(detail[2]);
    if (contractVersion > 2147483647) bad();
    return store.templatesV2(caller, undefined, {
      key: detail[1]!,
      contractVersion,
    });
  }
  if (path === "/v1/capabilities") return store.describe(caller);
  if (path === "/v1/templates") {
    need("messages.write");
    return store.templates(caller);
  }
  if (path === "/v1/events" || path === "/v2/events") {
    need("events.read");
    return eventPage(query, store, caller);
  }
  return messageRoute(path, "GET", store, caller, need);
}
async function route(
  req: IncomingMessage,
  res: ServerResponse,
  caller: ReturnType<typeof authenticate>,
  store: Store,
  parent?: string,
) {
  const currentScope = checkHeaders(req, caller);
  const { key } = caller;
  const need = (right: Right) => {
    if (!key.scopes.includes(right)) throw new Problem(403, "forbidden");
  };
  const { path, query, ticket } = parseTarget(req);
  const v2 = !!path?.startsWith("/v2/");
  if (v2 !== (key.apiVersion === 2) || (v2 && !currentScope))
    throw new Problem(403, "forbidden");
  if (
    path === "/v1/template-library" ||
    path?.startsWith("/v1/template-library/")
  ) {
    if (!currentScope) throw new Problem(403, "forbidden");
    return libraryRoute(req, res, caller, store, () => body(req));
  }
  if (
    query !== undefined &&
    path !== "/v1/events" &&
    path !== "/v2/events" &&
    !(path === "/v2/templates" && req.method === "GET")
  )
    bad();
  const post = req.method === "POST";
  const get = req.method === "GET";
  const intent = req.headers["idempotency-key"];
  if (post && path === "/v2/messages") {
    need("messages.write");
    if (!validKey(intent)) bad();
    const receipt = await store.submitV2(
      caller,
      await body(req),
      intent,
      parent,
    );
    res.statusCode = 202;
    return receipt;
  }
  if (post && v2 && intent === undefined) {
    if (path === "/v2/messages/validate") {
      need("messages.write");
      return store.submitV2(caller, await body(req));
    }
    if (
      path === "/v2/submissions/lookup" ||
      path === "/v2/submissions/cancel"
    ) {
      const raw = await body(req);
      if (
        !raw ||
        typeof raw !== "object" ||
        !("key" in raw) ||
        Object.keys(raw).length !== 1 ||
        !validKey(raw.key)
      )
        bad();
      return store.lookupV2(caller, raw.key, path.endsWith("/cancel"));
    }

    if (path === "/v2/template-library")
      return store.editV2(caller, await body(req));
    if (path === "/v2/assets") return store.uploadV2(caller, await body(req));
  }
  if (post && path === "/v1/messages") {
    need("messages.write");
    if (!validKey(intent)) bad();
    const payload = submission(await body(req));
    const result = await store.submit(caller, payload, intent, parent);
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
  if (get) return readRoute(res, store, caller, need, { path, query, ticket });
  return messageRoute(path, req.method, store, caller, need);
}
// Object keys in record-shaped inputs belong to the caller. Return the
// containing field, never user-provided label, variable or translation keys.
function publicField(field: string | undefined) {
  if (!field?.startsWith("/")) return field;
  const parts = field.split("/");
  const dynamic = parts.findIndex((part) =>
    [
      "labels",
      "translations",
      "fallbacks",
      "properties",
      "variables",
      "forms",
    ].includes(part),
  );
  return dynamic < 0 ? field : parts.slice(0, dynamic + 1).join("/");
}
function respondError(
  req: IncomingMessage,
  res: ServerResponse,
  requestId: string,
  error: unknown,
  keyAcquired: boolean,
) {
  let reason: "budget" | "paused" | "quota" | "throttled" | undefined;
  const p = error instanceof Problem ? error : new Problem(503, "unavailable");
  if (!req.complete) {
    res.setHeader("Connection", "close");
    req.resume();
  }
  if (p.status === 503 && !(error instanceof Problem))
    console.error("HodeConnect request failed", requestId);
  if (p.status === 401) res.setHeader("WWW-Authenticate", "Bearer");
  if (p.status === 429) reason = keyAcquired ? "quota" : "throttled";
  if (p.status === 503) reason = p.reason;
  if (p.retryAfter) res.setHeader("Retry-After", p.retryAfter);
  res.statusCode = p.status;
  res.end(
    JSON.stringify({ code: p.code, requestId, field: publicField(p.field) }),
  );
  return reason;
}
export function server(
  apps: App[],
  store: Store,
  obs?: Pick<Observability, "request">,
  tlsDir?: string,
  sources = new Traffic(256, 500, 64),
  keys = new Traffic(1024, 250, 32),
) {
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    let releaseSource: (() => void) | undefined,
      releaseKey: (() => void) | undefined;
    let authenticatedApp: App | undefined;
    let reason: "budget" | "paused" | "quota" | "throttled" | undefined;
    const requestId = opaque("req");
    const observed = obs?.request(req.method, req.url, requestId);
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    try {
      releaseSource = sources.acquire(req.socket.remoteAddress ?? "unknown");
      const caller: import("../access/registry.js").Caller = authenticate(
        apps,
        req.headers.authorization,
        store.clock(),
      );
      if (tlsDir) {
        caller.peer = workload(req);
        if (!matchPeer(caller, caller.peer, store.clock()))
          throw new Problem(403, "forbidden");
      }
      authenticatedApp = caller.app;
      releaseKey = keys.acquire(caller.key.sha256);
      res.end(
        JSON.stringify(
          await route(req, res, caller, store, encodeParent(observed?.span)),
        ),
      );
    } catch (error) {
      reason = respondError(req, res, requestId, error, !!releaseKey);
    } finally {
      releaseKey?.();
      releaseSource?.();
      observed?.finish(res.statusCode, authenticatedApp, reason);
    }
  };
  const options = {
    requestTimeout: 15000,
    headersTimeout: 10000,
    maxHeaderSize: 8192,
    connectionsCheckingInterval: 1000,
  };
  const api = tlsDir
    ? secureServer({ ...options, ...tlsConfig(tlsDir) }, handle)
    : createServer(options, handle);
  api.maxConnections = 256;
  api.keepAliveTimeout = 5000;
  return api;
}
