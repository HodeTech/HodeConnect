import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { plan } from "../scripts/ses/plan.js";
import { example } from "../scripts/ses/example.js";
import { review } from "../scripts/ses/review.js";
import { simulatorAddress } from "../src/delivery/routing.js";
const now = Date.parse("2026-12-22T12:00:00Z");
const fixture = example(now);
const approved = fixture.observed.planDigest;
function refuse(reason: string, mutate: (v: typeof fixture) => void) {
  const input = structuredClone(fixture);
  mutate(input);
  assert.throws(
    () => review(input, approved, now),
    (err: unknown) =>
      err instanceof Error &&
      (err.name === "ZodError"
        ? err.message.includes(`"` + reason + `"`)
        : err.message === reason),
  );
}

test("M3-01 | preserve staff MX and require regional verification, signing and alignment", () => {
  const ok = review(fixture, approved, now);
  assert.equal(ok.authorized, false);
  assert.equal(ok.maximumMicros, 2280);
  const changed = structuredClone(fixture);
  changed.target.dmarcPolicy = "reject";
  const updated = plan(changed.target).digest;
  assert.notEqual(updated, approved);
  assert.throws(() => review(changed, updated, now), /plan-drift/);
  changed.observed.planDigest = updated;
  assert.throws(() => review(changed, updated, now), /dmarc/);
  changed.observed.dns.dmarc = ["v=DMARC1; p=reject; adkim=s; aspf=r"];
  review(changed, updated, now);
  const reordered = structuredClone(fixture);
  reordered.observed.dns.staffMxBefore.push([10, "mx2.example.org"]);
  reordered.observed.dns.staffMxAfter.unshift([10, "mx2.example.org"]);
  review(reordered, approved, now);
  refuse("FeedbackForwardingStatus", ({ observed: o }) =>
    Object.assign(o.identity, { FeedbackForwardingStatus: true }),
  );
  refuse(
    "account",
    ({ observed: o }) => (o.identity.ConfigurationSetName = "other"),
  );
  const large = structuredClone(fixture.target);
  const domain = "a".repeat(51).concat(".").repeat(4) + "example.org";
  large.application.from.alerts = "a@" + domain;
  for (const brand of large.application.catalog!.brands) brand.domain = domain;
  assert.throws(() => plan(large), /identity/);
  refuse(
    "domain-or-staff-mx",
    ({ observed: o }) => o.dns.staffMxAfter[0]![0]++,
  );
  refuse("mail-from", ({ observed: o }) =>
    o.dns.mailFromMx.push(...o.dns.staffMxBefore),
  );
  refuse("mail-from", ({ observed: o }) =>
    o.dns.mailFromSpf.push("v=spf1 -all"),
  );
  refuse("dmarc", ({ observed: o }) => (o.dns.dmarc = []));
  refuse(
    "dkim",
    ({ observed: o }) => (o.identity.Tokens[1] = o.identity.Tokens[0]!),
  );
  refuse(
    "dkim",
    ({ observed: o }) => (o.identity.SigningHostedZone = "other.amazonses.com"),
  );
  refuse("SigningEnabled", ({ observed: o }) =>
    Object.assign(o.identity, { SigningEnabled: false }),
  );
  refuse("VerifiedForSendingStatus", ({ observed: o }) =>
    Object.assign(o.identity, { VerifiedForSendingStatus: false }),
  );
  refuse(
    "domain-or-staff-mx",
    ({ observed: o }) => (o.identity.MailFromDomain = "example.org"),
  );
  refuse(
    "plan-drift",
    ({ target: t }) => (t.application.support = "team@example.org"),
  );
  refuse("plan-drift", ({ target: t }) => t.application.catalog!.generation++);
});

