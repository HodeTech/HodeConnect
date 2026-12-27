import { z } from "zod";
import { Problem } from "../messages/model.js";
import type { Tx } from "../storage/transaction.js";
import { classification, slug } from "./settings.js";

export const zone = z.string().refine((x) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: x });
    return /^[a-zA-Z_][a-zA-Z_+/0-9-]*$/.test(x);
  } catch {
    return false;
  }
});
export const notification = classification.partial({ version: true });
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
    classification: notification.optional(),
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
      (!x.classification || x.direct === true) &&
      (!x.contentVersion || (x.key && x.contractVersion)) &&
      (!x.contractVersion || !!x.key) &&
      (!x.start || !x.end || Date.parse(x.start) < Date.parse(x.end)) &&
      (!x.hours || x.hours.from !== x.hours.until),
  );
export const rules = z
  .array(rule)
  .max(32)
  .refine((rs) => new Set(rs.map((x) => x.id)).size === rs.length);
type Dimension = {
  classification?: z.output<typeof notification>;
  mode: string;
  key?: string;
  contentVersion?: number;
  contractVersion?: number;
  senderProfile: string;
  class: string;
};
export type Rule = z.output<typeof rule>;
export function activeAt(r: Rule, now: Date) {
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
  return true;
}
export function match(r: Rule, m: Dimension, now: Date) {
  return (
    activeAt(r, now) &&
    (!r.direct || m.mode === "direct") &&
    (!r.classification ||
      (m.classification?.key === r.classification.key &&
        (!r.classification.version ||
          m.classification.version === r.classification.version))) &&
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
    classification: r.classification,
    key: r.key,
    senderProfile: r.senderProfile,
    class: r.class,
    contractVersion: r.contractVersion,
    contentVersion: r.contentVersion,
    ...(r.direct && { mode: "direct" }),
  };
}
// Scoped queries use m as the message alias. Project old rows without
// copying v1 credentials, template values or recipient addresses into v2.
export const dimensionsSql = `coalesce(m.v2, jsonb_build_object(
 'mode','legacy','senderProfile',m.profile,'class',
 case m.profile when 'accounts' then 'identity' when 'billing' then 'transactional' else 'notification' end))`;

function windowOf(t: Tx, r: Rule) {
  const p = r.period;
  const rolling = "seconds" in p;
  const params: unknown[] = [
    t.s,
    t.now,
    ...(rolling ? [p.seconds] : [p.calendar, p.zone]),
  ];
  const start = rolling
    ? "$2::timestamptz-make_interval(secs=>$3::int)"
    : "date_trunc($3,$2::timestamptz,$4)";
  const where = (time: string) => time + (rolling ? ">" : ">=") + start;
  const filter =
    dimensionsSql + " @> $" + params.push(dimension(r)) + "::jsonb";
  return { params, where, filter, start };
}

// The newest occupied slots decide when *all* recipients fit, even after
// lowering a limit or turning enforcement on after past usage.
async function admissionWait(t: Tx, r: Rule, recipients: string[]) {
  const n = r.recipient ? 1 : recipients.length;
  if (n > r.limit) throw new Problem(422, "quota_request_too_large", "/to");
  const { params, where, filter } = windowOf(t, r);
  const p = r.period;
  const reset =
    "seconds" in p
      ? "m.admitted+make_interval(secs=>$3::int)"
      : `(date_trunc($3,$2::timestamptz at time zone $4) +
       (case $3 when 'day' then interval '1 day' when 'week' then interval '1 week' else interval '1 month' end))
       at time zone $4`;
  const ordinal = "$" + params.push(r.limit - n);
  const slot = `select ${reset} from hm_message m
    where m.scope=$1 and ${where("m.admitted")} and ${filter}
    ${r.recipient ? "and m.recipient=x.tag" : ""}
    order by m.admitted desc offset ${ordinal} limit 1`;
  const sql = r.recipient
    ? `select max((${slot})) as opens from unnest($${params.push(recipients)}::text[]) as x(tag)`
    : `select (${slot}) as opens`;
  const opens = (await t.db.query<{ opens: Date | null }>(sql, params)).rows[0]!
    .opens;
  if (!opens) return 0;
  const until = Math.min(+opens, r.end ? Date.parse(r.end) : Infinity);
  let next = until;
  if (r.hours) {
    // Enumerate actual instants, not wall-clock labels. Both occurrences
    // of a repeated hour count, and a skipped hour has no instants.
    const { from, until: stop, zone } = r.hours;
    const row = (
      await t.db.query<{ instant: Date }>(
        `
       select instant from (select generate_series(
         date_trunc('minute',$1::timestamptz)+interval '1 minute',
         least($2::timestamptz,$1::timestamptz+interval '26 hours'),interval '1 minute') instant) candidates
       where mod(extract(hour from instant at time zone $3)::int +24-$4::int,24) >= $5::int
       limit 1`,
        [t.now, new Date(until), zone, from, (stop + 24 - from) % 24],
      )
    ).rows[0];
    if (row) next = +row.instant;
  }
  return Math.max(1, Math.ceil((next - +t.now) / 1000));
}

