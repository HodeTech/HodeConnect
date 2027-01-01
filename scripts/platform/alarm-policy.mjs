import { z } from "zod";
import { BlockList } from "node:net";
import { hostPattern, validPublicKey } from "./alarm-wire.mjs";

// Default deny non-global destinations, including documentation and benchmark networks.
const special = new BlockList();
for (const prefix of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [ip, bits] = prefix.split("/");
  special.addSubnet(ip, Number(bits));
}
const pub = z.string().refine(validPublicKey);
export const alarmPolicy = z.strictObject({
  profile: z.literal("alarm-v1"),
  host: z.string().regex(hostPattern),
  ipv4: z
    .array(z.ipv4().refine((ip) => !special.check(ip)))
    .min(1)
    .max(4)
    .refine((ips) => new Set(ips).size === ips.length),
  keys: z.strictObject({ a: pub, b: pub }).refine((keys) => keys.a !== keys.b),
});
export const isAlarm = (x) => x?.profile === "alarm-v1";
