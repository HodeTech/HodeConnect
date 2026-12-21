import type { PoolClient } from "pg";
import { Problem } from "../messages/model.js";

// The Nth newest admission determines when capacity reopens, including after
// a limit reduction. Use the existing scoped time and recipient/time indexes.
export const quotaSql = `select
 (select admitted from hm_message where scope=$1 and admitted>$2::timestamptz-interval '1 minute'
   order by admitted desc offset $4 limit 1) as service,
 (select admitted from hm_message where scope=$1 and recipient=$3 and admitted>$2::timestamptz-interval '1 hour'
   order by admitted desc offset $5 limit 1) as recipient`;
export async function checkLimits(
  db: PoolClient,
  s: string,
  now: Date,
  recipient: string,
  perMinute: number,
  perHour: number,
) {
  const { rows } = await db.query<{
    service: Date | null;
    recipient: Date | null;
  }>(quotaSql, [s, now, recipient, perMinute - 1, perHour - 1]);
  const limit = rows[0]!;
  if (limit.service || limit.recipient) {
    const retry = Math.max(
      limit.service ? +limit.service + 60000 : 0,
      limit.recipient ? +limit.recipient + 3600000 : 0,
    );
    throw new Problem(
      429,
      "throttled",
      undefined,
      Math.max(1, Math.ceil((retry - +now) / 1000)),
    );
  }
}
