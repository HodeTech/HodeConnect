import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { Client } from "pg";
import { protectedFile } from "../../dist/src/access/tls.js";
import { randomToken, scope } from "../../dist/src/access/registry.js";
import { leaseRoute } from "../../dist/src/messages/render.js";

const docker = (args, env = {}) =>
  execFileSync("docker", args, {
    env: { ...process.env, ...env },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000,
  }).trim();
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
export async function database(root, profilePin, name = "hc-amazon-staging") {
  const path = join(root, "database.json");
  const fresh = !existsSync(path);
  if (fresh) {
    const password = randomToken();
    const container = docker(
      [
        "run",
        "-d",
        "--name",
        name,
        "-p",
        "127.0.0.1::5432",
        "-e",
        "POSTGRES_PASSWORD",
        image,
      ],
      { POSTGRES_PASSWORD: password },
    );
    const passwords = Object.fromEntries(
      roles.map((role) => [role, randomBytes(32).toString("hex")]),
    );
    storeFile(path, {
      container,
      profilePin,
      passwords,
      lookup: randomToken(),
      payload: randomToken(),
    });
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
          if (i === 59) throw Error("Database startup");
          await pause(250);
        }
      }
      await admin.query(
        "create role hm_migrator nosuperuser nobypassrls noinherit;grant create on database postgres to hm_migrator;grant create on schema public to hm_migrator;set role hm_migrator",
      );
      for (let i = 1; i <= 10; i++)
        await admin.query(
          readFileSync("db/" + String(i).padStart(3, "0") + ".sql", "utf8"),
        );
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
      await admin.query(`grant select(scope) on hm_stream to hm_operator;
        grant select,insert(scope,revision,action,ticket,credential_id) on hm_control to hm_operator;
        grant select(scope,id,state,profile,revision,admitted,changed,due,attempt,initial_due,acknowledged_at,deadline) on hm_message to hm_reports;
        grant select(scope,message_id,kind,occurred_at,received_at) on hm_evidence to hm_reports;
        grant select(scope,attempt) on hm_review to hm_reports;
        grant select(scope,attempt,message_id,created,tariff,micros,outcome) on hm_ledger to hm_reports;
        grant select(scope,route,epoch,checked,healthy) on hm_intake to hm_reports;`);
    } finally {
      await admin?.end();
    }
  }
  const saved = JSON.parse(protectedFile(path));
  if (
    saved.profilePin !== profilePin ||
    !/^[a-f0-9]{64}$/.test(saved.container)
  )
    throw Error("Database binding mismatch");
  const [id, running] = docker([
    "inspect",
    "--format",
    "{{.Id}} {{.State.Running}}",
    name,
  ]).split(" ");
  if (saved.container !== id) throw Error("Database identity mismatch");
  if (running !== "true") {
    docker(["start", id]);
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        docker(["exec", id, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
        break;
      } catch {
        if (attempt === 59) throw Error("Database unavailable");
        await pause(250);
      }
    }
  }
  const port = localPort(id);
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
    throw Error("Unexpected database listener");
  return Number(binding.split(":")[1]);
}
function url(role, password, port) {
  return (
    "postgres://" + role + ":" + password + "@127.0.0.1:" + port + "/postgres"
  );
}
export async function controller(db, app, until) {
  const s = scope(app),
    route = leaseRoute(app);
  const gate = client(db.connection("hm_platform")),
    read = client(db.connection("hm_reports"));
  let enabled = false,
    epoch;
  async function lease(value) {
    await gate.query(
      "select * from hm_lease($1,$2,least(clock_timestamp()+interval '150 seconds',$3::timestamptz),$4)",
      [epoch, route, new Date(until), value],
    );
    enabled = value;
  }
  async function close() {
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
      throw Error("Console already running");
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
      throw Error("Previous lease not closed. Review required");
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
        if (!(await healthy())) throw Error("SQS heartbeat missing");
        await lease(true);
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
