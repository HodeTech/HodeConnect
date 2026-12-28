import { lstatSync } from "node:fs";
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
  const plan = manifest.parse(decode(protectedFile(join(dir, "plan.json"))));
  if (mode === "digest" && !storage) {
    console.log(bindingDigest(plan));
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
  if (mode !== "init" && !lstatSync(file).isFile()) throw new Error();
  const relay = new Relay(
    file,
    plan,
    connect(plan, dir),
    Date.now,
    mode === "init",
  );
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
    let last = 0,
      delivered = 0;
    while (!abort.signal.aborted) {
      const { status, delay } = await relay.tick(abort.signal);
      if (status === "delivered") delivered++;
      if (status !== "idle" && status !== "delivered" && status !== "waiting") {
        console.error(
          JSON.stringify({ component: "notifications", status, delay }),
        );
        if (delay === 0) {
          process.exitCode = 2;
          return;
        }
      }
      if (Date.now() - last >= 30000) {
        console.log(
          JSON.stringify({ component: "notifications", status, delivered }),
        );
        last = Date.now();
      }
      if (delay)
        await wait(delay, null, { signal: abort.signal }).catch(() => {});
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
