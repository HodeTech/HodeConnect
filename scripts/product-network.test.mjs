import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { productNetwork } from "./product-network.mjs";

test("M4f-05 | a shared egress address retains separate WireGuard and private DNS assignments", () => {
  const key = (n) => Buffer.alloc(32, n).toString("base64");
  const address = "198.51.100.3";
  const entries = ["first", "second"].map((app, i) => ({
    scope: "org/project/" + app + "/production",
    host: "api." + app + ".example.org",
    peer: "10.238.20." + (i ? 20 : 2),
  }));
  const tcp = "frontend hc_products\n  bind 10.238.20.1:443";
  const group = { plan: { entries, tcp } };
  const [first, second] = entries.map(({ scope, peer }, i) => ({
    scope,
    peer,
    address,
    publicKey: key(i + 2),
  }));
  const render = (peers) =>
    productNetwork(group, {
      endpoint: "192.0.2.2",
      publicKey: key(1),
      peers,
    });
  const result = render([second, first]);
  if (process.env.HC_FIREWALL_FIXTURE)
    writeFileSync(process.env.HC_FIREWALL_FIXTURE, result.nft, {
      flag: "wx",
      mode: 0o600,
    });
  assert.equal(result.tcp, tcp + "\n");
  assert.deepEqual(result.cloudIngress.source_ips, [address + "/32"]);
  assert.ok(
    result.nft.includes(
      "ip saddr { 10.238.20.2, 10.238.20.20 } ip daddr 10.238.20.1 tcp dport 443",
    ),
  );
  assert.ok(!result.nft.includes("$product_peer"));
  for (const [i, p] of [first, second].entries()) {
    assert.ok(
      result.gateway.includes(
        "PublicKey = " + p.publicKey + "\nAllowedIPs = " + p.peer + "/32",
      ),
    );
    assert.equal(result.clients[i].address, p.peer + "/32");
    assert.equal(result.clients[i].localDns, "10.238.20.1 " + entries[i].host);
    assert.match(result.clients[i].peer, /^AllowedIPs = 10\.238\.20\.1\/32$/m);
  }
  const other = { ...second, address: "198.51.100.10" };
  for (const peers of [
    [first, other],
    [other, first],
  ]) {
    assert.deepEqual(render(peers).cloudIngress.source_ips, [
      "198.51.100.10/32",
      address + "/32",
    ]);
  }
  assert.throws(() => render([first]));
  for (const change of [
    { peer: first.peer },
    { scope: first.scope },
    { address: "10.238.20.1" },
    { address: "192.0.2.2" },
    { publicKey: first.publicKey },
    { publicKey: key(1) },
    { publicKey: key(0) },
  ])
    assert.throws(() => render([first, { ...second, ...change }]));
});
