import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createPublicKey } from "node:crypto";
import { writeFileSync, renameSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import {
  authenticated,
  hash,
  inspect,
  requireState,
  roles,
  serial,
  units,
} from "./inventory.mjs";
const exec = promisify(execFile);
export const witness = z.strictObject({
  type: z.literal("hc.head.1"),
  release: hash,
  generation: serial,
  digest: hash,
  observed: serial,
});
export function match(raw, trust, current, row, now) {
  const head = authenticated(witness, raw, trust.witnessKey, trust.witnessPin);
  requireState(
    trust.owner !== trust.witnessPin &&
      row?.phase === "committed" &&
      head.release === trust.release &&
      head.digest === current.digest &&
      row.digest === head.digest &&
      row.generation === head.generation &&
      head.generation === current.decision.generation &&
      now >= head.observed &&
      now - head.observed < 30000,
  );
}
export async function reconcile(role, entries, active, system) {
  const desired = new Set(units(entries, role));
  const pattern = new RegExp("^hc-" + role + "@hc_[a-f0-9]{20}\\.service$");
  for (const unit of active)
    if (!desired.has(unit)) {
      requireState(pattern.test(unit));
      await system("stop", unit);
    }
  for (const unit of desired)
    if (!active.includes(unit)) await system("start", unit);
}
const system = async (...args) =>
  (await exec("/usr/bin/systemctl", args, { timeout: 15000 })).stdout;
const json = (path) => decode(protectedFile(path, 16 * 1024 * 1024, true), 32);
export async function supervise(role) {
  const index = roles.indexOf(role);
  requireState(index >= 0);
  const dir = "/etc/hc/" + role + "/";
  const trust = {
    ...json(dir + "trust.json"),
    key: createPublicKey(protectedFile(dir + "owner.pub", 65536, true)),
    witnessKey: createPublicKey(
      protectedFile(dir + "observer.pub", 65536, true),
    ),
  };
  const uri = privateDatabase(dir);
  requireState(
    new URL(uri).username === "hc_supervisor" &&
      new URL(uri).pathname === "/" + trust.root.database &&
      new URL(uri).searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString: uri,
    statement_timeout: 3000,
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
  });
  await db.connect();
  requireState(
    (await db.query("select pg_try_advisory_lock(42107,$1) ok", [index + 2]))
      .rows[0].ok,
  );
  let closing = false;
  process.once("SIGTERM", () => {
    closing = true;
  });
  const list = async () =>
    (
      await system(
        "list-units",
        "--type=service",
        "--state=active,activating",
        "--no-legend",
        "--plain",
        "hc-" + role + "@*.service",
      )
    )
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((s) => s.trim().split(/\s+/)[0]);
  let failures = 0;
  try {
    while (!closing) {
      try {
        const current = inspect(json(dir + "inventory.json"), trust);
        const row = (
          await db.query(
            "select generation::int,digest,phase,clock_timestamp() as at,not pg_is_in_recovery() as primary_ok from hc_control.changes order by generation desc limit 1",
          )
        ).rows[0];
        requireState(row?.primary_ok && Math.abs(Date.now() - row.at) <= 2000);
        match(json(dir + "head.json"), trust, current, row, +row.at);
        await reconcile(role, current.entries, await list(), system);
        const actual = await list();
        const instances = [];
        for (const unit of units(current.entries, role)) {
          if (!actual.includes(unit)) continue;
          const identity = (
            await system("show", "--property=InvocationID", "--value", unit)
          ).trim();
          if (
            /^[a-f0-9]{32}$/.test(identity) &&
            (await system("is-active", unit)).trim() === "active"
          )
            instances.push({ unit, identity });
        }
        const path = "/run/hc-" + role + "/heartbeat.json";
        const report = {
          role,
          generation: row.generation,
          digest: row.digest,
          boot: readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(),
          observed: row.at,
          expected: current.entries.length,
          instances,
        };
        writeFileSync(path + ".tmp", JSON.stringify(report), { mode: 0o640 });
        renameSync(path + ".tmp", path);
        failures = 0;
      } catch {
        console.error("Platform reconciliation unavailable", role);
        failures++;
      }
      await sleep(Math.min(10000, 2000 * 2 ** Math.min(3, failures)));
    }
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await supervise(process.argv[2]).catch(() => {
    console.error("Supervisor unavailable");
    process.exitCode = 1;
  });
