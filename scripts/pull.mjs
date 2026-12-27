// Installed separately from the application, with only read access to GHCR/GitHub.
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { protectedFile } from "../dist/src/access/tls.js";
import { privateDatabase } from "../dist/src/access/keys.js";
import { decode } from "../dist/src/shared/json.js";
import { bind, fingerprint } from "../dist/src/platform/plan.js";
import { deploy, decision, readProducts } from "./deploy.mjs";

const repo = "HodeTech/HodeConnect";
const workflow = ".github/workflows/release.yml";
const root = "/etc/hodeconnect";
const inbox = "/run/hodeconnect/request";
const json = (base, name) => decode(protectedFile(join(base, name), 1048576));
function expect(ok) {
  if (!ok) throw new Error("Release evidence unavailable");
}
const execute = promisify(execFile);
const command = async (name, args, timeout = 90000, signal = undefined) =>
  (
    await execute(name, args, {
      timeout,
      signal,
      killSignal: "SIGKILL",
      encoding: "buffer",
      maxBuffer: 1048576,
    })
  ).stdout;
function reviewRule(value, solo) {
  if (!value) return false;
  if (solo)
    return (
      value.required_approving_review_count === 0 &&
      value.require_last_push_approval === false
    );
  return (
    value.required_approving_review_count >= 1 &&
    value.dismiss_stale_reviews === true &&
    value.require_last_push_approval === true
  );
}
function pinnedCheck(status, name, appId) {
  const checks = status.checks?.filter((c) => c.context === name);
  return (
    status.contexts?.includes(name) &&
    checks?.length === 1 &&
    checks[0].app_id === appId
  );
}
export async function ownerEvidence(api, d, solo, production) {
  const related = await api("commits/" + d.revision + "/pulls");
  const matches = related.filter(
    (pr) =>
      pr.merge_commit_sha === d.revision &&
      pr.merged_at &&
      pr.base?.ref === "main" &&
      pr.head?.ref === "development" &&
      pr.head?.repo?.full_name === repo &&
      pr.base?.repo?.full_name === repo,
  );
  expect(matches.length === 1 && Number.isSafeInteger(matches[0].number));
  const merged = await api("pulls/" + matches[0].number);
  expect(
    merged.merged === true &&
      merged.user?.type === "User" &&
      merged.user.id === solo.ownerId &&
      merged.merge_commit_sha === d.revision &&
      merged.merged_by?.id === solo.ownerId &&
      merged.merged_by.type === "User",
  );
  if (!production) return merged;
  const decisions = await api("actions/runs/" + d.run + "/approvals");
  const productionReviews = decisions.filter((x) =>
    x.environments?.some((e) => e.name === "production"),
  );
  const [approval] = productionReviews;
  expect(
    productionReviews.length === 1 &&
      approval.state === "approved" &&
      approval.user?.id === solo.ownerId &&
      approval.user.type === "User" &&
      approval.comment === "sha256:" + d.image + " #" + d.attempt,
  );
}
export async function provenance(
  d,
  production,
  run = command,
  solo = undefined,
) {
  const digest = "sha256:" + d.image;
  const image = "ghcr.io/hodetech/hodeconnect@" + digest;
  const api = async (path) =>
    decode(await run("/usr/bin/gh", ["api", "repos/" + repo + "/" + path]));
  const branch = await api("branches/main");
  expect(
    branch.protected === true &&
      (d.kind === "rollback" || branch.commit.sha === d.revision),
  );
  const protection = await api("branches/main/protection");
  expect(
    protection.enforce_admins?.enabled === true &&
      reviewRule(protection.required_pull_request_reviews, solo) &&
      protection.allow_force_pushes?.enabled === false &&
      protection.allow_deletions?.enabled === false &&
      protection.required_status_checks?.strict === true &&
      pinnedCheck(protection.required_status_checks, "synthetic", 15368) &&
      (!solo ||
        pinnedCheck(
          protection.required_status_checks,
          "SonarCloud Code Analysis",
          12526,
        )),
  );
  expect((d.policy === "hc-owner-v1") === !!solo);
  if (solo) await ownerEvidence(api, d, solo, production);
  const id = "actions/runs/" + d.run;
  const build = await api(id);
  const tests = await api("actions/runs/" + d.verification);
  expect(
    tests.path === ".github/workflows/verify.yml" &&
      tests.head_branch === "main" &&
      tests.event === "push" &&
      tests.head_sha === d.revision &&
      tests.conclusion === "success",
  );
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
  const jobs = await api(id + "/attempts/" + d.attempt + "/jobs?per_page=100");
  expect(jobs.total_count === jobs.jobs.length);
  for (const name of [
    "publish",
    "Verified " + d.verification + " " + digest,
    ...(production ? ["Approve " + digest] : []),
  ]) {
    const matches = jobs.jobs.filter((j) => j.name === name);
    expect(matches.length === 1 && matches[0].conclusion === "success");
  }
  await verificationEvidence(api, d);
  await run("/usr/bin/gh", [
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
export async function verificationEvidence(api, d) {
  const verificationJobs = await api(
    "actions/runs/" + d.verification + "/jobs?filter=latest&per_page=100",
  );
  const synthetic = verificationJobs.jobs.filter((j) => j.name === "synthetic");
  expect(
    verificationJobs.total_count === verificationJobs.jobs.length &&
      synthetic.length === 1 &&
      synthetic[0].conclusion === "success" &&
      synthetic[0].head_sha === d.revision,
  );
  const checks = await api(
    "commits/" + d.revision + "/check-runs?filter=latest&per_page=100",
  );
  const pages = Math.ceil(checks.total_count / 100);
  for (let page = 2; page <= pages; page++) {
    expect(page <= 100 && checks.check_runs.length === (page - 1) * 100);
    const next = await api(
      "commits/" +
        d.revision +
        "/check-runs?filter=latest&per_page=100&page=" +
        page,
    );
    expect(
      next.total_count === checks.total_count && next.check_runs.length > 0,
    );
    checks.check_runs.push(...next.check_runs);
  }
  const verified = checks.check_runs.filter(
    (c) =>
      c.name === "synthetic" &&
      c.app?.id === 15368 &&
      c.url === synthetic[0].check_run_url,
  );
  expect(
    typeof synthetic[0].check_run_url === "string" &&
      verified.length === 1 &&
      verified[0].conclusion === "success",
  );
  const sonar = checks.check_runs.filter(
    (c) =>
      c.name === "SonarCloud Code Analysis" &&
      c.app?.id === 12526 &&
      c.app.slug === "sonarqubecloud",
  );
  expect(
    checks.total_count === checks.check_runs.length &&
      sonar.length === 1 &&
      sonar[0].conclusion === "success",
  );
}
export function receipt(phase, d, proof, group) {
  if (phase !== "freeze" && d.products) {
    expect(group && proof.products === d.products);
    if (["paused", "directory", "panel", "readonly", "observe"].includes(phase))
      expect(
        Array.isArray(proof.scopes) &&
          proof.scopes.length === group.entries.length &&
          group.entries.every(({ scope, plan }, i) => {
            const item = proof.scopes[i];
            return (
              item?.scope === scope &&
              item.plan === plan &&
              item.paused === true &&
              item.feedback === true &&
              item.mtls === true &&
              item.send === false &&
              item.writable === false
            );
          }),
      );
  }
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
        proof.sql === d.sql &&
        proof.build?.sql === d.sql &&
        proof.build.revision === d.revision &&
        proof.build.clean === true,
    );
  if (phase === "observe")
    expect(
      Number.isSafeInteger(proof.seconds) &&
        proof.seconds >= 900 &&
        proof.windowComplete === true,
    );
}
export async function invoke(
  phase,
  d,
  signal,
  run = command,
  read = json,
  now = () => performance.now(),
  group = undefined,
) {
  const started = now();
  const invocation = randomUUID();
  const unit = "hc-" + phase + "@" + d.operation + "-" + invocation;
  const args = ["--user", "start", unit + ".service"];
  try {
    await run(
      "/usr/bin/systemctl",
      args,
      phase === "observe" ? 1800000 : 180000,
      phase === "freeze" ? undefined : signal,
    );
    const proof = read("/run/hodeconnect/receipts", unit + ".json");
    expect(proof.invocation === invocation);
    receipt(phase, d, proof, group);
    if (phase === "observe") expect(now() - started >= 900000);
  } catch (error) {
    if (phase !== "freeze") {
      try {
        await run(
          "/usr/bin/systemctl",
          ["--user", "stop", unit + ".service"],
          30000,
        );
      } catch (error_) {
        throw new AggregateError([error, error_], "Invocation and stop failed");
      }
    }
    throw error;
  }
}
// Called by the user manager independently of the controller process.
export async function contain(d, run = command, freeze = invoke) {
  const phases = [
    "preflight",
    "verify",
    "api",
    "feedback",
    "paused",
    "directory",
    "panel",
    "synthetic",
    "readonly",
    "observe",
  ];
  try {
    await run(
      "/usr/bin/systemctl",
      [
        "--user",
        "stop",
        ...phases.map((p) => "hc-" + p + "@" + d.operation + "-*.service"),
      ],
      30000,
    );
  } catch (stopError) {
    try {
      await freeze("freeze", d, undefined);
    } catch (error_) {
      throw new AggregateError([stopError, error_], "Stop and freeze failed");
    }
    throw stopError;
  }
  await freeze("freeze", d, undefined);
}
export const shouldContain = (result) => result !== "success";
export function consumeMarker(path) {
  // systemd serializes activation of this oneshot unit. A new marker
  // arriving during the run remains visible to PathExists on completion.
  unlinkSync(path);
}
async function main() {
  if (process.argv[2] === "contain") {
    if (shouldContain(process.env.SERVICE_RESULT))
      await contain(decision.parse(json(inbox, "decision")));
    return;
  }
  const products = process.argv[2] === "products";
  expect(products || !process.argv[2]);
  const manual = products ? await import("./manual.mjs") : undefined;
  consumeMarker("/run/hodeconnect/ready");
  if (manual) {
    const { verifyManual } = manual;
    const verify = () => verifyManual(root, inbox);
    const evidence = verify();
    expect(evidence.product);
    return controller({ ...evidence, verify });
  }
  return controller();
}
async function controller(manual) {
  const pin = json(root, "machine");
  const machine = fingerprint(pin);
  const plan = bind(json(inbox, "plan"), pin, json(inbox, "registry"));
  const request = json(inbox, "decision");
  expect(
    manual
      ? plan.products &&
          fingerprint(manual.d) === fingerprint(request) &&
          fingerprint(manual.plan) === fingerprint(plan)
      : !plan.products,
  );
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
  const disconnect = new AbortController();
  let disconnected = false;
  db.on("error", () => {
    disconnected = true;
    disconnect.abort();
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

  const supervise = async (phase, d, _plan, group) => {
    if (manual) {
      if (phase !== "freeze") {
        expect(
          fingerprint(readProducts(join(inbox, "products"))) === d.products &&
            fingerprint(json(inbox, "network")) ===
              fingerprint(manual.product.network) &&
            protectedFile(join(root, "wiring.sha256")).toString().trim() ===
              fingerprint({
                assignments: manual.product.data.assignments,
                network: manual.product.network,
              }),
        );
        if (phase === "observe" || phase === "preflight")
          expect(fingerprint(manual.verify().d) === fingerprint(d));
      }
      await invoke(
        phase,
        d,
        disconnect.signal,
        command,
        json,
        undefined,
        group,
      );
      if (phase === "observe") manual.confirmObservation();
      return;
    }
    const production = plan.environment === "production";
    if (phase === "preflight")
      await provenance(d, production, command, plan.solo);
    await invoke(phase, d, disconnect.signal);
    if (phase === "observe")
      await provenance(d, production, command, plan.solo);
  };
  await db.connect();
  try {
    const op = await deploy(
      db,
      plan,
      request,
      trust,
      supervise,
      manual?.product.data,
    );
    console.log("Observed with delivery and panel writes closed", op);
  } finally {
    await db.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main().catch(() => {
    console.error(
      "Deployment held. Freeze the fleet and reconcile the owner ledger before retry.",
    );
    process.exitCode = 1;
  });
