import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { inspect, roles, units } from "./inventory.mjs";
import { reconcile, invocation, localDeadline } from "./supervisor.mjs";
import { permitFor, launchSettings } from "./supervisor-launch.mjs";

test("T119 role-specific permit binds registry, assignment and lifetime", () => {
  const { trust, build, genesis } = fixture();
  const current = inspect(build(2, inspect(genesis, trust)), trust);
  for (const role of roles) {
    const template = readFileSync(
      "infra/host/hc-" + role + "@.service",
      "utf8",
    );
    assert.ok(template.includes("BindsTo=hc-supervisor@" + role + ".service"));
    assert.ok(
      template.includes("LoadCredential=permit:/run/hc-" + role + "/%i.json"),
    );
    const until = Date.now() + 10000;
    const p = permitFor(current, current.entries[0], role, until);
    const { epoch, port, digest, metrics } = p;
    const mounted = { epoch, port, digest, metrics };
    const args = [
      role,
      p.id,
      p,
      mounted,
      current.decision.products[0].registry,
    ];
    const env = launchSettings(...args, until - 1);
    assert.equal(env.HC_MODE, role);
    const mount = "/etc/hc/instances/" + p.id + "/" + role + "/";
    assert.equal(env.HC_PRODUCTION_REVIEW, mount + "review.json");
    assert.equal(
      env.HC_PRODUCTION_SESSION,
      role === "api" ? undefined : mount + "session.json",
    );
    assert.equal(env.HC_PRIVATE, "yes");
    assert.equal(env.HC_METRICS_PORT, String(metrics));
    assert.equal(!!env.HC_BINDING_DIR, role !== "intake");
    for (const [index, value] of [
      [0, "all"],
      [1, current.entries[1].id],
      [3, { ...mounted, epoch: epoch + 1 }],
      [4, current.decision.products[1].registry],
    ]) {
      const bad = args.slice();
      bad[index] = value;
      assert.throws(() => launchSettings(...bad, until - 1));
    }
    assert.throws(() => launchSettings(...args, until));
  }
});
test("T119 changed digest stops the affected running instance before restart; pending changes never start", async () => {
  const { trust, build, genesis } = fixture();
  const current = inspect(build(2, inspect(genesis, trust)), trust);
  const active = units(current.entries, "api");
  const started = new Map(
    active.map((unit, i) => [unit, current.entries[i].digest]),
  );
  const calls = [];
  const system = async (...args) => calls.push(args);
  started.set(active[1], "previous");
  await reconcile("api", current.entries, active, system, started);
  assert.deepEqual(calls, [
    ["stop", active[1]],
    ["start", active[1]],
  ]);
  calls.length = 0;
  await reconcile("api", current.entries, [active[0]], system, started, true);
  assert.deepEqual(calls, []);
});

test("T119 permits expire on the earlier clock and charge query latency", () => {
  assert.equal(localDeadline(32000, 2000, 500), 30500);
  assert.equal(localDeadline(32000, 2000, 3500), 32000);
  assert.equal(localDeadline(32000, 31990, 31000), 31010);
});
test("T119 process identity requires a single running service observation", () => {
  const id = "e".repeat(32);
  assert.equal(invocation("InvocationID=" + id + "\nActiveState=active\n"), id);
  for (const state of ["activating", "failed", "inactive", "deactivating"])
    assert.equal(
      invocation("ActiveState=" + state + "\nInvocationID=" + id),
      undefined,
    );
  assert.equal(
    invocation("ActiveState=active\nInvocationID=" + "0".repeat(32)),
    undefined,
  );
  assert.equal(invocation("ActiveState=active"), undefined);
});

test("T119 periodic restart survives an initial inventory or witness outage", () => {
  const unit = readFileSync("infra/host/hc-supervisor@.service", "utf8");
  const n = (key) =>
    Number(unit.match(new RegExp("^" + key + "=([0-9]+)$", "m"))[1]);
  assert.ok(
    n("RestartSec") * n("StartLimitBurst") > n("StartLimitIntervalSec"),
  );
});
