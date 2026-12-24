// Invoked exclusively against the throwaway cluster in local.mjs.
import { Client } from "pg";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { provenance, receipt } from "./pull.mjs";
import { deploy, bundle } from "./deploy.mjs";
import { fingerprint } from "../dist/src/platform/plan.js";
export async function deployCheck(admin) {
  await admin.query("create database stage");
  await admin.query("grant create on database stage to hm_migrator");
  const db = async () => {
    const c = new Client({
      ...admin.options,
      database: "stage",
      connectionString: admin.options.connectionString.replace(
        /\/postgres$/,
        "/stage",
      ),
    });
    await c.connect();
    await c.query(
      "grant create on schema public to hm_migrator;set role hm_migrator",
    );
    return c;
  };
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
      schema: { service: 10, staff: 1 },
    };
    const pair = {
      operator: generateKeyPairSync("ed25519"),
      reviewer: generateKeyPairSync("ed25519"),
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
      attempt: 1,
      backup: fingerprint("backup"),
      preflight: fingerprint("check"),
      stage: null,
      issued: new Date().toISOString(),
      expires: new Date(Date.now() + 900000).toISOString(),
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
    const jobs = { total_count: 1, jobs: [job] };
    const sonar = {
      name: "SonarCloud Code Analysis",
      app: { slug: "sonarqubecloud" },
      conclusion: "success",
    };
    const gh = (file, args) => {
      assert.equal(file, "/usr/bin/gh");
      if (args[0] === "api")
        return Buffer.from(
          JSON.stringify(
            args[1].includes("/jobs?")
              ? jobs
              : args[1].includes("/check-runs?")
                ? { total_count: 1, check_runs: [sonar] }
                : evidence,
          ),
        );
      assert.equal(args[2], "oci://ghcr.io/hodetech/hodeconnect@sha256:" + one);
      assert.ok(
        args.includes(first.revision) &&
          args.includes("refs/heads/main") &&
          args.includes("--deny-self-hosted-runners"),
      );
    };
    provenance(first, false, gh);
    assert.throws(() => provenance(first, true, gh));
    jobs.total_count++;
    jobs.jobs.push({ ...job, name: "Approve sha256:" + one });
    provenance(first, true, gh);
    assert.throws(() => provenance({ ...first, image: two }, true, gh));
    sonar.conclusion = "cancelled";
    assert.throws(() => provenance(first, false, gh));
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
    for (const change of [
      { seconds: 899 },
      { image: two },
      { send: true },
      { writable: true },
      { windowComplete: false },
    ])
      assert.throws(() => receipt("observe", first, { ...proof, ...change }));
    const run = (d, on = async (phase) => phases.push(phase), c = a) =>
      deploy(c, { ...plan, image: d.image }, d, trust(d), on);
    for (const d of [
      { ...first, expires: first.issued },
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
    // Fail in the middle of 004 after executing SQL but before the ledger insert.
    const query = a.query.bind(a);
    a.query = (text, values) =>
      text.startsWith("insert into hc_release.migration") && values[0] === 4
        ? query("select 1/0")
        : query(text, values);
    await assert.rejects(
      run(first, async (phase) => {
        if (phase === "freeze")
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
    await run(retry);
    assert.deepEqual(phases, [
      "preflight",
      "freeze",
      "verify",
      "api",
      "feedback",
      "paused",
      "panel",
      "synthetic",
      "observe",
    ]);
    assert.equal(await ledger(), 11);
    await assert.rejects(run(retry), /held/);
    await assert.rejects(run(ticket(3, two, null)), /held/);
    await run(ticket(3, two, one));
    await assert.rejects(run(ticket(4, one, two)), /held/);
    await run(ticket(4, one, two, "rollback"));
    assert.equal(await ledger(), 11);
    await a.query(
      "update hc_release.migration set digest='mismatch' where position=7",
    );
    phases.length = 0;
    await assert.rejects(run(ticket(5, fingerprint("three"), one)), /held/);
    assert.deepEqual(phases, ["preflight", "freeze", "freeze"]);
    console.log(
      "Verified owner lock, interrupted migration, stale promotion, incompatible ledger and compatible rollback",
    );
  } finally {
    await a.end();
    await b.end();
  }
}
