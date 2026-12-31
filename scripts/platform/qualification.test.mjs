import { test } from "node:test";
import assert from "node:assert/strict";
import { demonstration } from "./trial-fixture.mjs";
import { preview, accepted, approved } from "./qualification.mjs";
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
    { conditions: { ...a.conditions, observation: "local" } },
    { conditions: { ...a.conditions, scopes: 1 } },
    { network: h(2) },
    { image: h(7) },
    { inventory: c.d.inventory },
  ]) {
    assert.throws(() => accepted(c.signed({ ...a, ...delta }), c, c.now));
  }
  assert.throws(() => accepted(c.acceptance, c, a.until));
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
