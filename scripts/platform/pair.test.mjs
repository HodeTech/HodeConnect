import { alarmNetwork, fixture } from "./fixture.mjs";
import { inspect } from "./inventory.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { publishPair, render } from "./pair.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  realpathSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
const key = (n) => Buffer.alloc(32, n).toString("base64");
const node = (id) => ({ id, name: "host-" + id, ip: "10.239.1." + (id + 1) });
const machine = (n) => ({
  ...node(n),
  publicIf: "eth0",
  privateIf: "eth1",
  adminKey: key(n),
  linkKey: key(n + 2),
  sshPin: fingerprint(n),
  users: {
    resolver: 10,
    ntp: 11,
    archive: 12,
    edge: 13,
    automation: 14,
    monitor: 18,
    ...(n === 1
      ? { panel: 15, sync: 16 }
      : { vaultArchive: 17, prometheus: 19, alertmanager: 20 }),
  },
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
    const output = render(pair, approved, side, fingerprint(pair));
    const rules = output["host.nft"];
    assert.doesNotMatch(rules, /51821|hc-product/);
    assert.equal(rules.includes("51820"), side === "a");
    assert.match(
      rules,
      /iifname "eth1" ip saddr 10\.239\.1\.[23] ip daddr 10\.239\.1\.[23] udp dport 51822/,
    );
    assert.match(
      rules,
      /meta skuid \{ 0, 14, 18(, 20)? \} ip daddr 192\.0\.2\.5 tcp dport 443/,
    );
    if (side === "b")
      assert.match(rules, /meta skuid \{ 19 \} tcp dport 18447/);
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
    { staff: "127.0.0.1" },
    { b: { ...pair.b, privateIf: "hc-link" } },
    { a: { ...pair.a, users: { ...pair.a.users, ntp: 13 } } },
    { staffKey: pair.b.adminKey },
    { a: { ...pair.a, linkKey: pair.b.adminKey } },
    { b: { ...pair.b, linkKey: pair.a.linkKey } },
    { b: { ...pair.b, sshPin: pair.a.sshPin } },
    { a: { ...pair.a, privateIf: "eth0" } },
    { b: { ...pair.b, id: 1 } },
  ])
    assert.throws(() =>
      render(
        { ...pair, ...invalid },
        approved,
        "a",
        fingerprint({ ...pair, ...invalid }),
      ),
    );
});

