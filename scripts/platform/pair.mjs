// Render a pair without opening a network socket or collecting any private key.
import { z } from "zod";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { hash, requireState } from "./inventory.mjs";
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
const iface = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,14}$/);
const machine = z.strictObject({
  id: z.int().positive(),
  name: z.string().regex(/^[a-zA-Z0-9-]{1,61}$/),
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
  a: machine,
  b: machine,
  admin: ip,
  staff: ip,
  staffKey: key,
  dns: ip,
  ntp: ip,
  relay: ip,
});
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
export function render(raw, approved, side) {
  const c = schema.parse(raw);
  z.enum(["a", "b"]).parse(side);
  const a = side === "a",
    x = c[side],
    other = a ? c.b : c.a;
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
      c.a.name !== c.b.name &&
      c.a.sshPin !== c.b.sshPin &&
      c.a.ip !== c.b.ip &&
      x.privateIf !== x.publicIf,
  );
  requireState(
    new Set([x.adminKey, x.linkKey, other.adminKey, other.linkKey, c.staffKey])
      .size === 5,
  );
  requireState(
    x.ip.startsWith("10.") &&
      !x.ip.startsWith("10.238.") &&
      x.ip.split(".").slice(0, 3).join(".") ===
        other.ip.split(".").slice(0, 3).join("."),
  );
  const own = "10.238.30." + (a ? "1" : "2"),
    peer = "10.238.30." + (a ? "2" : "1"),
    admin = "10.238.40." + (a ? "1" : "2");
  const inbound = a ? "18446, 18447, 18448" : "18443, 18444, 18445, 18446";
  const outbound = a ? "18443, 18444, 18445, 18446" : "18446, 18447, 18448";
  const local = 'iifname "' + x.publicIf + '" ';
  const nft = [
    "table inet hodeconnect",
    "flush table inet hodeconnect",
    "table inet hodeconnect {",
    "chain input {",
    " type filter hook input priority -10; policy drop;",
    " ct state invalid drop",
    ' iifname "lo" accept',
    local + "ip saddr " + c.admin + " udp dport 51823 accept",
    'iifname "hc-admin" ip saddr 10.238.40.10 ip daddr ' +
      admin +
      " tcp dport 22 accept",
    'iifname "hc-admin" ip saddr 10.238.40.10 ip daddr ' +
      admin +
      " icmp type echo-request accept",
    ...(a
      ? [
          local + "ip saddr " + c.staff + " udp dport 51820 accept",
          'iifname "hc-staff" ip saddr 10.238.10.2 ip daddr 10.238.10.1 tcp dport { 53, 443 } accept',
          'iifname "hc-staff" ip saddr 10.238.10.2 ip daddr 10.238.10.1 udp dport 53 accept',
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
    'oifname "lo" accept',
    "ct state established,related ct direction reply accept",
    'oifname "' +
      x.privateIf +
      '" ip saddr ' +
      x.ip +
      " ip daddr " +
      other.ip +
      " udp sport 51822 udp dport 51822 accept",
    'oifname "hc-link" ip saddr ' +
      own +
      " ip daddr " +
      peer +
      " tcp dport { " +
      outbound +
      " } accept",
    "ip daddr " + c.dns + " udp dport 53 accept",
    "ip daddr " + c.dns + " tcp dport 53 accept",
    "ip daddr " + c.ntp + " udp dport 123 accept",
    "meta skuid 0 ip daddr " + c.relay + " tcp dport 443 accept",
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
    "hc-admin.conf": tunnel(admin, "10.238.40.10", 51823, x.adminKey),
  };
  if (a) {
    files["hc-staff.conf"] = tunnel(
      "10.238.10.1",
      "10.238.10.2",
      51820,
      c.staffKey,
    );
    files["haproxy.cfg"] = execFileSync(
      "/bin/bash",
      ["infra/host/management.sh", "haproxy"],
      { encoding: "utf8" },
    );
    files["haproxy.cfg"] +=
      "\nlisten directory_local\n  bind 127.0.0.2:443\n  server directory 10.238.30.2:18444\n";
    files["dnsmasq.conf"] =
      "interface=hc-staff\nbind-dynamic\nno-resolv\nno-hosts\nlocal=/hodeconnect.internal/\nhost-record=panel.hodeconnect.internal,kimlik.hodeconnect.internal,10.238.10.1\n";
  }
  return files;
}
if (import.meta.main) {
  const [source, approved, side, out] = process.argv.slice(2);
  try {
    const files = render(decode(protectedFile(source)), approved, side);
    mkdirSync(out, { mode: 0o700 });
    for (const [name, text] of Object.entries(files))
      writeFileSync(out + "/" + name, text, { mode: 0o600, flag: "wx" });
    console.log(fingerprint(files));
  } catch {
    console.error("Pair rendering refused");
    process.exitCode = 1;
  }
}
