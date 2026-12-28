import { localDocker } from "./trusted-tool.mjs";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  readFileSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";

if (process.argv.length === 3 && process.argv[2] === "--help") {
  console.log("Usage: node scripts/observe.mjs [check]");
  process.exit(0);
}
if (
  process.argv.length !== 2 &&
  !(process.argv.length === 3 && process.argv[2] === "check")
)
  throw new Error("Usage: node scripts/observe.mjs [check]");
const check = process.argv[2] === "check";
if (check)
  execFileSync(
    process.execPath,
    ["--test", "scripts/observe-receiver.test.mjs"],
    { stdio: "inherit" },
  );
const random = () => randomBytes(32).toString("base64url");
const token = random();
const password = random();
const grafana = random();
const project = "hc-lab-" + randomBytes(5).toString("hex");
mkdirSync(".local", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(resolve(".local/lab-"));
const daemon = localDocker();
const env = {
  ...daemon.env,
  PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
  HC_LAB_DIR: dir,
  HC_LAB_UID: String(process.getuid()),
  HC_LAB_MASTER: random(),
  HC_LAB_PASSWORD: password,
  HC_LAB_ADMIN: random(),
  HC_LAB_GRAFANA: grafana,
};
const docker = (...args) =>
  execFileSync(
    daemon.file,
    ["compose", "-f", "observability/compose.yaml", "-p", project, ...args],
    {
      env,
      argv0: "docker",
      encoding: "utf8",
      timeout: 180000,
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).trim();
const write = (name, value, mode = 0o444) =>
  writeFileSync(join(dir, name), value, { mode });
let stopped = false;
const shutdown = (signal) => {
  process.exitCode = signal === "SIGINT" ? 130 : 143;
  stopped = true;
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
const inside = (...args) => docker("exec", "-T", "api", "node", ...args);
async function until(fn, reason, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  while (!stopped && Date.now() < end) {
    try {
      if (await fn()) return;
    } catch {}
    await pause(1000);
  }
  throw new Error(reason);
}
const probe = (...args) =>
  inside("scripts/observe-proof.mjs", ...args) === "ok";
const checkpoint = () => inside("scripts/observe-proof.mjs", "baseline");
try {
  write("token", token, 0o400);
  const catalogToken = random();
  write("catalog-token", catalogToken);
  const profile = JSON.parse(
    readFileSync("contracts/catalog/examples.json", "utf8"),
  ).find((p) => p.project === "relavium");
  assert(
    profile?.route.type === "sink" &&
      profile.environment === "development" &&
      profile.catalog,
  );
  const catalogApp = {
    ...profile,
    messaging: {
      revision: 1,
      managed: false,
      copies: false,
      schedule: false,
      senders: [
        {
          profile: "accounts",
          transport: "accounts",
          class: "identity",
          address: profile.from.accounts,
        },
      ],
    },
    credentials: [
      {
        apiVersion: 2,
        sha256: createHash("sha256").update(catalogToken).digest("hex"),
        scopes: ["messages.write"],
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    ],
  };
  const metrics = random();
  write("metrics", metrics, 0o400);
  write("prometheus-token", metrics);
  write("webhook-token", random());
  write("history-token", random());
  write("grafana", grafana, 0o600);
  write(
    "registry.json",
    JSON.stringify([
      catalogApp,
      {
        organization: "hodetech",
        project: "sample",
        app: "backend",
        environment: "development",
        enabled: true,
        limitPerMinute: 60,
        recipientLimitPerHour: 50,
        route: { type: "sink" },
        from: {
          accounts: "accounts@example.org",
          billing: "billing@example.org",
          alerts: "alerts@example.org",
        },
        support: "support@example.org",
        accountOrigin: "https://app.example.org",
        messaging: {
          revision: 1,
          managed: false,
          copies: true,
          schedule: true,
          senders: [
            ["alerts", "notification"],
            ["accounts", "identity"],
            ["billing", "transactional"],
          ].map(([profile, type]) => ({
            profile,
            transport: profile,
            class: type,
            address: profile + "@example.org",
          })),
        },
        credentials: [
          {
            apiVersion: 2,
            sha256: createHash("sha256").update(token).digest("hex"),
            scopes: [
              "messages.write",
              "messages.read",
              "messages.cancel",
              "events.read",
            ],
            expiresAt: new Date(Date.now() + 2 * 3600000).toISOString(),
          },
        ],
      },
    ]),
  );
  write(
    "099.sql",
    `create role hodeconnect login password '${password}' noinherit nosuperuser nobypassrls;
 grant select,insert,update(sequence,floor,catalog_generation,catalog_digest,payload_version,messaging_revision,messaging_pin,last_api_at,last_feed_at) on hm_stream to hodeconnect;
 grant select,insert,update,delete on hm_message to hodeconnect; grant select on hm_delivery to hodeconnect;
 grant select,insert on hm_design, hm_rules,hm_webhook to hodeconnect;
 grant delete on hm_webhook to hodeconnect;
 grant select on hm_route,hm_route_health to hodeconnect;
 grant select,insert,delete on hm_submission,hm_asset to hodeconnect;
 grant update(state) on hm_asset to hodeconnect;
 grant select,insert,delete on hm_event to hodeconnect;
 grant select,insert on hm_evidence,hm_suppression,hm_catalog_revision,hm_template_version,hm_template_change to hodeconnect;
  grant select,update(opened,completed) on hm_probe to hodeconnect;
grant select on hm_binding,hm_control,hm_ledger,hm_gate,hm_intake to hodeconnect;
 grant select,insert on hm_key to hodeconnect;
 grant execute on function hm_check,hm_trust,hm_budget,hm_publish,hm_policies,hm_window,hm_prune_usage,hm_prune_webhooks,hm_record_tls to hodeconnect;
 grant select,insert on hm_review,hm_attempt_receipt to hodeconnect;
 grant execute on function hm_safety,hm_lock_limits,hm_reserve,hm_resolve to hodeconnect;`,
  );
  console.log("Starting disposable HodeConnect lab", project);
  docker("up", "-d", "--wait", "--wait-timeout", "75");
  const port = Number(docker("port", "grafana", "3000").split(":").at(-1));
  const url = "http://127.0.0.1:" + port;
  const query = async (path) => {
    const res = await fetch(url + path, {
      headers: {
        authorization:
          "Basic " + Buffer.from("admin:" + grafana).toString("base64"),
      },
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    assert.ok(res.ok);
    return res.json();
  };
  await until(
    async () =>
      (await query("/api/dashboards/uid/hodeconnect-ops")).dashboard.uid ===
      "hodeconnect-ops",
    "Grafana dashboard unavailable",
  );
  await until(() => probe("ready"), "Missing healthy scrape targets");
  console.log("Dashboard provisioned. API and worker ready.");
  for (const fixture of ["sign-in", "renewal", "incident"])
    console.log(inside("scripts/example.mjs", fixture).split("\n").at(-1));
  await until(
    () => probe("signals"),
    "Missing metrics, logs or cross-process trace",
    90,
  );
  console.log("Metrics, correlated logs and a linked trace confirmed.");
  if (check) {
    docker("stop", "-t", "5", "worker");
    const request = inside("scripts/observe-proof.mjs", "enqueue");
    assert.match(request, /^req_[A-Za-z0-9_-]+$/);
    docker("start", "worker");
    await until(
      () => inside("scripts/observe-proof.mjs", "signals", request) === "ok",
      "Trace did not survive worker restart",
      90,
    );
    console.log(
      "A catalog message admitted while the worker was down kept its original trace.",
    );
    const beforeCollector = checkpoint();
    docker("stop", "-t", "2", "collector");
    assert.match(
      inside("scripts/example.mjs", "incident"),
      /verified delivered/,
    );
    await until(
      () => probe("firing", beforeCollector),
      "Target failure did not reach the local receiver",
      75,
    );
    docker("start", "collector");
    await until(
      () => probe("resolved", beforeCollector),
      "Recovery did not reach the local receiver",
      75,
    );
    console.log(
      "Collector outage, independent alert, continued delivery and recovery verified.",
    );
    assert.equal(inside("scripts/observe-storage.mjs"), "ok");
    console.log(
      "A bounded telemetry spool rejected writes and recovered after cleanup.",
    );
    docker("up", "-d", "--no-deps", "--scale", "worker=2", "worker");
    assert.match(
      inside("scripts/example.mjs", "incident"),
      /verified delivered/,
    );
    await until(
      () => probe("replica"),
      "Two workers did not observe the same five debits",
    );
    docker("up", "-d", "--no-deps", "--scale", "worker=1", "worker");
    const scaledAt = Date.now();
    // Let Prometheus retire the old worker before interrupting discovery.
    await until(
      () => probe("ready"),
      "Scrape inventory did not return to one worker",
    );
    console.log(
      "Prometheus reconciled two workers and the shared delivery count. Single-worker inventory restored in",
      Date.now() - scaledAt,
      "ms",
    );
    docker("stop", "-t", "8", "database");
    await until(
      () => probe("db-down"),
      "Database outage not reflected in readiness and discovery",
    );
    docker("start", "database");
    await until(
      () => probe("ready"),
      "Database recovery did not restore readiness",
    );
    assert.match(
      inside("scripts/example.mjs", "incident"),
      /verified delivered/,
    );
    console.log(
      "Database outage closed the API and readiness, then delivery recovered.",
    );
    const beforeOutage = checkpoint();
    docker("stop", "-t", "5", "prometheus", "alertmanager");
    await until(
      () => probe("watch-firing", beforeOutage),
      "Independent watcher missed monitoring outage",
    );
    docker("start", "alertmanager", "prometheus");
    await until(
      () => probe("watch-resolved", beforeOutage),
      "Independent watcher missed recovery",
    );
    await until(
      () => probe("ready"),
      "Monitoring did not return to healthy scrapes",
    );
    console.log(
      "Independent observer recorded Prometheus and Alertmanager outage and recovery.",
    );
  } else {
    console.log(
      "Grafana",
      url + "/d/hodeconnect-ops",
      "user admin. Temporary password file",
      join(dir, "grafana"),
    );
    console.log("Press Ctrl+C to remove the lab and its data.");
    while (!stopped) await pause(500);
  }
} catch (err) {
  if (!stopped) {
    console.error(
      "Lab failed.",
      err instanceof Error ? err.message.split("\n")[0] : "Unknown error",
    );

    try {
      console.error(docker("ps", "-a", "--format", "{{.Service}} {{.Status}}"));
    } catch {}
    process.exitCode = 1;
  }
} finally {
  try {
    docker("down", "-v", "--timeout", "3");
    rmSync(dir, { recursive: true, force: true });
  } catch {
    console.error("Cleanup incomplete for", project, "Retained directory", dir);
    process.exitCode = 1;
  }
}
