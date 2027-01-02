import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { alarmNetwork, fixture } from "./fixture.mjs";
import {
  authorizePair,
  verifyBuild,
  watch,
  confirm,
  releaseSummary,
} from "./release.mjs";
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
  const meta = {
    revision: h(1).slice(0, 40),
    image: h(2),
    artifact: h(3),
    sql: bundle,
  };
  const built = { ...meta, clean: true, image: "sha256:" + meta.image };
  verifyBuild(meta, built);
  assert.throws(
    () => verifyBuild(meta, { ...built, image: "sha256:" + h("other") }),
    /Rebuilt/,
  );
  for (const key of Object.keys(built))
    assert.throws(
      () => verifyBuild(meta, { ...built, [key]: null }),
      /Rebuilt/,
    );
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
    panel: h("index.html"),
    contracts: h(
      [
        "openapi.yaml",
        "v2.openapi.json",
        "staff.openapi.json",
        "templates.openapi.yaml",
      ].map((name) => readFileSync("contracts/" + name, "utf8")),
    ),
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
    { vpn: trust.root.trustRoot },
    { type: "hc.inventory.1" },
  ])
    assert.throws(() => authorizePair(f.signed({ ...d, ...change }), c, now));
  assert.throws(() => authorizePair(f.signed(d), c, d.until));
  const key = (n) => Buffer.alloc(32, n).toString("base64");
  const nodes = {
    a: { id: 1, name: "node-a", ip: "10.239.1.2" },
    b: { id: 2, name: "node-b", ip: "10.239.1.3" },
  };
  const machine = (side, i) => ({
    ...nodes[side],
    publicIf: "eth0",
    privateIf: "eth1",
    adminKey: key(i),
    linkKey: key(i + 2),
    sshPin: h(i),
    users: {
      resolver: 10,
      ntp: 11,
      archive: 12,
      edge: 13,
      automation: 14,
      monitor: 18,
      ...(i === 1
        ? { panel: 15, sync: 16 }
        : { vaultArchive: 17, prometheus: 19, alertmanager: 20 }),
    },
  });
  const common = {
    environment: "production",
    project: trust.root.project,
    location: trust.root.region,
  };
  const network = {
    ...common,
    a: machine("a", 1),
    b: machine("b", 2),
    admin: "192.0.2.1",
    staff: "192.0.2.2",
    staffKey: key(5),
    dns: "192.0.2.3",
    ntp: "192.0.2.4",
    relay: "192.0.2.5",
  };
  const root = {
    ...trust.root,
    domain: "panel.hodeconnect.internal",
    issuer: "https://kimlik.hodeconnect.internal/realms/staff",
  };
  const initialPair = f.signed({ ...initial, root: h(root) });
  const pair = h({ ...common, nodes }),
    genesis = h(initialPair.decision);
  const connected = {
    trust: { ...trust, root, genesis, pair, network: h(network) },
    next: initialPair,
    prior: null,
  };
  const decision = {
    ...d,
    plan: h(root),
    inventory: genesis,
    pair,
    network: h(network),
  };
  const summary = releaseSummary(decision, connected, network, now);
  assert.deepEqual(summary.a, { id: 1, name: "node-a" });
  assert.deepEqual(summary.b, { id: 2, name: "node-b" });
  assert.equal(summary.productCount, 0);
  assert.doesNotMatch(JSON.stringify(summary), /192\.0|Key|Pin|10\.239/);
  assert.throws(() =>
    releaseSummary(decision, connected, { ...network, a: network.b }, now),
  );
  const alarm = alarmNetwork(network, ["1.1.1.1"]);
  const alarmPin = h(alarm);
  const alarmDecision = { ...decision, network: alarmPin };
  const alarmConfig = {
    ...connected,
    trust: { ...connected.trust, network: alarmPin },
  };
  assert.deepEqual(
    releaseSummary(alarmDecision, alarmConfig, alarm, now),
    summary,
  );
  assert.throws(() => releaseSummary(alarmDecision, alarmConfig, network, now));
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
  authorizePair(
    f.signed(later),
    { trust, previousTrust: trust, prior, next: f.signed(next) },
    now,
  );
  next.applications[0].memoryMiB++;
  assert.throws(() =>
    authorizePair(
      f.signed({ ...later, inventory: h(next) }),
      { trust, previousTrust: trust, prior, next: f.signed(next) },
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
  let reversed = 1000;
  await assert.rejects(
    watch(
      () => [at, at],
      () => --reversed,
      async () => {},
    ),
    /Platform evidence/,
  );
  await assert.rejects(
    watch(
      () => [at, at],
      () => at,
      async () => {},
    ),
    /Platform evidence/,
  );
  let elapsed = 0,
    ticks = 0;
  await watch(
    () => {
      ticks++;
      return [at + elapsed, at + elapsed];
    },
    () => elapsed,
    (ms) => {
      elapsed += ms;
    },
  );
  assert.equal(elapsed, 900000);
  assert.equal(ticks, 181);
  await assert.rejects(
    watch(
      () => [at + elapsed, at + elapsed],
      () => elapsed,
      () => {
        elapsed += 16000;
      },
    ),
  );
});

test("T127 both independent sources must span a complete interval with no missed observations", async () => {
  let ms = 0;
  await assert.rejects(
    watch(
      () => [1000 + ms, ms ? 17000 : 1000],
      () => ms,
      (dt) => {
        ms += dt;
      },
    ),
  );
  ms = 0;
  await watch(
    () => [1000 + ms, 1000 + Math.floor(ms * 0.99)],
    () => ms,
    (dt) => {
      ms += dt;
    },
  );
  assert.equal(ms, 910000);
});

test("T127 initial receipt latency is excluded from observation time", async () => {
  let time = 0;
  await watch(
    () => {
      if (!time) time += 8000;
      return [time, time];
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
