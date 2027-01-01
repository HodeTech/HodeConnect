// Render a pair without opening a network socket or collecting any private key.
import { alarmPolicy, isAlarm } from "./alarm-policy.mjs";
import { vpn, productSubnet } from "./vpn.mjs";
import { z } from "zod";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  renameSync,
  realpathSync,
  lstatSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { readTrust } from "./apply.mjs";
import {
  candidate,
  history,
  hash,
  requireState,
  inspect,
} from "./inventory.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
const key = z
  .string()
  .regex(/^[a-zA-Z0-9+/]{43}=$/)
  .refine(
    (x) =>
      Buffer.from(x, "base64").toString("base64") === x &&
      Buffer.from(x, "base64").some(Boolean),
  );
const ip = z.ipv4();
const publicIp = ip.refine((value) => {
  const [a, b] = value.split(".").map(Number);
  return (
    a > 0 &&
    a < 224 &&
    ![10, 127].includes(a) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && b === 168) &&
    !(a === 100 && b >= 64 && b < 128)
  );
});
// Keep signed legacy IPv4 plans byte-for-byte stable. New lists contain
// canonical literals only, so the pinned values are the ones nft will use.
const globalV6 = z
  .ipv6()
  .pipe(
    z
      .string()
      .refine(
        (v) =>
          /^[23][0-9a-f]{3}:[0-9a-f:]+$/.test(v) &&
          new URL("https://[" + v + "]").hostname === "[" + v + "]",
      ),
  );
const destinations = z.union([
  publicIp,
  z
    .array(z.union([publicIp, globalV6]))
    .nonempty()
    .refine((list) => new Set(list).size === list.length),
]);
const uid = z.int().positive().max(65534);
const users = z.strictObject({
  resolver: uid,
  ntp: uid,
  archive: uid,
  edge: uid,
  automation: uid,
  monitor: uid,
  alarm: uid.optional(),
});

const iface = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,14}$/)
  .refine((name) => name !== "lo" && !name.startsWith("hc-"));
