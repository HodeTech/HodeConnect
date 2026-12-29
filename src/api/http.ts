import { maxItems, maxBytes } from "../shared/batch.js";
import { batch, batchEnabled, publicField } from "./batch.js";
import { catalogQuery } from "../messaging/library.js";
import { createServer as secureServer } from "node:https";
import { binding, matchPeer, notificationApproval } from "../access/binding.js";
import { tlsConfig, workload, serverRenewal } from "../access/tls.js";
import { scopeHeader, previousScopeHeader } from "../shared/protocol.js";
import { Traffic } from "./traffic.js";
import { encodeParent } from "../observability/signals.js";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { validKey, validId, validCursor } from "./openapi.js";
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

const templateBytes = 544 * 1024;
function bad(): never {
  throw new Problem(400, "bad_request");
}
export async function body(
  req: IncomingMessage,
  max = maxBytes,
  maxDepth = 12,
) {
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
  return decode(Buffer.concat(chunks), maxDepth);
}
export function checkHeaders(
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
      path !== "/v2/capabilities" ||
      (ticket !== "pending" &&
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          ticket,
        )))
  )
    bad();
  return { path, query, ticket };
}
export function eventPage(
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
export function messageRoute(
  path: string | undefined,
  method: string | undefined,
  store: Store,
  caller: ReturnType<typeof authenticate>,
  need: (right: Right) => void,
) {
  const get = method === "GET",
    post = method === "POST";
  const match = /^\/v2\/messages\/([^/]+)(\/cancel|\/delivery)?$/.exec(
    path ?? "",
  );
  const id = match?.[1];
  if (validId(id)) {
    if (get && !match?.[2]) {
      need("messages.read");
      return store.get(caller, id);
    }
    if (get && match?.[2] === "/delivery") {
      need("messages.read");
      return store.delivery(caller, id);
    }
    if (post && match?.[2] === "/cancel") {
      need("messages.cancel");
      return store.cancel(caller, id);
    }
  }
  throw new Problem(404, "missing");
}
function templateFilters(query: string | undefined) {
  const params = new URLSearchParams(query);
  for (const k of params.keys()) if (params.getAll(k).length !== 1) bad();
  const filters = catalogQuery.safeParse(Object.fromEntries(params));
  if (!filters.success) bad();
  return filters.data;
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
    const { id, response: result } = await store.probe(caller, ticket, false);
    res.setHeader("X-HodeConnect-Probe", id);
    return result;
  }
  if (path === "/v2/capabilities") return store.describeV2(caller);
  if (path === "/v2/extensions") {
    const caps = await store.describeV2(caller);
    return {
      scope: caps.scope,
      notifications: notificationApproval(caller),
      batch:
        caps.senders.length && batchEnabled(caller)
          ? { maxItems, maxBytes }
          : null,
    };
  }
  if (path === "/v2/templates") {
    return store.templatesV2(caller, templateFilters(query));
  }
  const file = /^\/v2\/assets\/(asset_[a-zA-Z0-9_-]{24})$/.exec(path ?? "");
  if (file) return store.assetStatusV2(caller, file[1]!);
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
  if (path === "/v2/events") {
    need("events.read");
    return eventPage(query, store, caller);
  }
  return messageRoute(path, "GET", store, caller, need);
}
export async function route(
  req: IncomingMessage,
  res: ServerResponse,
  caller: ReturnType<typeof authenticate>,
  store: Store,
  parent?: string,
  charge: (extra: number) => void = () => {},
  item?: (status: number, code?: string) => void,
) {
  if (!req.url?.startsWith("/v2/")) throw new Problem(404, "missing");
  if (req.headers["if-match"] !== undefined) bad();
  if (caller.key.apiVersion !== 2 || !checkHeaders(req, caller))
    throw new Problem(403, "forbidden");
  const { key } = caller;
  const need = (right: Right) => {
    if (!key.scopes.includes(right)) throw new Problem(403, "forbidden");
  };
  const target = parseTarget(req);
  const { path, query } = target;
  if (
    query !== undefined &&
    path !== "/v2/events" &&
    !(path === "/v2/templates" && req.method === "GET")
  )
    bad();
  if (path === "/v2/submissions/batch" && req.method === "POST") {
    if (!batchEnabled(caller)) throw new Problem(403, "forbidden");
    if (req.headers["idempotency-key"] !== undefined) bad();
    return batch(
      // The envelope adds an object, the items array and one item wrapper.
      await body(req, maxBytes, 15),
      store,
      caller,
      parent,
      charge,
      () => res.destroyed,
      item,
    );
  }
  return handleMessageRequest(req, res, caller, store, need, target, parent);
}
export function requireEmpty(req: IncomingMessage) {
  if (
    req.headers["idempotency-key"] !== undefined ||
    req.headers["transfer-encoding"] ||
    Number(req.headers["content-length"] ?? 0) > 0
  )
    bad();
}
async function handleMessageRequest(
  req: IncomingMessage,
  res: ServerResponse,
  caller: ReturnType<typeof authenticate>,
  store: Store,
  need: (right: Right) => void,
  target: ReturnType<typeof parseTarget>,
  parent?: string,
) {
  const { path } = target;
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
  if (post && intent === undefined) {
    switch (path) {
      case "/v2/messages/validate":
        need("messages.write");
        return store.submitV2(caller, await body(req));
      case "/v2/submissions/lookup":
      case "/v2/submissions/cancel":
        need(path.endsWith("/cancel") ? "messages.cancel" : "messages.read");
        return store.lookupV2(
          caller,
          lookupKey(await body(req)),
          path.endsWith("/cancel"),
        );
      case "/v2/template-library":
        need("templates.manage");
        return store.editV2(caller, await body(req, templateBytes));
      case "/v2/assets":
        need("messages.write");
        return store.uploadV2(caller, await body(req));
    }
  }
  requireEmpty(req);
  if (get) return readRoute(res, store, caller, need, target);
  return messageRoute(path, req.method, store, caller, need);
}
function lookupKey(raw: unknown) {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("key" in raw) ||
    Object.keys(raw).length !== 1 ||
    !validKey(raw.key)
  )
    bad();
  return raw.key;
}
function respondError(
  req: IncomingMessage,
  res: ServerResponse,
  requestId: string,
  error: unknown,
) {
  let reason:
    "budget" | "paused" | "commercial" | "quota" | "throttled" | undefined;
  const p = error instanceof Problem ? error : new Problem(503, "unavailable");
  if (!req.complete) {
    res.setHeader("Connection", "close");
    req.resume();
  }
  if (p.status === 503 && !(error instanceof Problem))
    console.error("HodeConnect request failed", requestId);
  if (p.status === 401) res.setHeader("WWW-Authenticate", "Bearer");
  if (p.status === 429) reason = p.code === "throttled" ? "throttled" : "quota";
  if (p.status === 503) reason = p.reason;
  if (p.retryAfter || p.status === 429)
    res.setHeader("Retry-After", p.retryAfter ?? 1);
  res.statusCode = p.status;
  res.end(
    JSON.stringify({ code: p.code, requestId, field: publicField(p.field) }),
  );
  return reason;
}
export function transport(dispatch: typeof route) {
  return function serve(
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
      let reason:
        "budget" | "paused" | "commercial" | "quota" | "throttled" | undefined;
      const requestId = opaque("req");
      const observed = obs?.request(req.method, req.url, requestId);
      res.setHeader("X-Request-Id", requestId);
      res.setHeader("Content-Type", "application/json");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      try {
        const source = req.socket.remoteAddress ?? "unknown";
        releaseSource = sources.acquire(source);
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
            await dispatch(
              req,
              res,
              caller,
              store,
              encodeParent(observed?.span),
              (extra) => {
                sources.charge(source, extra, keys, caller.key.sha256);
              },
              observed?.item,
            ),
          ),
        );
      } catch (error) {
        reason = respondError(req, res, requestId, error);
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
    function secure(dir: string) {
      const settings = tlsConfig(dir);
      const api = secureServer({ ...options, ...settings }, handle);
      const renew = serverRenewal(settings, (x) => api.setSecureContext(x));
      const timer = setInterval(() => {
        try {
          renew(tlsConfig(dir));
        } catch {
          console.error("TLS server renewal held");
        }
      }, 60000);
      timer.unref();
      api.once("close", () => clearInterval(timer));
      return api;
    }
    const api = tlsDir ? secure(tlsDir) : createServer(options, handle);
    api.maxConnections = 256;
    api.keepAliveTimeout = 5000;
    return api;
  };
}
export const server = transport(route);
