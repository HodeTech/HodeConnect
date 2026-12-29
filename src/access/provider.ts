import { commercial } from "./commercial.js";
import { leaseRoute } from "../messages/render.js";
import { z } from "zod";
import { scope, type App } from "./registry.js";
import { syntheticCapacity } from "./capacity.js";
import { flexible, type proposal } from "./proposal.js";
const amount = z.int().nonnegative().max(1000000000);
const dnsName = z
  .string()
  .max(253)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
const allocation = z.strictObject({
  scope: z.string().max(220),
  day: amount,
  second: amount,
});
const values = z.array(z.string().max(512)).max(12);
// Independently reviewed authoritative answers. No resolver, AWS or user URL in the service.
export const evidence = z.strictObject({
  account: z.string().regex(/^\d{12}$/),
  region: z.literal("eu-north-1"),
  observed: z.iso.datetime(),
  route: z.string().regex(/^[a-f0-9]{64}$/),
  productionAccessEnabled: z.boolean(),
  sendingEnabled: z.literal(true),
  health: z.literal("healthy"),
  verified: z.literal(true),
  signedDKIM: z.literal(true),
  oneClickVerified: z.literal(true).optional(),
  // Digest of the redacted, independently reviewed evidence for all senders.
  oneClickDkim: z
    .strictObject({
      reviewDigest: z.string().regex(/^[a-f0-9]{64}$/),
      signedTogether: z.tuple([
        z.literal("List-Unsubscribe"),
        z.literal("List-Unsubscribe-Post"),
      ]),
    })
    .optional(),
  commercialApproved: z.literal(true).optional(),
  reputationIsolated: z.literal(true).optional(),
  rejectOnMxFailure: z.literal(true),
  feedback: z.literal(true),
  events: z.array(z.string()).max(20),
  replyTested: z.boolean(),
  noReplyApproved: z.literal(true).optional(),
  day: amount,
  second: amount,
  used: amount,
  // Independently reconciled SES recipients already counted by the same
  // rolling pool through the entire observation window. Never infer overlap.
  retainedInPool: amount.optional(),
  reserveDay: amount,
  reserveSecond: amount,
  allocations: z.array(allocation).min(1).max(100),
  identities: z
    .array(
      z.strictObject({
        domain: dnsName,
        mailFrom: dnsName,
        ttl: z.int().positive().max(86400),
        mx: values,
        dmarc: values,
        bounceMx: values,
        bounceTxt: values,
        conflicts: values,
        selectors: z
          .array(
            z.strictObject({
              token: z.string().regex(/^[a-z2-7]{32}$/),
              answers: values,
            }),
          )
          .length(3),
      }),
    )
    .min(1)
    .max(3),
});
type Proof = z.infer<typeof evidence>;
export function dnsReview(d: Proof["identities"][number]) {
  const one = (list: string[], value: string) =>
    list.length === 1 && list[0] === value;
  const errors: string[] = [];
  if (d.conflicts.length) errors.push("conflict");
  if (
    !d.mx.length ||
    d.mx.some(
      (v) =>
        !/^\d{1,5} /.test(v) ||
        Number(v.split(" ")[0]) > 65535 ||
        !dnsName.safeParse(v.split(" ").slice(1).join(" ")).success,
    )
  )
    errors.push("reply_mx");
  if (!one(d.dmarc, "v=DMARC1; p=reject")) errors.push("dmarc");
  if (
    d.mailFrom !== "bounce." + d.domain ||
    !one(d.bounceMx, "10 feedback-smtp.eu-north-1.amazonses.com")
  )
    errors.push("mail_from");
  if (
    !one(d.bounceTxt, "v=spf1 include:amazonses.com ~all") &&
    !one(d.bounceTxt, "v=spf1 include:amazonses.com -all")
  )
    errors.push("spf");
  if (
    new Set(d.selectors.map((s) => s.token)).size !== 3 ||
    d.selectors.some((s) => !one(s.answers, s.token + ".dkim.amazonses.com"))
  )
    errors.push("dkim");
  return errors;
}
// A v2-only scope has no business quota. Use the same effective technical
// ceilings at proposal time and at installation, including shared pools.
export function technicalLimits(app: App, allocation = false) {
  const capacity =
    app.capacity ?? (app.route.type === "sink" ? syntheticCapacity : null);
  if (!capacity) return null;
  const pools = [
    capacity.application,
    capacity.provider,
    capacity.organization,
    capacity.project,
  ];
  // Distinct mailboxes reserve distinct sender buckets. One sender's
  // throughput cannot prove the aggregate provider allocation is sufficient.
  if (!allocation) pools.push(capacity.sender);
  const min = (k: "second" | "day" | "monthlyMicros") =>
    Math.min(...pools.map((p) => p[k]));
  return {
    second: min("second"),
    day: min("day"),
    monthlyMicros: min("monthlyMicros"),
  };
}
export function eligible(
  app: App,
  spec: z.infer<typeof proposal>,
  proof: Proof | undefined,
  now: number,
  end: number,
) {
  const route = app.route;
  const limits = technicalLimits(app, spec.apiVersion === 2);
  if (
    !limits ||
    (spec.apiVersion === 2 && !flexible(app)) ||
    (spec.day ?? 0) > limits.day ||
    (spec.second ?? 0) > limits.second ||
    (spec.monthlyMicros ?? 0) > limits.monthlyMicros
  )
    return false;
  if (route.type === "sink")
    return !proof && (spec.route === "sink" || spec.route === "sink-secondary");
  if (
    !proof ||
    route.type !== spec.route ||
    route.account !== proof.account ||
    route.region !== proof.region
  )
    return false;
  const preview = providerPreview(app, proof, now);
  return (
    !!preview &&
    preview.rows.every((x) => !x.errors.length) &&
    preview.ceiling.day >= (spec.day ?? limits.day) &&
    preview.ceiling.second >= (spec.second ?? limits.second) &&
    end <= preview.until
  );
}

