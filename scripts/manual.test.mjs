import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, createHash, sign, randomUUID } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { canonicalize } from "json-canonicalize";
import { fingerprint } from "../dist/src/platform/plan.js";
import { receipt } from "./pull.mjs";
import { bundle } from "./deploy.mjs";
import { checkCI, prepare, publish, verifyManual } from "./manual.mjs";

const repo = { full_name: "HodeTech/HodeConnect" };
const owner = { type: "User", id: 7 };
const revision = "a".repeat(40),
  head = "b".repeat(40);
const record = { run: 71, verification: 72, attempt: 1, pullRequest: 6 };
const expectedCheck = "checks/72";
function evidence() {
  const pr = {
    number: 6,
    merged: true,
    merged_at: "2026-12-20",
    user: owner,
    merged_by: owner,
    base: { ref: "main", repo },
    head: { ref: "development", repo, sha: head },
    merge_commit_sha: revision,
  };
  const run = (id, head_branch, head_sha) => ({
    id,
    head_branch,
    head_sha,
    run_attempt: 1,
    status: "completed",
    event: "push",
    conclusion: "success",
    path: ".github/workflows/verify.yml",
    repository: repo,
  });
  return {
    ["commits/" + revision + "/pulls"]: [pr],
    "pulls/6": pr,
    "actions/runs/71": run(71, "development", head),
    "actions/runs/72": run(72, "main", revision),
    "actions/runs/72/jobs?filter=latest&per_page=100": {
      total_count: 1,
      jobs: [
        {
          name: "synthetic",
          conclusion: "success",
          head_sha: revision,
          check_run_url: expectedCheck,
        },
      ],
    },
    ["commits/" + revision + "/check-runs?filter=latest&per_page=100"]: {
      total_count: 2,
      check_runs: [
        {
          name: "synthetic",
          conclusion: "success",
          app: { id: 15368 },
          url: expectedCheck,
        },
        {
          name: "SonarCloud Code Analysis",
          app: { id: 12526, slug: "sonarqubecloud" },
          conclusion: "success",
        },
      ],
    },
    "branches/main": { protected: false, commit: { sha: revision } },
  };
}
test("manual path requires a unique owner merge, exact CI, main tip and Sonar independent of settings", async () => {
  const check = (data) =>
    checkCI(
      async (name) => {
        assert.ok(Object.hasOwn(data, name));
        return data[name];
      },
      { ...record, revision },
      { ownerId: 7 },
      6,
    );
  await check(evidence());
  const path = "commits/" + revision + "/check-runs?filter=latest&per_page=100";
  function paged() {
    const data = evidence();
    const page = data[path];
    data[path + "&page=2"] = {
      total_count: 101,
      check_runs: [page.check_runs.pop()],
    };
    page.total_count = 101;
    page.check_runs.push(
      ...Array.from({ length: 99 }, (_, i) => ({ name: "other-" + i })),
    );
    return data;
  }
  await check(paged());
  const drift = paged();
  drift[path + "&page=2"].total_count = 102;
  await assert.rejects(check(drift));
  for (const mutate of [
    (x) => (x["pulls/6"].merged_by = { type: "User", id: 8 }),
    (x) => x["commits/" + revision + "/pulls"].push(x["pulls/6"]),
    (x) => (x["actions/runs/71"].head_sha = revision),
    (x) => x["actions/runs/72"].run_attempt++,
    (x) => (x["actions/runs/72"].path = "other"),
    (x) => (x["branches/main"].commit.sha = head),
    (x) =>
      (x[
        "commits/" + revision + "/check-runs?filter=latest&per_page=100"
      ].check_runs[1].conclusion = "failure"),
    (x) =>
      (x[
        "commits/" + revision + "/check-runs?filter=latest&per_page=100"
      ].check_runs[0].app.id = 1),
  ]) {
    const bad = evidence();
    mutate(bad);
    await assert.rejects(check(bad));
  }
});
const hash = (input) => createHash("sha256").update(input).digest("hex");
const pin = (pair) =>
  hash(pair.publicKey.export({ format: "der", type: "spki" }));
