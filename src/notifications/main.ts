import { lstatSync, openSync, closeSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { protectedFile } from "../access/tls.js";
import { decode } from "../shared/json.js";
import { bindingDigest, manifest } from "./protocol.js";
import { connect } from "./transport.js";
import { Relay } from "./relay.js";

async function main() {
  const [mode, dir, storage, ...extra] = process.argv.slice(2);
  if (!dir || !isAbsolute(dir) || extra.length) throw new Error();
  if (lstatSync(dir).mode & 0o077) throw new Error();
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
    process.exitCode = 1;
    return;
  }
  const plan = parsed.data;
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
    throw new Error();
  process.umask(0o077);
  const stat = lstatSync(storage);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error();
  const file = join(storage, "progress.db");
  const io = mode === "run" || mode === "init" ? connect(plan, dir) : undefined;
  if (mode === "init") closeSync(openSync(file, "wx", 0o600));
  const db = lstatSync(file);
  if (!db.isFile() || db.uid !== process.getuid?.() || db.mode & 0o077)
    throw new Error();
  const relay = new Relay(file, plan, io, Date.now, mode === "init");
  try {
    if (mode === "init") {
      console.log("Notification checkpoint initialized");
      return;
    }
    if (mode === "resume-verified") relay.resumeVerified();
    if (mode !== "run") {
      console.log(JSON.stringify(relay.status()));
      return;
    }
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
      ...relay.status(),
    });
    let last = 0;
    while (!abort.signal.aborted) {
      const { status, delay } = await relay.tick(abort.signal);
      if (status === "delivered") delivered++;
      if (status !== "idle" && status !== "delivered" && status !== "waiting") {
        const reason = status === "contended" ? undefined : io?.reason();
        console.error(JSON.stringify({ ...log(status), delay, reason }));
        if (!delay) {
          process.exitCode = 2;
          return;
        }
      }
      let remaining = delay;
      do {
        if (performance.now() - last >= 30000 || !last) {
          console.log(JSON.stringify(log(status)));
          last = performance.now();
        }
        if (!remaining) break;
        const slice = Math.min(remaining, 30000);
        await wait(slice, null, { signal: abort.signal }).catch(() => {});
        remaining -= slice;
      } while (remaining > 0 && !abort.signal.aborted);
    }
  } finally {
    relay.close();
  }
}
main().catch(() => {
  console.error(
    "Notification worker stopped. Verify protected files, approval, generation and checkpoint.",
  );
  process.exitCode = 1;
});
