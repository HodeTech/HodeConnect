import assert from "node:assert/strict";
import test from "node:test";
import { distribute } from "./handoff.mjs";
function binding(generation) {
  return {
    digest: "version" + generation,
    root: "pinned",
    leaf: { generation, credential: "key", certificate: "cert" },
    policy: {
      mode: "active",
      epoch: 1,
      provider: { observed: new Date(generation * 1000).toISOString() },
    },
  };
}
test("T125 lost response between binding renames reuses the exact pair", () => {
  const a = binding(1),
    b = binding(2),
    state = { api: a.digest, worker: a.digest };
  let cut = true;
  const writes = [];
  const host = {
    read: (role) => state[role],
    replace(role) {
      writes.push(role);
      state[role] = b.digest;
      if (cut) throw new Error("cut");
    },
  };
  assert.throws(() => distribute(a, b, host), /cut/);
  cut = false;
  assert.equal(distribute(a, b, host), b.digest);
  assert.equal(distribute(a, b, host), b.digest);
  assert.deepEqual(writes, ["api", "worker"]);
  assert.throws(() => distribute(a, binding(3), host));
  state.api = "other";
  assert.throws(() => distribute(a, b, host));
});