function fixture(t) {
  const folder = mkdtempSync(join(tmpdir(), "hc-manual-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const [root, work, out] = ["pins", "work", "out"].map((n) => {
    const dir = join(folder, n);
    mkdirSync(dir, { mode: 0o700 });
    return dir;
  });
  const put = (dir, n, v) =>
    writeFileSync(join(dir, n), typeof v === "string" ? v : canonicalize(v), {
      mode: 0o600,
    });
  const key = generateKeyPairSync("ed25519"),
    recovery = generateKeyPairSync("ed25519");
  const plan = {
    version: 1,
    placement: "single",
    environment: "production",
    region: "hel1",
    domain: "panel.example.org",
    project: "42",
    scopes: ["sample/project/management/production"],
    issuer: "https://login.example.org/realms/staff",
    client: "staff",
    acr: "hc-webauthn",
    monitor: "metrics.example.org",
    generation: randomUUID(),
    registry: fingerprint([]),
    image: fingerprint("one"),
    trustRoot: fingerprint("root"),
    secretsVersion: 1,
    route: "management",
    database: "stage",
    schema: { service: 13, staff: 4 },
    onboarding: { second: 1, day: 2, monthlyMicros: 3 },
    solo: {
      ownerId: owner.id,
      adminSubject: fingerprint("admin"),
      releaseKey: pin(key),
      recoveryKey: pin(recovery),
    },
  };
  const machine = (p) => {
    const { project, environment, image, trustRoot, secretsVersion, database } =
      p;
    put(root, "machine", {
      project,
      environment,
      image,
      trustRoot,
      secretsVersion,
      database,
      plan: fingerprint(p),
    });
  };
  machine(plan);
  put(root, "position.json", { sequence: 2, previous: null });
  put(root, "before.snapshot", hash("before"));
  put(root, "owner.key", key.publicKey.export({ format: "pem", type: "spki" }));
  put(work, "registry", []);
  put(work, "plan", plan);
  put(work, "stage.json", {
    image: "sha256:" + plan.image,
    artifact: hash("artifact"),
    clean: true,
    revision,
    sql: bundle,
  });
  put(work, "checks.json", record);
  const db = evidence(),
    api = async (name) => db[name];
  const init = () =>
    prepare(root, work, api, () => {
      put(work, "app.tar.gz", "package");
      return hash("package");
    });
  const approve = (d, pair = key) => {
    put(work, "decision", d);
    put(
      work,
      "owner.signature",
      sign(null, Buffer.from(canonicalize(d)), pair.privateKey).toString(
        "base64url",
      ),
    );
  };
  return {
    root,
    work,
    out,
    put,
    recovery,
    init,
    approve,
    plan,
    machine,
    db,
    publishNow: () => publish(root, work, out, api),
  };
}
test("publishing requires the separate release signature and never replaces a ready sequence", async (t) => {
  const f = fixture(t),
    d = await f.init();
  await assert.rejects(f.publishNow());
  f.approve(d, f.recovery);
  await assert.rejects(f.publishNow());
  f.approve({ ...d, expires: d.issued });
  await assert.rejects(f.publishNow());
  f.approve(d);
  const dir = await f.publishNow();
  assert.equal(verifyManual(f.root, dir).d.operation, d.operation);
  assert.equal(existsSync(join(dir, "owner.key")), false);
  await assert.rejects(f.publishNow());
  f.put(f.root, "before.snapshot", hash("other valid snapshot"));
  assert.throws(() => verifyManual(f.root, dir));
  f.put(f.root, "before.snapshot", d.backup);
  f.put(f.root, "position.json", { sequence: 3, previous: d.image });
  assert.throws(() => verifyManual(f.root, dir));
});
test("the approval interface refuses piped confirmation and the receiver rejects incomplete transfers", async (t) => {
  const f = fixture(t),
    d = await f.init();
  const result = spawnSync(
    process.execPath,
    ["scripts/manual.mjs", "approve", f.root, f.work],
    { input: "YAYINLA\n", timeout: 5000 },
  );
  assert.equal(result.status, 1);
  assert.equal(existsSync(join(f.work, "owner.signature")), false);
  f.approve(d);
  assert.throws(() => verifyManual(f.root, f.work));
  const dir = await f.publishNow();
  f.put(dir, "ready", hash("other decision"));
  assert.throws(() => verifyManual(f.root, dir));
  f.put(dir, "ready", fingerprint(d));
  assert.equal(verifyManual(f.root, dir).d.sequence, d.sequence);
  f.put(f.root, "owner.age", "synthetic");
  assert.throws(() => verifyManual(f.root, dir), /Manual publication held/);
  f.put(dir, "app.tar.gz", "wrong bytes after transfer");
  assert.throws(() => verifyManual(f.root, dir));
});
test("no marker for changed CI, tampering, stale backups or a provider route", async (t) => {
  const f = fixture(t),
    d = await f.init();
  f.approve(d);
  f.db["actions/runs/72"].conclusion = "failure";
  await assert.rejects(f.publishNow());
  f.db["actions/runs/72"].conclusion = "success";
  for (const [dir, name] of [
    [f.root, "before.snapshot"],
    [f.work, "app.tar.gz"],
    [f.work, "registry"],
    [f.work, "preflight.json"],
    [f.work, "stage.json"],
  ]) {
    const saved = readFileSync(join(dir, name));
    f.put(dir, name, name === "app.tar.gz" ? "different" : '{"provider":true}');
    await assert.rejects(f.publishNow());
    writeFileSync(join(dir, name), saved);
  }
  chmodSync(join(f.work, "app.tar.gz"), 0o644);
  await assert.rejects(f.publishNow());
  chmodSync(join(f.work, "app.tar.gz"), 0o600);
  const p = { ...f.plan, route: "ses-production" };
  delete p.onboarding;
  f.put(f.work, "plan", p);
  f.machine(p);
  await assert.rejects(f.publishNow());
  assert.equal(existsSync(join(f.out, "2", "ready")), false);
});

