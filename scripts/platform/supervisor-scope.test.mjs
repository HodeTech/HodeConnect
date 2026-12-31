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

test("T129 worker mount and permit must independently agree on the one-use restriction", async () => {
  const { demonstration } = await import("./trial-fixture.mjs");
  const { fingerprint } = await import("../../dist/src/platform/plan.js");
  const c = demonstration();
  const grant = permitFor(c.state, c.state.entries[0], "worker", c.now + 10000);
  const { digest, metrics, port, epoch, trial, ...rest } = grant;
  const plain = { digest, metrics, port, epoch };
  const mount = { ...plain, trialPin: fingerprint(trial) };
  const launch = (p, m = mount) =>
    launchSettings(
      "worker",
      grant.id,
      p,
      m,
      c.installed.decision.products[0].registry,
      c.now,
    );
  assert.deepEqual(JSON.parse(launch(grant).HC_TRIAL), trial);
  assert.throws(() => launch(grant, plain));
  assert.throws(() => launch({ ...plain, ...rest }));
  assert.throws(() =>
    launch({ ...grant, trial: { ...trial, until: trial.until + 1 } }),
  );
});

test("T129 a continuation can finish a pending expired installation but cannot extend the trial", async () => {
  const { demonstration } = await import("./trial-fixture.mjs");
  const { candidate } = await import("./inventory.mjs");
  const c = demonstration(),
    at = c.installed.decision.until + 1;
  const before = inspect(c.empty, c.trust);
  const continuation = c.signed({
    type: "hc.inventory.resume.1",
    digest: c.state.digest,
    operation: c.installed.decision.operation,
    issued: at,
    until: at + 10000,
  });
  assert.throws(() => candidate(c.installed, c.trust, before, at));
  const { next } = candidate(c.installed, c.trust, before, at, continuation);
  const permit = permitFor(next, next.entries[0], "worker", at + 1000);
  assert.ok(permit.trial.until < at);
  assert.equal(permit.trial.until, c.d.until);
});

test("T129 rejects a general-purpose workload or credential surviving the trial", async () => {
  const { demonstration } = await import("./trial-fixture.mjs");
  const { fingerprint } = await import("../../dist/src/platform/plan.js");
  const c = demonstration();
  for (const delta of [
    { batch: true },
    { expiresAt: new Date(c.d.until + 1).toISOString() },
    { scopes: ["messages.write", "messages.read"] },
    { scopes: ["templates.manage"] },
  ]) {
    const raw = structuredClone(c.installed.decision);
    const [p] = raw.products;
    Object.assign(p.registry[0].credentials[0], delta);
    p.plan.registry = fingerprint(p.registry);
    raw.assignments[0].identity.plan = fingerprint(p.plan);
    assert.throws(() => inspect(c.signed(raw), c.trust));
  }
});