test("M3-02 | independent roles, fixed mailbox set, exact event path and fresh evidence", () => {
  const { expected: r, digest } = plan(fixture.target);
  assert.equal(digest, approved);
  assert.deepEqual(r, fixture.observed.bindings);
  assert.throws(
    () =>
      review(
        {
          ...fixture,
          observed: {
            ...fixture.observed,
            identity: {
              ...fixture.observed.identity,
              Policies: { delegated: true },
            },
          },
        },
        approved,
        now,
      ),
    /Policies/,
  );
  for (const [section, mutate] of [
    [
      "configurationSet",
      (b: typeof r) => {
        b.configurationSet.DeliveryOptions.TlsPolicy = "OPTIONAL";
      },
    ],
    [
      "subscription",
      (b: typeof r) => {
        b.subscription.confirmed = false;
      },
    ],
    [
      "kms",
      (b: typeof r) => {
        b.kms.publication.Statement.pop();
      },
    ],
    [
      "dlq",
      (b: typeof r) => {
        b.dlq.policy.Statement.pop();
      },
    ],
    [
      "topic",
      (b: typeof r) => {
        b.topic.policy.Statement.shift();
      },
    ],
    [
      "queue",
      (b: typeof r) => {
        b.queue.SqsManagedSseEnabled = false;
      },
    ],
    [
      "sender",
      (b: typeof r) => {
        b.sender.policy.Statement.pop();
      },
    ],
    [
      "sender",
      (b: typeof r) => {
        b.sender.policy.Statement.shift();
      },
    ],
    [
      "intake",
      (b: typeof r) => {
        b.intake.role = b.sender.role;
      },
    ],
  ] as const) {
    const sample = structuredClone(fixture);
    mutate(sample.observed.bindings as typeof r);
    assert.throws(() => review(sample, approved, now), { message: section });
  }
  const statements = r.queue.policy.Statement;
  for (const { policy } of [r.topic, r.queue]) {
    const ids = policy.Statement.map((s) => (s as { Sid: string }).Sid);
    for (const id of ids) assert.match(id, /^[a-zA-Z0-9]+$/);
    assert.equal(new Set(ids).size, ids.length);
  }
  assert.deepEqual(statements.slice(-2), [
    {
      Sid: "DenyInsecureTransport",
      Effect: "Deny",
      Principal: "*",
      Action: ["sqs:SendMessage", "sqs:ReceiveMessage", "sqs:DeleteMessage"],
      Resource: r.queue.arn,
      Condition: { Bool: { "aws:SecureTransport": "false" } },
    },
    {
      Sid: "DenyOtherConsumers",
      Effect: "Deny",
      Principal: "*",
      Action: ["sqs:ReceiveMessage", "sqs:DeleteMessage"],
      Resource: r.queue.arn,
      Condition: { ArnNotEquals: { "aws:PrincipalArn": r.intake.role } },
    },
  ]);
  refuse("queue", ({ observed: o }) =>
    (o.bindings as typeof r).queue.policy.Statement.pop(),
  );
  assert.equal(r.subscription.Endpoint, r.queue.arn);
  assert.equal(r.queue.RedrivePolicy.deadLetterTargetArn, r.dlq.arn);
  assert.equal(r.dlq.RedriveAllowPolicy.sourceQueueArns[0], r.queue.arn);
  assert.equal(r.subscription.RawMessageDelivery, false);
  assert(
    !r.configurationSet.destinations[0]!.MatchingEventTypes.includes("OPEN"),
  );
  assert(!simulatorAddress("reject@simulator.amazonses.com"));
  assert(!simulatorAddress("success@simulator.amazonses.com\n"));
  for (const name of Object.keys(r))
    refuse(name, ({ observed: o }) =>
      Object.assign(o.bindings as object, { [name]: {} }),
    );
  refuse(
    "feedback",
    ({ observed: o }) =>
      (o.feedback.lastCorrelatedAt = new Date(now - 300001).toISOString()),
  );
  refuse("deadLetters", ({ observed: o }) =>
    Object.assign(o.feedback, { deadLetters: 1 }),
  );
  for (const change of [
    (t: typeof fixture.target) => (t.intakeRole = t.senderRole),
    (t: typeof fixture.target) => (t.application.sharedSafety = false),
    (t: typeof fixture.target) => (t.application.catalog!.grants = []),
    (t: typeof fixture.target) =>
      Object.assign(t.application, { credentials: [] }),
  ]) {
    const target = structuredClone(fixture.target);
    change(target);
    assert.throws(() => plan(target));
  }
  refuse("account", ({ observed: o }) => (o.account.region = "us-west-2"));
});

test("M3-05 | no approval through stale, mismatched, over-budget or self-reviewed snapshots", () => {
  assert.throws(() => review(fixture, approved, now + 300001));
  assert.throws(() => review(fixture, approved, now - 1));
  refuse(
    "review",
    ({ observed: o }) => (o.authorization.expiresAt = o.observedAt),
  );
  refuse(
    "review",
    ({ observed: o }) =>
      (o.authorization.accountOwner = o.authorization.independentReviewer),
  );
  refuse(
    "account",
    ({ observed: o }) => (o.authorization.productionDecision = "granted"),
  );
  refuse("quota", ({ observed: o }) => (o.account.MaxSendRate = 0.5));
  refuse("quota", ({ observed: o }) => (o.account.Max24HourSend = 99));
  refuse(
    "budget",
    ({ observed: o }) => (o.account.remainingBudgetMicros = 2000),
  );
  const cutoff = now + 270000;
  assert.equal(
    review(fixture, approved, cutoff - 1).evidenceExpiresAt,
    new Date(cutoff).toISOString(),
  );
  assert.throws(() => review(fixture, approved, cutoff), /feedback/);
  const brief = structuredClone(fixture);
  brief.observed.authorization.expiresAt = new Date(now + 1000).toISOString();
  assert.equal(
    review(brief, approved, now).evidenceExpiresAt,
    brief.observed.authorization.expiresAt,
  );
  for (const bucket of [
    "organization",
    "provider",
    "project",
    "application",
    "sender",
  ] as const) {
    const limited = structuredClone(fixture);
    limited.target.application.capacity![bucket].monthlyMicros = 1;
    limited.observed.planDigest = plan(limited.target).digest;
    assert.throws(
      () => review(limited, plan(limited.target).digest, now),
      /budget/,
    );
  }
  const low = structuredClone(fixture);
  low.target.budgetMicros = 100;
  low.observed.planDigest = plan(low.target).digest;
  assert.throws(() => review(low, plan(low.target).digest, now), /budget/);
});

test("M3-01/02/05 | executable review accepts only bounded inputs and never echoes private fields", () => {
  const run = (args: string[], input: string) =>
    spawnSync(process.execPath, ["dist/scripts/ses/cli.js", ...args], {
      input,
      encoding: "utf8",
    });
  const data = JSON.parse(run(["example"], "").stdout);
  const digest = JSON.parse(
    run(["plan"], JSON.stringify(data.target)).stdout,
  ).digest;
  const result = run(["check", digest], JSON.stringify(data));
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).authorized, false);
  assert(!result.stdout.includes(data.observed.account.id));
  data.observed.identity.VerifiedForSendingStatus = false;
  const drift = run(["check", digest], JSON.stringify(data));
  assert.equal(drift.status, 1);
  assert.equal(JSON.parse(drift.stderr).check, "identity");
  assert(!drift.stderr.includes(data.observed.identity.domain));
  for (const value of [
    '{"target":"sensitive","target":{}}',
    '{"sensitive":"private"}',
    "sensitive".repeat(60000),
  ]) {
    const denied = run(["check", digest], value);
    assert.equal(denied.status, 1);
    assert.equal(denied.stdout, "");
    assert(!denied.stderr.includes("sensitive"));
  }
});
