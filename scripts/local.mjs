import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { digest, randomToken } from "../dist/src/access/registry.js";
import { v1Namespace } from "../dist/src/shared/protocol.js";
import { verifyLab } from "./upgrade-check.mjs";

const ses = process.argv[2] === "ses";
const test = process.argv[2] === "test" || ses;
const load = process.argv[2] === "load";
const restore = process.argv[2] === "restore";
const review = process.argv[2] === "review";
const bench = process.argv[2] === "quota";
const consoleDemo = process.argv[2] === "demo-ui";
const demo = consoleDemo || process.argv[2] === "demo";
if (consoleDemo && process.argv.length !== 3) throw Error("Use pnpm demo:ui");
if (!(test || load || restore || review || bench || demo))
  throw Error("Expected test, ses, load, restore, review, quota or demo");
const project = demo ? process.argv[3] : undefined;
const preview = project
  ? JSON.parse(readFileSync("contracts/catalog/examples.json", "utf8")).find(
      (p) => p.project === project,
    )
  : undefined;
if (
  project &&
  (!preview ||
    preview.route.type !== "sink" ||
    preview.environment !== "development" ||
    !preview.catalog)
)
  throw Error("Expected a synthetic catalog product");
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const dir = mkdtempSync(join(tmpdir(), "hodeconnect-pilot-"));
const nonce = randomBytes(32).toString("hex");
const abort = new AbortController();
const rolePassword = randomBytes(32).toString("hex");
const serviceRoles = ["hm_api", "hm_worker", "hm_inbox", "hm_platform"].map(
  (name) => ({ name, password: randomBytes(32).toString("hex") }),
);
const operatorPassword = randomBytes(32).toString("hex");
const adminPassword = randomBytes(32).toString("hex");
let container;
let child;
let explorer;
let expiry;
let forceExit;
function closeExplorer() {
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
  if (
    child &&
    child.exitCode === null &&
    child.signalCode === null &&
    !child.killed
  ) {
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
  return test
    ? sql.replaceAll("hodeconnect.scope", v1Namespace + ".scope")
    : sql;
}
async function prepare(port) {
  const admin = new Pool({
    connectionString: `postgres://postgres:${adminPassword}@127.0.0.1:${port}/postgres`,
    connectionTimeoutMillis: 1000,
  });
  try {
    for (let i = 0; i < 60; i++) {
      if (stopping) return;
      try {
        await admin.query("select 1");
        break;
      } catch {
        if (i === 59) throw Error("PostgreSQL failed to start");
        await pause(250);
      }
    }
    await verifyLab(admin, nonce, "postgres");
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
    await admin.query(readFileSync("db/009.sql", "utf8"));
    if (test) {
      const { verifyScopeUpgrade } = await import("./upgrade-check.mjs");
      await verifyScopeUpgrade(admin);
    }
    await admin.query(`create role hodeconnect login password '${rolePassword}' nosuperuser nobypassrls noinherit;
  grant select,insert,update on hm_stream to hodeconnect;
  grant select,insert,update,delete on hm_message to hodeconnect;
  grant select,insert,delete on hm_event to hodeconnect;
  grant select,insert on hm_evidence,hm_suppression,hm_catalog_revision,hm_template_version,hm_template_change to hodeconnect;
  grant select on hm_control,hm_ledger,hm_gate,hm_intake to hodeconnect;
 grant select,insert on hm_key to hodeconnect;
 grant execute on function hm_check,hm_trust,hm_publish,hm_policies,hm_window,hm_prune_usage to hodeconnect;
 grant select,insert on hm_review,hm_attempt_receipt to hodeconnect;
 grant execute on function hm_safety,hm_lock_limits,hm_reserve,hm_resolve to hodeconnect;
  create role hm_operator login password '${operatorPassword}' nosuperuser nobypassrls noinherit;
  grant select(scope) on hm_stream to hm_operator;
  grant select,insert(scope,revision,action,ticket,credential_id) on hm_control to hm_operator;`);
    if (test || restore) {
      for (const { name, password } of serviceRoles)
        await admin.query(
          `create role ${name} login password '${password}' nosuperuser nobypassrls noinherit`,
        );
      await admin.query(readFileSync("db/roles.sql", "utf8"));
    }
    if (test) {
      const { verifyGrants } = await import("./upgrade-check.mjs");
      await verifyGrants(admin);
    }
    if (bench)
      await admin.query(`
     insert into hm_stream(scope,key_check) values ('sample/bench/api/development','fixture');
     insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
     select 'sample/bench/api/development','m'||n,'i'||n,'f','r'||(n%1000),'route','alerts',2,'delivered',4,
       '2027-02-01 10:00:00+00'::timestamptz-interval '60 milliseconds'*n,now(),now(),now()
       from generate_series(0,59999) n;
     analyze hm_message;`);
  } finally {
    await admin.end();
  }
}
try {
  container = execFileSync(
    "docker",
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
      env: { ...process.env, POSTGRES_PASSWORD: adminPassword },
    },
  ).trim();
  const port = Number(docker("port", container, "5432/tcp").split(":").at(-1));
  await prepare(port);
  if (!stopping) {
    const registry = join(dir, "registry.json");
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      HC_DB: `postgres://hodeconnect:${rolePassword}@127.0.0.1:${port}/postgres`,
      HC_MASTER: randomToken(),
      HC_REGISTRY: registry,
    };
    if (!demo && !bench && !review)
      env.HC_CONTROL_DB = `postgres://hm_operator:${operatorPassword}@127.0.0.1:${port}/postgres`;
    if (load || restore || review) env.HC_LAB_NONCE = nonce;
    if (test)
      for (const { name, password } of serviceRoles)
        env["HC_" + name.slice(3).toUpperCase() + "_DB"] =
          `postgres://${name}:${password}@127.0.0.1:${port}/postgres`;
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
          throw Error("Expected local sample");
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
        const credentials = [...selected.credentials];
        if (selected.catalog) {
          const editor = randomToken();
          const file = join(dir, "template-token");
          writeFileSync(file, editor, { mode: 0o600 });
          credentials.push({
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
          explorer = createExplorer(selected, token);
          expiry = setTimeout(() => stop("SIGTERM"), 3600000);
        }
        console.log(
          "Local sink only. In another terminal run",
          `export HC_EXPECTED_SCOPE='${[selected.organization, selected.project, selected.app, selected.environment].join("/")}' HC_TOKEN_FILE='${join(dir, "token")}'`,
        );
      }
      if (stopping) throw Error("Startup cancelled");
      child = spawn(
        process.execPath,
        load
          ? ["scripts/load.mjs", ...process.argv.slice(3)]
          : demo
            ? ["dist/src/main.js"]
            : review
              ? ["scripts/review.mjs"]
              : bench
                ? ["scripts/quota.mjs"]
                : [
                    "--test",
                    ses ? "dist/test/ses-*.test.js" : "dist/test/*.test.js",
                  ],
        { env, stdio: consoleDemo ? ["ignore", "pipe", "inherit"] : "inherit" },
      );
      // events.once rejects on a spawn error, before any exit event.
      const exited = once(child, "exit");
      if (explorer) {
        // Publish the console only once this child owns the API port.
        const lines = createInterface({ input: child.stdout });
        try {
          const [line] = await Promise.race([once(lines, "line"), exited]);
          if (
            !stopping &&
            line === "HodeConnect listening on http://127.0.0.1:3100"
          ) {
            console.log(line);
            explorer.listen(3101, "127.0.0.1");
            await once(explorer, "listening");
            console.log("HodeConnect API console · http://127.0.0.1:3101");
          } else if (!stopping) throw Error("Local demo API failed to start");
        } catch (error) {
          stop("SIGTERM");
          await exited;
          throw error;
        } finally {
          lines.close();
          child.stdout.pipe(process.stdout);
        }
      }
      const [code] = await exited;
      if (!stopping) process.exitCode = code ?? 1;
    }
  }
} finally {
  try {
    clearTimeout(expiry);
    clearTimeout(forceExit);
    closeExplorer();
    if (container) docker("stop", "--time", "2", container);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
