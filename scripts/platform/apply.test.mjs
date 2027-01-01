import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./fixture.mjs";
import { checkProof, readWitness } from "./apply.mjs";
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
    measurement: fingerprint("independent probe"),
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

test("T120 B signs only readbacks bound to a signed transition and the exact host request", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { candidate, inspect, pin } = await import("./inventory.mjs");
  const { stepOutputs } = await import("./observer.mjs");
  const { checks } = await import("./apply.mjs");
  const f = fixture(),
    key = generateKeyPairSync("ed25519");
  const trust = {
    ...f.trust,
    witnessKey: key.publicKey,
    witnessPin: pin(key.publicKey),
  };
  const prior = inspect(f.genesis, trust);
  for (const previous of [null, f.genesis]) {
    const packet = previous ? f.build(1, prior) : f.genesis;
    const now = Date.now();
    const { next, delta } = candidate(packet, trust, previous && prior, now);
    for (const phase of Object.keys(checks)) {
      const expected = {
        operation: next.decision.operation,
        phase,
        entered: now,
        digest: next.digest,
        delta,
      };
      const request = {
        expected,
        wiring: next.wiring,
        inventory: next.digest,
        checks: checks[phase],
      };
      const measurement = {
        request: fingerprint(request),
        observed: now,
        checks: Object.fromEntries(
          checks[phase].map((k) => [k, fingerprint(k)]),
        ),
      };
      const step = (patch = {}, digest = previous && prior.digest) =>
        stepOutputs(
          digest,
          key.privateKey,
          trust,
          { packet, previous, request, measurement, ...patch },
          now,
        );
      const { receipt: proof, witness } = step();
      assert.equal(
        checkProof(proof, expected, trust, now),
        fingerprint(expected),
      );
      assert.equal(proof.decision.measurement, fingerprint(measurement));
      assert.throws(() =>
        step({ measurement: { ...measurement, checks: {} } }),
      );
      assert.throws(() =>
        step({ measurement: { ...measurement, observed: now - 1 } }),
      );
      assert.throws(() =>
        step({ request: { ...request, wiring: { unexpected: true } } }),
      );
      assert.throws(() => step({}, fingerprint("other")));
      if (phase === "witness") {
        assert.equal(readWitness(witness, trust, now), next.digest);
        assert.throws(() => readWitness(witness, trust, now + 30000));
        assert.throws(() => readWitness(proof, trust, now));
        assert.deepEqual(step({}, next.digest), { receipt: proof, witness });
      } else {
        assert.equal(witness, undefined);
        assert.throws(() => step({}, next.digest));
      }
    }
  }
});
