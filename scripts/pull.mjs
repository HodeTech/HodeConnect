// Installed separately from the application, with only read access to GHCR/GitHub.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { protectedFile } from "../dist/src/access/tls.js";
import { privateDatabase } from "../dist/src/access/keys.js";
import { decode } from "../dist/src/shared/json.js";
import { bind, fingerprint } from "../dist/src/platform/plan.js";
import { deploy } from "./deploy.mjs";

const repo = "HodeTech/HodeConnect";
const workflow = ".github/workflows/release.yml";
const root = "/etc/hodeconnect";
const inbox = "/run/hodeconnect/request";
const json = (base, name) => decode(protectedFile(join(base, name), 1048576));
function expect(ok) {
  if (!ok) throw Error("Release evidence unavailable");
}
const command = (name, args, timeout = 90000) =>
  execFileSync(name, args, {
    timeout,
    killSignal: "SIGKILL",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1048576,
  });
export function provenance(d, production, run = command) {
  const digest = "sha256:" + d.image;
  const image = "ghcr.io/hodetech/hodeconnect@" + digest;
  const api = (path) =>
    decode(run("/usr/bin/gh", ["api", "repos/" + repo + "/" + path]));
  const id = "actions/runs/" + d.run;
  const build = api(id);
  expect(
    build.event === "workflow_run" &&
      build.head_sha === d.revision &&
      build.head_branch === "main" &&
      build.path === workflow &&
      build.run_attempt === d.attempt &&
      build.repository.full_name === repo &&
      ["in_progress", "waiting", "completed"].includes(build.status) &&
      (!build.conclusion || build.conclusion === "success"),
  );
  const jobs = api(id + "/attempts/" + d.attempt + "/jobs?per_page=100");
  expect(jobs.total_count === jobs.jobs.length);
  for (const name of production
    ? ["publish", "Approve " + digest]
    : ["publish"]) {
    const matches = jobs.jobs.filter((j) => j.name === name);
    expect(matches.length === 1 && matches[0].conclusion === "success");
  }
  const checks = api(
    "commits/" + d.revision + "/check-runs?filter=latest&per_page=100",
  );
  const sonar = checks.check_runs.filter(
    (c) =>
      c.name === "SonarCloud Code Analysis" && c.app.slug === "sonarqubecloud",
  );
  expect(
    checks.total_count === checks.check_runs.length &&
      sonar.length === 1 &&
      sonar[0].conclusion === "success",
  );
  run("/usr/bin/gh", [
    "attestation",
    "verify",
    "oci://" + image,
    "--repo",
    repo,
    "--source-ref",
    "refs/heads/main",
    "--source-digest",
    d.revision,
    "--signer-workflow",
    repo + "/" + workflow,
    "--deny-self-hosted-runners",
  ]);
}
export function receipt(phase, d, proof) {
  expect(
    proof.operation === d.operation &&
      proof.phase === phase &&
      proof.image === d.image &&
      proof.plan === d.plan &&
      proof.sequence === d.sequence &&
      proof.result === "passed" &&
      proof.send === false &&
      proof.writable === false,
  );
  if (phase === "preflight")
    expect(
      proof.backup === d.backup &&
        proof.preflight === d.preflight &&
        proof.stage === d.stage &&
        proof.previous === d.previous &&
        proof.sql === d.sql,
    );
  if (phase === "observe")
    expect(
      Number.isSafeInteger(proof.seconds) &&
        proof.seconds >= 900 &&
        proof.windowComplete === true,
    );
}
async function main() {
  const pin = json(root, "machine");
  const machine = fingerprint(pin);
  const plan = bind(json(inbox, "plan"), pin, json(inbox, "registry"));
  const request = json(inbox, "decision");
  const connectionString = privateDatabase(join(root, "hm_migrator"));
  const uri = new URL(connectionString);
  expect(
    uri.username === "hm_migrator" &&
      uri.hostname === "db." + plan.domain &&
      uri.pathname === "/" + plan.database &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    statement_timeout: 120000,
  });
  let disconnected = false;
  db.on("error", () => {
    disconnected = true;
  });
  const trust = (role, type) => {
    expect(
      !disconnected &&
        fingerprint(bind(json(inbox, "plan"), pin, json(inbox, "registry"))) ===
          fingerprint(plan) &&
        fingerprint(json(root, "machine")) === machine &&
        fingerprint(json(inbox, "decision")) === fingerprint(request),
    );
    return protectedFile(
      join(type === "key" ? root : inbox, role + "." + type),
    );
  };

  const supervise = async (phase, d) => {
    const production = plan.environment === "production";
    if (phase === "preflight" || phase === "observe") provenance(d, production);
    const unit = "hc-" + phase + "@" + d.operation;
    command(
      "/usr/bin/systemctl",
      ["--user", "start", unit + ".service"],
      phase === "observe" ? 1800000 : 180000,
    );
    receipt(phase, d, json("/run/hodeconnect/receipts", unit + ".json"));
  };
  await db.connect();
  try {
    const op = await deploy(db, plan, request, trust, supervise);
    console.log("Observed with delivery and panel writes closed", op);
  } finally {
    await db.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error(
      "Deployment held. Freeze the fleet and reconcile the owner ledger before retry.",
    );
    process.exitCode = 1;
  });
