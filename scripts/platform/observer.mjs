// On B, an independent, committed head. Never take desired state from a supervisor.
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { checkProof, checks, installHead, readTrust } from "./apply.mjs";
import {
  candidate,
  history,
  hash,
  pin,
  serial,
  requireState,
} from "./inventory.mjs";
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
  return signed(decision, key);
}
function signed(decision, key) {
  return {
    decision,
    signature: sign(null, Buffer.from(canonicalize(decision)), key).toString(
      "base64url",
    ),
  };
}
export function signedStep(committed, key, trust, input, now) {
  const { request, measurement, packet, previous, continuation } = input;
  const phase = z.enum(Object.keys(checks)).parse(request.expected.phase);
  const entered = serial.parse(request.expected.entered);
  const prior = history(previous, trust, packet.decision.previous);
  const { next, delta, authorization } = candidate(
    packet,
    trust,
    prior,
    now,
    continuation,
  );
  requireState(
    committed === prior.digest ||
      (phase === "witness" && committed === next.digest),
  );
  const expected = {
    operation: next.decision.operation,
    digest: next.digest,
    phase,
    entered,
    delta,
  };
  requireState(
    entered >= authorization.issued &&
      fingerprint(request) ===
        fingerprint({
          expected,
          checks: checks[phase],
          wiring: next.wiring,
          inventory: next.digest,
        }),
  );
  // Reports are independent readbacks on B. Only opaque references leave B.
  const report = z
    .strictObject({
      request: hash,
      observed: serial,
      checks: z.strictObject(
        Object.fromEntries(checks[phase].map((k) => [k, hash])),
      ),
    })
    .parse(measurement);
  requireState(report.request === fingerprint(request));
  const proof = signed(
    {
      type: "hc.install-step.1",
      request: fingerprint(expected),
      measurement: fingerprint(report),
      observed: report.observed,
      checks: checks[phase],
    },
    key,
  );
  checkProof(proof, expected, trust, now);
  return proof;
}
function publish(path, result) {
  writeFileSync(path + ".new", canonicalize(result), { mode: 0o640 });
  renameSync(path + ".new", path);
}
function main() {
  const dir = "/etc/hc/observer";
  const { trust, read } = readTrust(dir);
  const key = createPrivateKey(
    protectedFile(process.env.CREDENTIALS_DIRECTORY + "/observer"),
  );
  const record = read("committed.json");
  const result = signedHead(
    history(read("inventory.json"), trust, record.digest),
    record,
    key,
    trust,
    Date.now(),
  );
  if (process.argv[2] === "step") {
    const readStep = (name) => read("install/" + name + ".json");
    const step = signedStep(
      record.digest,
      key,
      trust,
      {
        request: readStep("request"),
        measurement: readStep("measurement"),
        packet: readStep("candidate"),
        previous: readStep("previous"),
        continuation: readStep("continuation") ?? undefined,
      },
      Date.now(),
    );
    publish("/run/hc-step/receipt.json", step);
    return;
  }
  publish("/run/hc-observer/head.json", result);
  publish(
    "/run/hc-observer/witness.json",
    signed(
      installHead.parse({
        type: "hc.install-head.1",
        release: trust.release,
        digest: record.digest,
        observed: result.decision.observed,
      }),
      key,
    ),
  );
}
if (import.meta.main)
  try {
    main();
  } catch {
    console.error("Independent head unavailable");
    process.exitCode = 1;
  }
