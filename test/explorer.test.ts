import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { test, type TestContext } from "node:test";
import { Pool } from "pg";
import { parse } from "yaml";
import { consoleContract } from "../scripts/explorer/contract.js";

import { allowed, createExplorer } from "../scripts/explorer/server.js";
import { digest, randomToken, registry } from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { server } from "../src/api/http.js";
import { Store } from "../src/storage/store.js";

const token = randomToken();
const app = registry([
  {
    ...JSON.parse(readFileSync("contracts/catalog/console.json", "utf8")),
    messaging: {
      revision: 1,
      managed: true,
      copies: true,
      schedule: true,
      validitySeconds: 3600,
      senders: [
        {
          profile: "service",
          class: "notification",
          transport: "alerts",
          address: JSON.parse(
            readFileSync("contracts/catalog/console.json", "utf8"),
          ).from.alerts,
        },
      ],
    },
    credentials: [
      {
        apiVersion: 2,
        sha256: digest(token),
        scopes: [
          "messages.write",
          "messages.read",
          "messages.cancel",
          "events.read",
        ],
        expiresAt: "2027-02-01T11:00:00Z",
      },
    ],
  },
])[0]!;
const demo = { "X-HodeConnect-Demo": "1" };

async function listen(t: TestContext, s: Server) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  t.after(() => {
    s.close();
    s.closeAllConnections();
  });
  const address = s.address();
  assert(address && typeof address !== "string");
  return address.port;
}

