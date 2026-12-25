import { observeConnectionLoss } from "./access/database.js";
import { databaseBinding } from "./access/keys.js";
import { protectedFile } from "./access/tls.js";
import { Pool } from "pg";
import { decode } from "./shared/json.js";
import { registry } from "./access/registry.js";
import { control } from "./access/control.js";

async function main() {
  if (Object.keys(process.env).some((key) => key.startsWith("HM_"))) {
    console.error(
      "Legacy environment rejected. Migrate all service settings to HC_*.",
    );
    process.exitCode = 1;
    return;
  }
  const { HC_CONTROL_DB, HC_REGISTRY } = process.env;
  if (!HC_CONTROL_DB || !HC_REGISTRY)
    throw new Error("Missing control configuration");
  const apps = registry(decode(protectedFile(HC_REGISTRY, 1048576)));
  const pool = new Pool({
    connectionString: databaseBinding(HC_CONTROL_DB),
    max: 1,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
  observeConnectionLoss(pool, () =>
    console.error("Control connection interrupted"),
  );
  try {
    console.log(
      JSON.stringify(await control(pool, apps, process.argv.slice(2)), null, 2),
    );
  } finally {
    await pool.end();
  }
}
try {
  await main();
} catch {
  console.error(
    "Control failed. Check operator role, scope and arguments. Read status before retrying any change.",
  );
  process.exitCode = 1;
}
