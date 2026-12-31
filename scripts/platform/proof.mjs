import { publishFile } from "./output.mjs";
// Split roles. Each step receives a separate protected observation directory.
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { continuity, verifyBinding } from "../../dist/src/access/binding.js";

import { approve, distinct } from "./approve.mjs";
import {
  authenticated,
  hash,
  history,
  pin,
  requireState,
  serial,
} from "./inventory.mjs";
import { readTrust } from "./apply.mjs";
import {
  grant,
  observation,
  endorsement,
  validate,
  validateScope,
  renewal,
} from "./renew.mjs";

export function proofWindow(d, now) {
  requireState(
    d.issued <= now &&
      d.until - d.issued <= 3600000 &&
      now < d.until &&
      Number.isFinite(new Date(d.until).getTime()),
  );
}
const sample = observation.pick({
  intake: true,
  workerUntil: true,
  intakeUntil: true,
  certificateUntil: true,
  healthy: true,
  apiRead: true,
  workerRead: true,
  witness: true,
});
export function measure(d, b, raw, now) {
  const p = b.policy.provider;
  const data = sample.parse(raw);
  const observed = Date.parse(p.observed);
  const dnsTTL = Math.min(...p.identities.map((x) => x.ttl));
  requireState(
    d.issued <= observed &&
      observed <= now &&
      now < Math.min(d.until, observed + 1000 * Math.min(300, dnsTTL)) &&
      d.issued <= data.intake &&
      data.intake <= now &&
      now - data.intake < 30000 &&
      b.digest === data.apiRead &&
      b.digest === data.workerRead &&
      b.policy.mode === "active",
  );
  return observation.parse({
    ...data,
    type: "hc.providers.1",
    grant: fingerprint(d),
    binding: b.digest,
    generation: b.leaf.generation,
    observed,
    dnsTTL,
  });
}
export function propose(d, p, row, now) {
  const until = Math.min(
    d.until,
    +row.expires,
    p.observed + 1000 * Math.min(300, p.dnsTTL),
    p.workerUntil - 60000,
    p.intakeUntil - 60000,
    p.certificateUntil,
    now + 115000,
  );
  const permission = endorsement.parse({
    type: "hc.lease.1",
    previous: +row.valid_until,
    until,
    proof: fingerprint(p),
  });
  renewal({ d, proof: p, permission }, row, now);
  return permission;
}
async function main(role, dir, keys, out) {
  requireState(arguments.length === (role === "owner" ? 4 : 2));
  z.enum(["owner", "observer", "signer"]).parse(role);
  const { trust, read } = readTrust(dir);
  const stateFor = (d) => history(read("inventory.json"), trust, d.inventory);
  if (role === "owner") {
    distinct([dir, keys, out]);
    const d = grant.parse(read("decision.json"));
    validateScope(d, trust, stateFor(d));
    console.log(
      "Yalnız bu kapsamın önceden etkinleştirilmiş gönderim yetkisi uzatılabilir.",
    );
    return approve(
      d,
      trust,
      "YENİLE",
      keys,
      out,
      (p) => authenticated(grant, p, trust.key, trust.owner),
      proofWindow,
    );
  }
  const owner = read("approval.json");
  const d = authenticated(grant, owner, trust.key, trust.owner);
  const state = stateFor(d);
  const app = validateScope(d, trust, state);
  const key = createPrivateKey(protectedFile(dir + "/agent.key"));
  requireState(pin(createPublicKey(key)) === d[role]);
  const pub = (name) => protectedFile(dir + "/" + name, 65536, true).toString();
  const b = verifyBinding(
    app,
    read("binding.json"),
    pub("root.pem"),
    pub("issuer.pem"),
    d.epoch,
    hash.parse(trust.bindingCA),
    { expectedRoot: hash.parse(trust.bindingRoot) },
  );
  requireState(continuity(b) === d.continuity);
  const now = Date.now();
  const p = measure(d, b, read("readback.json"), now);
  const issue = (decision) => ({
    decision,
    signature: sign(null, Buffer.from(canonicalize(decision)), key).toString(
      "base64url",
    ),
  });
  let result;
  if (role === "signer") {
    const measurement = read("measurement.json");
    trust.observer = createPublicKey(pub("lease-observer.pub"));
    trust.signer = createPublicKey(key);
    const recorded = authenticated(
      observation,
      measurement,
      trust.observer,
      d.observer,
    );
    requireState(fingerprint(recorded) === fingerprint(p));
    const row = z
      .strictObject({
        enabled: z.literal(true),
        valid_until: serial,
        revision: grant.shape.revision,
        route: hash,
        epoch: serial,
      })
      .parse(read("active.json"));
    const consent = issue(
      propose(
        d,
        p,
        {
          ...row,
          mode: b.policy.mode,
          continuity: d.continuity,
          expires: Date.parse(b.leaf.expires),
          generation: b.leaf.generation,
          digest: b.digest,
          provider_observed: p.observed,
        },
        now,
      ),
    );
    result = { owner, measurement, consent };
    validate(result, trust, state);
  } else result = issue(p);
  const path =
    dir + (role === "observer" ? "/measurement.json" : "/request.json");
  publishFile(path, canonicalize(result), 0o600);
}
if (import.meta.main)
  await main(...process.argv.slice(2)).catch(() => {
    console.error("Renewal proof unavailable. No authority extended.");
    process.exitCode = 1;
  });
