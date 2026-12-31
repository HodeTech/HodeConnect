import assert from "node:assert/strict";
import test from "node:test";
import { inspect, roles } from "./inventory.mjs";
import { fixture } from "./fixture.mjs";
import { summarize } from "./health.mjs";
test("T121 cross-boot, missing or mixed generation signals cannot create an empty report", () => {
  const f = fixture(),
    current = inspect(f.genesis, f.trust);
  const row = {
    phase: "committed",
    generation: 1,
    image: f.trust.root.image,
    operation: current.decision.operation,
  };
  const beats = Object.fromEntries(
    roles.map((role) => [
      role,
      {
        role,
        observed: new Date().toISOString(),
        expected: 0,
        instances: [],
        boot: "boot",
        generation: 1,
        digest: current.digest,
      },
    ]),
  );
  const report = () =>
    summarize(current, row, "boot", beats, {
      backup: null,
      alarm: null,
      provider: null,
    });
  assert.equal(report().worker.healthy, true);
  beats.api.boot = "past";
  assert.throws(report);
  beats.api.boot = "boot";
  beats.intake.generation = 3;
  assert.throws(report);
  delete beats.worker;
  assert.throws(report);
});
