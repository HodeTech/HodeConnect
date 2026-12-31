// The independent host installer and the witness are outside the candidate image.
// Running this again after a missing receipt continues the journal under its lock.
import { Client } from "pg";
import { createPublicKey } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { privateDatabase } from "../../dist/src/access/keys.js";
import { decode } from "../../dist/src/shared/json.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import {
  authenticated,
  hash,
  inspect,
  history,
  pin,
  requireState,
  serial,
} from "./inventory.mjs";
import { change } from "./change.mjs";

export const checks = {
  prepare: ["capacity", "vault", "tls", "policy", "networkValidated"],
  close: [
    "fenced",
    "queuesDrained",
    "reservationsResolved",
    "lateEvidenceArchived",
    "subscribersReconciled",
  ],
  install: [
    "oldAccessRevoked",
    "networkMatched",
    "directoryMatched",
    "unaffectedStable",
  ],
  verify: [
    "readOnly",
    "workerClosed",
    "intakeReady",
    "operationChecks",
    "inventoryMatched",
  ],
  witness: ["localReadback", "externalReadback", "databaseChecked"],
};
const proof = z.strictObject({
  type: z.literal("hc.install-step.1"),
  measurement: hash,
  request: hash,
  observed: serial,
  checks: z.array(z.string()).max(8),
});
export function checkProof(raw, expected, trust, now) {
  const {
    observed,
    checks: actual,
    request,
  } = authenticated(proof, raw, trust.witnessKey, trust.witnessPin);
  requireState(
    trust.witnessPin !== trust.owner &&
      observed >= expected.entered &&
      observed <= now &&
      now - observed < 30000 &&
      request === fingerprint(expected) &&
      fingerprint(actual) === fingerprint(checks[expected.phase]),
  );
  return request;
}
export const installHead = z.strictObject({
  type: z.literal("hc.install-head.1"),
  digest: hash.nullable(),
  release: hash,
  observed: serial,
});
export function readWitness(packet, trust, now) {
  const h = authenticated(
    installHead,
    packet,
    trust.witnessKey,
    trust.witnessPin,
  );
  requireState(
    h.release === trust.release &&
      h.observed <= now &&
      now - h.observed < 30000,
  );
  return h.digest;
}
export function readTrust(dir) {
  const read = (name) =>
    decode(protectedFile(dir + "/" + name, 16777216, true), 40);
  const key = createPublicKey(protectedFile(dir + "/owner.pub", 65536, true));
  const witnessKey = createPublicKey(
    protectedFile(dir + "/observer.pub", 65536, true),
  );
  const trust = { ...read("trust.json"), key, witnessKey };
  requireState(
    pin(key) === trust.owner &&
      pin(witnessKey) === trust.witnessPin &&
      trust.owner !== trust.witnessPin,
  );
  return { trust, read };
}
export async function apply(mode) {
  const dir = "/etc/hc/inventory";
  const { trust, read } = readTrust(dir);
  const packet = read("candidate.json");
  const candidate = inspect(packet, trust);
  const current = () => {
    const digest = hash.nullable().parse(read("current.json"));
    if (!digest) return null;
    return previous(digest);
  };
  function previous(digest) {
    if (digest === null) return null;
    return history(
      read("history/" + hash.parse(digest) + ".json"),
      trust,
      digest,
    );
  }
  const uri = privateDatabase(dir),
    u = new URL(uri);
  requireState(
    u.username === "hc_inventory" &&
      u.hostname === "db." + trust.root.domain &&
      u.pathname === "/" + trust.root.database &&
      u.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString: uri,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    query_timeout: 7000,
  });
  db.on("error", () => {
    console.error("Inventory database connection lost");
    process.exitCode = 1;
  });
  await db.connect();
  const now = async () => {
    const r = (
      await db.query(
        "select clock_timestamp() as at,pg_is_in_recovery() as replica,current_user as who",
      )
    ).rows[0];
    requireState(
      !r.replica &&
        r.who === "hc_inventory" &&
        Math.abs(Date.now() - r.at) <= 2000,
    );
    return +r.at;
  };
  const host = {
    current,
    previous,
    async witness() {
      return readWitness(read("witness.json"), trust, await now());
    },
    async perform(expected, next) {
      const file = "/run/hc-inventory/request.json";
      const output = {
        expected,
        checks: checks[expected.phase],
        wiring: next.wiring,
        inventory: next.digest,
      };
      writeFileSync(file + ".next", JSON.stringify(output), { mode: 0o600 });
      renameSync(file + ".next", file);
      const receipt = read("receipts/" + expected.phase + ".json");
      return checkProof(receipt, expected, trust, await now());
    },
  };
  try {
    requireState(mode === "apply" || mode === "continue");
    const row = await change(
      db,
      packet,
      trust,
      host,
      mode === "continue" ? read("continuation.json") : undefined,
    );
    requireState(row.digest === candidate.digest);
    return {
      operation: row.operation,
      phase: row.phase,
      generation: row.generation,
    };
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await apply(process.argv[2]).then(
    (r) => console.log(JSON.stringify(r)),
    () => {
      console.error(
        "Installation pending. Check the protected request, primary and signed observer receipts.",
      );
      process.exitCode = 1;
    },
  );
