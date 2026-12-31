import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { digest, randomToken } from "../dist/src/access/registry.js";
import { v1Namespace } from "../dist/src/shared/protocol.js";
import { startKeycloak } from "./keycloak/fixture.mjs";
import { verifyLab } from "./upgrade-check.mjs";

const dockerEnv = {
  HOME: process.env.HOME,
  PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
};
const ses = process.argv[2] === "ses";
const keycloak = process.argv[2] === "keycloak";
const web =
  keycloak ||
  ["portal", "portal-check", "portal-bench", "portal-perf"].includes(
    process.argv[2],
  );
const platform = web || process.argv[2] === "platform";
const integration = process.argv[2] === "integration";
const test = process.argv[2] === "test" || ses || platform || integration;
const load = process.argv[2] === "load";
const restore = process.argv[2] === "restore";
const review = process.argv[2] === "review";
const messaging = process.argv[2] === "messaging";
const fleet = process.argv[2] === "fleet";
const bench = process.argv[2] === "quota" || messaging || fleet;
const staff = process.argv[2] === "staff-regression" && !!process.send;
const consoleDemo = process.argv[2] === "demo-ui" || staff;
const demo = consoleDemo || process.argv[2] === "demo";
function childArguments() {
  if (keycloak) return ["scripts/keycloak/check.mjs"];
  if (web)
    return [
      "scripts/portal-check.mjs",
      process.argv[2],
      ...(process.argv[3] === "--smoke" ? ["--smoke"] : []),
    ];
  if (integration)
    return ["--test", "--test-timeout=90000", "dist/test/integration.test.js"];
  if (platform)
    return ["--test", "--test-timeout=90000", "dist/test/identity.test.js"];
  if (load) return ["scripts/load.mjs", ...process.argv.slice(3)];
  if (staff) return ["dist/test/retired/staff-api.js"];
  if (demo) return ["dist/src/main.js"];
  if (review) return ["scripts/review.mjs"];
  if (fleet) return ["scripts/bench-fleet.mjs", ...args];
  if (messaging) return ["scripts/bench-messaging.mjs"];
  if (bench) return ["scripts/quota.mjs"];
  return [
    "--test",
    "--test-timeout=90000",
    // All test files share one disposable PostgreSQL instance.
    "--test-concurrency=" +
      Math.max(1, Math.min(6, availableParallelism() - 1)),
    ses ? "dist/test/ses-*.test.js" : "dist/test/*.test.js",
  ];
}
const usage =
  "Usage: node scripts/local.mjs test|fleet [--soak]|integration|ses|restore|quota|messaging|review|platform|keycloak|portal|portal-check|portal-bench|portal-perf [--smoke]|demo-ui|demo [project]|load [smoke|--full|--soak|--burst [1|4]]";
const args = process.argv.slice(3);
if (
  (process.argv[2] === "--help" && !args.length) ||
  (args.length === 1 && args[0] === "--help")
) {
  console.log(usage);
  process.exit(0);
}
function invalidArgs() {
  if (fleet)
    return args.length > 1 || (args.length === 1 && args[0] !== "--soak");
  if (process.argv[2] === "portal-perf")
    return args.length > 1 || (args.length === 1 && args[0] !== "--smoke");
  return load
    ? !(
        args.length === 0 ||
        (args.length === 1 &&
          ["smoke", "--full", "--soak", "--burst"].includes(args[0])) ||
        (args.length === 2 &&
          args[0] === "--burst" &&
          ["1", "4"].includes(args[1]))
      )
    : args.length > Number(demo && !consoleDemo);
}
if (!(test || load || restore || review || bench || demo) || invalidArgs())
  throw new Error(usage);
const project = demo ? process.argv[3] : undefined;
const preview = project
  ? JSON.parse(readFileSync("contracts/catalog/examples.json", "utf8")).find(
      (p) => p.project === project,
    )
  : undefined;
if (
  project &&
  (preview?.route.type !== "sink" ||
    preview.environment !== "development" ||
    !preview.catalog)
)
  throw new Error("Expected a synthetic catalog product");
