import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { plan } from "../scripts/ses/plan.js";
import { example } from "../scripts/ses/example.js";
import { review } from "../scripts/ses/review.js";
import { simulatorAddress } from "../src/delivery/routing.js";
const now = Date.parse("2026-12-22T12:00:00Z");
const fixture = example(now);
const approved = plan(fixture.target).digest;
function refuse(mutate: (v: typeof fixture) => void) {
  const input = structuredClone(fixture);
  mutate(input);
  assert.throws(() => review(input, approved, now));
}

test("M3-01 | preserve staff MX and require regional verification, signing and alignment", () => {
  const ok = review(fixture, approved, now);
  assert.equal(ok.authorized, false);
  assert.equal(ok.maximumMicros, 2280);
  refuse(({ observed: o }) => o.dns.staffMxAfter[0]![0]++);
  refuse(({ observed: o }) => o.dns.mailFromMx.push(...o.dns.staffMxBefore));
  refuse(({ observed: o }) => o.dns.mailFromSpf.push("v=spf1 -all"));
  refuse(({ observed: o }) => (o.dns.dmarc = []));
  refuse(({ observed: o }) => (o.identity.Tokens[1] = o.identity.Tokens[0]!));
  refuse(
    ({ observed: o }) => (o.identity.SigningHostedZone = "other.amazonses.com"),
  );
  refuse(({ observed: o }) =>
    Object.assign(o.identity, { SigningEnabled: false }),
  );
  refuse(({ observed: o }) =>
    Object.assign(o.identity, { VerifiedForSendingStatus: false }),
  );
  refuse(({ observed: o }) => (o.identity.MailFromDomain = "example.org"));
  refuse(({ target: t }) => (t.application.support = "team@example.org"));
  refuse(({ target: t }) => t.application.catalog!.generation++);
});

test("M3-02 | independent roles, fixed mailbox set, exact event path and fresh evidence", () => {
  const { expected: r } = plan(fixture.target);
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
    refuse(({ observed: o }) =>
      Object.assign(o.bindings as object, { [name]: {} }),
    );
  refuse(
    ({ observed: o }) =>
      (o.feedback.lastCorrelatedAt = new Date(now - 300001).toISOString()),
  );
  refuse(({ observed: o }) => Object.assign(o.feedback, { deadLetters: 1 }));
  refuse(({ target: t }) => (t.intakeRole = t.senderRole));
  refuse(({ target: t }) => (t.application.sharedSafety = false));
  refuse(({ target: t }) => (t.application.catalog!.grants = []));
  refuse(({ target: t }) => Object.assign(t.application, { credentials: [] }));
  refuse(({ observed: o }) => (o.account.region = "us-west-2"));
});

test("M3-05 | no approval through stale, mismatched, over-budget or self-reviewed snapshots", () => {
  assert.throws(() => review(fixture, approved, now + 300001));
  assert.throws(() => review(fixture, approved, now - 1));
  refuse(({ observed: o }) => (o.authorization.expiresAt = o.observedAt));
  refuse(
    ({ observed: o }) =>
      (o.authorization.accountOwner = o.authorization.independentReviewer),
  );
  refuse(({ observed: o }) => (o.authorization.productionDecision = "granted"));
  refuse(({ observed: o }) => (o.account.MaxSendRate = 0.5));
  refuse(({ observed: o }) => (o.account.Max24HourSend = 99));
  refuse(({ observed: o }) => (o.account.remainingBudgetMicros = 2000));
  const low = structuredClone(fixture);
  low.target.budgetMicros = 100;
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
