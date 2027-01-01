import { publishFile } from "./output.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { permitFor } from "./supervisor-launch.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createPublicKey } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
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
  history,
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
  return head.observed + 30000;
}
// Stage the signed next inventory while the primary still shows it pending.
// During handoff only already verified, unchanged instances may survive.
export function handoff(raw, trust, current, row, last, requested) {
  const deadline = (inventory, record) =>
    localDeadline(
      match(raw, trust, inventory, record, +row.at),
      +row.at,
      requested,
    );
  if (raw.decision.digest === current.digest) {
    const until = deadline(current, row);
    return { until, switching: false, last: { current, row, until } };
  }
  if (
    !last &&
    row.pending === current.digest &&
    row.digest === current.decision.previous
  ) {
    // A restart may rebuild only the still-committed predecessor. No starts.
    last = {
      current: { digest: row.digest, decision: { generation: row.generation } },
      row,
    };
  }
  requireState(
    last &&
      current.decision.previous === last.current.digest &&
      current.decision.generation === last.row.generation + 1 &&
      row.phase === "committed",
  );
  const staged =
    row.digest === last.row.digest &&
    row.generation === last.row.generation &&
    row.pending === current.digest;
  requireState(
    staged ||
      (row.digest === current.digest &&
        row.generation === current.decision.generation &&
        !row.pending),
  );
  const observed = deadline(last.current, last.row);
  // Once the primary advances, later observations of its predecessor can
  // never extend the previously established deadline.
  const until = staged ? observed : Math.min(last.until, observed);
  return { until, switching: true, last: { ...last, until } };
}
export async function reconcile(
  role,
  entries,
  active,
  system,
  started,
  pending = false,
) {
  const desired = new Set(units(entries, role));
  const pattern = new RegExp("^hc-" + role + "@hc_[a-f0-9]{20}[.]service$");
  const revisions = new Map(
    entries.map((x) => [units([x], role)[0], x.digest]),
  );
  for (const unit of active)
    if (
      !desired.has(unit) ||
      (started && started.get(unit) !== revisions.get(unit))
    ) {
      requireState(pattern.test(unit));
      await system("stop", unit);
      started?.delete(unit);
    }
  if (pending) return;
  for (const unit of desired)
    if (!active.includes(unit) || (started && !started.has(unit))) {
      if ((await system("start", unit)) !== false)
        started?.set(unit, revisions.get(unit));
    }
}
// Convert the primary deadline into the local clock, conservatively charging
// the entire DB round trip. A slow local clock cannot lengthen a start permit.
export function localDeadline(deadline, primary, requested) {
  return Math.min(deadline, requested + (deadline - primary));
}
export function startDeadline(current, role, until, primary, requested) {
  const trial = current.decision.trial;
  return role === "worker" && trial
    ? Math.min(until, localDeadline(trial.until, primary, requested))
    : until;
}
export function invocation(output) {
  const values = new Map(
    output
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
  const id = values.get("InvocationID");
  return values.get("ActiveState") === "active" &&
    /^[a-f0-9]{32}$/.test(id) &&
    !/^0+$/.test(id)
    ? id
    : undefined;
}
const systemFor =
  (signal) =>
  async (...args) =>
    (
      await exec("/usr/bin/systemctl", ["--no-ask-password", ...args], {
        timeout: 15000,
        signal,
      })
    ).stdout;
const json = (path) => decode(protectedFile(path, 16 * 1024 * 1024, true), 32);
function instanceControl({
  system,
  role,
  wake,
  invocations,
  observe,
  publish,
  current,
  startUntil,
  signal,
}) {
  return async (verb, unit) => {
    if (verb === "stop") {
      await system("stop", unit);
      wake.delete(unit);
      invocations.delete(unit);
      return;
    }
    if (
      signal.aborted ||
      Date.now() >= startUntil ||
      Date.now() < (wake.get(unit)?.next ?? 0)
    )
      return false;
    const entry = current.entries.find((e) => units([e], role)[0] === unit);
    const permit = permitFor(current, entry, role, startUntil);
    const path = "/run/hc-" + role + "/" + entry.id + ".json";
    publish(path, permit, 0o600);
    const wait = Math.min(30000, (wake.get(unit)?.wait ?? 1000) * 2);
    wake.set(unit, { wait, next: Date.now() + wait });
    try {
      await exec("/usr/bin/systemctl", ["--no-ask-password", "start", unit], {
        timeout: 15000,
        signal,
      });
      if (signal.aborted) return false;
      const identity = await observe(unit);
      requireState(identity);
      invocations.set(unit, identity);
    } catch {
      console.error("Instance unavailable", role);
      return false;
    } finally {
      // Type=exec has copied the one-use permit into the unit credentials.
      rmSync(path, { force: true });
    }
  };
}
async function observedInstances(
  system,
  role,
  entries,
  actual,
  observe,
  started,
  invocations,
) {
  requireState(actual.every((unit) => units(entries, role).includes(unit)));
  const instances = [];
  for (const unit of units(entries, role)) {
    if (!actual.includes(unit)) continue;
    const identity = await observe(unit).catch(() => undefined);
    if (!identity) continue;
    if (invocations.get(unit) !== identity) {
      // A replacement invocation never inherits an earlier unit's permit.
      started.delete(unit);
      invocations.delete(unit);
      await system("stop", unit);
      continue;
    }
    if (
      started.get(unit) ===
      entries.find((x) => units([x], role)[0] === unit).digest
    )
      instances.push({ unit, identity });
  }
  return instances;
}
export async function waitForPoll(signal, until, failures) {
  const ms = Math.min(
    Math.max(100, until - Date.now() - 1000),
    10000,
    2000 * 2 ** Math.min(3, failures),
  );
  try {
    await sleep(ms, undefined, { signal });
    return !signal.aborted;
  } catch (error) {
    if (signal.aborted && error.name === "AbortError") return false;
    throw error;
  }
}
function heartbeat({
  role,
  row,
  current,
  instances,
  until,
  switching,
  path,
  wake,
  publish,
}) {
  const report = {
    role,
    generation: row.generation,
    digest: row.digest,
    boot: readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(),
    observed: row.at,
    expected: current.entries.length,
    instances,
  };
  requireState(Date.now() < until);
  if (switching) rmSync(path, { force: true });
  else publish(path, report);
  for (const { unit } of instances)
    if (wake.get(unit)?.next <= Date.now()) wake.delete(unit);
}

async function monitor({
  dir,
  role,
  db,
  trust,
  signal,
  system,
  path,
  armExpiry,
}) {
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
  let failures = 0,
    last;
  const started = new Map();
  const invocations = new Map();
  const observe = async (unit) =>
    invocation(
      await system(
        "show",
        "--property=InvocationID",
        "--property=ActiveState",
        unit,
      ),
    );

  const wake = new Map();
  const publish = (path, report, mode = 0o640) => {
    publishFile(path, JSON.stringify(report), mode);
  };
  while (!signal.aborted) {
    const packet = json(dir + "inventory.json");
    const head = json(dir + "head.json");
    const requested = Date.now();
    const row = (
      await db.query(
        "select generation::int,digest,phase,clock_timestamp() as at,not pg_is_in_recovery() as primary_ok,(select digest from hc_control.changes where phase<>'committed') pending from hc_control.changes where phase='committed' order by generation desc limit 1",
      )
    ).rows[0];
    requireState(row?.primary_ok && Math.abs(Date.now() - row.at) <= 2000);
    if (signal.aborted) break;
    const current =
      fingerprint(packet.decision) === row.digest
        ? history(packet, trust, row.digest)
        : inspect(packet, trust);
    const state = handoff(head, trust, current, row, last, requested);
    const { until, switching } = state;
    requireState(until > Date.now());
    last = state.last;
    const startUntil = startDeadline(current, role, until, +row.at, requested);
    // A slow or stuck unit operation must not extend the last head's lifetime.
    armExpiry(until);
    // Even the same systemd instance name must retire on an epoch or wiring change.
    // BindsTo tears down all managed children on lost primary, lock or signed witness.
    const request = instanceControl({
      system,
      role,
      wake,
      invocations,
      observe,
      publish,
      current,
      startUntil,
      signal,
    });
    await reconcile(
      role,
      current.entries,
      await list(),
      request,
      started,
      switching || !!row.pending,
    );
    try {
      const instances = await observedInstances(
        system,
        role,
        current.entries,
        await list(),
        observe,
        started,
        invocations,
      );
      if (signal.aborted) break;
      heartbeat({
        role,
        row,
        current,
        instances,
        until,
        switching,
        path,
        wake,
        publish,
      });
      failures = 0;
    } catch {
      console.error("Platform reconciliation unavailable", role);
      failures++;
    }
    if (!(await waitForPoll(signal, until, failures))) break;
  }
}

export async function supervise(role) {
  const index = roles.indexOf(role);
  requireState(arguments.length === 1 && index >= 0);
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
      new URL(uri).hostname === "db." + trust.root.domain &&
      new URL(uri).pathname === "/" + trust.root.database &&
      new URL(uri).searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString: uri,
    statement_timeout: 3000,
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
  });
  let expiry,
    failed = false;
  const shutdown = new AbortController();
  const system = systemFor(shutdown.signal);
  let locked = false;
  const stop = () => {
    clearTimeout(expiry);
    shutdown.abort();
  };
  const fail = () => {
    if (!shutdown.signal.aborted) {
      failed = true;
      stop();
    }
  };
  db.on("error", fail);
  const path = "/run/hc-" + role + "/heartbeat.json";
  await db.connect();
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    requireState(
      (await db.query("select pg_try_advisory_lock(42107,$1) ok", [index + 2]))
        .rows[0].ok,
    );
    locked = true;
    await monitor({
      dir,
      role,
      db,
      trust,
      signal: shutdown.signal,
      system,
      path,
      armExpiry(until) {
        clearTimeout(expiry);
        expiry = setTimeout(fail, Math.max(0, until - Date.now()));
      },
    });
  } catch (error) {
    if (!shutdown.signal.aborted || error.name !== "AbortError") throw error;
  } finally {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    clearTimeout(expiry);
    try {
      if (locked) rmSync(path, { force: true });
    } finally {
      await db.end();
    }
  }
  requireState(!failed, "Supervisor lost witness or database");
}
if (import.meta.main)
  await supervise(...process.argv.slice(2)).catch(() => {
    console.error("Supervisor unavailable");
    process.exitCode = 1;
  });
