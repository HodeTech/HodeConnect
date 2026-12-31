import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { authorizePair, watch, confirm, contracts } from "./release.mjs";
import { verifyMain } from "../manual.mjs";
import { bundle } from "../deploy.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
import { inspect } from "./inventory.mjs";
test("T127 platform approval pins two inventories, installed controller and empty boot", () => {
  const f = fixture(),
    now = Date.now(),
    x = fixture();
  const trust = {
    ...f.trust,
    pair: h("pair"),
    network: h("network"),
    controller: h("controller"),
    backup: h("backup"),
    vpn: h("vpn"),
    witnessPin: x.trust.owner,
  };
  const initial = { ...f.genesis.decision, until: now + 1800000 };
  trust.genesis = h(initial);
  const c = { trust, next: f.signed(initial), prior: null };
  const d = {
    type: "hc.platform.release.1",
    environment: "production",
    issued: now,
    until: initial.until,
    operation: randomUUID(),
    sequence: 1,
    kind: "forward",
    previous: null,
    previousInventory: null,
    revision: "a".repeat(40),
    image: trust.root.image,
    artifact: h(2),
    archive: h(3),
    contracts: contracts(),
    sql: bundle,
    plan: h(trust.root),
    installation: trust.release,
    inventory: h(initial),
    pair: trust.pair,
    network: trust.network,
    controller: trust.controller,
    backup: trust.backup,
    external: trust.witnessPin,
    vpn: trust.vpn,
    pullRequest: 8,
    run: 10,
    verification: 11,
    attempt: 1,
    allow: "management-only",
  };
  assert.deepEqual(authorizePair(f.signed(d), c, now), d);
  for (const change of [
    { previous: h(1) },
    { inventory: h(2) },
    { allow: "send" },
    { controller: h("other") },
    { pair: h(2) },
    { sql: h(0) },
    { contracts: h(2) },
    { vpn: d.external },
    { type: "hc.inventory.1" },
  ])
    assert.throws(() => authorizePair(f.signed({ ...d, ...change }), c, now));
  assert.throws(() => authorizePair(f.signed(d), c, d.until));
  const prior = f.build(1, inspect(c.next, trust));
  const state = inspect(prior, trust);
  const next = {
    ...prior.decision,
    generation: 3,
    operation: randomUUID(),
    previous: state.digest,
    issued: now,
    until: d.until,
  };
  const later = {
    ...d,
    previous: h(20),
    previousInventory: state.digest,
    sequence: 2,
    inventory: h(next),
  };
  authorizePair(f.signed(later), { trust, prior, next: f.signed(next) }, now);
  next.applications[0].memoryMiB++;
  assert.throws(() =>
    authorizePair(
      f.signed({ ...later, inventory: h(next) }),
      { trust, prior, next: f.signed(next) },
      now,
    ),
  );
});
test("T127 challenge receipt and uninterrupted observation, no sleeping through gaps", async () => {
  const f = fixture(),
    at = Date.now(),
    req = { at, nonce: randomUUID() };
  const proof = f.signed({
    type: "hc.platform.receipt.1",
    request: h(req),
    observed: at,
    closed: true,
    ok: true,
    report: h("observed"),
  });
  confirm(req, proof, f.trust.key, f.trust.owner, at);
  assert.throws(() =>
    confirm(
      { ...req, nonce: randomUUID() },
      proof,
      f.trust.key,
      f.trust.owner,
      at,
    ),
  );
  assert.throws(() =>
    confirm(req, proof, f.trust.key, f.trust.owner, at + 15000),
  );
  let elapsed = 0,
    ticks = 0;
  await watch(
    () => ticks++,
    () => elapsed,
    (ms) => {
      elapsed += ms;
    },
  );
  assert.equal(elapsed, 900000);
  assert.equal(ticks, 181);
  await assert.rejects(
    watch(
      () => {},
      () => elapsed,
      () => {
        elapsed += 16000;
      },
    ),
  );
});

test("T127 initial receipt latency is excluded from observation time", async () => {
  let time = 0;
  await watch(
    () => {
      if (!time) time += 8000;
    },
    () => time,
    (ms) => {
      time += ms;
    },
  );
  assert.equal(time, 908000);
});
test("T127 release head must match main, rollback to a reviewed ancestor only", async () => {
  const revision = "b".repeat(40),
    tip = "c".repeat(40);
  const d = { revision, type: "hc.platform.release.1", kind: "rollback" };
  const evidence = {
    "branches/main": { commit: { sha: tip } },
    ["compare/" + revision + "..." + tip]: {
      merge_base_commit: { sha: revision },
      status: "ahead",
    },
  };
  const api = async (path) => evidence[path];
  await verifyMain(api, d);
  for (const change of [{ kind: "forward" }, { type: "hc-install-v1" }])
    await assert.rejects(verifyMain(api, { ...d, ...change }));
  const comparison = evidence["compare/" + revision + "..." + tip];
  comparison.status = "diverged";
  await assert.rejects(verifyMain(api, d));
  comparison.status = "ahead";
  comparison.merge_base_commit.sha = tip;
  await assert.rejects(verifyMain(api, d));
});