test("T123 restricted setup pins redundant DNS and time without public HTTPS", () => {
  const setup = {
    ...pair,
    dns: ["192.0.2.3", "192.0.2.7", "2001:db8::3"],
    ntp: ["192.0.2.4", "2001:db8::4"],
    relay: null,
  };
  for (const side of ["a", "b"]) {
    const rules = render(setup, approved, side, fingerprint(setup))["host.nft"];
    const output = rules.split("chain output {")[1].split("\n");
    for (const rule of output)
      if (rule.includes("accept")) assert.doesNotMatch(rule, /\b443\b/);
    const egress = output.filter((line) => line.startsWith('oifname "eth0" '));
    assert.equal(egress.length, 9);
    for (const [list, user, ports] of [
      [setup.dns, 10, ["udp dport 53", "tcp dport 53"]],
      [setup.ntp, 11, ["udp dport 123"]],
    ]) {
      for (const ip of list)
        for (const port of ports)
          assert.ok(
            egress.includes(
              `oifname "eth0" meta skuid ${user} ${ip.includes(":") ? "ip6" : "ip"} daddr ${ip} ${port} accept`,
            ),
          );
    }
    assert.equal(
      (
        rules.match(/ip6 hoplimit 255 icmpv6 type .* icmpv6 code 0 accept/g) ??
        []
      ).length,
      2,
    );
    assert.doesNotMatch(rules, /hc-product|51821/);
    if (process.env.HC_PAIR_PARSE)
      writeFileSync(
        process.env.HC_PAIR_PARSE + "/closed-" + side + ".nft",
        rules,
        { flag: "wx", mode: 0o600 },
      );
  }
  const pin = fingerprint(setup);
  assert.throws(() =>
    render({ ...setup, dns: setup.dns.slice(1) }, approved, "a", pin),
  );
  for (const invalid of [
    [],
    ["192.0.2.3", "192.0.2.3"],
    ["::1"],
    ["fe80::1%eth0"],
    ["fc00::1"],
    ["2001:::"],
    ["2001:db8::3/64"],
    ["2001:db8:0::3"],
    ["2001:db8::3\n"],
    ["10.0.0.1"],
    ["::ffff:192.0.2.1"],
  ]) {
    for (const field of ["dns", "ntp"]) {
      const input = { ...setup, [field]: invalid };
      assert.throws(() => render(input, approved, "b", fingerprint(input)));
    }
  }
});
test("T123 topology and per-service rules are independently pinned", () => {
  const pin = fingerprint(pair);
  assert.throws(() =>
    render({ ...pair, staffKey: key(17) }, approved, "a", pin),
  );
  const files = render(pair, approved, "a", pin);
  const rules = files["host.nft"];
  assert.match(rules, /meta skuid 10 ip daddr 192.0.2.3 udp dport 53/);
  assert.match(rules, /ip daddr 127.0.0.2 tcp dport 443 meta skuid != .*drop/);
  assert.match(
    rules,
    /ip daddr 127\.0\.0\.1 tcp dport 8443 meta skuid != \d+ drop/,
  );
  assert.match(files["dnsmasq.conf"], /except-interface=lo/);
  assert.match(
    files["dnsmasq.conf"],
    /metrics\.hodeconnect\.internal,10\.238\.10\.1/,
  );
  assert.match(files["haproxy.cfg"], /use_backend metrics if staff_metrics/);
  assert.match(
    files["haproxy.cfg"],
    /server private_dashboard 10\.238\.30\.2:18449/,
  );
  assert.match(
    rules,
    /meta skuid \{ 13 \} tcp dport \{ 18443, 18444, 18449 \} accept/,
  );
  assert.doesNotMatch(files["haproxy.cfg"], /hc_products/);
});
test("T123 closed product handoff keeps dedicated management routes", () => {
  const f = fixture(),
    trust = f.trust;
  trust.root.domain = "panel.hodeconnect.internal";
  trust.root.issuer = "https://kimlik.hodeconnect.internal/realms/staff";
  const initial = f.build(0);
  trust.genesis = fingerprint(initial.decision);
  const data = f.build(1, inspect(initial, trust)).decision;
  data.products[0].plan.issuer = trust.root.issuer;
  data.assignments[0].identity.plan = fingerprint(data.products[0].plan);
  data.network.publicKey = key(23);
  data.network.peers[0].publicKey = key(24);
  const input = { ...pair, environment: "production" };
  const approved = fingerprint({
    ...common,
    environment: "production",
    nodes: { a: node(1), b: node(2) },
  });
  const product = { packet: f.signed(data), trust, digest: fingerprint(data) };
  const isolated = { ...input, relay: null };
  assert.throws(() =>
    render(isolated, approved, "a", fingerprint(isolated), product),
  );
  const alarm = alarmNetwork(input, ["1.1.1.1"]);
  const pin = fingerprint(alarm);
  const empty = { packet: initial, trust, digest: trust.genesis };
  assert.deepEqual(
    render(alarm, approved, "a", pin, empty),
    render(alarm, approved, "a", pin),
  );
  assert.throws(() =>
    render(alarm, approved, "a", pin, { ...empty, digest: product.digest }),
  );
  assert.throws(() => render(alarm, approved, "b", pin, empty));
  assert.throws(() => render(alarm, approved, "a", pin, product));
  const output = render(input, approved, "a", fingerprint(input), product);
  assert.match(output["host.nft"], /udp dport 51821 accept/);
  assert.match(output["host.nft"], /18443, 18444/);
  assert.match(output["haproxy.cfg"], /frontend hc_products/);
  assert.match(output["haproxy.cfg"], /listen directory_local/);
  assert.throws(() =>
    render(input, approved, "b", fingerprint(input), product),
  );
  assert.throws(() =>
    render(input, approved, "a", fingerprint(input), {
      ...product,
      digest: trust.genesis,
    }),
  );
  if (process.env.HC_PAIR_PARSE) {
    for (const [name, bytes] of Object.entries(output))
      writeFileSync(process.env.HC_PAIR_PARSE + "/pair-" + name, bytes, {
        flag: "wx",
        mode: 0o600,
      });
  }
});