import { syntheticCapacity } from "../dist/src/access/capacity.js";
test("M4f-04/05 | separate signed installation pins the product network and starts paused", async (t) => {
  const f = fixture(t);
  const address = "alerts@notify." + randomUUID() + ".org";
  const app = {
    organization: "sample",
    project: "project",
    app: "service",
    environment: "production",
    enabled: true,
    workload: fingerprint("peer"),
    capacity: syntheticCapacity,
    sharedSafety: true,
    from: { alerts: address },
    route: {
      type: "ses-production",
      account: "123456789012",
      region: "eu-north-1",
      version: 1,
      queue: "queue",
      topic: "topic",
      configurationSet: "set",
      from: { alerts: address },
    },
    messaging: {
      revision: 1,
      copies: false,
      managed: false,
      schedule: false,
      senders: [
        {
          profile: "service",
          class: "notification",
          address,
          transport: "alerts",
        },
      ],
    },
    credentials: [
      {
        sha256: fingerprint("credential"),
        scopes: ["messages.write"],
        apiVersion: 2,
        expiresAt: "2099-01-01T00:00:00Z",
      },
    ],
  };
  const { onboarding: _onboarding, ...root } = f.plan;
  const scope = "sample/project/service/production";
  const plan = {
    ...root,
    domain: "service.example.org",
    client: "service",
    generation: randomUUID(),
    scopes: [scope],
    route: "ses-production",
    registry: fingerprint([app]),
  };
  const { environment, project, image, database, trustRoot, secretsVersion } =
    plan;
  const identity = {
    environment,
    project,
    image,
    database,
    trustRoot,
    secretsVersion,
    plan: fingerprint(plan),
  };
  const wiring = {
    port: 3410,
    peer: "10.238.20.6",
    metrics: { api: 4006, worker: 5006, intake: 6006 },
  };
  const products = {
    products: [{ plan, registry: [app], ...wiring }],
    assignments: [{ identity, ...wiring }],
  };
  const network = {
    endpoint: "192.0.2.3",
    publicKey: Buffer.alloc(32, 1).toString("base64"),
    peers: [
      {
        scope,
        peer: wiring.peer,
        address: "198.51.100.2",
        publicKey: Buffer.alloc(32, 2).toString("base64"),
      },
    ],
  };
  const management = { ...f.plan, products: fingerprint(products) };
  f.put(f.work, "plan", management);
  f.machine(management);
  f.put(f.work, "products", products);
  f.put(f.work, "network", network);
  f.put(f.root, "position.json", { sequence: 3, previous: plan.image });
  await assert.rejects(f.init());
  f.put(
    f.root,
    "wiring.sha256",
    fingerprint({ assignments: products.assignments, network }),
  );
  const d = await f.init();
  assert.equal(d.products, management.products);
  f.approve(d);
  const installed = await f.publishNow();
  const check = () => verifyManual(f.root, installed);
  const { proof, product } = check();
  const group = { entries: [{ scope, plan: identity.plan }] };
  const marker = {
    operation: d.operation,
    phase: "paused",
    image: d.image,
    plan: d.plan,
    sequence: d.sequence,
    result: "passed",
    send: false,
    writable: false,
    products: d.products,
  };
  const item = {
    ...group.entries[0],
    paused: true,
    feedback: true,
    mtls: true,
    send: false,
    writable: false,
  };
  receipt("paused", d, { ...marker, scopes: [item] }, group);
  for (const difference of [
    { paused: false },
    { feedback: false },
    { mtls: false },
    { scope: "other" },
    { plan: d.plan },
    { send: true },
    { writable: true },
  ])
    assert.throws(() =>
      receipt(
        "paused",
        d,
        { ...marker, scopes: [{ ...item, ...difference }] },
        group,
      ),
    );
  assert.throws(() => receipt("paused", d, marker, group));
  assert.equal(proof.mode, "manual-products");
  assert.equal(proof.provider, false);
  assert.match(product.rendered.nft, /10\.238\.20\.6/);
  assert.match(product.rendered.tcp, /api\.service\.example\.org/);
  assert.deepEqual(product.rendered.cloudIngress.source_ips, [
    "198.51.100.2/32",
  ]);
  assert.ok(!product.rendered.nft.includes("10.238.20.2 "));
  f.put(installed, "network", { ...network, endpoint: "192.0.2.4" });
  assert.throws(check);
  f.put(installed, "network", network);
  f.put(installed, "products", { ...products, assignments: [] });
  assert.throws(check);
});
