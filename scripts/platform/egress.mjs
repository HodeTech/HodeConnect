import { z } from "zod";
import { hostPattern, validPublicKey } from "./alarm-wire.mjs";

// The legacy pair also accepts documentation networks for offline fixtures.
export const publicIp = z.ipv4().refine((value) => {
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

// Exclude reserved and documentation /24s plus the 198.18/15 benchmark range
// from real alarm destinations, without changing existing signed plans.
const reserved24 = new Set([
  "192.0.0",
  "192.0.2",
  "192.88.99",
  "198.51.100",
  "203.0.113",
]);
const alarmAddress = publicIp.refine((value) => {
  const [a, b, c] = value.split(".");
  return (
    !reserved24.has([a, b, c].join(".")) &&
    !(a === "198" && ["18", "19"].includes(b))
  );
});
const pub = z.string().refine(validPublicKey);
export const alarmPolicy = z.strictObject({
  profile: z.literal("alarm-v1"),
  host: z.string().regex(hostPattern),
  ipv4: z
    .array(alarmAddress)
    .min(1)
    .max(4)
    .refine((ips) => new Set(ips).size === ips.length),
  keys: z.strictObject({ a: pub, b: pub }).refine((keys) => keys.a !== keys.b),
});
export const isAlarm = (x) => x?.profile === "alarm-v1";