test("T122 network input must preserve the reserved A and B addresses", () => {
  const nodes = { a: node(2), b: node(1) };
  const swapped = {
    ...pair,
    a: { ...pair.a, ...nodes.a },
    b: { ...pair.b, ...nodes.b },
  };
  assert.throws(() =>
    render(
      swapped,
      fingerprint({ ...common, nodes }),
      "a",
      fingerprint(swapped),
    ),
  );
});

test("T117 failed network rendering leaves no partially published files", (t) => {
  const root = realpathSync(mkdtempSync(tmpdir() + "/hc-render-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const target = root + "/network";
  const files = render(pair, approved, "a", fingerprint(pair));
  assert.throws(
    () => publishPair(target, { ...files, "../invalid": "refused" }),
    /Platform evidence/,
  );
  assert.deepEqual(readdirSync(root), []);
  publishPair(target, files);
  assert.throws(() => publishPair(target, files), /Platform evidence/);
  assert.deepEqual(readdirSync(target).sort(), Object.keys(files).sort());
});
test("T123 alarm-only egress pins the plan, exact IPv4 peers, signer and process", () => {
  // The address policy rejects documentation networks. Rendering is offline.
  const input = alarmNetwork(pair, ["1.1.1.1", "1.0.0.1"]);
  const pin = fingerprint(input);
  for (const side of ["a", "b"]) {
    const files = render(input, approved, side, pin);
    assert.deepEqual(JSON.parse(files["alarm.json"]), {
      side,
      uid: 50,
      relay: input.relay,
    });
    const rules = files["host.nft"];
    const output = rules.split("chain output {")[1];
    assert.deepEqual(
      output
        .split("\n")
        .filter((line) => line.includes("ct state established")),
      ["ct state established,related ct direction reply accept"],
    );
    const https = output
      .split("\n")
      .filter((line) => /\b443\b.* accept$/.test(line));
    assert.deepEqual(
      https,
      input.relay.ipv4.map(
        (ip) =>
          'oifname "eth0" meta skuid 50 ip daddr ' +
          ip +
          " tcp dport 443 accept",
      ),
    );
    const local =
      'oifname "lo" ip daddr 127.0.0.1 tcp dport 947 meta skuid != 20 drop';
    assert.equal(output.includes(local), side === "b");
    if (side === "b")
      assert.ok(output.indexOf(local) < output.indexOf('oifname "lo" accept'));
    assert.doesNotMatch(rules, /hc-product|51821/);
    if (process.env.HC_PAIR_PARSE)
      writeFileSync(
        process.env.HC_PAIR_PARSE + "/alarm-" + side + ".nft",
        rules,
        { flag: "wx", mode: 0o600 },
      );
  }
  const check = (c) => render(c, approved, "a", fingerprint(c));
  const change = (partial) => ({
    ...input,
    relay: { ...input.relay, ...partial },
  });
  assert.throws(() =>
    render(change({ ipv4: ["8.8.8.8"] }), approved, "a", pin),
  );
  for (const patch of [
    { host: "*.workers.dev" },
    { host: input.relay.host + "/path" },
    { host: "hc-pair-alerts.example.org" },
    { ipv4: [] },
    { ipv4: ["1.1.1.1", "1.1.1.1"] },
    { ipv4: ["::1"] },
    { ipv4: ["1.1.1.1", "10.0.0.1"] },
    { ipv4: ["169.254.169.254"] },
    { ipv4: ["127.0.0.1"] },
    { ipv4: ["224.0.0.1"] },
    { ipv4: ["1.1.1.0/24"] },
    { keys: { a: key(9), b: key(9) } },
    { keys: { a: key(1), b: key(10) } },
    { port: 444 },
  ])
    assert.throws(() => check(change(patch)));
  assert.throws(() => check({ ...input, b: pair.b }));
  assert.throws(() => check({ ...input, relay: null }));
  input.a.users.alarm = input.a.users.automation;
  assert.throws(() => check(input));
});
