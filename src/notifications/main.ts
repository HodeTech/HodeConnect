import { lstatSync, mkdtempSync, linkSync, rmSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { protectedFile } from "../access/tls.js";
import { decode } from "../shared/json.js";
import { bindingDigest, manifest, type Plan } from "./protocol.js";
import { connect } from "./transport.js";
import { Denied, Relay } from "./relay.js";

async function main() {
  const [mode, dir, storage, ...extra] = process.argv.slice(2);
  if (!dir || !isAbsolute(dir) || extra.length)
    throw new Error("Invalid arguments");
  if (lstatSync(dir).mode & 0o077) throw new Error("Unsafe directory");
  const plan = configuration(dir);

  if (mode === "digest" && !storage) {
    console.log(bindingDigest(plan));
    return;
  }
  if (mode === "preflight" && !storage) {
    await connect(plan, dir).preflight();
    console.log("Source, approval and target TLS verified. No POST sent.");
    return;
  }
  if (
    !storage ||
    !isAbsolute(storage) ||
    !["init", "run", "status", "resume-verified"].includes(mode ?? "")
  )
    throw new Error("Invalid arguments");
  const file = checkpoint(storage);
  if (mode === "init") {
    connect(plan, dir);
    initialize(file, storage, plan);
    console.log("Notification checkpoint initialized");
    return;
  }
  const io = mode === "run" ? connect(plan, dir) : undefined;
  const db = lstatSync(file);
  if (!db.isFile() || db.uid !== process.getuid?.() || db.mode & 0o077)
    throw new Error("Unsafe checkpoint");
  const relay = new Relay(file, plan, io, Date.now, false, mode === "status");
  try {
    if (mode === "resume-verified") relay.resumeVerified();
    if (mode !== "run") {
      console.log(JSON.stringify(relay.status()));
      return;
    }
    if (io) await run(plan, relay, io);
  } finally {
    relay.close();
  }
}

function configuration(dir: string) {
  const parsed = manifest.safeParse(
    decode(protectedFile(join(dir, "plan.json"))),
  );
  if (!parsed.success) {
    const fields = parsed.error.issues.map(
      (issue) => issue.path.join(".") || "plan",
    );
    console.error(
      "Invalid notification configuration: " + [...new Set(fields)].join(", "),
    );
    throw new Error("Invalid plan");
  }
  return parsed.data;
}
function checkpoint(storage: string) {
  process.umask(0o077);
  const stat = lstatSync(storage);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error("Unsafe directory");
  return join(storage, "progress.db");
}
function initialize(file: string, storage: string, plan: Plan) {
  // Publish only a complete, closed database. Never overwrite an existing checkpoint.
  const dir = mkdtempSync(join(storage, ".init-"));
  try {
    const tmp = join(dir, "progress.db");
    new Relay(tmp, plan, undefined, Date.now, true).close();
    linkSync(tmp, file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
async function run(plan: Plan, relay: Relay, io: ReturnType<typeof connect>) {
  const abort = new AbortController();
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.once(signal, () => abort.abort());
  let delivered = 0;
  const log = (status: string) => ({
    component: "notifications",
    subscription: plan.subscription,
    scope: plan.scope,
    generation: plan.generation,
    at: new Date().toISOString(),
    status,
    delivered,
    lastReadAt: relay.lastReadAt,
    oldestReadAt: relay.oldestReadAt,
    expiresAt: io.expiresAt,
    ...relay.status(),
  });
  let last = 0;
  while (!abort.signal.aborted) {
    const { status, delay, reason: detail } = await relay.tick(abort.signal);
    if (status === "delivered") delivered++;
    if (!["idle", "delivered", "waiting"].includes(status)) {
      const reason =
        status === "contended" ? undefined : (detail ?? io.reason());
      console.error(JSON.stringify({ ...log(status), delay, reason }));
      if (!delay) {
        process.exitCode = 2;
        return;
      }
    }
    last = await heartbeat(delay, last, abort.signal, () => log(status));
  }
}
async function heartbeat(
  delay: number,
  last: number,
  signal: AbortSignal,
  sample: () => unknown,
) {
  let remaining = delay;
  do {
    if (performance.now() - last >= 30000 || !last) {
      console.log(JSON.stringify(sample()));
      last = performance.now();
    }
    if (!remaining) break;
    const slice = Math.min(remaining, 30000);
    await wait(slice, null, { signal }).catch(() => {});
    remaining -= slice;
  } while (remaining > 0 && !signal.aborted);
  return last;
}
function failure(error: unknown) {
  if (error instanceof Denied) return "authorization_or_tls";
  if (
    error instanceof SyntaxError ||
    (error instanceof Error && error.name === "ZodError")
  )
    return "invalid_checkpoint_or_input";
  const code = (error as NodeJS.ErrnoException)?.code;
  if (
    code === "ERR_SQLITE_ERROR" &&
    (error as { errcode?: number }).errcode === 5
  )
    return "SQLITE_BUSY";
  if (
    code &&
    /^(?:EACCES|EPERM|EEXIST|EROFS|ENOENT|ENOSPC|ERR_SQLITE_ERROR)$/.test(code)
  )
    return code;
  const detail = (error as { errcode?: number })?.errcode;
  if (Number.isInteger(detail)) return "sqlite_" + detail;
  if (
    error instanceof Error &&
    [
      "Hold checkpoint conflict",
      "Notification generation mismatch",
      "Missing notification state",
      "Reconciliation required",
      "Unsafe checkpoint",
      "Unsafe directory",
      "Invalid arguments",
      "Invalid plan",
    ].includes(error.message)
  )
    return error.message;
  return "configuration_or_transport";
}
try {
  await main();
} catch (error) {
  console.error(
    JSON.stringify({
      component: "notifications",
      status: "stopped",
      reason: failure(error),
    }),
  );
  process.exitCode = 1;
}
