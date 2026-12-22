// Disposable tmpfs in the synthetic Compose project. Never fill a host volume.
import assert from "node:assert/strict";
import { statfsSync, writeFileSync, unlinkSync } from "node:fs";
import { Signals } from "../dist/src/observability/signals.js";
import { Observability } from "../dist/src/observability/metrics.js";

const spool = "/run/hc-drill",
  { type, blocks, bsize } = statfsSync(spool);
assert.equal(type, 0x01021994);
assert(blocks * bsize <= 262144);
const file = spool + "/batch";
const block = Buffer.alloc(32768);
let exhausted = 0,
  accepted = 0;
const output = {
  export(_items, done) {
    try {
      writeFileSync(file, block, { flag: "a" });
      accepted++;
      done({ code: 0 });
    } catch (err) {
      assert.equal(err.code, "ENOSPC");
      exhausted++;
      done({ code: 1 });
    }
  },
  async forceFlush() {},
  async shutdown() {},
};
const signals = new Signals("api", output, output);
const obs = new Observability("api", signals, false);
try {
  writeFileSync(file, Buffer.alloc(blocks * bsize));
  // Synchronous burst larger than the two 512-record in-process queues.
  for (let i = 0; i < 1200; i++)
    obs.request("GET", "/v1/capabilities", "req_offline").finish(200);
  await assert.rejects(signals.flush());
  assert(exhausted > 0 && accepted === 0);
  assert(signals.failures.traces > 0 && signals.failures.logs > 0);
  const body = await obs.registry.metrics();
  assert.match(
    body,
    /hodeconnect_http_requests_total\{[^\n]*operation="capabilities"[^\n]*status="200"[^\n]* 1200\n/,
  );
  for (const [name, count] of Object.entries(signals.failures)) {
    assert.match(
      body,
      new RegExp(
        'hodeconnect_export_failures_total\\{[^\\n]*signal="' +
          name +
          '"[^\\n]* ' +
          count +
          "\\n",
      ),
    );
  }
  unlinkSync(file);
  obs.request("GET", "/v1/capabilities", "req_recovered").finish(200);
  await signals.flush();
  assert.equal(accepted, 2);
} finally {
  await obs.close();
}
console.log("ok");
