import { test } from "node:test";
import assert from "node:assert/strict";
import { measure, propose, proofWindow } from "./proof.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
test("T125 two process readback, DNS TTL, intake and authority cut off the lease", () => {
  const t = Date.now(),
    d = {
      issued: t - 10,
      until: t + 900000,
      epoch: 1,
      revision: "3",
      route: h(1),
      continuity: h(2),
    };
  const row = {
    enabled: true,
    ...d,
    mode: "active",
    valid_until: t + 30000,
    expires: t + 300000,
    digest: h(4),
    generation: 11,
    provider_observed: t,
  };
  const b = {
    digest: row.digest,
    leaf: { generation: 11 },
    policy: {
      mode: "active",
      provider: {
        observed: new Date(t).toISOString(),
        identities: [{ ttl: 50 }, { ttl: 130 }],
      },
    },
  };
  const sample = {
    intake: t,
    workerUntil: t + 240000,
    intakeUntil: t + 240000,
    certificateUntil: t + 120000,
    healthy: true,
    apiRead: h(4),
    workerRead: h(4),
    witness: h(5),
  };
  proofWindow(d, t);
  assert.throws(() => proofWindow({ ...d, until: d.issued + 3600001 }, t));
  assert.throws(() => proofWindow(d, t + 900000));
  const p = measure(d, b, sample, t);
  assert.equal(propose(d, p, row, t).until, t + 50000);
  assert.throws(() => measure(d, b, { ...sample, apiRead: h(6) }, t));
  assert.throws(() => measure(d, b, sample, t + 50000));
  assert.throws(() => measure(d, b, { ...sample, intake: d.issued - 1 }, t));
  assert.throws(() => measure(d, b, { ...sample, workerRead: h(6) }, t));
  assert.throws(() => propose(d, p, { ...row, valid_until: t }, t));
});
