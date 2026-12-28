import { createServer, type ServerOptions } from "node:https";
import type { IncomingMessage } from "node:http";
import { decode } from "../shared/json.js";
import { Denied } from "./common.js";
import { csrf, type Service } from "./service.js";
import type { Identity } from "./oidc.js";

function cookie(req: IncomingMessage, name: string) {
  const values = req.headers.cookie
    ?.split(";")
    .map((x) => x.trim())
    .filter((x) => x.startsWith(name + "="));
  return values?.length === 1 ? values[0]!.slice(name.length + 1) : "";
}
const set = (name: string, value: string, seconds: number) =>
  name +
  "=" +
  value +
  "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
  (value ? seconds : 0);
const session = "__Host-hc",
  challenge = "__Host-login";
async function input(req: IncomingMessage, studio: boolean) {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    n += part.length;
    if (n > (studio ? 552 * 1024 : 40000)) throw new Denied(413);
    parts.push(part);
  }
  try {
    return { raw: decode(Buffer.concat(parts)), bytes: n };
  } catch {
    throw new Denied(400);
  }
}
async function commandBody(
  req: IncomingMessage,
  token: string,
  origin: string,
) {
  if (
    req.method !== "POST" ||
    req.url !== "/staff/v1/command" ||
    req.headers.origin !== origin ||
    req.headers["x-staff"] !== "1" ||
    !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(
      req.headers["content-type"] ?? "",
    ) ||
    req.headers["content-encoding"]
  )
    throw new Denied();
  if (!token) throw new Denied(401);
  const { raw, bytes } = await input(
    req,
    req.headers["x-csrf"] === csrf(token),
  );
  const command = (
    raw as {
      command?: { action?: string; spec?: { apiVersion?: number } };
    }
  )?.command;
  if (command?.action !== "profile" && req.headers["x-csrf"] !== csrf(token))
    throw new Denied();
  if (
    bytes > 40000 &&
    !["designRead", "designWrite", "providerSave"].includes(
      command?.action ?? "",
    )
  )
    throw new Denied(413);
  if (command?.action === "applicationSave" && command.spec?.apiVersion !== 2)
    throw new Denied(422, "apiVersion");
  return raw;
}
export function panel(
  tls: ServerOptions,
  origin: string,
  id: Identity,
  service: Service,
  pages: Map<string, { type: string; bytes: Buffer }>,
  peer: (req: IncomingMessage) => string | undefined = (req) =>
    req.socket.remoteAddress,
) {
  async function servePage(
    req: IncomingMessage,
    res: import("node:http").ServerResponse,
    url: URL,
    token: string,
  ) {
    if (url.pathname === "/staff/v1/login" && !url.search) {
      const source = peer(req);
      if (!source) throw new Denied();
      const flow = await id.start(source);
      res
        .writeHead(303, {
          "set-cookie": set(challenge, flow.handle, 180),
          location: flow.url.href,
        })
        .end();
      return;
    }
    if (url.pathname === "/staff/v1/callback") {
      const clear = set(challenge, "", 0);
      try {
        const next = await id.finish(url, cookie(req, challenge), token);
        res
          .writeHead(303, {
            "set-cookie": [clear, set(session, next, 28800)],
            location: "/",
          })
          .end();
      } catch {
        res
          .writeHead(303, {
            "set-cookie": clear,
            location: "/#login-failed",
          })
          .end();
      }
      return;
    }
    const asset = pages.get(url.pathname);
    if (!asset) throw new Denied(404);
    res.setHeader("content-type", asset.type + "; charset=utf-8");
    res.end(asset.bytes);
  }
  const server = createServer(
    {
      ...tls,
      handshakeTimeout: 5000,
      minVersion: "TLSv1.3",
      requestTimeout: 10000,
      headersTimeout: 5000,
      maxHeaderSize: 8192,
    },
    async (req, res) => {
      res.setHeader("strict-transport-security", "max-age=31536000");
      res.setHeader("cache-control", "no-store");
      res.setHeader("referrer-policy", "no-referrer");
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader(
        "content-security-policy",
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'; connect-src 'self'; form-action 'none'; base-uri 'none'",
      );
      res.setHeader("content-type", "application/json");
      try {
        if (
          req.headersDistinct.host?.length !== 1 ||
          req.headers.host !== new URL(origin).host
        )
          throw new Denied();
        const url = new URL(req.url ?? "/", origin),
          token = cookie(req, session);
        if (url.origin !== origin) throw new Denied();
        if (req.method === "GET") return await servePage(req, res, url, token);
        const raw = await commandBody(req, token, origin);
        const result = await service.execute(token, raw);
        if (result.token !== undefined)
          res.setHeader("set-cookie", set(session, result.token, 28800));
        res.end(JSON.stringify(result.body));
      } catch (e) {
        const err = e instanceof Denied ? e : new Denied(503);
        if (!req.complete) {
          res.setHeader("connection", "close");
          req.resume();
        }
        if ([429, 503].includes(err.status)) res.setHeader("retry-after", "30");
        res.statusCode = err.status;
        res.end(JSON.stringify({ error: err.status, field: err.field }));
      }
    },
  );
  server.maxConnections = 128;
  return server;
}
