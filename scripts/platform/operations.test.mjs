import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { signedHead } from "./observer.mjs";
import { match } from "./supervisor.mjs";
import { inspect, pin, roles, units } from "./inventory.mjs";
import { metrics } from "./metrics.mjs";
import { schedule } from "./rotate.mjs";
test("T125 refresh before threshold and budget retries", () => {
  assert.deepEqual(schedule(100000, 1000000, 699999, 1000), {
    due: false,
    next: 700000,
    remaining: 300001,
  });
  assert.equal(schedule(100000, 1000000, 700000, 1000).due, true);
  assert.equal(schedule(100000, 1000000, 450000, 200000).due, true);
  assert.throws(() => schedule(100000, 1000000, 1000000, 10));
});
test("T126 independent head, zero and two expected scopes, opaque metrics", () => {
  const f = fixture(),
    k = generateKeyPairSync("ed25519");
  Object.assign(f.trust, {
    witnessKey: k.publicKey,
    witnessPin: pin(k.publicKey),
  });
  const zero = inspect(f.genesis, f.trust),
    t = Date.now();
  for (const current of [zero, inspect(f.build(2, zero), f.trust)]) {
    const row = {
      operation: current.decision.operation,
      digest: current.digest,
      phase: "committed",
      generation: current.decision.generation,
      release: f.trust.release,
    };
    const proof = signedHead(current, row, k.privateKey, f.trust, t);
    assert.equal(match(proof, f.trust, current, row, t + 29999), t + 30000);
    assert.throws(() => match(proof, f.trust, current, row, t + 30000));
    assert.throws(() =>
      signedHead(
        current,
        { ...row, phase: "prepare" },
        k.privateKey,
        f.trust,
        t,
      ),
    );
    const beats = {},
      data = {};
    for (const role of roles) {
      const list = units(current.entries, role);
      beats[role] = {
        digest: current.digest,
        instances: list.slice(1).map((unit) => ({ unit })),
      };
      data[role] = {
        expected: list.length,
        observed: new Date(t).toISOString(),
      };
    }
    const body = metrics(current, data, beats, t);
    assert.doesNotMatch(body, /sample|example|@|project|serviceb|https/);
    assert.equal(
      (body.match(/hc_scope_expected/g) ?? []).length,
      current.entries.length * 3,
    );
    const lines = body.trim().split("\n");
    assert.equal(lines.length, 9 + 6 * current.entries.length);
    assert.ok(lines.includes("hc_inventory_scopes " + current.entries.length));
    for (const role of roles) {
      assert.ok(
        lines.includes(
          'hc_supervisor_timestamp_seconds{role="' + role + '"} ' + t / 1000,
        ),
      );
      current.entries.forEach(({ id }, i) => {
        const suffix = '{role="' + role + '",slot="' + id + '"} ';
        assert.ok(lines.includes("hc_scope_expected" + suffix + "1"));
        assert.ok(
          lines.includes("hc_scope_running" + suffix + Number(i !== 0)),
        );
      });
    }
  }
});
