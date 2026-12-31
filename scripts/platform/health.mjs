// Run in a dedicated collector. Input paths are fixed, supervisor output is data.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { Client } from "pg";
import { z } from "zod";
import { decode } from "../../dist/src/shared/json.js";
import { statusReport } from "../../dist/src/platform/status.js";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { readTrust } from "./apply.mjs";
import { inspect, roles, units, requireState } from "./inventory.mjs";
import { match } from "./supervisor.mjs";
export function summarize(current, row, boot, heartbeats, last) {
  const counts = {};
  for (const role of roles) {
    const b = heartbeats[role];
    const expected = units(current.entries, role);
    const observed = z.iso.datetime().parse(b.observed);
    const actual = new Set(b.instances.map((x) => x.unit));
    requireState(
      b.role === role &&
        b.generation === row.generation &&
        b.digest === current.digest &&
        b.boot === boot &&
        b.expected === expected.length &&
        b.instances.length === actual.size &&
        b.instances.every(
          (x) => expected.includes(x.unit) && /^[a-f0-9]{32}$/.test(x.identity),
        ),
    );
    counts[role] = {
      observed,
      expected: expected.length,
      running: actual.size,
      healthy: expected.length === actual.size,
    };
  }
  return statusReport.parse({
    ...counts,
    phase: row.phase,
    generation: row.generation,
    environment: "production",
    image: current.decision.image ?? row.image,
    operation: row.operation,
    backup: last.backup,
    alarm: last.alarm,
    provider: last.provider,
  });
}
async function collect() {
  const dir = "/etc/hc/health";
  const { trust, read } = readTrust(dir);
  const current = inspect(read("inventory.json"), trust);
  const uri = privateDatabase(dir),
    url = new URL(uri);
  requireState(
    url.username === "hc_supervisor" &&
      url.hostname === "db." + trust.root.domain &&
      url.pathname === "/" + trust.root.database &&
      url.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString: uri,
    connectionTimeoutMillis: 3000,
    statement_timeout: 3000,
    query_timeout: 4000,
  });
  await db.connect();
  try {
    const row = (
      await db.query(
        "select generation::int,digest,phase,operation,clock_timestamp() as at from hc_control.changes where not pg_is_in_recovery() order by generation desc limit 1",
      )
    ).rows[0];
    requireState(row && Math.abs(Date.now() - row.at) <= 2000);
    const committed = row.phase === "committed";
    if (committed) match(read("head.json"), trust, current, row, +row.at);
    const beats = {};
    for (const role of roles) {
      const bytes = readFileSync("/run/hc-" + role + "/heartbeat.json");
      requireState(bytes.length <= 16384);
      beats[role] = decode(bytes);
    }
    const data = summarize(
      current,
      {
        ...row,
        image: trust.root.image,
        generation: current.decision.generation,
      },
      readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(),
      beats,
      read("last.json"),
    );
    const path = "/run/hc-health/platform.json";
    writeFileSync(path + ".tmp", JSON.stringify(data), { mode: 0o640 });
    renameSync(path + ".tmp", path);
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await collect().catch(() => {
    console.error("No current supervisor evidence");
    process.exitCode = 1;
  });
