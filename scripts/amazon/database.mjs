import { files } from "../migrations.mjs";
import { execFileSync } from "node:child_process";
import { join, sep } from "node:path";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  linkSync,
  rmSync,
} from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { Client } from "pg";
import { protectedFile } from "../../dist/src/access/tls.js";
import { randomToken, scope } from "../../dist/src/access/registry.js";
import {
  verifyPrivileges,
  verifyRuntime,
} from "../../dist/src/access/database.js";
import { leaseRoute } from "../../dist/src/messages/render.js";

const dockerBinary = [
  "/usr/bin/docker",
  "/usr/local/bin/docker",
  "/opt/homebrew/bin/docker",
].find(existsSync);
export const docker = (args, env = {}) => {
  if (!dockerBinary) throw new Error("Docker required");
  return execFileSync(dockerBinary, args, {
    env: {
      HOME: process.env.HOME,
      PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
      ...env,
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000,
  }).trim();
};
const roles = [
  "hm_api",
  "hm_worker",
  "hm_inbox",
  "hm_operator",
  "hm_platform",
  "hm_reports",
];
const image =
  "postgres@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685";
export const storeFile = (file, data) =>
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data), {
    mode: 0o600,
    flag: "wx",
  });
function client(url) {
  const c = new Client({
    connectionString: url,
    connectionTimeoutMillis: 2000,
    statement_timeout: 10000,
  });
  c.on("error", () => console.error("PostgreSQL bağlantısı kesildi."));
  return c;
}
// A missing or changed installation is never silently replaced on restart.
export async function database(
  root,
  profilePin,
  name = "hc-amazon-staging",
  manage = docker,
) {
  const checkout = realpathSync(new URL("../../", import.meta.url));
  root = realpathSync(root);
  if (root === checkout || root.startsWith(checkout + sep))
    throw new Error("Database state must be outside the checkout");
  const path = join(root, "database.json");
  const endpoint = docker([
    "context",
    "inspect",
    "--format",
    "{{.Endpoints.docker.Host}}",
  ]);
  if (!endpoint.startsWith("unix://")) throw new Error("Local Docker required");
  if (!existsSync(path)) await install(root, path, profilePin, name, manage);
  return reopen(path, profilePin, name);
}
const setupLabel = "com.hodeconnect.install";
function abandoned(marker, name, path, manage) {
  if (!existsSync(marker)) return;
  const { pid, token } = JSON.parse(protectedFile(marker));
  if (!Number.isSafeInteger(pid) || pid < 1 || !/^[a-f0-9]{32}$/.test(token))
    throw new Error("Review interrupted setup");
  try {
    process.kill(pid, 0);
    throw new Error("Database setup in progress");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
  discardInstall({ marker, name, path, token }, manage);
}
function clearMarker(marker) {
  rmSync(marker + ".ready", { force: true });
  rmSync(marker);
}
function discardInstall({ marker, name, path, token }, manage, container) {
  // Docker can create a container and then fail before returning its ID.
  const id =
    container ||
    manage([
      "ps",
      "-aq",
      "--no-trunc",
      "--filter",
      "name=^/" + name + "$",
      "--filter",
      "label=" + setupLabel + "=" + token,
    ]);
  if (existsSync(path)) {
    // Only remove an independently identified losing container. An unreadable
    // winner or the published container must survive a cleanup attempt.
    const winner = JSON.parse(protectedFile(path));
    if (
      !/^[a-f0-9]{64}$/.test(winner.container) ||
      !id ||
      winner.container === id
    )
      throw new Error("Existing installation");
  }
  if (id) {
    if (!/^[a-f0-9]{64}$/.test(id))
      throw new Error("Unexpected installation container");
    manage(["rm", "-fv", id]);
  }
  clearMarker(marker);
}
async function install(root, path, profilePin, name, manage) {
  const marker = join(root, "database.pending");
  abandoned(marker, name, path, manage);
  const token = randomBytes(16).toString("hex");
  storeFile(marker, { token, pid: process.pid });
  let container;
  try {
    if (existsSync(path)) throw new Error("Existing installation");
    // Only the first start needs a bootstrap secret. Keep it inside the
    // container's tmpfs until the new database accepts connections.

    container = manage([
      "run",
      "-d",
      "--label",
      setupLabel + "=" + token,
      "--name",
      name,
      "-p",
      "127.0.0.1::5432",
      "--tmpfs",
      "/run/hc-init:rw,noexec,nosuid,nodev,size=64k,mode=0700",
      "--entrypoint",
      "/bin/sh",
      image,
      "-ec",
      'if [ ! -s "$PGDATA/PG_VERSION" ]; then umask 077; head -c 36 /dev/urandom | base64 > /run/hc-init/bootstrap; export POSTGRES_PASSWORD_FILE=/run/hc-init/bootstrap; fi; exec docker-entrypoint.sh postgres',
    ]);
    const password = manage([
      "exec",
      container,
      "sh",
      "-ec",
      "until test -s /run/hc-init/bootstrap; do sleep 0.1; done; cat /run/hc-init/bootstrap",
    ]);
    const passwords = Object.fromEntries(
      roles.map((role) => [role, randomBytes(32).toString("hex")]),
    );
    const data = {
      container,
      profilePin,
      passwords,
      lookup: randomToken(),
      payload: randomToken(),
    };
    const port = localPort(container);
    let admin;
    try {
      for (let i = 0; i < 60; i++) {
        admin = client(url("postgres", password, port));
        try {
          await admin.connect();
          await admin.query("select 1");
          break;
        } catch {
          await admin.end();
          if (i === 59) throw new Error("Database startup");
          await pause(250);
        }
      }
      manage(["exec", container, "rm", "/run/hc-init/bootstrap"]);
      await admin.query("alter role postgres password null");
      await admin.query(
        "create role hm_migrator nosuperuser nobypassrls noinherit;grant create on database postgres to hm_migrator;grant create on schema public to hm_migrator;set role hm_migrator",
      );
      for (const path of files.filter((name) => /^db\/\d{3}\.sql$/.test(name)))
        await admin.query(readFileSync(path, "utf8"));
      await admin.query("reset role");
      for (const role of roles)
        await admin.query(
          "create role " +
            role +
            " login password '" +
            passwords[role] +
            "' nosuperuser nobypassrls noinherit",
        );
      await admin.query(readFileSync("db/roles.sql", "utf8"));
      await admin.query(
        readFileSync("db/operator.sql", "utf8") +
          readFileSync("db/reports.sql", "utf8"),
      );
    } finally {
      await admin?.end();
    }
    // Publish only after a successful migration, grant setup and disconnect.
    storeFile(marker + ".ready", data);
    linkSync(marker + ".ready", path);
  } catch (error) {
    discardInstall({ marker, name, path, token }, manage, container);
    throw error;
  }
  clearMarker(marker);
}
async function reopen(path, profilePin, name) {
  const saved = JSON.parse(protectedFile(path));
  if (
    saved?.profilePin !== profilePin ||
    !roles.every(
      (role) =>
        typeof saved.passwords?.[role] === "string" &&
        /^[a-f0-9]{64}$/.test(saved.passwords[role]),
    ) ||
    ![saved.lookup, saved.payload].every(
      (key) => typeof key === "string" && /^[a-zA-Z0-9_-]{43}$/.test(key),
    ) ||
    !/^[a-f0-9]{64}$/.test(saved.container)
  )
    throw new Error("Database binding mismatch");
  const [id, running] = docker([
    "inspect",
    "--format",
    "{{.Id}} {{.State.Running}}",
    name,
  ]).split(" ");
  if (saved.container !== id) throw new Error("Database identity mismatch");
  if (running !== "true") await restart(id);
  const port = localPort(id);
  for (const [role, login] of [
    ["platform", "hm_platform"],
    ["reports", "hm_reports"],
    ["intake", "hm_inbox"],
    ["worker", "hm_worker"],
    ["api", "hm_api"],
  ]) {
    const check = client(url(login, saved.passwords[login], port));
    try {
      await check.connect();
      if (role === "platform") {
        if (!(await verifyPrivileges(check, role)))
          throw new Error("Invalid platform grants");
      } else await verifyRuntime(check, role);
    } finally {
      await check.end();
    }
  }
  return {
    id,
    lookup: saved.lookup,
    payload: saved.payload,
    connection: (role) => url(role, saved.passwords[role], port),
  };
}
function localPort(id) {
  const binding = docker(["port", id, "5432/tcp"]);
  if (!/^127\.0\.0\.1:\d+$/.test(binding))
    throw new Error("Unexpected database listener");
  return Number(binding.split(":")[1]);
}
function url(role, password, port) {
  return (
    "postgres://" +
    role +
    ":" +
    encodeURIComponent(password) +
    "@127.0.0.1:" +
    port +
    "/postgres"
  );
}
export async function controller(db, app, until) {
  const s = scope(app),
    route = leaseRoute(app);
  const gate = client(db.connection("hm_platform")),
    read = client(db.connection("hm_reports"));
  let closing = false;
  let enabled = false,
    epoch;
  async function lease(value) {
    if (value) enabled = true;
    await gate.query(
      "select * from hm_lease($1,$2,least(clock_timestamp()+interval '150 seconds',$3::timestamptz),$4)",
      [epoch, route, new Date(until), value],
    );
    enabled = value;
  }
  async function close() {
    closing = true;
    try {
      if (enabled) await lease(false);
    } finally {
      await Promise.allSettled([gate.end(), read.end()]);
    }
  }
  try {
    await Promise.all([gate.connect(), read.connect()]);
    for (const c of [gate, read])
      await c.query("select set_config('hodeconnect.scope',$1,false)", [s]);
    if (
      !(
        await gate.query(
          "select pg_try_advisory_lock(hashtextextended($1,10)) ok",
          [s],
        )
      ).rows[0].ok
    )
      throw new Error("Console already running");
    const prior = (
      await gate.query(
        "select epoch,enabled and valid_until>clock_timestamp() as enabled from hm_gate where scope=$1",
        [s],
      )
    ).rows[0];
    const intake = (
      await read.query(
        "select max(epoch) epoch from hm_intake where scope=$1",
        [s],
      )
    ).rows[0];
    if (prior?.enabled)
      throw new Error("Previous lease not closed. Review required");
    epoch = Math.max(prior?.epoch ?? 0, intake.epoch ?? 0) + 1;
    async function healthy() {
      const state = await read.query(
        `select healthy and checked between clock_timestamp()-interval '30 seconds' and clock_timestamp() as ok
        from hm_intake where scope=$1 and route=$2 and epoch=$3`,
        [s, route, epoch],
      );
      return state.rows[0]?.ok === true && Date.now() < until;
    }
    async function ready() {
      if (!enabled || !(await healthy())) return false;
      const active = await gate.query(
        "select 1 from hm_gate where scope=$1 and route=$2 and epoch=$3 and enabled and valid_until>clock_timestamp()+interval '15 seconds'",
        [s, route, epoch],
      );
      if (!active.rowCount) return false;
      const pending = await read.query(
        `select exists(select 1 from hm_review where scope=$1)
        or exists(select 1 from hm_message where scope=$1 and state in ('unknown','dispatching','delayed','submitted','complained','bounced','suppressed'))
        or exists(select 1 from hm_ledger where scope=$1 and outcome is null)
        or (select count(*) from hm_ledger where scope=$1 and created>clock_timestamp()-interval '24 hours') >= $2 as blocked`,
        [s, app.capacity.application.day],
      );
      return !pending.rows[0].blocked;
    }
    return {
      epoch,
      healthy,
      ready,
      close,
      async renew() {
        if (!(await healthy())) throw new Error("SQS heartbeat missing");
        if (closing) return;
        await lease(true);
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}

async function restart(id) {
  docker(["start", id]);
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      docker(["exec", id, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
      break;
    } catch {
      if (attempt === 59) throw new Error("Database unavailable");
      await pause(250);
    }
  }
}
