import assert from "node:assert/strict";
import test from "node:test";
import { candidate, inspect, history, pin, units } from "./inventory.mjs";
import { fixture } from "./fixture.mjs";
import { match, reconcile } from "./supervisor.mjs";
import { status } from "../../dist/src/platform/status.js";
test("T118 explicit genesis and signed monotonic inventory", () => {
  const { trust, genesis, build, signed } = fixture(),
    now = Date.now();
  const { next } = candidate(genesis, trust, null, now);
  for (const data of [
    null,
    build(1),
    build(0),
    signed({ ...genesis.decision, generation: 2 }),
    signed({ ...genesis.decision, network: {} }),
  ])
    assert.throws(() => candidate(data, trust, null, now));
  const packet = build(1, next);
  assert.throws(() => candidate(packet, trust, next, packet.decision.until));
  assert.throws(() =>
    candidate(packet, trust, next, packet.decision.issued - 1),
  );
  assert.throws(() =>
    candidate(
      packet,
      { ...trust, available: { ...trust.available, connections: 13 } },
      next,
      now,
    ),
  );
  assert.throws(() =>
    candidate({ ...packet, signature: genesis.signature }, trust, next, now),
  );
  assert.throws(() => candidate(packet, trust, null, now));
  assert.throws(() => candidate(genesis, trust, next, now));
  const second = fixture();
  assert.throws(() => inspect(genesis, second.trust));
  const observation = second.signed({
    type: "hc.head.1",
    release: trust.release,
    generation: 1,
    digest: next.digest,
    observed: now,
  });
  const args = [
    observation,
    {
      ...trust,
      witnessKey: second.trust.key,
      witnessPin: pin(second.trust.key),
    },
    next,
    { generation: 1, digest: next.digest, phase: "committed" },
  ];
  match(...args, now);
  assert.throws(() => match(...args, now + 30000));
  args[3].phase = "install";
  assert.throws(() => match(...args, now));
});
test("T119/T120 0 → 1 → 2 → 1 → 0 preserves unaffected services and stops only missing instances", async () => {
  const { trust, genesis, build, signed } = fixture();
  let previous = null;
  const active = new Set(),
    calls = [];
  for (const n of [0, 1, 2, 1, 0]) {
    const packet = previous ? build(n, previous) : genesis;
    const { next, delta } = candidate(packet, trust, previous, Date.now());
    assert.equal(delta.start.length + delta.stop.length, previous ? 1 : 0);
    await reconcile(
      "worker",
      next.entries,
      [...active],
      async (action, unit) => {
        calls.push(action);
        if (action === "stop") active.delete(unit);
        else active.add(unit);
      },
    );
    assert.deepEqual([...active], units(next.entries, "worker"));
    if (n === 2) {
      const conflict = build(n, next);
      conflict.decision.network.peers[0].address = "192.0.2.3";
      assert.throws(
        () => candidate(conflict, trust, next, Date.now()),
        /Signature rejected/,
      );
      assert.throws(
        () => candidate(signed(conflict.decision), trust, next, Date.now()),
        /Peer mismatch/,
      );
    }
    previous = next;
  }
  assert.deepEqual(calls, ["start", "start", "stop", "stop"]);
  await assert.rejects(
    reconcile("worker", [], ["other.service"], async () => assert.fail()),
  );
});
test("T121 unknown, stale or partial observation cannot imply verified idle", () => {
  const { trust, genesis } = fixture(),
    now = Date.now();
  const role = {
    expected: 0,
    running: 0,
    healthy: true,
    observed: new Date(now).toISOString(),
  };
  const data = {
    generation: 1,
    image: trust.root.image,
    environment: "production",
    operation: genesis.decision.operation,
    phase: "committed",
    api: role,
    worker: role,
    intake: role,
    backup: null,
    alarm: null,
    provider: null,
  };
  assert.equal(status(null, data.image, 0), null);
  assert.equal(status(data, data.image, 0, now).verified, true);
  assert.equal(status(data, data.image, 1, now).verified, false);
  assert.equal(status(data, data.image, 0, now + 31000).verified, false);
  assert.equal(
    status({ ...data, worker: { ...role, healthy: false } }, data.image, 0, now)
      .verified,
    false,
  );
});

test("T118/T120 reject unresumable identifiers and unusable role authorizations before journal entry", () => {
  const { trust, genesis, build, signed } = fixture();
  const initial = inspect(genesis, trust);
  const d = build(1, initial).decision;
  assert.throws(() =>
    inspect(
      signed({ ...d, operation: "AAAAAAAA-AAAA-4AAA-AAAA-AAAAAAAAAAAA" }),
      trust,
    ),
  );
  assert.throws(() => inspect(build(1, initial, 2147483648), trust));
  assert.throws(() => inspect(signed({ ...d, until: d.issued }), trust));
  for (const witnessPin of [
    trust.owner,
    trust.root.solo.recoveryKey,
    trust.root.trustRoot,
  ])
    assert.throws(() => inspect(genesis, { ...trust, witnessPin }));
});
test("T120 a reduced budget permits only a signed transition back within capacity", () => {
  const { trust, genesis, build } = fixture();
  const initial = inspect(genesis, trust);
  const two = build(2, initial);
  const prior = inspect(two, trust);
  const reduced = { ...trust, available: { ...trust.available, scopes: 1 } };
  assert.throws(() => inspect(two, reduced), /capacity/);
  assert.throws(() => history(two, reduced, trust.genesis));
  const installed = history(two, reduced, prior.digest);
  assert.throws(
    () => candidate(build(2, installed), reduced, installed, Date.now()),
    /capacity/,
  );
  assert.equal(
    candidate(build(1, installed), reduced, installed, Date.now()).delta.stop
      .length,
    1,
  );
});