const machine = z.strictObject({
  id: z.int().positive(),
  name: z.string().regex(/^[a-zA-Z][a-zA-Z0-9-]{0,60}$/),
  ip,
  publicIf: iface,
  privateIf: iface,
  adminKey: key,
  linkKey: key,
  sshPin: hash,
});
const schema = z.strictObject({
  project: z.string().regex(/^[1-9]\d{0,17}$/),
  environment: z.enum(["staging", "production"]),
  location: z.enum(["hel1", "nbg1", "fsn1"]),
  a: machine.extend({ users: users.extend({ panel: uid, sync: uid }) }),
  b: machine.extend({
    users: users.extend({
      vaultArchive: uid,
      prometheus: uid,
      alertmanager: uid,
    }),
  }),
  admin: publicIp,
  staff: publicIp,
  staffKey: key,
  dns: destinations,
  ntp: destinations,
  relay: z.union([publicIp, alarmPolicy]).nullable(),
});
function infrastructureRules(external, c, u) {
  const rules = [];
  let v6 = false;
  function allow(user, addresses, ports) {
    for (const address of [addresses].flat()) {
      const ipv6 = address.includes(":");
      v6 ||= ipv6;
      const family = ipv6 ? " ip6 daddr " : " ip daddr ";
      for (const port of ports)
        rules.push(
          external +
            "meta skuid " +
            user +
            family +
            address +
            " " +
            port +
            " accept",
        );
    }
  }
  allow(u.resolver, c.dns, ["udp dport 53", "tcp dport 53"]);
  allow(u.ntp, c.ntp, ["udp dport 123"]);
  if (isAlarm(c.relay)) {
    allow(u.alarm, c.relay.ipv4, ["tcp dport 443"]);
  } else if (c.relay !== null) {
    const ids = [0, u.automation, u.monitor];
    if (u.alertmanager !== undefined) ids.push(u.alertmanager);
    allow("{ " + ids.join(", ") + " }", c.relay, ["tcp dport 443"]);
  }
  const neighbor = v6
    ? [
        "ip6 hoplimit 255 icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert } icmpv6 code 0 accept",
      ]
    : [];
  return { rules, neighbor };
}
function tunnel(own, other, port, pub, endpoint) {
  return [
    "[Interface]",
    "Address = " + own + "/32",
    "ListenPort = " + port,
    "PostUp = wg set %i private-key /run/hc-wireguard/%i.key",
    "",
    "[Peer]",
    "PublicKey = " + pub,
    "AllowedIPs = " + other + "/32",
    ...(endpoint
      ? ["Endpoint = " + endpoint + ":" + port, "PersistentKeepalive = 25"]
      : []),
    "",
  ].join("\n");
}
function infrastructureKeys(c) {
  return new Set([
    c.staffKey,
    c.a.adminKey,
    c.b.adminKey,
    c.a.linkKey,
    c.b.linkKey,
  ]);
}
// The infrastructure and operational pins must originate outside this input.
// A populated handoff re-renders only the product additions. Never substitute
// the legacy single-host firewall returned by productNetwork().
function productWiring(c, product) {
  if (!product) return null;
  const { packet, trust, digest } = product;
  const installed = inspect(packet, trust);
  requireState(
    installed.digest === hash.parse(digest) &&
      trust.root.project === c.project &&
      trust.root.region === c.location &&
      trust.root.environment === c.environment &&
      trust.root.domain === "panel.hodeconnect.internal" &&
      trust.root.issuer === "https://kimlik.hodeconnect.internal/realms/staff",
  );
  const n = installed.decision.network;
  if (n) {
    const forbidden = infrastructureKeys(c);
    requireState(
      !forbidden.has(n.publicKey) &&
        !n.peers.some((p) => forbidden.has(p.publicKey)),
    );
  }
  return installed.wiring;
}
function verifyPair(c, approved) {
  const nodes = Object.fromEntries(
    ["a", "b"].map((k) => [k, { id: c[k].id, name: c[k].name, ip: c[k].ip }]),
  );
  requireState(
    fingerprint({
      environment: c.environment,
      project: c.project,
      location: c.location,
      nodes,
    }) === hash.parse(approved),
  );
  requireState(
    c.a.id !== c.b.id &&
      c.a.name.toLowerCase() !== c.b.name.toLowerCase() &&
      c.a.sshPin !== c.b.sshPin &&
      c.a.ip !== c.b.ip &&
      [c.a, c.b].every(
        (m) =>
          m.privateIf !== m.publicIf &&
          new Set(Object.values(m.users)).size === Object.keys(m.users).length,
      ),
  );
  const keys = infrastructureKeys(c);
  requireState(keys.size === 5);
  const alarm = isAlarm(c.relay);
  requireState(
    [c.a, c.b].every((m) => (m.users.alarm !== undefined) === alarm),
  );
  if (alarm)
    requireState(Object.values(c.relay.keys).every((pub) => !keys.has(pub)));
  requireState(
    /^10[.](?!238[.])\d+[.]1[.]2$/.test(c.a.ip) &&
      c.b.ip === c.a.ip.slice(0, -1) + "3",
  );
}
export function render(raw, approved, side, networkPin, product) {
  const c = schema.parse(raw);
  z.enum(["a", "b"]).parse(side);
  requireState(fingerprint(c) === hash.parse(networkPin));
  requireState(!product || (side === "a" && c.relay !== null));
  verifyPair(c, approved);
  const wiring = productWiring(c, product);
  const alarm = isAlarm(c.relay);
  requireState(!alarm || !wiring);
  const a = side === "a",
    x = c[side],
    other = a ? c.b : c.a;
  const own = a ? vpn.app : vpn.operations,
    peer = a ? vpn.operations : vpn.app,
    admin = a ? vpn.adminA : vpn.adminB;
  const adminInput = `iifname "hc-admin" ip saddr ${vpn.operator} ip daddr ${admin}`;
  const staffInput = `iifname "hc-staff" ip saddr ${vpn.staff} ip daddr ${vpn.panel}`;
  const inbound = a
    ? "18446, 18447, 18448"
    : "18443, 18444, 18445, 18446, 18449";
  const u = x.users;
  const set = (xs) => "{ " + xs.join(", ") + " }";
  const inter = (ids, port) =>
    'oifname "hc-link" ip saddr ' +
    own +
    " ip daddr " +
    peer +
    " meta skuid " +
    set(ids) +
    " tcp dport " +
    port +
    " accept";
  const outbound = a
    ? [
        inter([u.edge], "{ 18443, 18444, 18449 }"),
        inter([u.automation], 18445),
        inter([u.archive], 18446),
      ]
    : [
        inter([u.archive, u.vaultArchive], 18446),
        inter([u.prometheus], 18447),
        inter([u.automation], 18448),
      ];
  const external = 'oifname "' + x.publicIf + '" ';
  const { rules, neighbor } = infrastructureRules(external, c, u);

  const local = 'iifname "' + x.publicIf + '" ';
  const nft = [
    "table inet hodeconnect",
    "flush table inet hodeconnect",
    "table inet hodeconnect {",
    "chain input {",
    " type filter hook input priority -10; policy drop;",
    " ct state invalid drop",
    ' iifname "lo" accept',
    ...neighbor.map((rule) => local + rule),
    ...(wiring
      ? [
          local +
            "ip saddr " +
            set(wiring.cloudIngress.source_ips) +
            " udp dport 51821 accept",
          'iifname "hc-product" ip saddr ' +
            set(wiring.clients.map((x) => x.address)) +
            ` ip daddr ${productSubnet(1)} tcp dport 443 accept`,
        ]
      : []),
    local + "ip saddr " + c.admin + " udp dport 51823 accept",
    adminInput + " tcp dport 22 accept",
    adminInput + " icmp type echo-request accept",
    ...(a
      ? [
          local + "ip saddr " + c.staff + " udp dport 51820 accept",
          staffInput + " tcp dport { 53, 443 } accept",
          staffInput + " udp dport 53 accept",
        ]
      : []),
    'iifname "' +
      x.privateIf +
      '" ip saddr ' +
      other.ip +
      " ip daddr " +
      x.ip +
      " udp dport 51822 accept",
    'iifname "hc-link" ip saddr ' +
      peer +
      " ip daddr " +
      own +
      " tcp dport { " +
      inbound +
      " } accept",
    "ct state established,related ct direction reply accept",
    'iifname { "' +
      x.privateIf +
      '", "' +
      x.publicIf +
      '" } udp sport 67 udp dport 68 accept',
    "}",
    "chain forward { type filter hook forward priority -10; policy drop; }",
    "chain output {",
    " type filter hook output priority -10; policy drop;",
    ...(a
      ? [
          'oifname "lo" ip daddr 127.0.0.1 tcp dport 8443 meta skuid != ' +
            u.edge +
            " drop",
          'oifname "lo" ip daddr 127.0.0.2 tcp dport 443 meta skuid != ' +
            set([u.panel, u.sync]) +
            " drop",
        ]
      : []),
    ...(alarm && !a
      ? [
          'oifname "lo" ip daddr 127.0.0.1 tcp dport 947 meta skuid != ' +
            u.alertmanager +
            " drop",
        ]
      : []),
    'oifname "lo" accept',
    "ct state established,related ct direction reply accept",
    'oifname "' +
      x.privateIf +
      '" ip saddr ' +
      x.ip +
      " ip daddr " +
      other.ip +
      " udp sport 51822 udp dport 51822 accept",
    ...outbound,
    ...neighbor.map((rule) => external + rule),
    ...rules,
    'oifname { "' +
      x.privateIf +
      '", "' +
      x.publicIf +
      '" } udp sport 68 udp dport 67 accept',
    "}",
    "}",
    "",
  ].join("\n");
  const files = {
    "host.nft": nft,
    "hc-link.conf": tunnel(own, peer, 51822, other.linkKey, other.ip),
    "hc-admin.conf": tunnel(admin, vpn.operator, 51823, x.adminKey),
  };
  if (a) {
    files["hc-staff.conf"] = tunnel(vpn.panel, vpn.staff, 51820, c.staffKey);
    files["haproxy.cfg"] = execFileSync(
      "/bin/bash",
      [
        fileURLToPath(
          new URL("../../infra/host/management.sh", import.meta.url),
        ),
        "haproxy",
      ],
      { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } },
    );
    requireState(
      files["haproxy.cfg"].includes(
        "  tcp-request content reject\n  use_backend identity if staff_identity",
      ),
    );
    files["haproxy.cfg"] = files["haproxy.cfg"].replace(
      "  tcp-request content reject",
      "  acl staff_metrics req.ssl_sni -i metrics.hodeconnect.internal\n  tcp-request content accept if { req.ssl_hello_type 1 } staff_metrics\n  tcp-request content reject\n  use_backend metrics if staff_metrics",
    );
    files["haproxy.cfg"] +=
      "\nbackend metrics\n  server private_dashboard " +
      vpn.operations +
      ":18449\n";
    files["haproxy.cfg"] +=
      "\nlisten directory_local\n  bind 127.0.0.2:443\n  server directory " +
      vpn.operations +
      ":18444\n";
    if (wiring) {
      files["haproxy.cfg"] += wiring.tcp;
      files["hc-product.conf"] = wiring.gateway;
      files["cloud-ingress.json"] = JSON.stringify(wiring.cloudIngress);
    }
    files["dnsmasq.conf"] =
      "interface=hc-staff\nexcept-interface=lo\nbind-dynamic\nno-resolv\nno-hosts\nlocal=/hodeconnect.internal/\nhost-record=panel.hodeconnect.internal,kimlik.hodeconnect.internal,metrics.hodeconnect.internal," +
      vpn.panel +
      "\n";
  }
  if (alarm)
    files["alarm.json"] =
      JSON.stringify({ side, uid: u.alarm, relay: c.relay }) + "\n";
  return files;
}
// Use a new destination in a private parent. Only the unique directory
// created by this invocation is eligible for cleanup.
export function publishPair(out, files) {
  const dir = dirname(resolve(out)),
    stat = lstatSync(dir);
  requireState(
    realpathSync(dir) === dir &&
      stat.uid === process.getuid() &&
      !(stat.mode & 0o077),
  );
  const tmp = mkdtempSync(dir + "/.hc-pair-");
  try {
    for (const [name, text] of Object.entries(files)) {
      requireState(/^[a-z][a-z0-9.-]+$/.test(name));
      writeFileSync(tmp + "/" + name, text, {
        mode: 0o600,
        flag: "wx",
        flush: true,
      });
    }
    requireState(!lstatSync(out, { throwIfNoEntry: false }));
    renameSync(tmp, out);
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}
if (import.meta.main) {
  const [source, approved, side, out, networkPin, digest] =
    process.argv.slice(2);
  try {
    requireState([7, 8].includes(process.argv.length));
    let product;
    if (digest !== undefined) {
      const { read, trust } = readTrust("/etc/hc/inventory");
      requireState(
        trust.network === networkPin &&
          trust.pair === approved &&
          read("candidate-digest.json") === digest,
      );
      const current = hash.parse(read("current.json"));
      const prior = history(
        read("history/" + current + ".json"),
        trust,
        current,
      );
      const packet = read("candidate.json");
      const now = Date.now();
      const { next } = candidate(
        packet,
        trust,
        prior,
        now,
        now >= packet.decision.until ? read("continuation.json") : undefined,
      );
      requireState(next.digest === digest);
      product = { packet, trust, digest };
    }
    const files = render(
      decode(protectedFile(source)),
      approved,
      side,
      networkPin,
      product,
    );
    publishPair(out, files);
    console.log(fingerprint(files));
  } catch {
    console.error("Pair rendering refused");
    process.exitCode = 1;
  }
}
