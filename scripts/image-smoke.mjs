// Sent via node -e to the non-root process inside the networkless image.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, existsSync, lstatSync, readdirSync } from "node:fs";
import { get } from "node:https";
import { once } from "node:events";
import { panel } from "./dist/src/staff/http.js";
import { assets } from "./dist/src/staff/assets.js";
import "./dist/src/staff/oidc.js";
import "./dist/src/staff/keycloak.js";
import "./dist/src/staff/work.js";
import "./dist/src/api/openapi.js";
import "./dist/src/api/http.js";
assert.ok(
  process.getuid() > 0 &&
    !existsSync("dist/test") &&
    !existsSync("dist/src/api/library.js") &&
    !existsSync("scripts") &&
    !existsSync("test"),
);
function checkAsset(path) {
  const entry = lstatSync(path);
  assert(entry.isDirectory() || entry.isFile());
  assert.equal(entry.uid, 0);
  assert.equal(entry.gid, process.getgid());
  assert.equal(entry.mode & 0o777, entry.isDirectory() ? 0o550 : 0o440);
  if (entry.isDirectory())
    for (const file of readdirSync(path)) checkAsset(path + "/" + file);
}
// Dependencies are installed separately and contain package-manager symlinks.
for (const entry of readdirSync("."))
  if (entry !== "node_modules") checkAsset(entry);
for (const file of [
  "db/staff/001.sql",
  "db/staff/002.sql",
  "db/staff/003.sql",
  "db/staff/004.sql",
  "contracts/staff.openapi.json",
  "dist/src/staff/main.js",
])
  assert.ok(readFileSync(file).length);
assert.equal(JSON.parse(readFileSync("build.json")).artifact, process.argv[1]);
const { cert, key, hashes } = JSON.parse(readFileSync(0, "utf8"));
for (const [path, expected] of Object.entries(hashes))
  assert.equal(
    createHash("sha256").update(readFileSync(path)).digest("hex"),
    expected,
    path,
  );
const pages = assets();
const server = panel({ cert, key }, "https://localhost", null, null, pages);
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  assert.deepEqual(
    new Set(pages.keys()),
    new Set([
      "/",
      "/applications.js",
      "/providers.js",
      "/dashboard.js",
      "/portal.css",
      "/portal.js",
      "/shell.js",
      "/studio.js",
      "/style.css",
      "/tasks.js",
      "/usage.js",
    ]),
  );
  assert.ok(
    !pages.has("/app.js") &&
      !pages.get("/").bytes.toString().includes('type="password"'),
  );
  for (const [path, { bytes, type }] of pages) {
    const req = get({
      host: "127.0.0.1",
      port: server.address().port,
      path,
      servername: "localhost",
      headers: { Host: "localhost" },
      ca: cert,
      agent: false,
    });
    const [res] = await once(req, "response");
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["content-type"], type + "; charset=utf-8");
    assert.equal(res.headers["cache-control"], "no-store");
    const body = [];
    for await (const chunk of res) body.push(chunk);
    assert.ok(bytes.length > 0);
    assert.deepEqual(Buffer.concat(body), bytes);
  }
} finally {
  server.close();
}
