import { spawn } from "node:child_process";
import type { Pool } from "pg";
import { scope, type App } from "../access/registry.js";
import type { Vault } from "../access/vault.js";

// Move a failed file to the back of the queue on the next pass.
const delayed = new Map<string, string>();
// Local qualification. Only the synthetic combined login has read + state
// update privileges. Never grant the API the ability to approve its uploads.
export function scan(bytes: Buffer) {
  return new Promise<boolean>((resolve, reject) => {
    const child = spawn("/usr/bin/clamscan", ["--no-summary", "-"], {
      stdio: ["pipe", "ignore", "ignore"],
      timeout: 15000,
      killSignal: "SIGKILL",
      // A file scanner never needs service credentials or database settings.
      env: { LANG: "C" },
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0 || code === 1) resolve(code === 0);
      else reject(new Error("Scanner unavailable"));
    });
    child.stdin.on("error", reject);
    child.stdin.end(bytes);
  });
}
export async function inspect(
  pool: Pool,
  app: App,
  vault: Vault,
  check = scan,
) {
  if (app.route.type !== "sink" || !app.messaging?.assets) return;
  const s = scope(app);
  async function scoped(sql: string, args: unknown[]) {
    const db = await pool.connect();
    let discard = false;
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      const result = await db.query(sql, [s, ...args]);
      await db.query("commit");
      return result.rows[0];
    } catch (err) {
      try {
        await db.query("rollback");
      } catch {
        discard = true;
      }
      throw err;
    } finally {
      db.release(discard);
    }
  }
  const row = await scoped(
    "select id,payload,version from hm_asset where scope=$1 and state='quarantine' and expires>clock_timestamp() order by (id<=$2),id limit 1",
    [delayed.get(s) ?? ""],
  );
  if (!row) {
    delayed.delete(s);
    return;
  }
  delayed.set(s, row.id);
  const f = vault.open(s, row.id, row.payload, row.version) as { data: string };
  const clean = await check(Buffer.from(f.data, "base64"));
  return scoped(
    "update hm_asset set state=$3 where scope=$1 and id=$2 and payload=$4 and state='quarantine' and expires>clock_timestamp() returning state",
    [row.id, clean ? "ready" : "revoked", row.payload],
  );
}
