import { test } from "node:test";
import assert from "node:assert/strict";
import { digest, randomToken, registry } from "../src/access/registry.js";
import { services, gate } from "./private-fixture.js";

export function independent(name: string) {
  const address = "service@example.org";
  const [app] = registry([
    {
      organization: "isolation",
      project: "messaging",
      app: name,
      environment: "development",
      enabled: true,
      from: { alerts: address },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        managed: false,
        schedule: true,
        copies: false,
        validitySeconds: 3600,
        senders: [
          {
            profile: "status",
            address,
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: digest(randomToken()),
          scopes: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
          ],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    },
  ]);
  return app!;
}
const content = { subject: "Status", text: "Synthetic" };
const body = { to: [{ address: "local@example.org" }], content };
test("M4e-08 | split runtime roles admit, fence, settle, cancel and isolate v2 intents without a catalog", async () => {
  const a = independent("alpha"),
    b = independent("beta");
  const { caller, write, send } = services(a),
    other = services(b);
  for (const app of [a, b]) {
    await write.ready(app);
    await send.ready(app);
    await gate(app);
  }
  const key = randomToken();
  const receipt = await write.submitV2(caller, body, key);
  assert.deepEqual(await write.lookupV2(caller, key, false), receipt);
  await assert.rejects(other.write.lookupV2(other.caller, key, false), {
    status: 404,
  });
  await other.write.submitV2(other.caller, body, key);
  await other.write.lookupV2(other.caller, key, true);
  assert.equal(await other.send.claim(b), undefined);
  const job = await send.claim(a);
  assert.ok(job);
  await send.fence(a, job.attemptId);
  await send.settle(a, job, {
    outcome: "accepted",
    receiptId: "synthetic-only",
  });
  assert.equal(
    (await write.get(caller, receipt.recipients[0].messageId)).state,
    "submitted",
  );
  await send.sweep(a);
});
import { proposal } from "../src/access/proposal.js";
import { eligible } from "../src/access/provider.js";
test("M4e-11 | signed v2 policy has no implicit business quota or v1 grant", () => {
  const app = independent("flexible");
  const draft = {
    apiVersion: 2,
    name: "App",
    team: "Product",
    backup: "Operations",
    purpose: "Alerts",
    grants: [],
    keys: ["messages.write"],
    copies: false,
    route: "sink",
  };
  const spec = proposal.parse(draft);
  assert.equal(eligible(app, spec, undefined, 0, 1), true);
  assert.equal(
    proposal.safeParse({ ...draft, monthlyMicros: 500 }).success,
    false,
  );
  assert.equal(
    proposal.safeParse({ ...draft, apiVersion: undefined }).success,
    false,
  );
  assert.equal(
    proposal.safeParse({ ...draft, grants: ["legacy"] }).success,
    false,
  );
  const mixed = {
    ...app,
    credentials: [
      ...app.credentials,
      { ...app.credentials[0]!, apiVersion: undefined },
    ],
  };
  assert.equal(eligible(mixed, spec, undefined, 0, 1), false);
});
