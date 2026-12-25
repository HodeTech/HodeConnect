import { join } from "node:path";
import { z } from "zod";
import { decode } from "../shared/json.js";
import { protectedFile } from "./tls.js";
import { Vault } from "./vault.js";
const material = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/)
  .refine((x) => Buffer.from(x, "base64url").toString("base64url") === x);
const manifest = z.strictObject({
  current: z.int().positive().max(2147483647),
  keys: z.record(
    z
      .string()
      .regex(/^[1-9]\d{0,9}$/)
      .refine((n) => Number(n) <= 2147483647),
    material,
  ),
});
export function mountedVault(dir: string, intake = false) {
  if (intake)
    return Vault.forIntake(
      z
        .record(
          z.string(),
          z.strictObject({
            check: material,
            recipient: material,
            binding: material,
          }),
        )
        .parse(decode(protectedFile(join(dir, "intake.json"), 1048576))),
    );
  const lookup = material.parse(
    protectedFile(join(dir, "lookup")).toString("utf8").trim(),
  );
  const root = Buffer.from(lookup, "base64url");
  const { current, keys } = manifest.parse(
    decode(protectedFile(join(dir, "payload.json"))),
  );
  const values = Object.values(keys);
  if (
    !keys[String(current)] ||
    values.length > 8 ||
    new Set([lookup, ...values]).size !== values.length + 1
  )
    throw new Error("Invalid key inventory");
  return new Vault(
    root,
    current,
    new Map(
      Object.entries(keys).map(([n, value]) => [
        Number(n),
        Buffer.from(value, "base64url"),
      ]),
    ),
  );
}

// Supply the exact connection material for one process from its own mount.
// Restrict URI options so host and TLS policy have one source of truth.
export function privateDatabase(dir: string) {
  const value = protectedFile(join(dir, "database")).toString("utf8").trim();
  return databaseBinding(value);
}
export function databaseBinding(value: string) {
  const uri = new URL(value);
  if (
    !["postgres:", "postgresql:"].includes(uri.protocol) ||
    !uri.hostname ||
    !uri.username ||
    uri.hash ||
    !/^\/[A-Za-z0-9_-]+$/.test(uri.pathname) ||
    [...uri.searchParams.keys()].some(
      (k) =>
        !["sslmode", "sslrootcert"].includes(k) ||
        uri.searchParams.getAll(k).length !== 1,
    ) ||
    ((!["127.0.0.1", "[::1]"].includes(uri.hostname) || uri.search) &&
      uri.searchParams.get("sslmode") !== "verify-full")
  )
    throw new Error("Expected a private database binding");
  return value;
}
