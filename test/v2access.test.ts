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
