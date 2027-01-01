import { writeFileSync, lstatSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { requireState } from "./inventory.mjs";
import { hostPattern, validPublicKey } from "./alarm-wire.mjs";

const key = z.string().refine(validPublicKey);
const setup = z.strictObject({
  mode: z.enum(["probe", "armed"]),
  host: z.string().regex(hostPattern),
  keys: z.strictObject({ a: key, b: key }),
  from: z.email(),
  to: z.email(),
  until: z.int().positive().optional(),
});
export function workerConfig(input, now = Date.now()) {
  const off = input?.mode === "off";
  const { mode, host, keys, from, to, until } = off
    ? z.strictObject({ mode: z.literal("off") }).parse(input)
    : setup.parse(input);
  if (!off) {
    requireState(keys.a !== keys.b && from !== to);
    requireState(
      mode === "probe"
        ? until > now && until <= now + 600000
        : until === undefined,
    );
  }
  return {
    name: "hc-pair-alerts",
    main: fileURLToPath(
      new URL("../../infra/monitoring/receiver.mjs", import.meta.url),
    ),
    compatibility_date: "2026-12-01",
    workers_dev: mode !== "off",
    preview_urls: false,
    observability: { enabled: false },
    vars:
      mode === "off"
        ? { MODE: mode }
        : {
            MODE: mode,
            HOST: host,
            KEY_A: keys.a,
            KEY_B: keys.b,
            FROM: from,
            TO: to,
            ...(until ? { UNTIL: until } : {}),
          },
    durable_objects: { bindings: [{ name: "PAIR", class_name: "PairInbox" }] },
    migrations: [{ tag: "pair-v1", new_sqlite_classes: ["PairInbox"] }],
    send_email:
      mode === "off"
        ? []
        : [
            {
              name: "MAIL",
              destination_address: to,
              allowed_sender_addresses: [from],
            },
          ],
    triggers: { crons: mode === "armed" ? ["* * * * *"] : [] },
  };
}
function create(input, output) {
  const parent = dirname(resolve(output));
  const s = lstatSync(parent);
  requireState(
    s.uid === process.getuid() &&
      s.isDirectory() &&
      !(s.mode & 0o077) &&
      realpathSync(parent) === parent,
  );
  const config = workerConfig(JSON.parse(protectedFile(resolve(input), 4096)));
  writeFileSync(output, JSON.stringify(config, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
}
if (import.meta.main)
  try {
    requireState(process.argv.length === 4);
    create(...process.argv.slice(2));
  } catch {
    console.error(
      "Alarm config refused. Check private input, mode and new output path.",
    );
    process.exitCode = 1;
  }
