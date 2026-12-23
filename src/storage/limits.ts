import type { PoolClient } from "pg";
import { Problem } from "../messages/model.js";

// The Nth newest admission determines when capacity reopens, including after
// a limit reduction. Use the existing scoped time and recipient/time indexes.
const service = `(select admitted from hm_message where scope=$1 and admitted>$2::timestamptz-interval '1 minute'
   order by admitted desc offset $4 limit 1)`;
const hourly = (
  key: "$3" | "r.tag",
) => `(select admitted from hm_message where scope=$1 and recipient=${key} and admitted>$2::timestamptz-interval '1 hour'
   order by admitted desc offset $5 limit 1)`;
export const quotaSql = `select ${service} as service, ${hourly("$3")} as recipient`;
const copyQuotaSql = `select ${service} as service,
 max(${hourly("r.tag")}) as recipient from unnest($3::text[]) r(tag)`;

export async function checkLimits(
  db: PoolClient,
  s: string,
  now: Date,
  recipients: string[],
  perMinute: number,
  perHour: number,
) {
  // All tags are distinct. Reserve room for the entire request and return
  // the latest wait across the application and every individual recipient.
  const one = recipients.length === 1;
  const { rows } = await db.query<{
    service: Date | null;
    recipient: Date | null;
  }>(one ? quotaSql : copyQuotaSql, [
    s,
    now,
    one ? recipients[0] : recipients,
    perMinute - recipients.length,
    perHour - 1,
  ]);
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
