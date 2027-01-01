// Offline terminal only. Display the exact normalized decision once and sign those bytes.
import { sign, createPrivateKey, createPublicKey } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { writeFileSync, realpathSync, lstatSync } from "node:fs";
import { resolve, join, sep } from "node:path";
import { canonicalize } from "json-canonicalize";
import { trustedTool } from "../trusted-tool.mjs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { readTrust } from "./apply.mjs";
import {
  inWindow,
  inventory,
  candidate,
  inspect,
  history,
  pin,
  requireState,
  hash,
  windowFields,
} from "./inventory.mjs";
import { z } from "zod";
export function distinct(paths) {
  const checked = paths.map((p) => {
    const st = lstatSync(p);
    requireState(
      st.isDirectory() &&
        st.uid === process.getuid() &&
        !(st.mode & 0o077) &&
        realpathSync(p) === resolve(p),
    );
    return resolve(p) + sep;
  });
  for (const p of checked)
    requireState(checked.filter((x) => x.startsWith(p)).length === 1);
}
export async function approve(
  decision,
  trust,
  word,
  signing,
  out,
  check,
  validateWindow = inWindow,
) {
  distinct([signing, out]);
  requireState(process.stdin.isTTY && process.stdout.isTTY);
  validateWindow(decision, Date.now());
  console.log(JSON.stringify(decision, null, 2));
  console.log(
    "SHA-256",
    fingerprint(decision),
    "UTC",
    new Date(decision.until).toISOString(),
  );
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try {
    requireState(
      (await io.question(
        "Gösterilen yetkiyi imzalamak için " + word + " yazın → ",
      )) === word,
    );
  } finally {
    io.close();
  }
  distinct([signing, out]);
  const bytes = execFileSync(trustedTool("age"), ["--decrypt"], {
    input: protectedFile(join(signing, "owner.age")),
    env: { PATH: "/usr/bin:/bin" },
    stdio: ["pipe", "pipe", "inherit"],
    timeout: 120000,
    maxBuffer: 8192,
  });
  await saveApproval(bytes, decision, trust, out, check, validateWindow);
}
export async function saveApproval(
  bytes,
  decision,
  trust,
  out,
  check,
  validateWindow = inWindow,
) {
  try {
    const key = createPrivateKey(bytes);
    bytes.fill(0);
    requireState(pin(createPublicKey(key)) === trust.owner);
    const signature = sign(
      null,
      Buffer.from(canonicalize(decision)),
      key,
    ).toString("base64url");
    const packet = { decision, signature };
    validateWindow(decision, Date.now());
    await check(packet);
    distinct([out]);
    validateWindow(decision, Date.now());
    writeFileSync(join(out, "approval.json"), canonicalize(packet), {
      mode: 0o600,
      flag: "wx",
      flush: true,
    });
  } finally {
    bytes.fill(0);
  }
}
const continuation = z.strictObject({
  type: z.literal("hc.inventory.resume.1"),
  digest: hash,
  ...windowFields,
});
async function main(dir, signing, out) {
  requireState(arguments.length === 3);
  distinct([dir, signing, out]);
  const { read, trust } = readTrust(dir);
  const d = z.union([inventory, continuation]).parse(read("decision.json"));
  const resume = d.type === "hc.inventory.resume.1";
  const current = read("prior.json");
  const change = resume ? read("pending.json") : null;
  const previous = (resume ? change.decision : d).previous;
  const prior = current === null ? null : history(current, trust, previous);
  if (resume) {
    requireState(fingerprint(inspect(change, trust).decision) === d.digest);
    console.log(JSON.stringify(change.decision, null, 2));
  }
  requireState((prior?.digest ?? null) === previous);
  console.log(
    "Kapalı kurulum · Gönderim izni verilmez. Önceki nesil",
    prior?.decision.generation ?? 0,
  );
  await approve(d, trust, resume ? "SÜRDÜR" : "KUR", signing, out, (packet) =>
    candidate(
      change ?? packet,
      trust,
      prior,
      Date.now(),
      resume ? packet : undefined,
    ),
  );
}
if (import.meta.main)
  await main(...process.argv.slice(2)).catch(() => {
    console.error("Approval unavailable. Check protected files and decision.");
    process.exitCode = 1;
  });