const dockerBinary = [
  "/usr/bin/docker",
  "/bin/docker",
  "/usr/local/bin/docker",
  "/opt/homebrew/bin/docker",
].find(existsSync);
if (!dockerBinary) throw new Error("Docker required");
const docker = (...args) =>
  execFileSync(dockerBinary, args, { env: dockerEnv, encoding: "utf8" }).trim();
// Keep the pair checks, disposable DB and cleanup on the same local daemon.
dockerEnv.DOCKER_HOST =
  process.env.DOCKER_HOST ??
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}");
if (!dockerEnv.DOCKER_HOST.startsWith("unix:///"))
  throw new Error("Local Docker required");
const dir = mkdtempSync(join(tmpdir(), "hodeconnect-pilot-"));
const nonce = randomBytes(32).toString("hex");
const abort = new AbortController();
const rolePassword = randomBytes(32).toString("hex");
const serviceRoles = ["hm_api", "hm_worker", "hm_inbox", "hm_platform"].map(
  (name) => ({ name, password: randomBytes(32).toString("hex") }),
);
const staffRoles = ["hc_panel", "hc_sync", "hc_archive"].map((name) => ({
  name,
  password: randomBytes(32).toString("hex"),
}));
const operatorPassword = randomBytes(32).toString("hex");
const adminPassword = randomBytes(32).toString("hex");
let container;
let identity;
let child;
let explorer;
let panel;
const readerPassword = randomBytes(32).toString("hex");
let expiry;
let forceExit;
function closeExplorer() {
  if (panel && !panel.killed) panel.kill("SIGTERM");
  if (!explorer?.listening) return;
  explorer.close();
  explorer.closeAllConnections();
}
let stopping = false;
function stop(signal) {
  if (!demo) process.exitCode = signal === "SIGINT" ? 130 : 143;
  stopping = true;
  abort.abort();
  closeExplorer();
  if (child?.exitCode === null && child.signalCode === null && !child.killed) {
    child.kill("SIGTERM");
    if (consoleDemo)
      forceExit = setTimeout(() => child.kill("SIGKILL"), 5000).unref();
  }
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// Test the in-place upgrade from an 008 database with the previous
// scoped setting. Demo, load and recovery use the clean-install scripts.
function bootstrap(n) {
  const sql = readFileSync("db/00" + n + ".sql", "utf8");
  // Only 001–008 model the installed release. Apply 009 verbatim.
  if (test && n === 9) return sql;
  const migration = test
    ? sql.replaceAll("hodeconnect.scope", v1Namespace + ".scope")
    : sql;
  // The populated upgrade fixture controls the owner transaction itself.
  if (test && (n === 6 || n === 7)) return migration;
  return "set role hm_migrator;\n" + migration + "\nreset role;";
}
async function migrate(admin) {
  await admin.query(`create role hm_migrator nosuperuser nobypassrls noinherit;
      grant create on database postgres to hm_migrator;
      grant create on schema public to hm_migrator;`);
  await admin.query(bootstrap(1));
  await admin.query(bootstrap(2));
  await admin.query(bootstrap(3));
  if (review) {
    const { measureCascade } = await import("./review.mjs");
    await measureCascade(admin, bootstrap(4));
  } else await admin.query(bootstrap(4));
  await admin.query(bootstrap(5));
  const migration = bootstrap(6);
  if (test) {
    const { verifyUpgrade } = await import("./upgrade-check.mjs");
    await verifyUpgrade(admin, migration, bootstrap(7), nonce);
  } else {
    await admin.query(migration);
    await admin.query(bootstrap(7));
  }
  await admin.query(bootstrap(8));
  const upgrade = bootstrap(9);
  if (test) {
    const { verifyScopeUpgrade } = await import("./upgrade-check.mjs");
    await verifyScopeUpgrade(admin, upgrade);
  } else await admin.query(upgrade);
  if (test) {
    const result = await admin.query(
      "insert into hm_evidence(scope,route,event_key,message_id,kind) select scope,'old','old',id,'accepted' from hm_message where scope='legacy'",
    );
    assert.equal(result.rowCount, 1);
  }
  await admin.query(
    "set role hm_migrator;" +
      readFileSync("db/010.sql", "utf8") +
      readFileSync("db/011.sql", "utf8") +
      "\nreset role;",
  );
  for (const [file, relation] of [
    ["012", "public.hm_submission"],
    ["013", "public.hm_delivery"],
    ["014", "public.hm_route"],
    ["015", "hm_private.provider_tls"],
  ]) {
    const sql = readFileSync("db/" + file + ".sql", "utf8");
    if (test && file !== "013") {
      await assert.rejects(
        admin.query(
          "set role hm_migrator;" + sql.replace(/commit;\s*$/, "select 1/0;"),
        ),
        { code: "22012" },
      );
      await admin.query("rollback; reset role;");
      assert.equal(
        (await admin.query("select to_regclass($1) as relation", [relation]))
          .rows[0].relation,
        null,
      );
    }
    await admin.query("set role hm_migrator;" + sql + "\nreset role;");
  }
  if (test) {
    const legacy = await admin.query(
      "select initial_due,acknowledged_at,occurred_at,received_at from hm_message join hm_evidence using(scope) where scope='legacy'",
    );
    assert.deepEqual(legacy.rows, [
      {
        initial_due: null,
        acknowledged_at: null,
        occurred_at: null,
        received_at: null,
      },
    ]);
  }
}
async function prepare(port) {
  const admin = new Pool({
    connectionString: `postgres://postgres:${adminPassword}@127.0.0.1:${port}/postgres`,
    connectionTimeoutMillis: 1000,
  });
  try {
    if (!(await waitForDatabase(admin))) return;
    await verifyLab(admin, nonce, "postgres");
    await migrate(admin);
    await createRoles(admin);
    if (process.argv[2] === "test") {
      await admin.query("create database lease_lab template postgres");
      await admin.query("create database commercial_lab template postgres");
    }
  } finally {
    await admin.end();
  }
}
async function waitForDatabase(admin) {
  // Allow a cold Docker VM to finish initdb before the test deadlines start.
  const deadline = Date.now() + 60000;
  while (true) {
    if (stopping) return false;
    try {
      await admin.query("select 1");
      break;
    } catch {
      if (Date.now() >= deadline) throw new Error("PostgreSQL failed to start");
      await pause(250);
    }
  }
  return true;
}
async function createRoles(admin) {
  await admin.query(`create role hodeconnect login password '${rolePassword}' nosuperuser nobypassrls noinherit;
  grant select,insert,update(sequence,floor,catalog_generation,catalog_digest,payload_version,messaging_revision,messaging_pin,last_api_at,last_feed_at) on hm_stream to hodeconnect;
  grant select,insert,update,delete on hm_message to hodeconnect;
 grant select on hm_delivery to hodeconnect;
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
 grant execute on function hm_safety,hm_lock_limits,hm_reserve,hm_resolve to hodeconnect;
  create role hm_operator login password '${operatorPassword}' nosuperuser nobypassrls noinherit;
  ${readFileSync("db/operator.sql", "utf8")}`);
  if (staff || test || messaging || restore) {
    await admin.query(
      `create role hm_reports login password '${readerPassword}' nosuperuser nobypassrls noinherit;
` + readFileSync("db/reports.sql", "utf8"),
    );
  }
  if (test || restore) {
    for (const { name, password } of serviceRoles)
      await admin.query(
        `create role ${name} login password '${password}' nosuperuser nobypassrls noinherit`,
      );
    await admin.query(readFileSync("db/roles.sql", "utf8"));
  }
  if (test) {
    for (const { name, password } of staffRoles)
      await admin.query(
        `create role ${name} login password '${password}' nosuperuser nobypassrls noinherit`,
      );
    await admin.query(
      "set role hm_migrator;" +
        readFileSync("db/staff/001.sql", "utf8") +
        readFileSync("db/staff/002.sql", "utf8") +
        readFileSync("db/staff/003.sql", "utf8") +
        readFileSync("db/staff/004.sql", "utf8") +
        readFileSync("db/staff/roles.sql", "utf8") +
        "grant usage on schema staff to hodeconnect;grant select(readonly),update(readonly) on staff.install to hodeconnect;" +
        "reset role;",
    );
    const { verifyGrants } = await import("./upgrade-check.mjs");
    await verifyGrants(admin);
  }
  if (messaging) {
    const { seed } = await import("./messaging-data.mjs");
    await seed(admin, nonce);
  } else if (bench && !fleet)
    await admin.query(`
     insert into hm_stream(scope,key_check) values ('sample/bench/api/development','fixture');
     insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
     select 'sample/bench/api/development','m'||n,'i'||n,'f','r'||(n%1000),'route','alerts',2,'delivered',4,
       '2027-02-01 10:00:00+00'::timestamptz-interval '60 milliseconds'*n,now(),now(),now()
       from generate_series(0,59999) n;
     analyze hm_message;`);
}
try {
  container = execFileSync(
    dockerBinary,
    [
      "run",
      "--rm",
      "-d",
      "-p",
      "127.0.0.1::5432",
      "-e",
      "POSTGRES_PASSWORD",
      "postgres@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685",
      "-c",
      "hodeconnect.lab_nonce=" + nonce,
    ],
    {
      encoding: "utf8",
      env: { ...dockerEnv, POSTGRES_PASSWORD: adminPassword },
    },
  ).trim();
  const port = Number(docker("port", container, "5432/tcp").split(":").at(-1));
  await prepare(port);
  if (!stopping) {
    const registry = join(dir, "registry.json");
    const env = {
      ...(messaging &&
        process.env.HC_BENCH_ENFORCE === "1" && { HC_BENCH_ENFORCE: "1" }),
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      HC_DB: `postgres://hodeconnect:${rolePassword}@127.0.0.1:${port}/postgres`,
      HC_MASTER: randomToken(),
      HC_REGISTRY: registry,
    };
    if (!demo && !bench && !review)
      env.HC_CONTROL_DB = `postgres://hm_operator:${operatorPassword}@127.0.0.1:${port}/postgres`;
    if (web) env.TMPDIR = tmpdir();
    if (load || restore || review || bench || web || keycloak)
      env.HC_LAB_NONCE = nonce;
    if (test || messaging)
      env.HC_REPORTS_DB = `postgres://hm_reports:${readerPassword}@127.0.0.1:${port}/postgres`;
    if (test)
      for (const { name, password } of serviceRoles)
        env["HC_" + name.slice(3).toUpperCase() + "_DB"] =
          `postgres://${name}:${password}@127.0.0.1:${port}/postgres`;
    if (test)
      for (const { name, password } of staffRoles)
        env[name.toUpperCase() + "_DB"] =
          `postgres://${name}:${password}@127.0.0.1:${port}/postgres`;
    if (process.argv[2] === "test" || process.argv[2] === "platform") {
      const admin = new Pool({
        connectionString: `postgres://postgres:${adminPassword}@127.0.0.1:${port}/postgres`,
      });
      try {
        await (
          await import("./platform/journal-check.mjs")
        ).checkJournal(admin);
      } finally {
        await admin.end();
      }
    }
    if (restore) {
      const { restoreDrill } = await import("./restore.mjs");
      const admin = new Pool({
        connectionString: `postgres://postgres:${adminPassword}@127.0.0.1:${port}/postgres`,
      });
      try {
        await restoreDrill({ container, admin, env, signal: abort.signal });
      } finally {
        await admin.end();
      }
    } else {
      if (demo) {
        const token = randomToken();
        const sample = JSON.parse(
          readFileSync("contracts/catalog/console.json", "utf8"),
        );
        if (
          sample.route.type !== "sink" ||
          sample.environment !== "development"
        )
          throw new Error("Expected local sample");
        if (!consoleDemo) delete sample.catalog;
        const entry = {
          ...sample,
          credentials: [
            {
              sha256: digest(token),
              scopes: [
                "messages.write",
                "messages.read",
                "messages.cancel",
                "events.read",
              ],
              expiresAt: new Date(Date.now() + 3600000).toISOString(),
            },
          ],
        };
        const selected = preview
          ? { ...preview, credentials: entry.credentials }
          : entry;
        if (!staff) {
          const classes = {
            alerts: "notification",
            accounts: "identity",
            billing: "transactional",
          };
          const transport = Object.keys(classes).find(
            (name) => selected.from[name],
          );
          if (!transport) throw new Error("Synthetic sender missing");
          selected.messaging = {
            revision: 1,
            managed: true,
            copies: true,
            schedule: true,
            validitySeconds: 3600,
            defaultProfile: "service",
            senders: [
              {
                profile: "service",
                address: selected.from[transport],
                transport,
                class: classes[transport],
              },
            ],
          };
          selected.credentials[0].apiVersion = 2;
          selected.credentials[0].batch = true;
          delete selected.catalog;
          delete selected.limitPerMinute;
          delete selected.recipientLimitPerHour;
        }
        const credentials = [...selected.credentials];
        let editor;
        if (selected.catalog || selected.messaging) {
          editor = randomToken();
          const file = join(dir, "template-token");
          writeFileSync(file, editor, { mode: 0o600 });
          credentials.push({
            ...(!staff && { apiVersion: 2 }),
            sha256: digest(editor),
            scopes: ["templates.manage"],
            expiresAt: entry.credentials[0].expiresAt,
          });
          console.log(
            "For template management only",
            `export HC_TEMPLATE_TOKEN_FILE='${file}'`,
          );
        }
        writeFileSync(
          registry,
          JSON.stringify([{ ...selected, credentials }]),
          { mode: 0o600 },
        );
        writeFileSync(join(dir, "token"), token, { mode: 0o600 });
        if (consoleDemo) {
          const { createExplorer } =
            await import("../dist/scripts/explorer/server.js");
          if (!staff)
            explorer = createExplorer(
              { ...selected, credentials },
              token,
              3100,
              editor,
            );
          expiry = setTimeout(() => stop("SIGTERM"), 3600000);
        }
        console.log(
          "Local sink only. In another terminal run",
          `export HC_MAIL_ORIGIN='http://127.0.0.1:3100' HC_EXPECTED_SCOPE='${[selected.organization, selected.project, selected.app, selected.environment].join("/")}' HC_TOKEN_FILE='${join(dir, "token")}'`,
        );
      }
      if (stopping) throw new Error("Startup cancelled");
      if (keycloak) {
        identity = startKeycloak(docker, dir);
        const endpoint = docker("port", identity, "8443/tcp");
        assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
        env.HC_KEYCLOAK_PORT = endpoint.split(":")[1];
        env.NODE_EXTRA_CA_CERTS = join(dir, "keycloak", "tls.pem");
      }
      child = spawn(process.execPath, childArguments(), {
        env,
        stdio: consoleDemo
          ? ["ignore", "inherit", "inherit", "ipc"]
          : "inherit",
      });
      // events.once rejects on a spawn error, before any exit event.
      const exited = once(child, "exit");
      if (explorer || staff) {
        // Publish the console only once this child owns the API port.
        try {
          const [ready] = await Promise.race([
            once(child, "message", { signal: AbortSignal.timeout(30000) }),
            exited,
          ]);
          if (
            !stopping &&
            ready?.event === "listening" &&
            ready.port === 3100
          ) {
            if (explorer) {
              explorer.listen(3101, "127.0.0.1");
              await once(explorer, "listening");
              console.log("HodeConnect API console · http://127.0.0.1:3101");
            }
            if (staff) {
              panel = spawn(process.execPath, ["dist/scripts/staff/main.js"], {
                env: { PATH: process.env.PATH },
                stdio: ["ignore", "inherit", "inherit", "ipc"],
              });
              panel.on("error", () => console.error("Staff panel unavailable"));
              panel.send({
                file: registry,
                dir,
                reader: `postgres://hm_reports:${readerPassword}@127.0.0.1:${port}/postgres`,
                operator: `postgres://hm_operator:${operatorPassword}@127.0.0.1:${port}/postgres`,
              });
            }
          } else if (!stopping)
            throw new Error("Local demo API failed to start");
        } catch (error) {
          stop("SIGTERM");
          await exited;
          throw error;
        }
      }
      const [code] = await exited;
      if (
        !stopping &&
        !code &&
        ((platform && !web) || process.argv[2] === "test")
      ) {
        const generation = crypto.randomUUID();
        const admin = new Pool({
          connectionString: `postgres://postgres:${adminPassword}@127.0.0.1:${port}/postgres`,
        });
        const { deployCheck } = await import("./deploy-check.mjs");
        const restored = new Pool({
          connectionString: admin.options.connectionString.replace(
            /\/postgres$/,
            "/recovered",
          ),
        });
        const sync = new Pool({
          connectionString: env.HC_SYNC_DB.replace(/\/postgres$/, "/recovered"),
        });
        try {
          const { synchronize } = await import("../dist/src/staff/sync.js");
          const issuer = "https://login.test.example.org/realms/test";
          const scope = "hodetech/sample/backend/development";
          const boundary = { issuer, generation, scopes: [scope] };
          await deployCheck(admin, env.HC_SYNC_DB, env.HC_ARCHIVE_DB);
          // Include a live session and a pending decision regardless of test order.
          await admin.query(`insert into staff.person(issuer,subject,label,factor) values ('lab','recover1','Lab',1),('lab','recover2','Lab',1);
          insert into staff.member(scope,person,role,status) select 'lab/test/api/staging',id,'admin','active' from staff.person where issuer='lab';
          insert into staff.sessions(token,person,generation,authenticated,ends) select 'lab',id,generation,now(),now()+interval '1 min' from staff.person,staff.install where subject='recover1' and person.issuer='lab';
          insert into staff.invitation(id,scope,target,requester,role,reason,expected,status) select gen_random_uuid(),'lab/test/api/staging',p.id,q.id,'support','LAB-105',1,'requested' from staff.person p,staff.person q where p.subject='recover1' and q.subject='recover2'`);
          const backup = execFileSync(
            dockerBinary,
            [
              "exec",
              container,
              "pg_dump",
              "-U",
              "postgres",
              "-Fc",
              "-n",
              "staff",
              "postgres",
            ],
            { env: dockerEnv, maxBuffer: 16777216 },
          );
          const start = performance.now();
          await admin.query("create database recovered");
          await admin.query("revoke connect on database recovered from public");
          execFileSync(
            dockerBinary,
            [
              "exec",
              "-i",
              container,
              "pg_restore",
              "-U",
              "postgres",
              "--exit-on-error",
              "-d",
              "recovered",
            ],
            { env: dockerEnv, input: backup },
          );
          assert.equal(
            (
              await restored.query(
                `select not has_database_privilege('hc_panel','recovered','CONNECT') and exists(select from staff.sessions) and exists(select from staff.member where status='active') and exists(select from staff.invitation where status='requested') as isolated`,
              )
            ).rows[0].isolated,
            true,
          );
          await restored.query(
            readFileSync("db/staff/recover.sql", "utf8")
              .replaceAll(":'sequence_floor'", "9999")
              .replaceAll(":'new_generation'", "'" + generation + "'")
              .replaceAll(":'ticket'", "'LAB-102'"),
          );
          const assertLocked = async () => {
            const result = await restored.query(
              `select locked and readonly and sequence>=9999 and not exists(select from staff.challenge) and not exists(select from staff.sessions) and not exists(select from staff.member where status='active') and not exists(select from staff.invitation where status in ('requested','approved')) as safe from staff.install`,
            );
            assert.equal(result.rows[0].safe, true);
          };
          await assertLocked();
          await admin.query("grant connect on database recovered to hc_sync");
          await synchronize(sync, boundary, {
            generation,
            issuer,
            sequence: 10000,
            at: new Date(Date.now() - 1000).toISOString(),
            reason: "LAB-103",
            people: [
              { sub: "admin", label: "Test", factor: 1, scopes: [scope] },
            ],
          });
          await assertLocked();
          console.log(
            "Staff restore to isolated database remains locked after directory refresh",
            Math.ceil(performance.now() - start),
            "ms",
          );
        } finally {
          await Promise.all([sync.end(), admin.end(), restored.end()]);
        }
      }
      if (!stopping) process.exitCode = code ?? 1;
    }
  }
} finally {
  try {
    clearTimeout(expiry);
    clearTimeout(forceExit);
    closeExplorer();
    try {
      if (identity) docker("stop", "--time", "2", identity);
    } finally {
      if (container) docker("stop", "--time", "2", container);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
