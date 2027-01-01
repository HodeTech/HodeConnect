import { publishFile } from "./output.mjs";
// Run in a dedicated collector. Input paths are fixed, supervisor output is data.
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  readFileSync,
} from "node:fs";
import { Client } from "pg";
import { z } from "zod";
import { decode } from "../../dist/src/shared/json.js";
import { collectedReport } from "../../dist/src/platform/status.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { readTrust } from "./apply.mjs";
import { history, roles, units, requireState } from "./inventory.mjs";
import { metrics } from "./metrics.mjs";
import { match } from "./supervisor.mjs";
// Supervisor-owned runtimes have distinct UIDs. Never follow a link into
// another role's files, block on a pipe, or perform an unbounded root read.
export function heartbeat(dir) {
  const parent = lstatSync(dir);
  requireState(parent.isDirectory() && !(parent.mode & 0o022));
  const fd = openSync(
    dir + "/heartbeat.json",
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = fstatSync(fd);
    requireState(
      stat.isFile() &&
        stat.uid === parent.uid &&
        !(stat.mode & 0o022) &&
        stat.size > 0 &&
        stat.size <= 16384,
    );
    const bytes = Buffer.alloc(stat.size + 1);
    requireState(readSync(fd, bytes) === stat.size);
    return decode(bytes.subarray(0, stat.size));
  } finally {
    closeSync(fd);
  }
}
export function summarize(current, row, boot, heartbeats, last, headObserved) {
  const counts = {};
  const invocationIds = new Set();
  for (const role of roles) {
    const b = heartbeats[role];
    const expected = units(current.entries, role);
    const observed = z.iso.datetime().parse(b.observed);
    requireState(Date.parse(observed) <= Date.now() + 2000);
    const actual = new Set(b.instances.map((x) => x.unit));
    requireState(
      b.role === role &&
        b.generation === current.decision.generation &&
        b.digest === current.digest &&
        b.boot === boot &&
        b.expected === expected.length &&
        b.instances.length === actual.size &&
        b.instances.every(
          (x) =>
            expected.includes(x.unit) &&
            typeof x.identity === "string" &&
            /^[a-f0-9]{32}$/.test(x.identity),
        ),
    );
    for (const { identity } of b.instances) {
      requireState(!invocationIds.has(identity));
      invocationIds.add(identity);
    }
    counts[role] = {
      // Health expires when the earliest required observation expires.
      observed: new Date(
        Math.min(Date.parse(observed), headObserved),
      ).toISOString(),
      expected: expected.length,
      running: actual.size,
      healthy: expected.length === actual.size,
    };
  }
  const { products, assignments, root } = current.decision;
  return collectedReport.parse({
    management: root,
    portfolio: products.length ? fingerprint({ products, assignments }) : null,
    ...counts,
    phase: row.phase,
    generation: row.generation,
    environment: "production",
    image: row.image,
    operation: row.operation,
    backup: last.backup,
    alarm: last.alarm,
    provider: last.provider,
  });
}
async function collect() {
  requireState(process.argv.length === 2);
  const dir = "/etc/hc/health";
  const { trust, read } = readTrust(dir);
  const packet = read("inventory.json");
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
  let lost = false;
  db.on("error", () => {
    lost = true;
    process.exitCode = 1;
  });
  await db.connect();
  try {
    const [row, prior] = (
      await db.query(
        "select generation::int,digest,phase,operation,clock_timestamp() as at from hc_control.changes where not pg_is_in_recovery() order by generation desc limit 2",
      )
    ).rows;
    requireState(row && Math.abs(Date.now() - row.at) <= 2000);
    const committed = row.phase === "committed" ? row : prior;
    requireState(
      committed &&
        !lost &&
        (row === committed || row.generation === committed.generation + 1),
    );
    const current = history(packet, trust, committed.digest);
    requireState(committed.operation === current.decision.operation);
    const signedHead = read("head.json");
    match(signedHead, trust, current, committed, +row.at);
    const beats = {};
    for (const role of roles) {
      beats[role] = heartbeat("/run/hc-" + role);
    }
    const data = summarize(
      current,
      {
        ...row,
        image: trust.root.image,
      },
      readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(),
      beats,
      read("last.json"),
      signedHead.decision.observed,
    );
    const path = "/run/hc-health/platform.json";
    publishFile(path, JSON.stringify(data), 0o640);
    const target = "/run/hc-health/inventory.prom";
    publishFile(target, metrics(current, data, beats, +row.at), 0o640);
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await collect().catch(() => {
    console.error("No current supervisor evidence");
    process.exitCode = 1;
  });
