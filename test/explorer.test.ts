import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { test, type TestContext } from "node:test";
import { Pool } from "pg";
import { parse, stringify } from "yaml";
import { consoleContract } from "../scripts/explorer/contract.js";
import { evaluate, prepare, plan } from "../scripts/explorer/steps.js";
import { allowed, createExplorer } from "../scripts/explorer/server.js";
import { digest, randomToken, registry } from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { server } from "../src/api/http.js";
import { Store } from "../src/storage/store.js";

const token = randomToken();
const app = registry([
  {
    ...JSON.parse(readFileSync("contracts/catalog/console.json", "utf8")),
    credentials: [
      {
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
  const base = parse(readFileSync("contracts/openapi.yaml", "utf8"));
  let downloaded;
  for (const path of [
    "/",
    "/app.js",
    "/forms.js",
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
      assert.deepEqual(model.spec, downloaded);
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
              path.replace("{messageId}", "msg_0123456789abcdef"),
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
            for (const name of Object.keys(original.examples))
              assert.deepEqual(
                body.examples[name].value,
                JSON.parse(
                  readFileSync(
                    "contracts/" + original.examples[name].externalValue,
                    "utf8",
                  ),
                ),
              );
          }
        }
      }
    }
  }
  const caps = origin + "/v1/capabilities";
  assert.equal((await fetch(caps)).status, 403);
  assert.equal(
    (await fetch(caps, { headers: { ...demo, origin: "https://example.org" } }))
      .status,
    403,
  );
  assert.equal(
    (await fetch(origin + "/v1/messages", { headers: demo, method: "POST" }))
      .status,
    403,
  );
  assert.equal(
    (
      await fetch(origin + "/v1/messages", {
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
    (await fetch(origin + "/v1/messages", { headers: demo })).status,
    404,
  );
  const error = await fetch(caps, { headers: demo });
  assert.equal(error.status, 502);
  const problem = (await error.json()) as { code: string; requestId: string };
  assert.equal(problem.code, "demo_unavailable");
  assert.match(problem.requestId, /^[a-f0-9-]{36}$/);
});

test("M1-01/02/03 | exercise all six demo calls through a real API and PostgreSQL", async (t) => {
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
    fetch(origin + "/v1/" + path, { headers, ...options });
  const templates = await call("templates");
  assert.equal(templates.status, 200);
  const available = (await templates.json()).templates;
  assert.equal(available.length, 6);
  const example = parse(readFileSync("contracts/openapi.yaml", "utf8")).paths[
    "/v1/templates"
  ].get.responses[200].content["application/json"].example;
  assert.deepEqual(
    available.find(
      (entry: { key: string; locale: string }) =>
        entry.key === "monitor-change" && entry.locale === "en-US",
    ),
    example.templates[0],
  );
  const capabilities = await call("capabilities");
  assert.equal(capabilities.status, 200);
  assert(!(await capabilities.text()).includes(token));
  assert.equal((await call("events?after=bad.cursor")).status, 400);
  const key = randomToken();
  const submit = (body: string, contentType = "application/json") =>
    call("messages", {
      method: "POST",
      headers: {
        ...headers,
        "Idempotency-Key": key,
        "Content-Type": contentType,
      },
      body,
    });
  assert.equal((await submit("a".repeat(32769))).status, 413);
  const renewal = readFileSync("contracts/examples/renewal.json", "utf8");
  assert.equal((await submit(renewal, "text/plain")).status, 415);
  const message = await submit(renewal, "application/json; charset=utf-8");
  assert.equal(message.status, 202);
  assert(message.headers.has("x-request-id"));
  const first = await message.json();
  assert.equal(first.state, "scheduled");
  assert.equal(message.headers.get("location"), "/v1/messages/" + first.id);
  assert.equal((await (await submit(renewal)).json()).id, first.id);
  assert.equal(
    (await submit(renewal.replace("Standard", "Basic"))).status,
    409,
  );
  const vars = new Map();
  const results = evaluate(
    plan(
      '{"expect":{"status":202,"headers.location":{"exists":true}},"save":{"mesaj":"body.id"}}',
      vars,
    ),
    {
      status: message.status,
      headers: Object.fromEntries(message.headers),
      body: first,
    },
    vars,
  );
  assert(results.every((row) => row.pass));
  const prepared = prepare(
    '{"params.messageId":"{{mesaj}}"}',
    { "params.messageId": "" },
    undefined,
    vars,
    { now: clock, uuid: "demo" },
  );
  const path = "messages/" + prepared.fields["params.messageId"];
  assert.equal((await (await call(path)).json()).state, "scheduled");
  const cancel = await call(path + "/cancel", { method: "POST" });
  assert.equal(cancel.status, 200);
  assert.equal((await cancel.json()).state, "cancelled");
  const page = await (await call("events?limit=1")).json();
  assert.equal(page.items[0].message.id, first.id);
  const rest = await (
    await call("events?limit=1&after=" + page.nextCursor)
  ).json();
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
      fetch(origin + "/v1/capabilities", { headers: demo }),
    );
    const [, response] = await received;
    const closed = once(response, "close");
    proxy.close();
    proxy.closeAllConnections();
    await Promise.all([failed, closed]);
  },
);

test("M1-01 | an OpenAPI overlay can update labels and presets but not the contract or credential", () => {
  const source = readFileSync("contracts/openapi.console.overlay.yaml", "utf8");
  const overlay = parse(source);
  const caps = consoleContract(source).paths["/v1/capabilities"].get;
  const vars = new Map();
  const demoChecks = plan(
    JSON.stringify(caps["x-hodeconnect-console"].after),
    vars,
  );
  assert(
    evaluate(
      demoChecks,
      {
        status: 200,
        body: caps.responses[200].content["application/json"].example,
        headers: {},
      },
      vars,
    ).every((result) => result.pass),
  );
  const paths = overlay.actions[0].update.paths;
  const operation = paths["/v1/messages"].post;
  operation.summary = "Synthetic console title";
  operation["x-hodeconnect-console"].before = {
    "body.reference": "a-local-sample",
  };
  const merged = consoleContract(stringify(overlay)).paths["/v1/messages"].post;
  assert.equal(merged.summary, operation.summary);
  assert.deepEqual(
    merged["x-hodeconnect-console"].before,
    operation["x-hodeconnect-console"].before,
  );
  for (const patch of [
    {
      "x-hodeconnect-console": {
        ...operation["x-hodeconnect-console"],
        after: { expect: { "body.typo": { exists: true } } },
      },
    },
    {
      "x-hodeconnect-console": {
        ...operation["x-hodeconnect-console"],
        after: { save: { wrong: "body.missing" } },
      },
    },
    { security: [] },
    { operationId: "other" },
    { requestBody: {} },
    { responses: { 200: { description: "Missing required responses" } } },
    {
      "x-hodeconnect-console": {
        ...operation["x-hodeconnect-console"],
        before: { "headers.Authorization": "local" },
      },
    },
    {
      "x-hodeconnect-console": {
        ...operation["x-hodeconnect-console"],
        after: { unknown: {} },
      },
    },
  ]) {
    paths["/v1/messages"].post = { ...operation, ...patch };
    assert.throws(() => consoleContract(stringify(overlay)));
  }
  const oversized = {
    expect: { status: 202, "body.reference": "x".repeat(4050) },
  };
  assert(
    JSON.stringify(oversized).length <= 4096 &&
      JSON.stringify(oversized, null, 2).length > 4096,
  );
  paths["/v1/messages"].post = operation;
  operation["x-hodeconnect-console"].after = oversized;
  assert.throws(() => consoleContract(stringify(overlay)), /4096/);
  delete paths["/v1/messages"];
  assert.throws(() => consoleContract(stringify(overlay)));
});
