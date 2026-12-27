// Run from the independently provisioned release controller with no
// signing key, product token or provider credentials.
import { Pool } from "pg";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { protectedFile } from "../dist/src/access/tls.js";
import { privateDatabase } from "../dist/src/access/keys.js";
import { registry } from "../dist/src/access/registry.js";
import { installBinding, publishBinding } from "../dist/src/access/binding.js";
import { decode } from "../dist/src/shared/json.js";
import { z } from "zod";
async function publish() {
  const dir = process.env.HC_PUBLISH_DIR;
  if (!dir?.startsWith("/")) throw new Error("Invalid publish-binding state");
  const read = (name) =>
    protectedFile(join(dir, name), name === "registry" ? 1048576 : 65536);
  const pin = z
    .strictObject({
      epoch: z.int().positive(),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      database: z.string(),
      host: z.string(),
    })
    .parse(decode(read("decision")));
  const apps = registry(decode(read("registry")));
  if (apps.length !== 1) throw new Error("Invalid publish-binding state");
  const app = apps[0];
  if (!process.env.HC_BINDING_ROOT) throw new Error("Missing binding root pin");
  const signed = installBinding(
    app,
    decode(read("binding.json")),
    read("root.pem").toString(),
    read("issuer.pem").toString(),
    pin.epoch,
    createHash("sha256").update(read("ca.pem")).digest("hex"),
    { expectedRoot: process.env.HC_BINDING_ROOT },
  );
  const connectionString = privateDatabase(dir);
  const uri = new URL(connectionString);
  if (
    signed.digest !== pin.digest ||
    uri.username !== "hm_platform" ||
    uri.pathname !== "/" + pin.database ||
    uri.hostname !== pin.host ||
    uri.searchParams.get("sslmode") !== "verify-full"
  )
    throw new Error("Invalid publish-binding state");
  const db = new Pool({
    connectionString,
    max: 1,
    statement_timeout: 5000,
    connectionTimeoutMillis: 3000,
  });
  try {
    await publishBinding(db, app);
  } finally {
    await db.end();
  }
  console.log("Generation recorded", signed.leaf.generation);
}
try {
  await publish();
} catch {
  console.error("Publication held. Reconcile the primary before retry.");
  process.exitCode = 1;
}