async function saturated(t: Tx, r: Rule, recipient: string, cost: number) {
  const { params, where, filter } = windowOf(t, r);
  const micros = r.measure === "micros";
  // Prior holds remain reserved across windows. Debit uses the original
  // attempt timestamp. A definitive release never counts.
  const sql = `select ${micros ? "sum(l.micros)" : "count(*)"} as used
    from hm_ledger l join hm_message m on l.scope=m.scope and m.id=l.message_id
    where m.scope=$1 and (l.outcome is null or l.outcome='debit' and ${where("l.created")})
    and ${filter} ${r.recipient ? "and m.recipient=$" + params.push(recipient) : ""}`;
  const result = (await t.db.query(sql, params)).rows[0];
  const remaining = r.limit - Number(result?.used ?? 0);
  if (remaining < (micros ? cost : 1))
    return { rule: r, remaining: micros ? remaining : 0 };
}

function exceedsSingleEnvelope(
  r: Rule,
  admission: { maxCost: number; end: Date },
) {
  return (
    r.measure === "micros" &&
    !r.hours &&
    (!r.end || Date.parse(r.end) >= +admission.end) &&
    admission.maxCost > r.limit
  );
}
async function ruleWait(
  t: Tx,
  r: Rule,
  recipients: string[],
  admission?: { maxCost: number; end: Date },
) {
  if (admission && exceedsSingleEnvelope(r, admission))
    throw new Problem(422, "quota_request_too_large");
  return r.measure === "accepted" ? admissionWait(t, r, recipients) : 0;
}
async function requireHistory(t: Tx, r: Rule) {
  if (!t.catalog.history_from || r.direct || r.key) return;
  const { params, start } = windowOf(t, r);
  const { rows } = await t.db.query(
    "select " + start + " as boundary, $1::text as scope",
    params.slice(0, -1),
  );
  const coverage =
    +t.catalog.history_from - (r.measure === "accepted" ? 30 * 86400000 : 0);
  if (+rows[0].boundary < coverage)
    throw new Problem(503, "unavailable", undefined, 60);
}
export function storedRules(raw: unknown) {
  const result = rules.safeParse(raw);
  if (!result.success) throw new Problem(503, "unavailable");
  return result.data;
}
export async function quota(
  t: Tx,
  meta: Dimension,
  recipients: string[],
  cost?: number,
  admission?: { maxCost: number; end: Date },
): Promise<true | { rule: Rule; remaining: number }> {
  const row = (
    await t.db.query(
      "select rules from hm_rules where scope=$1 order by revision desc limit 1",
      [t.s],
    )
  ).rows[0];
  if (!row) return true;
  let retry = 0;
  for (const r of storedRules(row.rules)) {
    if (r.mode !== "enforce" || !match(r, meta, t.now)) continue;
    await requireHistory(t, r);
    if (cost === undefined) {
      retry = Math.max(retry, await ruleWait(t, r, recipients, admission));
    } else if (r.measure !== "accepted") {
      const blocked = await saturated(t, r, recipients[0]!, cost);
      if (blocked) return blocked;
    }
  }
  if (retry) throw new Problem(429, "quota_exceeded", undefined, retry);
  return true;
}
