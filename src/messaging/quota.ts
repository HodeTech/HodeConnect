import { z } from "zod";
import { Problem } from "../messages/model.js";
import type { Tx } from "../storage/transaction.js";
import { slug } from "./settings.js";
import { parse } from "./content.js";

const zone = z.string().refine((x) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: x });
    return /^[a-zA-Z_+/0-9-]+$/.test(x);
  } catch {
    return false;
  }
});
export const rule = z
  .strictObject({
    id: slug,
    mode: z.enum(["warn", "enforce"]),
    measure: z.enum(["accepted", "sent", "micros"]),
    limit: z.int().positive(),
    period: z.union([
      z.strictObject({ seconds: z.int().positive().max(2592000) }),
      z.strictObject({ calendar: z.enum(["day", "week", "month"]), zone }),
    ]),
    key: slug.optional(),
    direct: z.boolean().optional(),
    senderProfile: slug.optional(),
    class: slug.optional(),
    contractVersion: z.int().positive().optional(),
    contentVersion: z.int().positive().optional(),
    recipient: z.boolean().optional(),
    start: z.iso.datetime().optional(),
    end: z.iso.datetime().optional(),
    hours: z
      .strictObject({
        from: z.int().min(0).max(23),
        until: z.int().min(0).max(23),
        zone,
      })
      .optional(),
  })
  .refine(
    (x) =>
      (!x.key || !x.direct) &&
      (!x.contentVersion || (x.key && x.contractVersion)) &&
      (!x.contractVersion || !!x.key) &&
      (!x.start || !x.end || Date.parse(x.start) < Date.parse(x.end)) &&
      (!x.hours || x.hours.from !== x.hours.until),
  );
export const rules = z
  .array(rule)
  .refine((rs) => new Set(rs.map((x) => x.id)).size === rs.length);
type Dimension = {
  mode: string;
  key?: string;
  contentVersion?: number;
  contractVersion?: number;
  senderProfile: string;
  class: string;
};
export type Rule = z.output<typeof rule>;
export function match(r: Rule, m: Dimension, now: Date) {
  if (
    (r.start && Date.parse(r.start) > +now) ||
    (r.end && Date.parse(r.end) <= +now)
  )
    return false;
  if (r.hours) {
    const { from, until, zone } = r.hours;
    const h = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hourCycle: "h23",
        hour: "2-digit",
      }).format(now),
    );
    if (!(from < until ? h >= from && h < until : h >= from || h < until))
      return false;
  }
  return (
    (!r.direct || m.mode === "direct") &&
    (
      [
        "senderProfile",
        "key",
        "contractVersion",
        "contentVersion",
        "class",
      ] as const
    ).every((k) => r[k] === undefined || m[k] === r[k])
  );
}
export function dimension(r: Rule) {
  return {
    key: r.key,
    senderProfile: r.senderProfile,
    class: r.class,
    contractVersion: r.contractVersion,
    contentVersion: r.contentVersion,
    ...(r.direct && { mode: "direct" }),
  };
}
export async function quota(
  t: Tx,
  meta: Dimension,
  recipients: string[],
  cost?: number,
) {
  const row = (
    await t.db.query(
      "select rules from hm_rules where scope=$1 order by revision desc limit 1",
      [t.s],
    )
  ).rows[0];
  if (!row) return true;
  const admission = cost === undefined;
  for (const r of parse(rules, row.rules)) {
    if (
      r.mode !== "enforce" ||
      !match(r, meta, t.now) ||
      admission !== (r.measure === "accepted")
    )
      continue;
    const n =
      r.measure === "micros" ? cost! : r.recipient ? 1 : recipients.length;
    const p = r.period;
    const window =
      "seconds" in p
        ? "$2::timestamptz-make_interval(secs=>$3::int)"
        : "date_trunc($3,$2::timestamptz,$4)";
    const params: unknown[] = [
      t.s,
      t.now,
      ...("seconds" in p ? [p.seconds] : [p.calendar, p.zone]),
    ];
    const filter =
      "coalesce(m.v2,'{}') @> $" +
      params.push(dimension(r)) +
      "::jsonb" +
      (r.recipient
        ? " and m.recipient=any($" + params.push(recipients) + "::text[])"
        : "");
    const ledger = admission
      ? ""
      : "join hm_ledger l on l.scope=m.scope and m.id=l.message_id";
    const time = admission ? "m.admitted" : "l.created";
    const where = admission
      ? time + ">start"
      : "(l.outcome is null or l.outcome='debit' and l.created>=start)";
    const sql = `with w as (select ${window} as start) select ${r.measure === "micros" ? "sum(l.micros)" : "count(*)"} used,min(${time}) oldest from hm_message m ${ledger}, w where m.scope=$1 and ${where} and ${filter} ${r.recipient ? "group by m.recipient" : ""} order by used desc limit 1`;
    const result = (await t.db.query(sql, params)).rows[0];
    if (Number(result?.used ?? 0) + n <= r.limit) continue;
    if (!admission) return false;
    if (n > r.limit) throw new Problem(422, "quota_request_too_large", "/to");
    const retry =
      "seconds" in p
        ? Math.ceil((+result.oldest - +t.now) / 1000) + p.seconds
        : 60;
    throw new Problem(429, "quota_exceeded", undefined, Math.max(1, retry));
  }
  return true;
}
