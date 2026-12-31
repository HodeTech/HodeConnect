import { test } from "node:test";
import assert from "node:assert/strict";
import { demonstration } from "./trial-fixture.mjs";
import { preview, accepted, approved, trialSummary } from "./qualification.mjs";
import { candidate, inspect } from "./inventory.mjs";
import { permitFor } from "./supervisor-launch.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";

test("T128 signed empty evidence requires all twelve current records and same deployment", () => {
  const c = demonstration(),
    a = c.acceptance.decision;
  assert.deepEqual(accepted(c.acceptance, c, c.now), a);
  const { T117, ...others } = a.checks;
  for (const delta of [
    { checks: others },
    { checks: { ...others, T117: others.T118 } },
    { checks: { ...others, T117: { ...T117, validUntil: c.now } } },
    {
      checks: {
        ...a.checks,
        T128: { ...a.checks.T128, at: c.empty.decision.issued - 1 },
      },
    },
    { operation: c.empty.decision.operation },
    { conditions: { ...a.conditions, observation: "local" } },
    { conditions: { ...a.conditions, scopes: 1 } },
    { network: h(2) },
    { image: h(7) },
    { inventory: c.d.inventory },
  ]) {
    assert.throws(() => accepted(c.signed({ ...a, ...delta }), c, c.now));
  }
  assert.throws(() => accepted(c.acceptance, c, a.until));
  for (const delta of [
    { witnessKey: c.trust.key },
    { vpn: c.trust.witnessPin },
    { vpn: c.trust.owner },
  ]) {
    const trust = { ...c.trust, ...delta };
    assert.throws(() => accepted(c.acceptance, { ...c, trust }, c.now));
  }
});
test("T129 approval is for one immutable envelope, SES route, inventory and time window", () => {
  const c = demonstration();
  assert.deepEqual(preview(c.packet, c, c.now, c.mail), c.mail);
  for (const delta of [
    { to: { address: "other@example.org" } },
    { subject: "changed" },
    { visible: {} },
    { purpose: "marketing" },
  ])
    assert.throws(() => preview(c.packet, c, c.now, { ...c.mail, ...delta }));
  for (const delta of [
    { epoch: 2 },
    { route: h(2) },
    { platform: h(3) },
    { attempts: 2 },
    { maximumMicros: 0 },
    { readiness: c.acceptance.decision.checks.T128.record },
    { until: c.d.until + 1 },
  ]) {
    assert.throws(() => approved(c.signed({ ...c.d, ...delta }), c, c.now));
  }
  assert.throws(() => approved(c.packet, c, c.d.until));
  const entry = c.state.entries[0];
  assert.deepEqual(permitFor(c.state, entry, "worker", c.now + 10000).trial, {
    operation: c.d.operation,
    inventory: c.d.inventory,
    until: c.d.until,
  });
  assert.ok(!permitFor(c.state, entry, "api", c.now + 10000).trial);
  assert.throws(() =>
    candidate(c.build(1, c.state, 2), c.trust, c.state, c.now),
  );
  assert.equal(
    candidate(c.returned, c.trust, c.state, c.now).next.entries.length,
    0,
  );
  assert.throws(() =>
    inspect(
      c.signed({
        ...c.build(2, inspect(c.empty, c.trust)).decision,
        trial: c.installed.decision.trial,
      }),
      c.trust,
    ),
  );
});

test("T129 the operator checks a verified SES route and tariff before signing", () => {
  const c = demonstration();
  const summary = trialSummary(c.d, c, c.now, c.mail);
  const { app } = approved(c.packet, c, c.now);
  const { account, region, configurationSet, topic, queue } = app.route;
  assert.deepEqual(summary, {
    mail: c.mail,
    route: { account, region, configurationSet, topic, queue },
    tariff: app.capacity.tariff,
    estimatedMicros: c.d.maximumMicros,
    maximumMicros: c.d.maximumMicros,
  });
  assert.throws(() =>
    trialSummary({ ...c.d, route: h("wrong") }, c, c.now, c.mail),
  );
  assert.throws(() =>
    trialSummary(
      { ...c.d, maximumMicros: c.d.maximumMicros - 1 },
      c,
      c.now,
      c.mail,
    ),
  );
  // Even a matching envelope hash cannot make the sender or reply route valid.
  for (const delta of [
    { from: { ...c.mail.from, displayName: "Unknown" } },
    { replyTo: c.mail.to },
    { purpose: "transactional" },
    { text: "x".repeat(4096) },
  ]) {
    const mail = { ...c.mail, ...delta };
    const d = { ...c.d, envelope: h(mail) };
    assert.throws(() => trialSummary(d, c, c.now, mail));
    assert.throws(() => preview(c.signed(d), c, c.now, mail));
  }
});
