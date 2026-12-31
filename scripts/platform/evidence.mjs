// On B only. The observer reviews the source independently. Never sign arbitrary
// bytes or an A-supplied digest in place of the protected original readback.
import { createPrivateKey } from "node:crypto";
import { rmSync } from "node:fs";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { readTrust } from "./apply.mjs";
import { authenticated, hash, serial, requireState } from "./inventory.mjs";
import { release } from "./release-schema.mjs";
import { tasks, trial, verifyEvidence } from "./qualification.mjs";
import { proofNames } from "./trial.mjs";
import { signed } from "./observer.mjs";
import { publishFile } from "./output.mjs";

const readback = z.strictObject({
  type: z.literal("hc.readback.1"),
  environment: z.literal("production"),
  subject: hash,
  task: z.enum([...tasks, ...proofNames]),
  at: serial,
  validUntil: serial,
  passed: z.literal(true),
  observations: z.array(hash).min(1).max(256),
});
export function certify(raw, subject, trust, key, now) {
  const r = readback.parse(raw);
  const initial = tasks.includes(r.task);
  const d = authenticated(
    initial ? release : trial,
    subject,
    trust.key,
    trust.owner,
  );
  requireState(
    r.subject === fingerprint(d) &&
      d.image === trust.root.image &&
      d.issued <= r.at &&
      (!initial ||
        (d.installation === trust.release &&
          d.inventory === trust.genesis &&
          d.kind === "forward" &&
          d.previous === null &&
          d.previousInventory === null &&
          d.external === trust.witnessPin)),
  );
  const decision = {
    type: "hc.evidence.1",
    environment: r.environment,
    subject: r.subject,
    task: r.task,
    at: r.at,
    validUntil: r.validUntil,
    passed: true,
    record: fingerprint(r),
  };
  const packet = signed(decision, key);
  verifyEvidence(packet, trust, r.subject, r.task, fingerprint(decision), now);
  return packet;
}
if (import.meta.main) {
  try {
    const path = "/run/hc-evidence/receipt.json";
    requireState(process.argv.length === 2);
    rmSync(path, { force: true });
    const { trust, read } = readTrust("/etc/hc/observer");
    const key = createPrivateKey(
      protectedFile(process.env.CREDENTIALS_DIRECTORY + "/observer"),
    );
    const receipt = certify(
      read("readback.json"),
      read("subject.json"),
      trust,
      key,
      Date.now(),
    );
    publishFile(path, JSON.stringify(receipt), 0o640);
  } catch {
    console.error(
      "Evidence not signed. Verify the release, observer and observation window.",
    );
    process.exitCode = 1;
  }
}
