import { test } from "node:test";
import assert from "node:assert/strict";
import { registry, digest } from "../src/access/registry.js";
import { choose } from "../src/messaging/policy.js";
const main = "alerts@example.org",
  alternate = "updates@example.org";
const key = {
  sha256: digest("v2"),
  apiVersion: 2,
  scopes: ["messages.write"],
  expiresAt: "2090-01-01T00:00:00Z",
};
const fixture = {
  organization: "example",
  project: "sample",
  app: "orders",
  environment: "development",
  enabled: true,
  from: { alerts: main },
  route: { type: "sink", aliases: { alerts: [alternate] } },
  credentials: [key],
  messaging: {
    revision: 1,
    managed: false,
    copies: false,
    schedule: false,
    senders: [main, alternate].map((address) => ({
      profile: "orders",
      address,
      transport: "alerts",
      class: "notification",
    })),
  },
};
test("M4e-02 | v2 sender choice cannot expand legacy alias permissions", () => {
  assert.throws(
    () =>
      registry([
        {
          ...fixture,
          limitPerMinute: 8,
          recipientLimitPerHour: 1,
          credentials: [
            key,
            { ...key, apiVersion: undefined, sha256: digest("v1") },
          ],
        },
      ]),
    /approved catalog/,
  );
});
test("M4e-02 | choose only one configured default among approved aliases", () => {
  const withDefault = (address?: string) =>
    registry([
      {
        ...fixture,
        messaging: {
          ...fixture.messaging,
          defaultProfile: "orders",
          defaultAddress: address,
        },
      },
    ])[0]!;
  assert.throws(() => withDefault(), /ambiguous/);
  assert.throws(() => withDefault("unknown@example.org"), /Missing/);
  const app = withDefault(main);
  assert.equal(choose(app).address, main);
  assert.equal(choose(app, { profile: "orders" }).address, main);
  assert.equal(choose(app, { address: alternate }).address, alternate);
  assert.throws(
    () => choose(app, { profile: "other", address: alternate }),
    (e) => (e as { status: number }).status === 422,
  );
  assert.throws(
    () => choose(registry([fixture])[0]!),
    (e) => (e as { status: number }).status === 422,
  );
});

import { createServer } from "node:http";
import { once } from "node:events";
import { createMailClient } from "../scripts/integration/email.js";

test("M4e-02 | explicit profile retains the single address default", () => {
  const a = registry([
    { ...fixture, messaging: { ...fixture.messaging, defaultAddress: main } },
  ])[0]!;
  assert.equal(choose(a, { profile: "orders" }).address, main);
  assert.equal(
    choose(a, { profile: "orders", address: alternate }).address,
    alternate,
  );
});

test("M4e-01 | client rejects unknown discovery rights and keeps malformed v1 errors redacted", async (t) => {
  const scope = "example/sample/orders/development";
  const api = createServer((req, res) => {
    if (req.url === "/v1/messages") {
      res.statusCode = 400;
      res.end(JSON.stringify({ code: "bad_request" }));
      return;
    }
    res.end(
      JSON.stringify({
        apiVersion: 2,
        scope,
        rights: ["unexpected"],
        content: [],
        credentialExpiresAt: key.expiresAt,
        policyRevision: 1,
      }),
    );
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const addr = api.address();
  assert(addr && typeof addr !== "string");
  const client = createMailClient({
    scope,
    origin: "http://127.0.0.1:" + addr.port,
    token: "x".repeat(43),
  });
  await assert.rejects(client.v2.capabilities(), { code: "unconfirmed" });
  await assert.rejects(client.submit("key".repeat(6), "private@example.org"), {
    message: "HodeConnect 400 bad_request",
  });
});
