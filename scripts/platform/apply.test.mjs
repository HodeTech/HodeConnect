import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./fixture.mjs";
import { checkProof } from "./apply.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";

test("T120 stage must have independent recent evidence bound to the exact diff", () => {
  const f = fixture(),
    observer = fixture(),
    now = Date.now();
  const trust = {
    ...f.trust,
    witnessKey: observer.trust.key,
    witnessPin: observer.trust.owner,
  };
  const expected = {
    operation: f.genesis.decision.operation,
    phase: "close",
    entered: now,
    digest: trust.genesis,
    delta: { stop: [], start: [] },
  };
  const d = {
    type: "hc.install-step.1",
    observed: now,
    request: fingerprint(expected),
    checks: [
      "fenced",
      "queuesDrained",
      "reservationsResolved",
      "lateEvidenceArchived",
      "subscribersReconciled",
    ],
  };
  const packet = observer.signed(d);
  assert.throws(() =>
    checkProof(
      observer.signed({ ...d, observed: now - 1 }),
      expected,
      trust,
      now,
    ),
  );
  assert.equal(checkProof(packet, expected, trust, now), d.request);
  assert.throws(() => checkProof(f.signed(d), expected, trust, now));
  assert.throws(() =>
    checkProof(packet, { ...expected, phase: "witness" }, trust, now),
  );
  assert.throws(() => checkProof(packet, expected, trust, now + 30000));
  assert.throws(() =>
    checkProof(
      observer.signed({ ...d, checks: d.checks.slice(1) }),
      expected,
      trust,
      now,
    ),
  );
});
