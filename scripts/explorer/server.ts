import { randomUUID, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { consoleFiles, OverlayMismatch } from "./contract.js";
import { accepts, formats } from "./steps.js";
import { request as secureRequest } from "node:https";
import { sesProfile } from "../../src/delivery/ses/profile.js";
import { allowedRecipient } from "../../src/delivery/routing.js";
import { decode } from "../../src/shared/json.js";
import { validId } from "../../src/api/openapi.js";
import { digest, registry, scope } from "../../src/access/registry.js";

const max = 32768;

// Never inject the server-side application token into
// HTML, accept a target URL from the browser or follow an upstream redirect.
export function allowed(method: string, path: string) {
  if (method === "GET")
    return (
      path === "/v1/templates" ||
      path === "/v1/capabilities" ||
      /^\/v1\/messages\/msg_[A-Za-z0-9_-]{16,64}$/.test(path) ||
      /^\/v1\/events(?:\?[A-Za-z0-9_.~*=&%+-]*)?$/.test(path)
    );
  return (
    method === "POST" &&
    (path === "/v1/messages" ||
      /^\/v1\/messages\/msg_[A-Za-z0-9_-]{16,64}\/cancel$/.test(path))
  );
}

async function payload(req: IncomingMessage) {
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

type Amazon = {
  tls: { ca: Buffer; cert: Buffer; key: Buffer };
  session: string;
  profile: string;
  verified: (address: string) => boolean;
  canonical?: (address: string) => string;
  ready: () => Promise<boolean>;
  dispatch: (id: string) => void;
};

// Fixed loopback peer, fresh TLS connection, no redirects or environment proxy.
function secureProxy(
  tls: Amazon["tls"],
  port: number,
  path: string,
  method: string,
  headers: Record<string, string>,
  body: Buffer | undefined,
  signal: AbortSignal,
) {
  return new Promise<Response>((resolve, reject) => {
    const req = secureRequest(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method,
        headers,
        signal,
        ca: tls.ca,
        cert: tls.cert,
        key: tls.key,
        rejectUnauthorized: true,
        minVersion: "TLSv1.3",
        agent: false,
      },
      (res) => {
        const bytes: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 2097152)
            res.destroy(new Error("Unexpected API response size"));
          else bytes.push(chunk);
        });
        res.on("end", () => {
          try {
            const status = res.statusCode;
            if (!status || (status >= 300 && status < 400))
              throw new Error("Unexpected response");
            const headers = new Headers();
            for (const [name, value] of Object.entries(res.headers))
              if (typeof value === "string") headers.set(name, value);
            resolve(new Response(Buffer.concat(bytes), { status, headers }));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}
export function createExplorer(
  input: unknown,
  token: string,
  port = 3100,
  amazon?: Amazon,
) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Expected a local API port");
  const api = (amazon ? "https" : "http") + "://127.0.0.1:" + port;
  const app = registry([input])[0]!;
  const route = app.route;
  if (amazon) {
    if (
      route.type !== "ses-sandbox" ||
      !app.from.alerts ||
      app.environment !== "staging" ||
      app.credentials.length !== 1 ||
      !/^[a-zA-Z0-9_-]{43}$/.test(amazon.session) ||
      amazon.session === token ||
      sesProfile(app) !== amazon.profile ||
      new X509Certificate(amazon.tls.cert).fingerprint256
        .replaceAll(":", "")
        .toLowerCase() !== app.workload
    )
      throw new Error("Expected a reviewed private test console");
  } else if (
    scope(app) !== "hodetech/sample/backend/development" ||
    route.type !== "sink"
  )
    throw new Error("Expected the local sample sink");
  if (
    !app.enabled ||
    (app.credentials.length !== 1 &&
      !(
        app.credentials.length === 2 &&
        app.credentials[1]?.scopes.length === 1 &&
        app.credentials[1]?.scopes[0] === "templates.manage"
      )) ||
    app.credentials[0]?.scopes.includes("templates.manage") ||
    app.credentials[0]?.sha256 !== digest(token)
  )
    throw new Error("Expected the local sample sink");

  const contract = consoleFiles(
    api,
    amazon && route.type === "ses-sandbox"
      ? {
          scope: scope(app),
          region: route.region,
          sender: app.from.alerts!,
          daily: app.capacity!.application.day,
        }
      : undefined,
    route.type === "sink" && route.aliases
      ? Object.fromEntries(
          Object.entries(app.from).filter(
            (entry): entry is [string, string] =>
              !!entry[1] && Object.hasOwn(route.aliases ?? {}, entry[0]),
          ),
        )
      : undefined,
  );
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
        if (error instanceof OverlayMismatch) console.error(error.message);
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
  function sandboxSubmission(amazon: Amazon, body: Buffer<ArrayBuffer>) {
    if (route.type !== "ses-sandbox") return { error: "forbidden" } as const;
    let parsed;
    try {
      parsed = decode(body) as {
        sendAt?: unknown;
        replyTo?: unknown;
        to?: { address?: unknown; cc?: unknown; bcc?: unknown };
      };
    } catch {
      return { error: "bad_request" } as const;
    }
    if (parsed?.replyTo !== undefined || parsed?.sendAt !== undefined)
      return { error: "forbidden" } as const;
    const to = parsed?.to;
    if (
      !to ||
      typeof to.address !== "string" ||
      !allowedRecipient(route, to.address) ||
      !amazon.verified(to.address) ||
      to.cc !== undefined ||
      to.bcc !== undefined
    )
      return { error: "recipient_not_allowed" } as const;
    const canonical = amazon.canonical?.(to.address);
    if (canonical && canonical !== to.address) {
      if (!amazon.verified(canonical))
        return { error: "recipient_not_allowed" } as const;
      to.address = canonical;
      body = Buffer.from(JSON.stringify(parsed));
    }
    return { body };
  }
  async function dispatchAccepted(amazon: Amazon, result: Response) {
    const message = (await result.clone().json()) as {
      id?: unknown;
      state?: string;
    };
    if (!validId(message.id)) throw new Error("Invalid admission");
    if (message.state === "queued" || message.state === "retry_wait")
      amazon.dispatch(message.id);
  }
  async function requestData(req: IncomingMessage, stop: Stop, path: string) {
    const headers: Record<string, string> = {
      authorization: "Bearer " + token,
      "X-HodeConnect-Expected-Scope": scope(app),
    };
    const accept = req.headers.accept ?? "application/json";
    if (!accepts.includes(accept)) return stop(400, "bad_request");
    headers.accept = accept;
    let body: Buffer<ArrayBuffer> | undefined;
    if (path === "/v1/messages") {
      const format = req.headers["content-type"];
      if (!format || !formats.includes(format))
        return stop(415, "unsupported_media");
      if (Number(req.headers["content-length"]) > max)
        return stop(413, "oversized");
      body = await payload(req);
      if (!body) return stop(413, "oversized");
      headers["content-type"] = format;
      const intent = req.headers["idempotency-key"];
      if (typeof intent === "string") headers["idempotency-key"] = intent;
    } else if (
      req.headers["transfer-encoding"] ||
      Number(req.headers["content-length"] ?? 0) > 0
    )
      return stop(400, "bad_request");
    return { headers, body };
  }
  async function confirmedBody(
    amazon: Amazon,
    req: IncomingMessage,
    stop: Stop,
    body: Buffer<ArrayBuffer> | undefined,
  ) {
    if (req.headers["x-hodeconnect-confirm"] !== "ses-sandbox" || !body)
      return stop(403, "forbidden");
    const reviewed = sandboxSubmission(amazon, body);
    if ("error" in reviewed)
      return stop(reviewed.error === "bad_request" ? 400 : 403, reviewed.error);
    body = reviewed.body;
    if (!(await amazon.ready())) return stop(503, "ses_not_ready");
    return body;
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
    const submission = path === "/v1/messages";
    if (amazon && submission) {
      const approved = await confirmedBody(amazon, req, stop, body);
      if (!approved) return;
      body = approved;
    }
    const signal = AbortSignal.any([pending.signal, AbortSignal.timeout(8000)]);
    const result = amazon
      ? await secureProxy(amazon.tls, port, path, method, headers, body, signal)
      : await fetch(api + path, {
          method,
          headers,
          ...(body ? { body } : {}),
          redirect: "error",
          signal,
        });
    if (amazon && submission && result.status === 202)
      await dispatchAccepted(amazon, result);
    await relay(result, res, stop);
  }
  let posting = false;
  async function proxy(
    req: IncomingMessage,
    res: ServerResponse,
    stop: Stop,
    path: string,
    method: string,
  ) {
    if (amazon && path === "/v1/messages") {
      if (posting) return stop(429, "ses_busy");
      posting = true;
      try {
        await forward(req, res, stop, path, method);
      } finally {
        posting = false;
      }
    } else await forward(req, res, stop, path, method);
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
        if (amazon && req.headers["x-hodeconnect-session"] !== amazon.session)
          return stop(401, "console_session_required");
        if (!amazon && req.headers["x-hodeconnect-session"])
          return stop(403, "forbidden");
        if (invalidDemoHeaders(req)) return stop(403, "forbidden");
        await proxy(req, res, stop, path, method);
      } catch {
        if (!res.destroyed) stop(502, "demo_unavailable");
      }
    },
  );
  server.maxConnections = 32;
  return server;
}
