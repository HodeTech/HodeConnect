// Render only from independently pinned installation inputs. No network
// operations, SSH credentials or WireGuard private keys in this process.
import { readFileSync } from "node:fs";
import { z } from "zod";
import { fullScope, fingerprint } from "../dist/src/platform/plan.js";
const wg = z
  .string()
  .regex(/^[A-Za-z0-9+/]{43}=$/)
  .refine((x) => {
    const b = Buffer.from(x, "base64");
    return b.toString("base64") === x && b.some((v) => v !== 0);
  });
const ipv4 = z.ipv4().refine((s) => {
  const [first, second] = s.split(".").map(Number);
  return (
    first > 0 &&
    first < 224 &&
    ![10, 127].includes(first) &&
    !(first === 169 && second === 254) &&
    !(first === 172 && second >= 16 && second <= 31) &&
    !(first === 192 && second === 168) &&
    !(first === 100 && second >= 64 && second < 128)
  );
});
const network = z.strictObject({
  endpoint: ipv4,
  publicKey: wg,
  peers: z
    .array(
      z.strictObject({
        scope: z.string(),
        peer: z.ipv4(),
        address: ipv4,
        publicKey: wg,
      }),
    )
    .min(1)
    .max(31),
});
export function productNetwork(group, input) {
  const n = network.parse(input);
  const entries = z
    .array(
      z.strictObject({
        scope: fullScope,
        peer: z
          .ipv4()
          .refine(
            (p) =>
              p.startsWith("10.238.20.") &&
              Number(p.split(".")[3]) >= 2 &&
              Number(p.split(".")[3]) <= 254,
          ),
        host: z.hostname(),
      }),
    )
    .parse(
      group.plan.entries.map(({ scope, peer, host }) => ({
        scope,
        peer,
        host,
      })),
    );
  for (const key of ["scope", "peer", "host"])
    if (new Set(entries.map((e) => e[key])).size !== entries.length)
      throw new Error("Duplicate product assignment");
  const keys = new Set([n.publicKey]);
  if (entries.length !== n.peers.length)
    throw new Error("Missing product peer");
  const lines = [
    "[Interface]",
    "Address = 10.238.20.1/32",
    "ListenPort = 51821",
    "PostUp = wg set %i private-key /run/hc-wireguard/%i.key",
  ];
  const clients = entries.map((e) => {
    const p = n.peers.find((p) => p.scope === e.scope && p.peer === e.peer);
    if (!p || p.address === n.endpoint || keys.has(p.publicKey))
      throw new Error("Peer mismatch");
    keys.add(p.publicKey);
    lines.push(
      "",
      "[Peer]",
      "PublicKey = " + p.publicKey,
      "AllowedIPs = " + p.peer + "/32",
    );
    return {
      scope: e.scope,
      address: p.peer + "/32",
      localDns: "10.238.20.1 " + e.host,
      peer: [
        "[Peer]",
        "PublicKey = " + n.publicKey,
        "Endpoint = " + n.endpoint + ":51821",
        "AllowedIPs = 10.238.20.1/32",
        "PersistentKeepalive = 25",
      ].join("\n"),
    };
  });
  // Preserve the canonical text order of previously signed configurations.
  const addresses = [...new Set(n.peers.map((p) => p.address))].sort((a, b) =>
    Buffer.compare(Buffer.from(a), Buffer.from(b)),
  );
  const set = (xs) => "{ " + xs.join(", ") + " }";
  const nft = readFileSync(
    new URL("../infra/host/hc.nft", import.meta.url),
    "utf8",
  )
    .replaceAll("$product_peer", set(addresses))
    .replace("10.238.20.2", set(entries.map((e) => e.peer)))
    .replace(
      "# The full template also requires product_peer (IPv4). Only the generated\n# management-only configuration omits it.",
      "# Product addresses pinned to this release.",
    );
  if (
    !nft.includes("ip saddr " + set(addresses) + " udp dport 51821") ||
    !nft.includes(
      'iifname "hc-product" ip saddr ' +
        set(entries.map((e) => e.peer)) +
        " ip daddr 10.238.20.1 tcp dport 443",
    )
  )
    throw new Error("Firewall template mismatch");
  return {
    gateway: lines.join("\n") + "\n",
    clients,
    nft,
    cloudIngress: {
      direction: "in",
      protocol: "udp",
      port: "51821",
      source_ips: addresses.map((x) => x + "/32"),
    },
    // HAProxy rejects a configuration whose last line lacks a newline.
    tcp: group.plan.tcp + "\n",
    resources: group.plan.connections,
    revision: fingerprint(n),
  };
}
