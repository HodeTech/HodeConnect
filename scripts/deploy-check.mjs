const pin = (key) =>
  createHash("sha256")
    .update(key.publicKey.export({ type: "spki", format: "der" }))
    .digest("hex");
// Invoked exclusively against the throwaway cluster in local.mjs.
import { archive } from "../dist/src/staff/archive.js";
import { synchronize } from "../dist/src/staff/sync.js";
import { Client, Pool } from "pg";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import {
  consumeMarker,
  shouldContain,
  contain,
  invoke,
  provenance,
  receipt,
} from "./pull.mjs";
import { productFixture } from "./product-fixture.mjs";
import { reinstate } from "./reinstate.mjs";
import { enrollOwner } from "./enroll.mjs";
import {
  deploy,
  deployPair,
  bundle,
  authorize,
  transaction,
} from "./deploy.mjs";
import { fingerprint } from "../dist/src/platform/plan.js";
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
function atomicMarker() {
  const dir = mkdtempSync(join(tmpdir(), "hc-marker-"));
  try {
    const ready = join(dir, "ready");
    for (let i = 0; i < 2; i++) {
      writeFileSync(ready + ".new", "", { flag: "wx", mode: 0o600 });
      renameSync(ready + ".new", ready);
      consumeMarker(ready);
      assert.throws(() => consumeMarker(ready), { code: "ENOENT" });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export async function deployCheck(admin, syncURL, archiveURL) {
  await admin.query("create database stage");
  await admin.query("grant create on database stage to hm_migrator");
  const db = async (database = "stage") => {
    const c = new Client({
      ...admin.options,
      database,
      connectionString: admin.options.connectionString.replace(
        /\/postgres$/,
        "/" + database,
      ),
    });
    await c.connect();
    await c.query(
      "grant create on schema public to hm_migrator;set role hm_migrator",
    );
    return c;
  };
  const writer = new Pool({
    connectionString: archiveURL.replace(/\/postgres$/, "/stage"),
  });
  const directory = new Pool({
    connectionString: syncURL.replace(/\/postgres$/, "/stage"),
  });
  const a = await db(),
    b = await db();
  try {
    const plan = {
      version: 1,
      environment: "staging",
      region: "hel1",
      domain: "stage.example.org",
      project: "42",
      scopes: ["sample/test/api/staging"],
      issuer: "https://login.example.org/realms/stage",
      client: "stage",
      acr: "hc-webauthn",
      monitor: "metrics.example.org",
      generation: randomUUID(),
      registry: fingerprint("registry"),
      image: fingerprint("one"),
      trustRoot: fingerprint("root"),
      secretsVersion: 1,
      route: "sink",
      database: "stage",
      schema: { service: 15, staff: 4 },
    };
    const pair = {
      operator: generateKeyPairSync("ed25519"),
      reviewer: generateKeyPairSync("ed25519"),
      owner: generateKeyPairSync("ed25519"),
    };
    const ticket = (sequence, image, previous, kind = "forward") => ({
      policy: "hc-install-v1",
      sequence,
      operation: randomUUID(),
      kind,
      previous,
      revision: image.slice(0, 40),
      image,
      plan: fingerprint({ ...plan, image }),
      sql: bundle,
      run: 100,
      verification: 99,
      attempt: 1,
      backup: fingerprint("backup"),
      preflight: fingerprint("check"),
      stage: null,
      issued: new Date().toISOString(),
      expires: new Date(Date.now() + 2700000).toISOString(),
    });
    const trust = (d) => (role, file) =>
      file === "key"
        ? pair[role].publicKey.export({ type: "spki", format: "pem" })
        : sign(
            null,
            Buffer.from(canonicalize(d)),
            pair[role].privateKey,
          ).toString("base64url");
    const one = plan.image,
      two = fingerprint("two");
    const first = ticket(1, one, null);
    atomicMarker();
    assert.equal(shouldContain("success"), false);
    for (const reason of [
      "exit-code",
      "timeout",
      "signal",
      "watchdog",
      "oom-kill",
    ])
      assert.equal(shouldContain(reason), true);

    let frozen = false;
    await assert.rejects(
      contain(
        first,
        async (_, args) => {
          assert(args.includes("hc-observe@" + first.operation + "-*.service"));
          throw new Error("stop unavailable");
        },
        async (phase, d, signal) => {
          assert.equal(phase, "freeze");
          assert.equal(d, first);
          assert.equal(signal, undefined);
          frozen = true;
        },
      ),
      /stop unavailable/,
    );
    assert.equal(frozen, true);
    const phases = [];
    const evidence = {
      event: "workflow_run",
      head_sha: first.revision,
      head_branch: "main",
      path: ".github/workflows/release.yml",
      run_attempt: 1,
      repository: { full_name: "HodeTech/HodeConnect" },
      status: "waiting",
    };
    const job = { name: "publish", conclusion: "success" };
    const jobs = {
      total_count: 2,
      jobs: [job, { ...job, name: "Verified 99 sha256:" + one }],
    };
    const sonar = {
      name: "SonarCloud Code Analysis",
      app: { slug: "sonarqubecloud", id: 12526 },
      conclusion: "success",
    };
    const protection = {
      enforce_admins: { enabled: true },
      required_pull_request_reviews: {
        required_approving_review_count: 1,
        dismiss_stale_reviews: true,
        require_last_push_approval: true,
      },
      allow_force_pushes: { enabled: false },
      allow_deletions: { enabled: false },
      required_status_checks: {
        strict: true,
        contexts: ["synthetic"],
        checks: [{ context: "synthetic", app_id: 15368 }],
      },
    };
    const branch = { protected: true, commit: { sha: first.revision } };
    const gh = (file, args) => {
      if (args[1].endsWith("/branches/main/protection"))
        return Buffer.from(JSON.stringify(protection));
      if (args[1].endsWith("/branches/main"))
        return Buffer.from(JSON.stringify(branch));
      assert.equal(file, "/usr/bin/gh");
      if (args[0] === "api") {
        let result = evidence;
        if (args[1].endsWith("/99"))
          result = {
            ...evidence,
            event: "push",
            path: ".github/workflows/verify.yml",
            conclusion: "success",
          };
        if (args[1].includes("/jobs?")) result = jobs;
        if (args[1].includes("/99/jobs?"))
          result = {
            total_count: 1,
            jobs: [
              {
                name: "synthetic",
                conclusion: "success",
                head_sha: first.revision,
                check_run_url: "checks/99",
              },
            ],
          };
        if (args[1].includes("/check-runs?"))
          result = {
            total_count: 2,
            check_runs: [
              sonar,
              {
                name: "synthetic",
                app: { id: 15368 },
                url: "checks/99",
                conclusion: "success",
              },
            ],
          };
        return Buffer.from(JSON.stringify(result));
      }
      assert.equal(args[2], "oci://ghcr.io/hodetech/hodeconnect@sha256:" + one);
      assert.ok(
        args.includes(first.revision) &&
          args.includes("refs/heads/main") &&
          args.includes("--deny-self-hosted-runners"),
      );
    };
    await provenance(first, false, gh);
    for (const key of Object.keys(protection)) {
      const required = protection[key];
      delete protection[key];
      await assert.rejects(provenance(first, false, gh), /Release evidence/);
      protection[key] = required;
    }
    branch.protected = false;
    await assert.rejects(provenance(first, false, gh));
    branch.protected = true;
    branch.commit.sha = two.slice(0, 40);
    await assert.rejects(provenance(first, false, gh));
    await provenance({ ...first, kind: "rollback" }, false, gh);
    await assert.rejects(provenance(first, false, gh));
    branch.commit.sha = first.revision;
    await assert.rejects(() => provenance(first, true, gh));
    await assert.rejects(provenance({ ...first, image: two }, false, gh));
    jobs.total_count++;
    jobs.jobs.push({ ...job, name: "Approve sha256:" + one });
    await provenance(first, true, gh);
    await verifyOwnerMode();
    async function verifyOwnerMode() {
      const releaseKey = createHash("sha256")
        .update(pair.owner.publicKey.export({ type: "spki", format: "der" }))
        .digest("hex");
      const solo = {
        ownerId: 7,
        adminSubject: fingerprint("person"),
        releaseKey,
        recoveryKey: fingerprint("backup"),
      };
      const soloPlan = { ...plan, placement: "single", solo };
      const d = {
        ...first,
        policy: "hc-owner-v1",
        plan: fingerprint(soloPlan),
      };
      assert.deepEqual(authorize(soloPlan, d, trust(d)), d);
      assert.throws(() =>
        authorize(plan, { ...d, plan: first.plan }, trust(d)),
      );
      assert.throws(() =>
        authorize(soloPlan, { ...d, policy: first.policy }, trust(d)),
      );
      assert.throws(() =>
        authorize(soloPlan, d, (_role, kind) => trust(d)("reviewer", kind)),
      );
      const data = {
        merged: true,
        merged_at: first.issued,
        number: 8,
        merge_commit_sha: first.revision,
        merged_by: { type: "User", id: 7 },
        user: { type: "User", id: 7 },
        head: { ref: "development", repo: evidence.repository },
        base: { ref: "main", repo: evidence.repository },
      };
      const approval = {
        state: "approved",
        comment: "sha256:" + one + " #1",
        environments: [{ name: "production" }],
        user: { id: 7, type: "User" },
      };
      const ownerChecks = {
        strict: true,
        contexts: ["synthetic", sonar.name],
        checks: [
          { context: "synthetic", app_id: 15368 },
          { context: sonar.name, app_id: 12526 },
        ],
      };
      let approvals = [approval];
      const ownerGH = (file, args) => {
        const url = args[1];
        if (url.endsWith("/pulls")) return Buffer.from(JSON.stringify([data]));
        if (url.endsWith("/pulls/8")) return Buffer.from(JSON.stringify(data));
        if (url.endsWith("/approvals"))
          return Buffer.from(JSON.stringify(approvals));
        if (url.endsWith("/branches/main/protection"))
          return Buffer.from(
            JSON.stringify({
              ...protection,
              required_status_checks: ownerChecks,
              required_pull_request_reviews: {
                required_approving_review_count: 0,
                require_last_push_approval: false,
              },
            }),
          );
        return gh(file, args);
      };
      await provenance(d, true, ownerGH, solo);
      for (const item of ownerChecks.checks) {
        const id = item.app_id;
        item.app_id = -1;
        await assert.rejects(
          provenance(d, true, ownerGH, solo),
          /Release evidence/,
        );
        item.app_id = id;
      }
      for (const bad of [
        [],
        [approval, approval],
        [{ ...approval, state: "pending" }],
      ]) {
        approvals = bad;
        await assert.rejects(
          provenance(d, true, ownerGH, solo),
          /Release evidence/,
        );
      }
      approvals = [approval];
      for (const item of [data.head, data.base]) {
        const ref = item.ref;
        item.ref = "other";
        await assert.rejects(
          provenance(d, true, ownerGH, solo),
          /Release evidence/,
        );
        item.ref = ref;
      }
      data.user.id = 8;
      await assert.rejects(
        provenance(d, true, ownerGH, solo),
        /Release evidence/,
      );
      data.user.id = 7;
      ownerChecks.contexts.pop();
      await assert.rejects(provenance(d, true, ownerGH, solo));
      ownerChecks.contexts.push(sonar.name);
      await assert.rejects(provenance(first, true, ownerGH));

      data.merged_by.id = 8;
      await assert.rejects(provenance(d, true, ownerGH, solo));
      data.merged_by.id = 7;
      approval.user.id = 8;
      await assert.rejects(provenance(d, true, ownerGH, solo));
      approval.user.id = 7;
      approval.comment = "previous artifact";
      await assert.rejects(provenance(d, true, ownerGH, solo));
    }
    await assert.rejects(() => provenance({ ...first, image: two }, true, gh));
    sonar.conclusion = "cancelled";
    await assert.rejects(() => provenance(first, false, gh));
    const proof = {
      ...first,
      phase: "observe",
      send: false,
      writable: false,
      result: "passed",
      seconds: 900,
      windowComplete: true,
    };
    receipt("observe", first, proof);
    const build = { sql: first.sql, revision: first.revision, clean: true };
    const preflight = { ...proof, phase: "preflight", build };
    receipt("preflight", first, preflight);
    for (const diff of [
      { sql: "invalid" },
      { revision: "invalid" },
      { clean: false },
    ])
      assert.throws(() =>
        receipt("preflight", first, {
          ...preflight,
          build: { ...build, ...diff },
        }),
      );
    await assert.rejects(
      contain(
        first,
        async () => {
          throw new Error("stop");
        },
        async () => {
          throw new Error("freeze");
        },
      ),
      (e) => e.errors.map((x) => x.message).join(",") === "stop,freeze",
    );
    const units = [];
    const fake = async (_file, [, action, unit]) => {
      units.push([action, unit]);
      if (action === "start" && unit.includes("hc-api"))
        throw new Error("Fixture timeout");
    };
    await assert.rejects(invoke("api", first, undefined, fake), /timeout/);
    assert.deepEqual(units[1], ["stop", units[0][1]]);
    let stale;
    const recorded = (_base, name) =>
      (stale ??= {
        ...proof,
        phase: "freeze",
        invocation: name.slice(-41, -5),
      });
    await invoke("freeze", first, undefined, fake, recorded);
    await assert.rejects(invoke("freeze", first, undefined, fake, recorded));
    assert.notEqual(units[2][1], units[3][1]);
    const observe = (_base, name) => ({
      ...proof,
      invocation: name.slice(-41, -5),
    });
    await assert.rejects(
      invoke("observe", first, undefined, fake, observe, () => 1),
    );
    let elapsed = 0;
    await invoke(
      "observe",
      first,
      undefined,
      fake,
      observe,
      () => (elapsed += 900000),
    );
    for (const change of [
      { seconds: 899 },
      { image: two },
      { send: true },
      { writable: true },
      { windowComplete: false },
    ])
      assert.throws(() => receipt("observe", first, { ...proof, ...change }));
    let sequence = 0;
    const supervise = async (phase) => {
      phases.push(phase);
      if (phase === "directory") {
        await synchronize(directory, plan, {
          issuer: plan.issuer,
          generation: plan.generation,
          sequence: ++sequence,
          at: new Date(Date.now() - 500).toISOString(),
          reason: "LAB-111",
          people: ["a", "b", "c"].map((sub) => ({
            sub,
            label: sub,
            factor: 1,
            scopes: plan.scopes,
          })),
          ...(sequence === 1
            ? {
                setup: [
                  { scope: plan.scopes[0], admins: ["a", "b"], approver: "c" },
                ],
              }
            : {}),
        });
      }
      if (phase === "directory")
        await archive(writer, plan.generation, async (seq, bytes) =>
          assert.equal(JSON.parse(bytes).seq, seq),
        );
      if (phase === "observe")
        assert.equal(
          (await b.query("select pg_try_advisory_xact_lock(78001,2) as ok"))
            .rows[0].ok,
          true,
        );
    };
    const run = (d, on = supervise, c = a) =>
      deploy(c, { ...plan, image: d.image }, d, trust(d), on);
    for (const d of [
      { ...first, expires: first.issued },
      { ...first, expires: new Date(Date.now() + 900000).toISOString() },
      { ...first, sql: fingerprint("changed") },
      { ...first, stage: one },
      { ...first, plan: two },
    ])
      await assert.rejects(run(d), /held/);
    await assert.rejects(
      deploy(
        a,
        plan,
        first,
        (role, file) =>
          trust(first)(role === "reviewer" ? "operator" : role, file),
        () => {},
      ),
      /held/,
    );
    await assert.rejects(
      deploy(a, plan, { ...first, run: 101 }, trust(first), () => {}),
      /held/,
    );
    assert.equal(phases.length, 0);
    await a.query("create table public.hm_stream(scope text)");
    await assert.rejects(run(first), /held/);
    assert.equal(phases.length, 0);
    await a.query("drop table public.hm_stream");
    // Fail in the middle of 004 after executing SQL but before the ledger insert.
    const query = a.query.bind(a);
    a.query = (text, values) =>
      text.startsWith("insert into hc_release.migration") && values[0] === 4
        ? query("select 1/0")
        : query(text, values);
    await assert.rejects(
      run(first, async (phase) => {
        if (phase === "preflight")
          await assert.rejects(
            run(first, () => assert.fail(), b),
            /held/,
          );
      }),
      /division by zero/,
    );
    a.query = query;
    const ledger = async () =>
      Number(
        (await a.query("select count(*) from hc_release.migration")).rows[0]
          .count,
      );
    assert.equal(await ledger(), 3);
    assert.equal(
      (await a.query("select to_regclass('hm_evidence_message') as id")).rows[0]
        .id,
      null,
    );
    const retry = ticket(2, one, null);
    await assert.rejects(run(retry), /held/);
    await a.query(
      "update hc_release.log set status='reconciled',ticket='LAB-1' where sequence=1 and status='held'",
    );
    await a.query(
      `set hodeconnect.scope='retained';insert into public.hm_stream(scope,key_check) values ('retained','fixture'); reset hodeconnect.scope`,
    );
    await assert.rejects(run(retry), /held/);
    assert.equal(phases.length, 0);
    await a.query(
      `set hodeconnect.scope='retained';delete from public.hm_stream where scope='retained';reset hodeconnect.scope`,
    );
    // Stop at the exact last M4c ledger position and resume with retained data.
    a.query = (text, values) =>
      text.startsWith("insert into hc_release.migration") && values[0] === 13
        ? query("select 1/0")
        : query(text, values);
    await assert.rejects(
      run(retry, async () => {}),
      /division by zero/,
    );
    a.query = query;
    assert.equal(await ledger(), 12);
    assert.equal(
      (await a.query("select to_regclass('staff.application') as id")).rows[0]
        .id,
      null,
    );
    await a.query(
      "insert into staff.person(issuer,subject,label,factor,enabled) values('fixture','retained','Retained',1,false)",
    );
    await a.query(
      "update hc_release.log set status='reconciled',ticket='LAB-13' where status='held'",
    );
    await assert.rejects(
      run(ticket(3, one, null), async (phase) => {
        assert.notEqual(phase, "panel");
      }),
      /held/,
    );
    const repair = () =>
      a.query(
        "update hc_release.log set status='reconciled',ticket='LAB-112' where status='held'",
      );
    await repair();
    await run(ticket(4, one, null));
    assert.deepEqual(phases, [
      "preflight",
      "freeze",
      "verify",
      "api",
      "paused",
      "directory",
      "panel",
      "synthetic",
      "observe",
    ]);
    assert.equal(await ledger(), 19);
    assert.equal(
      (
        await a.query(
          "select from staff.person where subject='retained' and not enabled",
        )
      ).rowCount,
      1,
    );
    await assert.rejects(run(retry), /held/);
    await assert.rejects(run(ticket(5, two, null)), /held/);
    await assert.rejects(
      run(ticket(5, two, one), async (phase) => {
        await supervise(phase);
        if (phase === "observe")
          await a.query("update staff.install set synced='epoch'");
      }),
      /held/,
    );
    await repair();
    await assert.rejects(
      run(ticket(6, two, one), async (phase) => {
        if (phase === "verify")
          await a.query("select pg_advisory_unlock(78001,3)");
        assert.notEqual(phase, "api");
      }),
      /held/,
    );
    await repair();
    await run(ticket(7, two, one));
    await assert.rejects(run(ticket(8, one, two)), /held/);
    await run(ticket(8, one, two, "rollback"));
    assert.equal(await ledger(), 19);
    const three = fingerprint("three"),
      four = fingerprint("four");
    await run(ticket(9, three, one));
    await run(ticket(10, four, three));
    await assert.rejects(run(ticket(11, one, four)), /held/);
    await assert.rejects(
      run(ticket(11, fingerprint("five"), four), async (phase) => {
        await supervise(phase);
        if (phase === "observe")
          await a.query(
            `insert into staff.event(at,role,action,target,reason,operation,outcome) values(now()-interval '65 seconds','sync','lag','lab','LAB-13',gen_random_uuid(),'applied')`,
          );
      }),
      /held/,
    );
    await repair();
    await a.query(
      "update hc_release.migration set digest='mismatch' where position=7",
    );
    phases.length = 0;
    await assert.rejects(run(ticket(12, fingerprint("six"), four)), /held/);
    assert.deepEqual(phases, []);
    await recoverOwner(a, directory, plan, pair.owner);
    await admin.query("create database fleet");
    await admin.query("grant create on database fleet to hm_migrator");
    const fleet = await db("fleet");
    const sync = new Pool({
      connectionString: syncURL.replace(/\/postgres$/, "/fleet"),
    });
    try {
      await productRecovery(fleet, sync, plan, pair, ticket, trust);
    } finally {
      await sync.end();
      await fleet.end();
    }
    await admin.query("create database pair");
    await admin.query("grant create on database pair to hm_migrator");
    for (const name of ["hc_inventory", "hc_supervisor"]) {
      if (
        !(await admin.query("select 1 from pg_roles where rolname=$1", [name]))
          .rowCount
      )
        await admin.query("create role " + name);
    }
    const dedicated = await db("pair");
    const second = await db("pair");
    const identity = new Pool({
      connectionString: syncURL.replace(/\/postgres$/, "/pair"),
    });
    try {
      await checkPair(dedicated, second, identity);
    } finally {
      await dedicated.end();
      await second.end();
      await identity.end();
    }
    console.log(
      "Verified owner lock, interrupted migration, stale promotion, incompatible ledger and compatible rollback",
    );
  } finally {
    await writer.end();
    await directory.end();
    await a.end();
    await b.end();
  }
}

// Use the same non-superuser migration role as the controller.
async function recoverOwner(db, directory, stage, release) {
  const recovery = generateKeyPairSync("ed25519");

  const plan = {
    ...stage,
    generation: randomUUID(),
    placement: "single",
    solo: {
      ownerId: 7,
      adminSubject: fingerprint({ issuer: stage.issuer, sub: "a" }),
      releaseKey: pin(release),
      recoveryKey: pin(recovery),
    },
  };
  await suspend(db, plan.generation);
  await assert.rejects(
    suspend(db, randomUUID()),
    /Recovery already in progress/,
  );
  await db.query("rollback");
  const { rows } =
    await db.query(`select p.subject,e.operation from staff.event e join staff.person p on p.id::text=e.target
    where action='recovery_suspend' order by p.subject`);
  assert.deepEqual(
    rows.map((x) => x.subject),
    ["a", "b"],
  );
  const decision = {
    policy: "hc-recover-owner-v1",
    plan: fingerprint(plan),
    generation: plan.generation,
    suspension: rows[0].operation,
    factor: 1,
    ticket: "LAB-117",
    issued: new Date(Date.now() - 1000).toISOString(),
    expires: new Date(Date.now() + 300000).toISOString(),
  };
  const run = (d = decision, key = recovery, target = plan) =>
    reinstate(
      db,
      target,
      d,
      key.publicKey.export({ type: "spki", format: "pem" }),
      sign(null, Buffer.from(canonicalize(d)), key.privateKey).toString(
        "base64url",
      ),
    );
  await assert.rejects(run(), /Recovery held/);
  await synchronize(directory, plan, {
    issuer: plan.issuer,
    generation: plan.generation,
    sequence: 10000,
    reason: "LAB-118",
    at: new Date(Date.now() - 500).toISOString(),
    people: ["a", "b"].map((sub) => ({
      sub,
      label: sub,
      factor: 1,
      scopes: plan.scopes,
    })),
  });
  await assert.rejects(run(decision, release), /Recovery held/);
  await assert.rejects(run(decision, recovery, stage), /Recovery held/);
  for (const changes of [
    { suspension: rows[1].operation },
    { factor: 2 },
    { generation: randomUUID() },
    { plan: fingerprint(stage) },
    { issued: new Date(Date.now() + 60000).toISOString() },
    {
      issued: new Date(Date.now() - 120000).toISOString(),
      expires: new Date(Date.now() - 60000).toISOString(),
    },
    { expires: decision.issued },
    { expires: new Date(Date.now() + 700000).toISOString() },
  ])
    await assert.rejects(run({ ...decision, ...changes }), /Recovery held/);
  assert.equal(
    (
      await db.query(
        "select locked and readonly and not exists(select from staff.member where status='active') as safe from staff.install",
      )
    ).rows[0].safe,
    true,
  );
  await run();
  await assert.rejects(run(), /Recovery held/);
  const result = await db.query(
    `select p.subject,i.locked,i.readonly from staff.install i cross join staff.member m join staff.person p on m.person=p.id where m.status='active'`,
  );
  assert.deepEqual(result.rows, [
    { subject: "a", locked: false, readonly: true },
  ]);
  assert.equal(
    (
      await db.query(
        "select from staff.event where action='reinstate' and details->>'decision'=$1",
        [fingerprint(decision)],
      )
    ).rowCount,
    1,
  );
  const product = "sample/test/news/staging",
    enroll = () =>
      transaction(db, () => enrollOwner(db, plan, [product], randomUUID()));
  await assert.rejects(enroll(), /eligibility/);
  await db.query(
    "insert into staff.eligible select $1,id from staff.person where subject='a' and issuer=$2",
    [product, plan.issuer],
  );
  const observe = () => transaction(db, () => enrollOwner(db, plan, [product]));
  await assert.rejects(observe(), /Missing product membership/);
  await enroll();
  await enroll();
  await observe();
  assert.equal(
    (
      await db.query(
        "select 1 from staff.event where action='enroll_product' and scope=$1",
        [product],
      )
    ).rowCount,
    1,
  );
  await db.query("delete from staff.eligible where scope=$1", [product]);
  await assert.rejects(observe(), /Reconcile existing/);
  await db.query(
    "insert into staff.eligible select scope,person from staff.member where scope=$1",
    [product],
  );
  await db.query(
    "update staff.member set status='suspended',revision=revision+1 where scope=$1",
    [product],
  );
  await assert.rejects(enroll(), /Reconcile existing/);
  console.log("Verified signed single-owner recovery into read-only mode");
}

function suspend(db, generation) {
  return db.query(
    readFileSync("db/staff/recover.sql", "utf8")
      .replaceAll(":'sequence_floor'", "9999")
      .replaceAll(":'new_generation'", "'" + generation + "'")
      .replaceAll(":'ticket'", "'LAB-116'"),
  );
}

// Production-shaped plans on a fresh disposable database, no network or SES.
async function productRecovery(db, directory, stage, pair, ticket, trust) {
  const management = {
    ...stage,
    environment: "production",
    placement: "single",
    database: "fleet",
    route: "management",
    registry: fingerprint([]),
    generation: randomUUID(),
    scopes: ["sample/project/management/production"],
    onboarding: { second: 1, day: 2, monthlyMicros: 3 },
    solo: {
      ownerId: 7,
      adminSubject: fingerprint({ issuer: stage.issuer, sub: "a" }),
      releaseKey: pin(pair.owner),
      recoveryKey: pin(pair.reviewer),
    },
  };
  const { products, scope } = productFixture(management);
  const root = { ...management, products: fingerprint(products) };
  const scopes = [management.scopes[0], scope];
  const sync = (plan, sequence, visible) =>
    synchronize(
      directory,
      { ...plan, scopes: visible },
      {
        issuer: plan.issuer,
        generation: plan.generation,
        sequence,
        reason: "LAB-119",
        at: new Date(Date.now() - 100).toISOString(),
        people: [{ sub: "a", label: "owner", factor: 1, scopes: visible }],
        ...(sequence === 1 && { setup: [{ scope: scopes[0], admins: ["a"] }] }),
      },
    );
  const phases = [];
  const run = (plan, seq, kind = "forward") => {
    const d = {
      ...ticket(seq, plan.image, seq === 1 ? null : plan.image, kind),
      policy: "hc-owner-v1",
      stage: fingerprint("staged"),
      plan: fingerprint(plan),
      ...(plan.products && { products: plan.products }),
    };
    return deploy(
      db,
      plan,
      d,
      trust(d),
      async (phase, _d, _plan, group) => {
        phases.push(phase);
        if (phase === "directory")
          await sync(plan, seq, group ? scopes : plan.scopes);
      },
      plan.products ? products : undefined,
    );
  };
  await assert.rejects(run(root, 1), /held/);
  await run(management, 1);
  phases.length = 0;
  await run(root, 2);
  assert.deepEqual(phases, [
    "preflight",
    "freeze",
    "verify",
    "api",
    "feedback",
    "paused",
    "directory",
    "panel",
    "readonly",
    "observe",
  ]);
  phases.length = 0;
  await assert.rejects(run(root, 3), /held/);
  // Prior image and revision match, but that decision had no product inventory.
  await assert.rejects(run(root, 3, "rollback"), /held/);
  assert.deepEqual(phases, []);
  const restored = { ...root, generation: randomUUID() };
  await suspend(db, restored.generation);
  const { rows } = await db.query(
    "select scope, operation as suspension from staff.event where action='recovery_suspend' order by scope",
  );
  assert.deepEqual(
    rows.map((x) => x.scope),
    scopes,
  );
  const decision = {
    policy: "hc-recover-owner-v1",
    plan: fingerprint(restored),
    generation: restored.generation,
    suspension: rows[0].suspension,
    products: [rows[1]],
    factor: 1,
    ticket: "LAB-120",
    issued: new Date(Date.now() - 1000).toISOString(),
    expires: new Date(Date.now() + 300000).toISOString(),
  };
  const resume = (d = decision) =>
    reinstate(
      db,
      restored,
      d,
      pair.reviewer.publicKey.export({ type: "spki", format: "pem" }),
      sign(
        null,
        Buffer.from(canonicalize(d)),
        pair.reviewer.privateKey,
      ).toString("base64url"),
      products,
    );
  await sync(restored, 10000, management.scopes);
  await assert.rejects(resume(), /Recovery held/);
  await sync(restored, 10001, scopes);
  const { products: _omitted, ...partial } = decision;
  await assert.rejects(resume(partial), /Recovery held/);
  await assert.rejects(
    resume({
      ...decision,
      products: [{ scope, suspension: rows[0].suspension }],
    }),
    /Recovery held/,
  );
  assert.equal(
    (
      await db.query(
        "select from staff.install where locked and readonly and not exists(select from staff.member where status='active')",
      )
    ).rowCount,
    1,
  );
  await resume();
  await assert.rejects(resume(), /Recovery held/);
  const opened = await db.query(
    `select m.scope from staff.member m join staff.event e using(scope) cross join staff.install i
    where not i.locked and i.readonly and m.status='active' and e.action='reinstate' and e.details->>'decision'=$1 order by m.scope`,
    [fingerprint(decision)],
  );
  assert.deepEqual(
    opened.rows.map((x) => x.scope),
    scopes,
  );
  console.log(
    "Verified paused product installation and atomic owner recovery across all scopes",
  );
}

// T127 exercises the dedicated controller against PG16 with synthetic receipts.
// No application installation, VPN or real observation is claimed here.
async function checkPair(db, second, identity) {
  const { fixture } = await import("./platform/fixture.mjs");
  const { contracts } = await import("./platform/release.mjs");
  const { trust, genesis, signed } = fixture();
  const root = trust.root;
  root.database = "pair";
  root.solo.adminSubject = fingerprint({ issuer: root.issuer, sub: "a" });
  const h = fingerprint;
  Object.assign(trust, {
    pair: h("pair"),
    network: h("network"),
    controller: h("control"),
    backup: h("backup"),
    witnessPin: h("outside"),
    vpn: h("private"),
  });
  await db.query(readFileSync("infra/host/inventory.sql", "utf8"));
  const plans = new Map();
  const prepare = (seq, image, prior, previous, kind = "forward") => {
    const issued = Date.now(),
      until = issued + 1800000;
    const plan = { ...root, image };
    const installation = h({ seq, image });
    const previousInventory = prior ? h(prior.decision) : null;
    const next = signed({
      ...genesis.decision,
      operation: randomUUID(),
      generation: (prior?.decision.generation ?? 0) + 1,
      previous: previousInventory,
      issued,
      until,
      release: installation,
      root: h(plan),
    });
    const inventory = h(next.decision);
    const c = {
      trust: {
        ...trust,
        root: plan,
        release: installation,
        genesis: inventory,
      },
      previousTrust: plans.get(previousInventory),
      prior,
      next,
    };
    plans.set(inventory, c.trust);
    const d = {
      type: "hc.platform.release.1",
      environment: "production",
      issued,
      until,
      operation: randomUUID(),
      sequence: seq,
      kind,
      previous,
      previousInventory,
      revision: image.slice(0, 40),
      image,
      artifact: h("artifact" + image),
      archive: h("archive" + image),
      panel: h("panel" + image),
      contracts: contracts(),
      sql: bundle,
      plan: h(plan),
      installation,
      inventory,
      pair: trust.pair,
      network: trust.network,
      controller: trust.controller,
      backup: trust.backup,
      external: trust.witnessPin,
      vpn: trust.vpn,
      pullRequest: 7,
      run: 13,
      verification: 14,
      attempt: 1,
      allow: "management-only",
    };
    return { c, d };
  };
  const call = ({ c, d }, supervise, client = db) =>
    deployPair(client, signed(d), c, supervise);
  const first = prepare(1, h("bootstrap"), null, null);
  const phases = [];
  let round = 0;
  const observe = async (phase) => {
    phases.push(phase);
    if (phase === "directory") {
      round++;
      await synchronize(identity, root, {
        issuer: root.issuer,
        generation: root.generation,
        sequence: round,
        reason: "LAB-127",
        at: new Date(Date.now() - 100).toISOString(),
        people: [{ sub: "a", label: "owner", factor: 1, scopes: root.scopes }],
        ...(round === 1 && {
          setup: [{ scope: root.scopes[0], admins: ["a"] }],
        }),
      });
    }
  };
  await assert.rejects(
    call(first, async (phase) => {
      if (phase === "preflight")
        await assert.rejects(
          call(first, () => assert.fail(), second),
          /held/,
        );
      if (phase === "api") throw new Error("synthetic interruption");
    }),
    /synthetic interruption/,
  );
  const repair = () =>
    db.query(
      "update hc_release.log set status='reconciled',ticket='LAB-127' where status='held'",
    );
  await assert.rejects(call(first, observe));
  await repair();
  const restored = prepare(2, first.d.image, first.c.next, null);
  await call(restored, observe);
  assert.deepEqual(phases, [
    "preflight",
    "freeze",
    "verify",
    "inventory",
    "api",
    "worker",
    "feedback",
    "paused",
    "directory",
    "panel",
    "readonly",
    "observe",
  ]);
  await assert.rejects(call(restored, observe));
  const upgrade = prepare(3, h("upgrade"), restored.c.next, restored.d.image);
  await call(upgrade, observe);
  const back = prepare(
    4,
    first.d.image,
    upgrade.c.next,
    upgrade.d.image,
    "rollback",
  );
  await assert.rejects(
    call({ ...back, d: { ...back.d, archive: h("other") } }, observe),
    /held/,
  );
  await call(back, observe);
  const revoked = prepare(5, h("revoked"), back.c.next, back.d.image);
  await assert.rejects(
    call(revoked, async (phase) => {
      await observe(phase);
      if (phase === "observe")
        await db.query("update staff.person set enabled=false");
    }),
    /Missing eligible installation owner/,
  );
  await repair();
  const lost = prepare(6, h("lost"), revoked.c.next, back.d.image);
  await assert.rejects(
    call(lost, async (phase) => {
      if (phase === "verify")
        await db.query("select pg_advisory_unlock(42107,1)");
      assert.notEqual(phase, "inventory");
    }),
    /held/,
  );
  assert.deepEqual(
    (
      await db.query("select status from hc_release.log order by sequence")
    ).rows.map((r) => r.status),
    ["reconciled", "observed", "observed", "observed", "reconciled", "held"],
  );
  console.log(
    "Verified dedicated pair release, lock loss, interruption, replay and signed rollback",
  );
}
