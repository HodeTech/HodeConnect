// On B, an independent, committed head. Never take desired state from a supervisor.
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { readTrust } from "./apply.mjs";
import { inspect, hash, pin, serial, requireState } from "./inventory.mjs";
import { witness } from "./supervisor.mjs";
export function signedHead(current, record, key, trust, now) {
  const row = z
    .strictObject({
      generation: serial,
      digest: hash,
      release: hash,
      operation: z.uuid(),
      phase: z.literal("committed"),
    })
    .parse(record);
  requireState(
    row.operation === current.decision.operation &&
      row.release === trust.release &&
      row.generation === current.decision.generation &&
      row.digest === current.digest &&
      trust.witnessPin !== trust.owner &&
      pin(createPublicKey(key)) === trust.witnessPin,
  );
  const decision = witness.parse({
    type: "hc.head.1",
    release: row.release,
    generation: row.generation,
    digest: row.digest,
    observed: now,
  });
  return {
    decision,
    signature: sign(null, Buffer.from(canonicalize(decision)), key).toString(
      "base64url",
    ),
  };
}
function main() {
  const dir = "/etc/hc/observer";
  const { trust, read } = readTrust(dir);
  const key = createPrivateKey(
    protectedFile(process.env.CREDENTIALS_DIRECTORY + "/observer"),
  );
  const result = signedHead(
    inspect(read("inventory.json"), trust),
    read("committed.json"),
    key,
    trust,
    Date.now(),
  );
  const path = "/run/hc-observer/head.json";
  writeFileSync(path + ".new", canonicalize(result), { mode: 0o640 });
  renameSync(path + ".new", path);
}
if (import.meta.main)
  try {
    main();
  } catch {
    console.error("Independent head unavailable");
    process.exitCode = 1;
  }
