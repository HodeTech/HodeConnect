import { observeConnectionLoss } from "./access/database.js";
import { databaseBinding } from "./access/keys.js";
import { protectedFile } from "./access/tls.js";
import { Pool } from "pg";
import { decode } from "./shared/json.js";
import { registry } from "./access/registry.js";
import { control } from "./access/control.js";

async function main() {
  const { HM_CONTROL_DB, HM_REGISTRY } = process.env;
  if (!HM_CONTROL_DB || !HM_REGISTRY) throw Error();
  const apps = registry(decode(protectedFile(HM_REGISTRY, 1048576)));
  const pool = new Pool({
    connectionString: databaseBinding(HM_CONTROL_DB),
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
main().catch(() => {
  console.error(
    "Control failed. Check operator role, scope and arguments. Read status before retrying any change.",
  );
  process.exitCode = 1;
});
