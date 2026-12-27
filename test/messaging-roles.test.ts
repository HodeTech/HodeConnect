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
  const stopped = await other.write.lookupV2(other.caller, key, true);
  assert.ok("results" in stopped && stopped.results[0]?.state === "cancelled");
  // Cancellation after admission preserves the original receipt. Only a pre-admission tombstone rejects replay.
  assert.deepEqual(
    await other.write.submitV2(other.caller, body, key),
    await other.write.lookupV2(other.caller, key, false),
  );
  const unused = randomToken();
  assert.deepEqual(await other.write.lookupV2(other.caller, unused, true), {
    cancelled: true,
  });
  await assert.rejects(other.write.submitV2(other.caller, body, unused), {
    status: 409,
    code: "cancelled",
  });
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

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syntheticCapacity } from "../src/access/capacity.js";
import { sesProfile, verifySesStartup } from "../src/delivery/ses/profile.js";
import { registryPin, releaseArtifacts } from "../src/delivery/canary.js";
import { inventory } from "../src/staff/applications.js";
import { technicalLimits } from "../src/access/provider.js";

test("M4e-11 | flexible proposals compare shared capacity separately from per-sender limits", () => {
  const app = independent("shared");
  app.capacity = {
    ...syntheticCapacity,
    provider: { ...syntheticCapacity.provider, second: 14 },
    sender: { ...syntheticCapacity.sender, second: 9 },
  };
  assert.equal(technicalLimits(app, true)?.second, 14);
  const view = inventory(app, { live: [], rights: [] });
  assert.equal(view.limits.second, 9);
  assert.equal(view.messaging, undefined);
  assert.deepEqual(
    inventory(app, { live: [], rights: [] }, true).messaging,
    app.messaging,
  );
  assert.equal(JSON.stringify(view).includes("service@example.org"), false);
  const spec = proposal.parse({
    apiVersion: 2,
    name: "App",
    team: "Product",
    backup: "Operations",
    purpose: "Alerts",
    grants: [],
    keys: ["messages.write"],
    copies: false,
    route: "sink",
  });
  assert.equal(eligible(app, spec, undefined, 0, 1), true);
});
test("M4e-11 | continuous SES accepts only reviewed v2-only policy without a legacy catalog", (t) => {
  const app = independent("reviewed");
  const domain = "notify." + digest(randomToken()).slice(0, 24) + ".com";
  const from = { alerts: "mail@" + domain },
    support = "reply@" + domain;
  const route = {
    type: "ses-production",
    account: "100000000000",
    version: 1,
    topic: "events",
    queue: "queue",
    configurationSet: "local",
    region: "eu-north-1",
    from,
    support,
  };
  const production = registry([
    {
      ...app,
      from,
      support,
      environment: "production",
      route,
      sharedSafety: true,
      capacity: syntheticCapacity,
      workload: digest(randomToken()),
      messaging: {
        ...app.messaging,
        senders: [
          {
            ...app.messaging!.senders[0],
            address: from.alerts,
            reply: { help: support },
          },
        ],
      },
      credentials: [{ ...app.credentials[0], scopes: ["messages.write"] }],
    },
  ])[0]!;
  const dir = mkdtempSync(join(tmpdir(), "hc-v2-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "proof");
  const env = { HC_PRIVATE: "yes", HC_EPOCH: "1", HC_PRODUCTION_REVIEW: file };
  const proof = {
    registry: registryPin(production),
    profile: sesProfile(production),
    epoch: 1,
    m2c: releaseArtifacts(production),
    m3: releaseArtifacts(production),
    sessions: {
      worker: digest("synthetic-worker"),
      intake: digest("synthetic-intake"),
    },
    approved: {
      isolation: true,
      staging: true,
      restore: true,
      pager: true,
      optIn: true,
      previousSenderStopped: true,
      continuous: true,
      legacyAccessRetired: true,
    },
    nonProduction: {
      accounts: [],
      workloads: [digest("lab")],
      credentials: [digest("other")],
      testRecipients: [],
    },
  };
  writeFileSync(file, JSON.stringify(proof), { mode: 0o600 });
  assert.equal(verifySesStartup([production], "api", env), undefined);
  const mixed = {
    ...production,
    credentials: [
      ...production.credentials,
      {
        ...production.credentials[0]!,
        sha256: digest(randomToken()),
        apiVersion: undefined,
      },
    ],
  };
  assert.throws(() => sesProfile(mixed), /Incomplete SES profile/);
  const changed = structuredClone(production);
  changed.messaging!.schedule = false;
  assert.notEqual(sesProfile(changed), proof.profile);
  assert.throws(
    () => verifySesStartup([changed], "api", env),
    /review mismatch/,
  );
});
