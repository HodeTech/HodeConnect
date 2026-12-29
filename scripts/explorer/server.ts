import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { consoleFiles } from "./contract.js";
import { accepts, formats } from "./steps.js";
import { digest, registry, scope } from "../../src/access/registry.js";

// Never inject the server-side application token into
// HTML, accept a target URL from the browser or follow an upstream redirect.
export function allowed(method: string, path: string) {
  if (method === "GET")
    return (
      path === "/v2/capabilities" ||
      path === "/v2/extensions" ||
      /^\/v2\/(?:events|templates)(?:\?[A-Za-z0-9_.~*=&%+-]*)?$/.test(path) ||
      /^\/v2\/templates\/[a-z][a-z0-9_-]{0,63}\/[1-9]\d{0,9}$/.test(path) ||
      /^\/v2\/messages\/msg_[A-Za-z0-9_-]{16,64}(?:\/delivery)?$/.test(path)
    );
  return (
    method === "POST" &&
    ([
      "/v2/messages",
      "/v2/submissions/batch",
      "/v2/messages/validate",
      "/v2/submissions/lookup",
      "/v2/submissions/cancel",
      "/v2/template-library",
    ].includes(path) ||
      /^\/v2\/messages\/msg_[A-Za-z0-9_-]{16,64}\/cancel$/.test(path))
  );
}
async function payload(req: IncomingMessage, max: number) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > max) return;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

type Stop = (status: number, code: string) => void;

function invalidDemoHeaders(req: IncomingMessage) {
  return (
    req.headers["x-hodeconnect-demo"] !== "1" ||
    (req.method === "POST" && req.headers.origin === undefined) ||
    (req.headers["sec-fetch-site"] &&
      req.headers["sec-fetch-site"] !== "same-origin")
  );
}
function sameOrigin(req: IncomingMessage) {
  const host = "127.0.0.1:" + req.socket.localPort;
  const origin = "http://127.0.0.1:" + req.socket.localPort;
  return (
    req.socket.localAddress === "127.0.0.1" &&
    req.socket.remoteAddress === "127.0.0.1" &&
    req.headers.host === host &&
    req.headersDistinct.host?.length === 1 &&
    (req.headers.origin === undefined || req.headers.origin === origin)
  );
}

async function relay(result: Response, res: ServerResponse, stop: Stop) {
  const data = await result.text();
  if (
    !/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(
      result.headers.get("content-type") ?? "",
    )
  )
    return stop(502, "demo_unavailable");
  for (const key of [
    "x-request-id",
    "retry-after",
    "location",
    "www-authenticate",
  ]) {
    const value = result.headers.get(key);
    if (value) res.setHeader(key, value);
  }
  res.writeHead(result.status).end(data);
}

