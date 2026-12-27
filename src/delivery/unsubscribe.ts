import { z } from "zod";
import type { App } from "../access/registry.js";

// The service never follows the URL. Only canonical, pre-approved origins
// and one opaque path/query per individual recipient are carried in MIME.
const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const origin = String.raw`https://(?:${label}\.)+${label}`;
function canonical(value: string, originOnly = false) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      (originOnly
        ? u.origin === value
        : u.href === value && u.pathname !== "/") &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.origin.length <= 260
    );
  } catch {
    return false;
  }
}
export const origins = z
  .array(
    z
      .string()
      .max(260)
      .regex(new RegExp("^" + origin + "$"))
      .refine((s) => canonical(s, true)),
  )
  .min(1)
  .max(16)
  .optional();
export const oneClick = z.strictObject({
  url: z
    .string()
    .max(900)
    .regex(
      new RegExp(
        "^" +
          origin +
          String.raw`/(?!\?)(?:[A-Za-z0-9._~!$&'()*+,;=:@/?-]|%[a-fA-F0-9]{2})+$`,
      ),
    )
    .refine((s) => canonical(s)),
  oneClick: z.literal(true),
});
export function permitsUnsubscribe(route: App["route"], url: string) {
  return (
    "oneClickOrigins" in route &&
    !!route.oneClickOrigins &&
    oneClick.shape.url.safeParse(url).success &&
    route.oneClickOrigins.includes(new URL(url).origin)
  );
}
