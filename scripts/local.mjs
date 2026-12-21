import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { digest, randomToken } from "../dist/src/settings.js";

const demo = process.argv[2] === "demo";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const dir = mkdtempSync(join(tmpdir(), "hodemail-pilot-"));
const rolePassword = randomBytes(32).toString("hex");
const adminPassword = randomToken();
let container;
let child;
let stopping = false;
function stop() {
  stopping = true;
  if (child && child.exitCode === null) child.kill("SIGTERM");
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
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
    await admin.query(readFileSync("db/001.sql", "utf8"));
    await admin.query(`create role hodemail login password '${rolePassword}' nosuperuser nobypassrls;
  grant select,insert,update on hm_stream to hodemail;
  grant select,insert,update,delete on hm_message to hodemail;
  grant select,insert,delete on hm_event to hodemail;
  grant select,insert on hm_evidence,hm_suppression to hodemail;`);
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
      "postgres:16-alpine",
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
      HM_DB: `postgres://hodemail:${rolePassword}@127.0.0.1:${port}/postgres`,
      HM_MASTER: randomToken(),
      HM_REGISTRY: registry,
    };
    if (demo) {
      const token = randomToken();
      const entry = {
        organization: "hodetech",
        project: "sample",
        app: "backend",
        environment: "development",
        enabled: true,
        limitPerMinute: 30,
        recipientLimitPerHour: 10,
        route: { type: "sink" },
        from: {
          accounts: "accounts@example.org",
          billing: "billing@example.org",
          alerts: "alerts@example.org",
        },
        support: "support@example.org",
        accountOrigin: "https://app.example.org",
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
      writeFileSync(registry, JSON.stringify([entry]), { mode: 0o600 });
      writeFileSync(join(dir, "token"), token, { mode: 0o600 });
      console.log(
        "Local sink only. In another terminal run",
        `export HM_TOKEN_FILE='${join(dir, "token")}'`,
      );
    }
    child = spawn(
      process.execPath,
      demo ? ["dist/src/main.js"] : ["--test", "dist/test/api.test.js"],
      { env, stdio: "inherit" },
    );
    const [code] = await once(child, "exit");
    if (!stopping) process.exitCode = code ?? 1;
  }
} finally {
  if (container) docker("stop", "--time", "2", container);
  rmSync(dir, { recursive: true, force: true });
}
