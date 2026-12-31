import test from "node:test";
import assert from "node:assert/strict";
import { render } from "./pair.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { writeFileSync } from "node:fs";
const key = (n) => Buffer.alloc(32, n).toString("base64");
const node = (id) => ({ id, name: "host-" + id, ip: "10.239.1." + (id + 1) });
const machine = (n) => ({
  ...node(n),
  publicIf: "eth0",
  privateIf: "eth1",
  adminKey: key(n),
  linkKey: key(n + 2),
  sshPin: fingerprint(n),
});
const common = { project: "42", environment: "staging", location: "hel1" };
const approved = fingerprint({ ...common, nodes: { a: node(1), b: node(2) } });
const pair = {
  ...common,
  a: machine(1),
  b: machine(2),
  admin: "192.0.2.1",
  staff: "192.0.2.2",
  staffKey: key(5),
  dns: "192.0.2.3",
  ntp: "192.0.2.4",
  relay: "192.0.2.5",
};
test("T122/T123 independent management and private WireGuard on both nodes", () => {
  for (const side of ["a", "b"]) {
    const output = render(pair, approved, side);
    const rules = output["host.nft"];
    assert.doesNotMatch(rules, /51821|hc-product/);
    assert.equal(rules.includes("51820"), side === "a");
    assert.match(
      rules,
      /iifname "eth1" ip saddr 10\.239\.1\.[23] ip daddr 10\.239\.1\.[23] udp dport 51822/,
    );
    assert.equal((rules.match(/policy drop/g) ?? []).length, 3);
    assert.match(output["hc-link.conf"], /Endpoint = 10\.239\.1\.[23]:51822/);
    if (process.env.HC_PAIR_PARSE)
      writeFileSync(process.env.HC_PAIR_PARSE + "/" + side + ".nft", rules, {
        flag: "wx",
        mode: 0o600,
      });
  }
  for (const invalid of [
    { project: "43" },
    { staffKey: pair.b.adminKey },
    { a: { ...pair.a, privateIf: "eth0" } },
    { b: { ...pair.b, id: 1 } },
  ])
    assert.throws(() => render({ ...pair, ...invalid }, approved, "a"));
});
