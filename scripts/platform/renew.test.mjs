import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { inspect } from "./inventory.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { validate, renewal, extend } from "./renew.mjs";
test("T125 renew only the reviewed, observed, already active route", async () => {
  const f = fixture(),
    o = fixture(),
    s = fixture(),
    w = fixture();
  const trust = {
    ...f.trust,
    witnessPin: w.trust.owner,
    witnessKey: w.trust.key,
    observer: o.trust.key,
    signer: s.trust.key,
  };
  const empty = inspect(f.genesis, trust),
    live = inspect(f.build(1, empty), trust);
  const t = Date.now();
  const d = {
    type: "hc.renew.1",
    operation: randomUUID(),
    issued: t - 1000,
    until: t + 900000,
    scope: live.entries[0].scope,
    inventory: live.digest,
    epoch: 1,
    route: leaseRoute(live.decision.products[0].registry[0]),
    continuity: fingerprint("policy"),
    observer: o.trust.owner,
    signer: s.trust.owner,
    revision: "3",
  };
  const binding = fingerprint("installed");
  const observation = {
    scope: d.scope,
    head: [2, binding, "0"],
    stopped: null,
    revision: null,
  };
  const p = {
    type: "hc.providers.1",
    grant: fingerprint(d),
    binding,
    generation: 2,
    observed: t,
    dnsTTL: 180,
    intake: t,
    workerUntil: t + 400000,
    intakeUntil: t + 400000,
    certificateUntil: t + 400000,
    witness: fingerprint(observation),
    healthy: true,
    apiRead: binding,
    workerRead: binding,
  };
  const r = {
    type: "hc.lease.1",
    proof: fingerprint(p),
    previous: t + 60000,
    until: t + 120000,
  };
  const input = () => ({
    owner: f.signed(d),
    measurement: o.signed(p),
    consent: s.signed(r),
  });
  const row = {
    ...d,
    enabled: true,
    mode: "active",
    generation: 2,
    digest: binding,
    provider_observed: new Date(t),
    valid_until: new Date(r.previous),
    expires: new Date(t + 300000),
  };
  const verified = validate(input(), trust, live);
  assert.equal(renewal(verified, row, t), r.until);
  assert.throws(() =>
    renewal(
      { ...verified, permission: { ...r, until: r.previous + 1 } },
      row,
      t,
    ),
  );
  assert.throws(() => validate(input(), { ...trust, vpn: d.signer }, live));
  const disabled = structuredClone(live);
  disabled.decision.products[0].registry[0].enabled = false;
  assert.throws(() => validate(input(), trust, disabled));
  const head = w.signed({
    type: "hc.head.1",
    release: trust.release,
    generation: live.decision.generation,
    digest: live.digest,
    observed: t,
  });
  const statement = [];
  let primary = t,
    heartbeat = t;
  const db = {
    async query(sql, args) {
      statement.push(sql);
      if (sql.startsWith("select * from")) {
        assert.equal(args[4], fingerprint(verified));
        return {
          rows: [
            {
              ...row,
              sequence: live.decision.generation,
              inventory: live.digest,
              witness: observation,
              at_time: new Date(t),
              intake: new Date(heartbeat),
            },
          ],
        };
      }
      if (sql.startsWith("select clock_timestamp"))
        return { rows: [{ at: new Date(primary) }] };
    },
  };
  for (const confirming of [true, false]) {
    assert.equal(
      (await extend(db, verified, live, trust, head, confirming)).until,
      r.until,
    );
    assert.match(
      statement.at(-3),
      confirming ? /confirm_lease/ : /renew_lease/,
    );
    assert.equal(statement.at(-1), "commit");
  }
  heartbeat = t - 1;
  await assert.rejects(extend(db, verified, live, trust, head));
  assert.equal(statement.at(-1), "rollback");
  heartbeat = t;
  primary = t - 1;
  await assert.rejects(extend(db, verified, live, trust, head, true));
  assert.equal(statement.at(-1), "rollback");
  assert.throws(() => validate(input(), trust, empty));
  assert.throws(() =>
    validate(input(), { ...trust, signer: o.trust.key }, live),
  );
  for (const change of [
    { enabled: false },
    { revision: "4" },
    { mode: "check" },
    { epoch: 2 },
    { valid_until: new Date(t) },
    { generation: 3 },
    { expires: new Date(t + 95000) },
  ])
    assert.throws(() => renewal(verified, { ...row, ...change }, t));
  for (const change of [
    { intake: t - 30000 },
    { intake: d.issued - 1 },
    { dnsTTL: 119 },
    { workerUntil: t + 160000 },
    { intakeUntil: t + 150000 },
    { certificateUntil: t + 119999 },
  ]) {
    const q = { ...p, ...change };
    const ok = validate(
      {
        ...input(),
        measurement: o.signed(q),
        consent: s.signed({ ...r, proof: fingerprint(q) }),
      },
      trust,
      live,
    );
    assert.throws(() => renewal(ok, row, t));
  }
  const old = r.previous;
  r.previous = r.until;
  r.until += 45000;
  p.intake = t + 50000;
  r.proof = fingerprint(p);
  assert.equal(
    renewal(
      validate(input(), trust, live),
      { ...row, valid_until: new Date(r.previous) },
      t + 50000,
    ),
    r.until,
  );
  assert.throws(() =>
    renewal(verified, { ...row, valid_until: new Date(old + 60000) }, t),
  );
});
import { releaseArtifacts } from "../../dist/src/delivery/canary.js";
import { sesProfile } from "../../dist/src/delivery/ses/profile.js";
import { verifyBroker } from "./rotate.mjs";
import { registry } from "../../dist/src/access/registry.js";
import { readFileSync } from "node:fs";
test("T125 STS timer is tied to a running role, its live epoch and exact registry", () => {
  const f = fixture();
  const current = inspect(f.build(2, inspect(f.genesis, f.trust)), f.trust);
  const apps = current.decision.products[0].registry;
  const [app] = registry(apps);
  const review = {
    registry: fingerprint(app),
    epoch: 1,
    profile: sesProfile(app),
    m2c: releaseArtifacts(app),
    m3: releaseArtifacts(app),
    nonProduction: {
      accounts: [],
      credentials: [fingerprint("c")],
      workloads: [fingerprint("w")],
    },
    approved: {
      isolation: true,
      staging: true,
      restore: true,
      pager: true,
      optIn: true,
      previousSenderStopped: true,
      continuous: true,
      legacyAccessRetired: true,
    },
    sessions: { worker: fingerprint("worker"), intake: fingerprint("intake") },
  };
  const read = (name) => readFileSync("infra/host/hc-" + name, "utf8");
  for (const role of ["worker", "intake"]) {
    const d = { account: app.route.account, purpose: role };
    const id = current.entries[0].id;
    verifyBroker(id, role, d, apps, 1, review);
    assert.throws(
      () =>
        verifyBroker(id, role, d, [{ ...apps[0], enabled: false }], 1, review),
      /Inactive application/,
    );
    assert.throws(() =>
      verifyBroker(id, role, d, apps, 1, {
        ...review,
        m3: fingerprint("stale"),
      }),
    );
    assert.throws(() =>
      verifyBroker(current.entries[1].id, role, d, apps, 1, review),
    );
    assert.throws(() => verifyBroker(id, role, d, apps, 2, review));
    assert.throws(() =>
      verifyBroker(id, role, { ...d, account: "other" }, apps, 1, review),
    );
    assert.throws(() =>
      verifyBroker(id, role, d, apps, 1, {
        ...review,
        registry: fingerprint("other"),
      }),
    );
    assert.ok(
      read(role + "@.service").includes(
        "Wants=hc-session-" + role + "@%i.timer",
      ),
    );
    assert.ok(
      read("session-" + role + "@.timer").includes(
        "PartOf=hc-" + role + "@%i.service",
      ),
    );
    assert.ok(
      read("session-" + role + "@.service").includes(
        "Requisite=hc-" + role + "@%i.service",
      ),
    );
  }
});
test("T125 invalid readback rolls back before a concurrent caller can use the same client", async () => {
  const calls = [];
  const db = {
    async query(sql) {
      calls.push(sql);
      if (sql.startsWith("select"))
        return { rows: [{ at_time: new Date(), witness: {} }] };
    },
  };
  const input = {
    d: {},
    proof: { binding: fingerprint("b"), witness: fingerprint("different") },
    permission: { previous: 1, until: 2 },
  };
  const first = extend(db, input);
  await Promise.all([
    assert.rejects(first, /Platform evidence mismatch/),
    assert.rejects(extend(db, input), /Dedicated connection required/),
    assert.rejects(
      extend({ totalCount: 1 }, input),
      /Dedicated connection required/,
    ),
  ]);
  assert.equal(calls.at(-1), "rollback");
  assert.equal(calls.length, 3);
});

test("T125 the two independently provisioned logins both require active product roles", () => {
  for (const [name, user, mode] of [
    ["hc-renew-confirm", "c", "confirm"],
    ["hc-renew", "r", "renew"],
  ]) {
    const unit = readFileSync("infra/host/" + name + "@.service", "utf8");
    assert.ok(unit.includes("User=" + user + "-%i"));
    assert.ok(unit.includes("renew.mjs %i " + mode));
    assert.ok(
      unit.includes(
        "Requisite=hc-api@%i.service hc-intake@%i.service hc-worker@%i.service",
      ),
    );
    if (mode === "renew")
      assert.match(unit, /Requires=hc-renew-confirm@%i.service/);
  }
});