test("M1-01 | the browser console is limited to a local sample and public contract assets", async (t) => {
  assert.throws(() =>
    createExplorer({ ...app, environment: "staging" }, token),
  );
  assert.throws(() => createExplorer({ ...app, project: "other" }, token));
  assert.throws(() => createExplorer(app, randomToken()));
  const upstream = createServer((_req, res) =>
    res.writeHead(200).end("internal text"),
  );
  const port = await listen(t, upstream);
  const origin =
    "http://127.0.0.1:" + (await listen(t, createExplorer(app, token, port)));
  const base = parse(readFileSync("contracts/v2.openapi.json", "utf8"));
  let downloaded;
  for (const path of [
    "/",
    "/app.js",
    "/forms.js",
    "/scripts/integration/results.js",
    "/src/shared/batch.js",
    "/guide.js",
    "/steps.js",
    "/style.css",
    "/openapi.yaml",
    "/model.json",
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(
      response.headers.get("content-security-policy")!,
      /frame-ancestors 'none'/,
    );
    const content = await response.text();
    assert(!content.includes(token));
    if (path === "/openapi.yaml") downloaded = parse(content);
    if (path === "/model.json") {
      const model = JSON.parse(content);
      assert.deepEqual(downloaded, base);
      assert(!model.spec.paths["/v2/template-library"]);
      assert(!model.spec.paths["/v2/assets"]);
      assert.deepEqual(model.spec.components, base.components);
      assert.deepEqual(model.spec.servers, base.servers);
      for (const [path, item] of Object.entries(model.spec.paths) as [
        string,
        Record<string, any>,
      ][]) {
        for (const [method, op] of Object.entries(item)) {
          if (!op.operationId) continue;
          assert(
            allowed(
              method.toUpperCase(),
              path
                .replace("{id}", "msg_0123456789abcdef")
                .replace("{key}", "report")
                .replace("{contractVersion}", "1"),
            ),
            "Missing proxy route for " + method + " " + path,
          );
          const raw = base.paths[path][method];
          assert.equal(op.operationId, raw.operationId);
          assert.deepEqual(op.parameters, raw.parameters);
          assert(
            op["x-hodeconnect-console"].before &&
              op["x-hodeconnect-console"].after,
          );
          assert.deepEqual(
            Object.keys(op.responses),
            Object.keys(raw.responses),
          );
          if (op.requestBody) {
            const body = op.requestBody.content["application/json"];
            const original = raw.requestBody.content["application/json"];
            assert.deepEqual(body.schema, original.schema);
            assert.deepEqual(body.examples, original.examples);
          }
        }
      }
    }
  }
  const caps = origin + "/v2/capabilities";
  assert.equal((await fetch(caps)).status, 403);
  assert.equal(
    (await fetch(caps, { headers: { ...demo, origin: "https://example.org" } }))
      .status,
    403,
  );
  assert.equal(
    (await fetch(origin + "/v2/messages", { headers: demo, method: "POST" }))
      .status,
    403,
  );
  assert.equal(
    (
      await fetch(origin + "/v2/messages", {
        method: "POST",
        headers: { ...demo, origin: "https://example.org" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await fetch(origin + "/metrics", { headers: demo })).status,
    404,
  );
  assert.equal(
    (await fetch(origin + "/v2/messages", { headers: demo })).status,
    404,
  );
  const error = await fetch(caps, { headers: demo });
  assert.equal(error.status, 502);
  const problem = (await error.json()) as { code: string; requestId: string };
  assert.equal(problem.code, "demo_unavailable");
  assert.match(problem.requestId, /^[a-f0-9-]{36}$/);
});

test("M1-01/02/03 | exercise v2 demo calls through a real API and PostgreSQL", async (t) => {
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  t.after(() => pool.end());
  const clock = Date.parse("2027-02-01T10:00:00Z");
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
    () => clock,
  );
  await store.ready(app);
  const port = await listen(t, server([app], store));
  const origin =
    "http://127.0.0.1:" + (await listen(t, createExplorer(app, token, port)));
  const headers = {
    ...demo,
    origin,
    authorization: "ignored",
    "x-project-id": "ignored",
  };
  const call = (path: string, options: RequestInit = {}) =>
    fetch(origin + "/v2/" + path, { headers, ...options });
  const templates = await call("templates");
  assert.equal(templates.status, 200);
  assert.equal(
    (await fetch(origin + "/v1/capabilities", { headers })).status,
    404,
  );
  const submit = async (path: string, body: unknown, key?: string) =>
    call(path, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        ...(key && { "Idempotency-Key": key }),
      },
      body: JSON.stringify(body),
    });
  const key = randomToken(),
    body = {
      to: [{ address: "test@example.org" }],
      content: { subject: "Test", text: "Hello" },
    };
  assert.equal((await submit("messages/validate", body)).status, 200);
  assert.equal(
    (
      await submit(
        "submissions/batch",
        { items: [{ key, message: body }] },
        key,
      )
    ).status,
    400,
  );
  const message = await submit("messages", body, key);
  assert.equal(message.status, 202);
  const receipt = await message.json();
  const id = receipt.recipients[0].messageId;
  assert.deepEqual(await (await submit("messages", body, key)).json(), receipt);
  assert.deepEqual(
    await (await submit("submissions/lookup", { key })).json(),
    receipt,
  );
  assert.equal((await call("messages/" + id)).status, 200);
  assert.equal(
    (await call("messages/" + id + "/cancel", { method: "POST" })).status,
    200,
  );
  assert.equal(
    (await (await call("messages/" + id)).json()).state,
    "cancelled",
  );
  const page = await (await call("events?limit=1")).json();
  assert.equal(page.items[0].message.id, id);
  const rest = await (await call("events?after=" + page.nextCursor)).json();
  assert.equal(rest.items[0].message.state, "cancelled");
});

test(
  "M1-01 | closing the console cancels an outstanding API request",
  { timeout: 5000 },
  async (t) => {
    const upstream = createServer();
    const port = await listen(t, upstream);
    const proxy = createExplorer(app, token, port);
    const origin = "http://127.0.0.1:" + (await listen(t, proxy));
    const received = once(upstream, "request");
    const failed = assert.rejects(
      fetch(origin + "/v2/capabilities", { headers: demo }),
    );
    const [, response] = await received;
    const closed = once(response, "close");
    proxy.close();
    proxy.closeAllConnections();
    await Promise.all([failed, closed]);
  },
);

test("M4e | console metadata uses the generated public API and inert script grammar", () => {
  const source = readFileSync("contracts/v2.openapi.json", "utf8");
  const spec = consoleContract(source);
  for (const name of Object.keys(spec.paths)) assert.match(name, /^\/v2\//);
  const noHelp = JSON.parse(source);
  delete noHelp["x-hodeconnect-console"].help;
  assert.throws(() => consoleContract(JSON.stringify(noHelp)));
  const missing = JSON.parse(source);
  delete missing.paths["/v2/assets/{assetId}"].get["x-hodeconnect-console"]
    .fields.assetId;
  assert.throws(() => consoleContract(JSON.stringify(missing)));
  const meta = spec.paths["/v2/messages"].post["x-hodeconnect-console"];
  meta.after = { run: "arbitrary" };
  assert.throws(() => consoleContract(JSON.stringify(spec)));
});

test("editor proxy uses separate credentials only for library operations", async (t) => {
  const editor = randomToken();
  const local = {
    ...app,
    credentials: [
      ...app.credentials,
      {
        apiVersion: 2,
        scopes: ["templates.manage"],
        sha256: digest(editor),
        expiresAt: "2090-01-01T00:00:00Z",
      },
    ],
  };
  const seen: boolean[] = [];
  const upstream = createServer((req, res) => {
    req.resume();
    const expected = req.url === "/v2/template-library" ? editor : token;
    seen.push(req.headers.authorization === "Bearer " + expected);
    res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
  });
  const port = await listen(t, upstream);
  assert.throws(() => createExplorer(local, token, port, randomToken()));
  const origin =
    "http://127.0.0.1:" +
    (await listen(t, createExplorer(local, token, port, editor)));
  for (const path of [
    "/model.json",
    "/v2/capabilities",
    "/v2/template-library",
  ]) {
    const library = path.endsWith("library");
    const res = await fetch(origin + path, {
      headers: {
        ...demo,
        origin,
        ...(library ? { "Content-Type": "application/json" } : {}),
      },
      ...(library
        ? { method: "POST", body: JSON.stringify({ action: "list" }) }
        : {}),
    });
    assert.equal(res.status, 200);
    const value = await res.text();
    assert(!value.includes(token) && !value.includes(editor));
    if (path === "/model.json")
      assert(JSON.parse(value).spec.paths["/v2/template-library"]);
  }
  assert.deepEqual(seen, [true, true]);
});
