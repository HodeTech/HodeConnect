import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { test, type TestContext } from "node:test";
import { Pool } from "pg";
import { createExplorer } from "../scripts/explorer/server.js";
import { digest, randomToken, registry } from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { server } from "../src/api/http.js";
import { Store } from "../src/storage/store.js";

const token = randomToken();
const app = registry([
  {
    organization: "hodetech",
    project: "sample",
    app: "backend",
    environment: "development",
    enabled: true,
    limitPerMinute: 30,
    recipientLimitPerHour: 10,
    route: { type: "sink" },
    from: {
      accounts: "accounts@example.org",
      alerts: "alerts@example.org",
      billing: "billing@example.org",
    },
    support: "support@example.org",
    accountOrigin: "https://app.example.org",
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
const demo = { "X-HodeMail-Demo": "1" };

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
  for (const path of [
    "/",
    "/app.js",
    "/style.css",
    "/model.json",
    "/openapi.yaml",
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
    if (path === "/openapi.yaml")
      assert.equal(content, readFileSync("contracts/openapi.yaml", "utf8"));
    if (path === "/model.json") {
      const model = JSON.parse(content);
      assert.equal(Object.keys(model.spec.paths).length, 5);
      assert.deepEqual(Object.keys(model.examples), [
        "incident",
        "sign-in",
        "renewal",
      ]);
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
    (await fetch(origin + "/metrics", { headers: demo })).status,
    404,
  );
  assert.equal(
    (await fetch(origin + "/v1/messages", { headers: demo })).status,
    404,
  );
  const error = await fetch(caps, { headers: demo });
  assert.equal(error.status, 502);
  assert.deepEqual(await error.json(), { code: "demo_unavailable" });
});

test("M1-01/02/03 | exercise all five demo calls through a real API and PostgreSQL", async (t) => {
  const pool = new Pool({ connectionString: process.env.HM_DB! });
  t.after(() => pool.end());
  const clock = Date.parse("2027-02-01T10:00:00Z");
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HM_MASTER!, "base64url")),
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
  const capabilities = await call("capabilities");
  assert.equal(capabilities.status, 200);
  assert(!(await capabilities.text()).includes(token));
  assert.equal((await call("events?after=bad.cursor")).status, 400);
  const key = randomToken();
  const submit = (body: string) =>
    call("messages", {
      method: "POST",
      headers: {
        ...headers,
        "Idempotency-Key": key,
        "Content-Type": "application/json",
      },
      body,
    });
  assert.equal((await submit("a".repeat(32769))).status, 413);
  const renewal = readFileSync("contracts/examples/renewal.json", "utf8");
  const message = await submit(renewal);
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
  const path = "messages/" + first.id;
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
