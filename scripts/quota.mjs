import { Pool } from "pg";
import assert from "node:assert/strict";
import { quotaSql } from "../dist/src/storage/limits.js";

const pool = new Pool({ connectionString: process.env.HC_DB });
const db = await pool.connect();
const s = "sample/bench/api/development";
const now = new Date("2027-02-01T10:00:00Z");
const legacy = `select count(*) filter(where admitted>$2::timestamptz-interval '1 minute')::int as minute,
 count(*) filter(where recipient=$3)::int as hour from hm_message
 where scope=$1 and admitted>$2::timestamptz-interval '1 hour'`;
try {
  await db.query("begin");
  await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
  console.log(
    "PostgreSQL",
    (await db.query("show server_version")).rows[0].server_version,
  );
  for (const [perMinute, perHour] of [
    [30, 5],
    [2000, 100],
  ]) {
    const durations = { legacy: [], bounded: [] };
    for (let n = 0; n < 110; n++) {
      const values = [s, now, "r1"];
      const paths = n % 2 ? ["legacy", "bounded"] : ["bounded", "legacy"];
      for (const path of paths) {
        const old = path === "legacy";
        const start = performance.now();
        const {
          rows: [row],
        } = await db.query(
          old ? legacy : quotaSql,
          old ? values : [...values, perMinute - 1, perHour - 1],
        );
        const elapsed = performance.now() - start;
        const expected = 1000 >= perMinute || 60 >= perHour;
        assert.equal(
          old
            ? row.minute >= perMinute || row.hour >= perHour
            : Boolean(row.service || row.recipient),
          expected,
        );
        if (n >= 10) durations[path].push(elapsed);
      }
    }
    for (const [name, samples] of Object.entries(durations)) {
      samples.sort((a, b) => a - b);
      console.log({
        perMinute,
        perHour,
        name,
        n: samples.length,
        p50ms: samples[49].toFixed(3),
        p95ms: samples[94].toFixed(3),
      });
    }
  }
} finally {
  await db.query("rollback");
  db.release();
  await pool.end();
}