export function createExplorer(
  input: unknown,
  token: string,
  port = 3100,
  editor?: string,
) {
  const api = "http://127.0.0.1:" + port;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Expected a local API port");
  const app = registry([input])[0]!;
  const writer = app.credentials[0];
  if (
    scope(app) !== "hodetech/sample/backend/development" ||
    app.route.type !== "sink" ||
    !app.enabled ||
    writer?.apiVersion !== 2 ||
    writer.scopes.includes("templates.manage") ||
    writer.sha256 !== digest(token) ||
    app.credentials.length !== (editor ? 2 : 1) ||
    (editor &&
      !app.credentials.some(
        (c) =>
          c.apiVersion === 2 &&
          c.sha256 === digest(editor) &&
          c.scopes[0] === "templates.manage",
      ))
  )
    throw new Error("Expected the local sample sink");
  const contract = consoleFiles(api, !!editor);
  const files = new Map<string, [string, string]>([
    [
      "/",
      [
        "text/html",
        readFileSync(
          new URL("../../../scripts/explorer/index.html", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/scripts/integration/results.js",
      [
        "text/javascript",
        readFileSync(
          new URL("../integration/results.js", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/src/shared/batch.js",
      [
        "text/javascript",
        readFileSync(
          new URL("../../src/shared/batch.js", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/app.js",
      [
        "text/javascript",
        readFileSync(
          new URL("../../../scripts/explorer/app.js", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/forms.js",
      [
        "text/javascript",
        readFileSync(
          new URL("../../../scripts/explorer/forms.js", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/guide.js",
      [
        "text/javascript",
        readFileSync(
          new URL("../../../scripts/explorer/guide.js", import.meta.url),
          "utf8",
        ),
      ],
    ],
    [
      "/steps.js",
      [
        "text/javascript",
        readFileSync(new URL("./steps.js", import.meta.url), "utf8"),
      ],
    ],
    [
      "/style.css",
      [
        "text/css",
        readFileSync(
          new URL("../../../scripts/explorer/style.css", import.meta.url),
          "utf8",
        ),
      ],
    ],
  ]);

  function serveFile(path: string, res: ServerResponse, stop: Stop) {
    let file = files.get(path);
    if (!file) {
      try {
        file = contract(path);
      } catch (error) {
        stop(503, "demo_contract_invalid");
        return true;
      }
    }
    if (!file) return false;
    if (path === "/openapi.yaml")
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="hodeconnect-openapi.yaml"',
      );
    res.setHeader("Content-Type", file[0] + "; charset=utf-8");
    res.end(file[1]);
    return true;
  }
  async function requestData(req: IncomingMessage, stop: Stop, path: string) {
    const headers: Record<string, string> = {
      authorization:
        "Bearer " + (path === "/v2/template-library" ? editor : token),
      "X-HodeConnect-Expected-Scope": scope(app),
    };
    const accept = req.headers.accept ?? "application/json";
    if (!accepts.includes(accept)) return stop(400, "bad_request");
    headers.accept = accept;

    if (req.method === "POST" && !path.startsWith("/v2/messages/msg_")) {
      return postData(req, stop, path, headers);
    } else if (
      req.headers["transfer-encoding"] ||
      Number(req.headers["content-length"] ?? 0) > 0
    )
      return stop(400, "bad_request");
    return { headers, body: undefined };
  }
  async function postData(
    req: IncomingMessage,
    stop: Stop,
    path: string,
    headers: Record<string, string>,
  ) {
    const format = req.headers["content-type"];
    if (!format || !formats.includes(format))
      return stop(415, "unsupported_media");
    const max = path === "/v2/template-library" ? 544 * 1024 : 32768;
    if (Number(req.headers["content-length"]) > max)
      return stop(413, "oversized");
    const body = await payload(req, max);
    if (!body) return stop(413, "oversized");
    headers["content-type"] = format;
    const intent = req.headers["idempotency-key"];
    if (path === "/v2/submissions/batch" && intent !== undefined)
      return stop(400, "bad_request");
    if (path === "/v2/messages" && typeof intent === "string")
      headers["idempotency-key"] = intent;
    return { headers, body };
  }
  async function forward(
    req: IncomingMessage,
    res: ServerResponse,
    stop: Stop,
    path: string,
    method: string,
  ) {
    const data = await requestData(req, stop, path);
    if (!data) return;
    const { headers } = data;
    let { body } = data;
    if (res.destroyed) return;
    const pending = new AbortController();
    res.once("close", () => pending.abort());
    const result = await fetch(api + path, {
      method,
      headers,
      ...(body ? { body } : {}),
      redirect: "error",
      signal: AbortSignal.any([pending.signal, AbortSignal.timeout(8000)]),
    });
    await relay(result, res, stop);
  }
  const server = createServer(
    {
      requestTimeout: 15000,
      headersTimeout: 10000,
      maxHeaderSize: 8192,
      connectionsCheckingInterval: 1000,
    },
    async (req, res) => {
      const path = req.url ?? "";
      const method = req.method ?? "";
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      function stop(status: number, code: string) {
        if (!req.complete) {
          res.setHeader("Connection", "close");
          req.resume();
        }
        const requestId = randomUUID();
        res.setHeader("X-Request-Id", requestId);
        if (status === 429 || status === 503) res.setHeader("Retry-After", "1");
        res.writeHead(status).end(JSON.stringify({ code, requestId }));
      }
      try {
        if (!sameOrigin(req)) return stop(403, "forbidden");
        if (method === "GET" && serveFile(path, res, stop)) return;
        if (!allowed(method, path)) return stop(404, "missing");
        if (path === "/v2/template-library" && !editor)
          return stop(403, "forbidden");
        if (req.headers["x-hodeconnect-session"]) return stop(403, "forbidden");
        if (invalidDemoHeaders(req)) return stop(403, "forbidden");
        await forward(req, res, stop, path, method);
      } catch {
        if (!res.destroyed) stop(502, "demo_unavailable");
      }
    },
  );
  server.maxConnections = 32;
  return server;
}