function permitsNoReply(app: App, p: z.infer<typeof evidence>) {
  const route = app.route;
  return (
    route.type === "ses-production" &&
    !app.support &&
    !route.support &&
    !app.messaging?.senders.some(
      (x) => Object.keys(x.reply ?? {}).length > 0,
    ) &&
    (!app.messaging ||
      app.messaging.senders.every((x) => x.class === "notification")) &&
    p.noReplyApproved === true &&
    !p.replyTested &&
    p.identities.every((d) => d.mx.length === 1 && d.mx[0] === "0 .")
  );
}

function matchesRoute(app: App, p: z.infer<typeof evidence>) {
  const route = app.route;
  return (
    (route.type !== "ses-production" || p.events.includes("DELIVERY_DELAY")) &&
    (route.type !== "ses-production" ||
      !route.oneClickOrigins ||
      p.oneClickVerified === true) &&
    p.route === leaseRoute(app) &&
    ((route.type !== "ses-canary" && route.type !== "ses-production") ||
      p.productionAccessEnabled) &&
    (route.type !== "ses-sandbox" || !p.productionAccessEnabled) &&
    ["SEND", "DELIVERY", "BOUNCE", "COMPLAINT", "REJECT"].every((x) =>
      p.events.includes(x),
    )
  );
}

export function providerPreview(app: App, raw: unknown, now = Date.now()) {
  const result = evidence.safeParse(raw),
    route = app.route;
  if (route.type === "sink" || !result.success) return null;
  const p = result.data;
  if (route.account !== p.account || route.region !== p.region) return null;
  const retained = p.retainedInPool ?? 0;
  if (
    p.retainedInPool !== undefined &&
    (!commercial(route) ||
      retained > p.used ||
      retained > (app.capacity?.provider.day ?? 0))
  )
    return null;
  const outside = p.used - retained;
  const names = new Set(
    Object.values(app.from).map((a) => a!.split("@")[1]!.toLowerCase()),
  );
  const noReply = permitsNoReply(app, p);
  const pool = app.capacity?.provider;
  const allocatedSecond = p.allocations.reduce((n, x) => n + x.second, 0);
  const allocatedDay = p.allocations.reduce((n, x) => n + x.day, 0);
  // A proof can omit neighbouring scopes. Bound the whole configured pool.
  const overCapacity = pool
    ? allocatedSecond > pool.second ||
      allocatedDay > pool.day ||
      pool.second + p.reserveSecond > p.second ||
      pool.day + p.reserveDay + outside > p.day
    : commercial(route);
  const rows = Array.from(names, (domain) => {
    const d = p.identities.find((x) => x.domain === domain);
    if (!d) return { domain, errors: ["missing"], records: [] };
    const errors = dnsReview(d).filter((e) => !(noReply && e === "reply_mx"));
    if ((!p.replyTested || p.noReplyApproved) && !noReply)
      errors.push("reply_test");
    if (overCapacity) errors.push("provider_capacity");
    if (commercial(route)) {
      if (!p.oneClickVerified || !p.oneClickDkim) errors.push("one_click");
      if (!p.commercialApproved) errors.push("commercial");
      if (!p.reputationIsolated) errors.push("reputation");
    }
    const records = [
      ...d.selectors.map((x) => ({
        name: x.token + "._domainkey." + domain,
        type: "CNAME",
        expected: x.token + ".dkim.amazonses.com",
        observed: x.answers,
      })),
      {
        name: "bounce." + domain,
        type: "MX",
        expected: "10 feedback-smtp.eu-north-1.amazonses.com",
        observed: d.bounceMx,
      },
      {
        name: "bounce." + domain,
        type: "TXT",
        expected: "v=spf1 include:amazonses.com (~all / -all)",
        observed: d.bounceTxt,
      },
      {
        name: "_dmarc." + domain,
        type: "TXT",
        expected: "v=DMARC1; p=reject",
        observed: d.dmarc,
      },
    ];
    return {
      domain,
      errors,
      ttl: d.ttl,
      records: records.map((r) => ({
        ...r,
        observed: r.observed
          .filter((v) => /^[a-zA-Z0-9. ;=:_~-]{1,254}$/.test(v))
          .slice(0, 3),
      })),
    };
  });
  const at = Date.parse(p.observed);
  const until = at + Math.min(300, ...p.identities.map((x) => x.ttl)) * 1000;
  const fresh = at <= now && now < until;
  const share = p.allocations.find((x) => x.scope === scope(app));
  const fits =
    rows.every((row) => !row.errors.length) &&
    ((p.replyTested && !p.noReplyApproved) || noReply) &&
    matchesRoute(app, p) &&
    p.identities.length === names.size &&
    !!share &&
    p.reserveDay > 0 &&
    p.reserveSecond > 0 &&
    new Set(p.allocations.map((x) => x.scope)).size === p.allocations.length &&
    allocatedDay + outside + p.reserveDay <= p.day &&
    allocatedSecond + p.reserveSecond <= p.second;
  if (!fits && rows.every((row) => !row.errors.length))
    for (const row of rows) row.errors.push("provider_policy");
  return {
    until,
    observed: p.observed,
    rows,
    remaining: Math.max(0, p.day - p.used),
    second: p.second,
    ceiling:
      fresh && fits
        ? { day: share.day, second: share.second }
        : { day: 0, second: 0 },
    fresh,
  };
}
