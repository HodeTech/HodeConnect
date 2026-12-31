import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { collectedStatus } from "../../dist/src/platform/status.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { inspect, roles } from "./inventory.mjs";
import { fixture } from "./fixture.mjs";
import { heartbeat, summarize } from "./health.mjs";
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
  const now = Date.now();
  const report = () =>
    summarize(
      current,
      row,
      "boot",
      beats,
      {
        backup: null,
        alarm: null,
        provider: null,
      },
      now - 20000,
    );
  assert.equal(report().worker.healthy, true);
  const marker = { generation: 1, operation: row.operation };
  for (const invalid of [
    null,
    { ...marker, generation: 2 },
    { ...marker, operation: crypto.randomUUID() },
  ])
    assert.equal(
      collectedStatus(report(), invalid, f.trust.root, 0, now),
      null,
    );
  const result = collectedStatus(report(), marker, f.trust.root, 0, now);
  assert.equal(result.verified, true);
  assert.equal(Date.parse(result.checkedAt), now);
  assert.equal(
    collectedStatus(
      { ...report(), provider: new Date(now + 1).toISOString() },
      marker,
      f.trust.root,
      0,
      now,
    ),
    null,
  );
  const pending = summarize(
    current,
    { ...row, phase: "prepare", generation: 2 },
    "boot",
    beats,
    { alarm: null, backup: null, provider: null },
    now,
  );
  assert.equal(pending.generation, 2);
  assert.equal(
    collectedStatus(pending, { ...marker, generation: 2 }, f.trust.root, 0, now)
      .verified,
    false,
  );
  assert.ok(!("management" in result) && !("portfolio" in result));
  assert.equal(
    collectedStatus(report(), marker, f.trust.root, 0, now + 10000).verified,
    false,
  );
  assert.equal(
    collectedStatus(
      report(),
      marker,
      { ...f.trust.root, domain: "elsewhere.example.org" },
      0,
      now,
    ),
    null,
  );
  const other = { ...f.trust.root, products: fingerprint("other") };
  assert.equal(
    collectedStatus(
      { ...report(), portfolio: fingerprint("real") },
      marker,
      other,
      1,
      now,
    ),
    null,
  );
  beats.api.boot = "past";
  assert.throws(report);
  beats.api.boot = "boot";
  beats.intake.generation = 3;
  assert.throws(report);
  delete beats.worker;
  assert.throws(report);
});
test("T121 heartbeat is bounded and cannot be read through a link", () => {
  const dir = mkdtempSync(join(tmpdir(), "hc-pulse-"));
  const path = join(dir, "heartbeat.json");
  try {
    writeFileSync(path, '{"ok":true}', { mode: 0o640 });
    assert.equal(heartbeat(dir).ok, true);
    writeFileSync(path, " ".repeat(16384) + "{}");
    assert.throws(() => heartbeat(dir));
    rmSync(path);
    const other = join(dir, "other");
    writeFileSync(other, '{"ok":true}');
    symlinkSync(other, path);
    assert.throws(() => heartbeat(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
