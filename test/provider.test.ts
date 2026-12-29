import { leaseRoute } from "../src/messages/render.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  eligible,
  dnsReview,
  providerPreview,
  evidence,
} from "../src/access/provider.js";
import { scope, type App } from "../src/access/registry.js";
test("M4d-07/09 | DNS conflicts, stale answers, account allocation and feedback readiness", () => {
  const app = {
    organization: "lab",
    project: "example",
    app: "alerts",
    environment: "staging",
    from: { alerts: "alerts@notify.example.org" },
    route: {
      type: "ses-simulator",
      region: "eu-north-1",
      account: "100000000000",
    },
  } as App;
  app.capacity = {
    ...syntheticCapacity,
    provider: { ...syntheticCapacity.provider, day: 49000, second: 13 },
  };
  const now = Date.now();
  const p = evidence.parse({
    account: "100000000000",
    region: "eu-north-1",
    observed: new Date(now).toISOString(),
    route: leaseRoute(app),
    productionAccessEnabled: true,
    sendingEnabled: true,
    verified: true,
    feedback: true,
    replyTested: true,
    health: "healthy",
    signedDKIM: true,
    rejectOnMxFailure: true,
    events: ["SEND", "DELIVERY", "BOUNCE", "COMPLAINT", "REJECT"],
    day: 50000,
    second: 14,
    used: 12,
    reserveDay: 100,
    reserveSecond: 1,
    allocations: [{ scope: scope(app), day: 100, second: 10 }],
    identities: [
      {
        domain: "notify.example.org",
        mailFrom: "bounce.notify.example.org",
        ttl: 60,
        mx: ["10 mail.example.org"],
        dmarc: ["v=DMARC1; p=reject"],
        bounceMx: ["10 feedback-smtp.eu-north-1.amazonses.com"],
        bounceTxt: ["v=spf1 include:amazonses.com ~all"],
        conflicts: [],
        selectors: ["a", "b", "c"].map((v) => ({
          token: v.repeat(32),
          answers: [v.repeat(32) + ".dkim.amazonses.com"],
        })),
      },
    ],
  });
  const d = p.identities[0]!;
  assert.deepEqual(dnsReview(d), []);
  assert.deepEqual(
    dnsReview({
      ...d,
      mx: ["0 ."],
      bounceMx: [],
      bounceTxt: [],
      conflicts: ["CNAME"],
      dmarc: [],
      selectors: [],
    }),
    ["conflict", "reply_mx", "dmarc", "mail_from", "spf", "dkim"],
  );
  const check = (input: unknown, ms = 0) =>
    providerPreview(app, input, now + ms)?.ceiling.second;
  assert.equal(check(p), 10);
  const spec = {
    route: "ses-simulator" as const,
    day: 100,
    second: 10,
    monthlyMicros: 4000,
    grants: [],
    keys: [],
    copies: false,
    name: "Alert",
    team: "Platform",
    backup: "Ops",
    purpose: "Test",
  };
  assert.equal(eligible(app, spec, p, now, now + 60000), true);
  assert.equal(eligible(app, spec, p, now, now + 60001), false);
  assert.equal(
    eligible(app, { ...spec, second: 11 }, p, now, now + 10000),
    false,
  );
  assert.equal(check({ ...p, route: "0".repeat(64) }), 0);
  assert.equal(check({ ...p, sendingEnabled: false }), undefined);
  const canary = { ...app, route: { ...app.route, type: "ses-canary" } } as App;
  assert.equal(
    providerPreview(
      canary,
      { ...p, productionAccessEnabled: false, route: leaseRoute(canary) },
      now,
    )?.ceiling.day,
    0,
  );
  const continuous = {
    ...app,
    route: { ...app.route, type: "ses-production" },
  } as App;
  for (const active of [true, false]) {
    const proof = {
      ...p,
      productionAccessEnabled: active,
      events: [...p.events, "DELIVERY_DELAY"],
      route: leaseRoute(continuous),
    };
    assert.equal(
      providerPreview(continuous, proof, now)?.ceiling.day,
      active ? p.allocations[0]!.day : 0,
    );
  }
  const live = { ...p, route: leaseRoute(continuous) };
  assert.equal(providerPreview(continuous, live, now)?.ceiling.day, 0);
  const silent = {
    ...live,
    events: [...p.events, "DELIVERY_DELAY"],
    replyTested: false,
    noReplyApproved: true,
    identities: p.identities.map((i) => ({ ...i, mx: ["0 ."] })),
  };
  const restricted: App = {
    ...continuous,
    messaging: {
      revision: 1,
      schedule: true,
      managed: false,
      copies: false,
      senders: [
        {
          class: "identity",
          profile: "auth",
          address: "auth@example.org",
          transport: "accounts",
        },
      ],
    },
  };
  assert.equal(
    providerPreview(
      restricted,
      { ...silent, route: leaseRoute(restricted) },
      now,
    )?.ceiling.day,
    0,
  );
  for (const tooSmall of [{ second: 13 }, { day: 49111 }]) {
    const denied = providerPreview(continuous, { ...silent, ...tooSmall }, now);
    assert.deepEqual(denied?.rows[0]?.errors, ["provider_capacity"]);
    assert.equal(denied?.ceiling.day, 0);
  }
  const preview = providerPreview(continuous, silent, now);
  assert.equal(preview?.ceiling.day, 100);
  assert.deepEqual(preview?.rows[0]?.errors, []);
  // A confirmed null MX exempts only the reply check. Other broken records
  // still block the route and the panel must not show usable capacity.
  for (const changed of [
    { replyTested: true, noReplyApproved: undefined },
    { identities: [{ ...silent.identities[0], bounceMx: [] }] },
    { identities: [{ ...silent.identities[0], conflicts: ["CNAME"] }] },
    {
      identities: [
        { ...silent.identities[0], mx: ["0 .", "1 other.example.org"] },
      ],
    },
  ]) {
    const denied = providerPreview(continuous, { ...silent, ...changed }, now);
    assert.deepEqual(denied?.ceiling, { day: 0, second: 0 });
    assert.ok(denied?.rows[0]?.errors.length);
  }
  assert.equal(
    providerPreview({ ...continuous, support: "help@example.org" }, silent, now)
      ?.ceiling.day,
    0,
  );
  assert.equal(
    providerPreview(continuous, { ...silent, noReplyApproved: undefined }, now)
      ?.ceiling.day,
    0,
  );
  assert.equal(check({ ...p, replyTested: false }), 0);
  assert.equal(
    providerPreview(app, { ...p, replyTested: false }, now)?.rows[0]?.records
      .length,
    6,
  );
  assert.equal(check(p, -1), 0);
  assert.equal(check(p, 60000), 0);
  assert.equal(check({ ...p, used: 49990 }), 0);
  assert.equal(check({ ...p, events: p.events.slice(0, -1) }), 0);
  assert.equal(
    check({
      ...p,
      allocations: [
        ...p.allocations,
        { scope: "other/sample/app/staging", second: 8, day: 100 },
      ],
    }),
    0,
  );
  assert.equal(check({ ...p, verified: false }), undefined);
});

test("M4d-03 | long custom grant fits the catalog limits", async () => {
  const { proposal } = await import("../src/access/proposal.js");
  const name = "a".repeat(48);
  const grants = proposal.shape.grants.parse([
    [name, name, 1, "tr-TR", "custom." + name, 2147483647].join("/"),
  ]);
  assert.equal(grants.length, 1);
});
