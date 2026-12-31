import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { inspect } from "./inventory.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { validate, renewal } from "./renew.mjs";
test("T125 renew only the reviewed, observed, already active route", () => {
  const f = fixture(),
    o = fixture(),
    s = fixture(),
    w = fixture();
  const trust = {
    ...f.trust,
    witnessPin: w.trust.owner,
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
    witness: fingerprint("w"),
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
