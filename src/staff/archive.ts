import type { Pool } from "pg";
import { lock, tx } from "./common.js";
// The archive writer owns its media. A retry must compare bytes for an existing sequence.
export async function archive(
  pool: Pool,
  generation: string,
  put: (seq: string, record: Buffer) => Promise<void>,
) {
  return tx(pool, async (db) => {
    await lock(db);
    if (
      !(
        await db.query("select generation from install where generation=$1", [
          generation,
        ])
      ).rowCount
    )
      throw new Error("Stale archive generation");
    await db.query("select pg_advisory_xact_lock(78001,2)");
    const rows = await db.query(
      "select e.* from event e left join archived a using(seq) where a.seq is null order by seq limit 100",
    );
    for (const row of rows.rows) {
      await put(row.seq, Buffer.from(JSON.stringify(row) + "\n"));
      await db.query("insert into archived(seq) values($1)", [row.seq]);
    }
    const oldest = (
      await db.query(
        "select coalesce(extract(epoch from clock_timestamp()-min(at)),0)::int as lag from event e left join archived a using(seq) where a.seq is null",
      )
    ).rows[0].lag;
    return { records: rows.rowCount, oldest };
  });
}
