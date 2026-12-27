import { createServer, type IncomingMessage } from "node:http";
import { assets } from "../../src/staff/assets.js";
import { readFileSync } from "node:fs";
import { decode } from "../../src/shared/json.js";
import { Denied, Directory } from "./access.js";
import type { Backend } from "./backend.js";

async function body(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    n += part.length;
    if (n > 35000) throw new Denied(413);
    parts.push(part);
  }
  try {
    return decode(Buffer.concat(parts));
  } catch {
    throw new Denied(400);
  }
}
export function staffServer(
  directory: Directory,
  backend: Pick<Backend, "execute">,
) {
  // Same portal and task modules, different authentication boundary. The
  // loopback-only adapter is excluded from the private release.
  const pages = assets();
  pages.set("/editor.js", {
    type: "text/javascript",
    bytes: readFileSync("staff/editor.js"),
  });
  const home = pages.get("/")!;
  const html = home.bytes.toString("utf8");
  if (
    !html.includes('src="/portal.js"') ||
    !html.includes("<!-- login-slot -->")
  )
    throw new Error("Missing portal entry");
  home.bytes = Buffer.from(
    html
      .replace('src="/portal.js"', 'src="/app.js"')
      .replace("<!-- login-slot -->", () =>
        readFileSync("scripts/staff/login.html", "utf8"),
      ),
  );
  pages.delete("/portal.js");
  pages.set("/app.js", {
    type: "text/javascript",
    bytes: readFileSync("scripts/staff/app.js"),
  });
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 5000, maxHeaderSize: 8192 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'; connect-src 'self'; form-action 'none'; base-uri 'none'",
      );
      res.setHeader("Content-Type", "application/json");
      try {
        if (
          req.socket.localAddress !== "127.0.0.1" ||
          req.socket.remoteAddress !== "127.0.0.1"
        )
          throw new Denied();
        const host = "127.0.0.1:" + req.socket.localPort;
        if (req.headers.host !== host || req.headersDistinct.host?.length !== 1)
          throw new Denied();
        const path = req.url ?? "";
        const page = pages.get(path);
        if (req.method === "GET" && page) {
          res.setHeader("Content-Type", page.type + "; charset=utf-8");
          res.end(page.bytes);
          return;
        }
        if (
          req.method !== "POST" ||
          req.headers.origin !== "http://127.0.0.1:" + req.socket.localPort ||
          req.headers["x-staff"] !== "1" ||
          req.headers["content-type"] !== "application/json" ||
          req.headers["content-encoding"]
        )
          throw new Denied();
        const data = await body(req);
        const auth = req.headers.authorization ?? "";
        const session = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(auth)?.[1] ?? "";
        if (path === "/login")
          res.end(JSON.stringify({ session: await directory.login(data) }));
        else if (path === "/logout") {
          directory.logout(session);
          res.end("{}");
        } else if (path === "/command")
          res.end(JSON.stringify(await backend.execute(session, data)));
        else throw new Denied(404);
      } catch (e) {
        const error = e instanceof Denied ? e : new Denied(503);
        if (!req.complete) {
          res.setHeader("Connection", "close");
          req.resume();
        }
        res.statusCode = error.status;
        res.end(JSON.stringify({ field: error.field }));
      }
    },
  );
  server.maxConnections = 32;
  return server;
}
