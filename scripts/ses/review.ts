import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { features } from "../../src/delivery/features.js";
import { estimate } from "../../src/storage/accounting.js";
import { host, plan, type Target } from "./plan.js";

const ticket = z.string().regex(/^[A-Z][A-Z0-9-]{2,63}$/);
const time = z.iso.datetime().transform(Date.parse);
const mx = z
  .array(z.tuple([z.int().min(0).max(65535), host]))
  .min(1)
  .max(32)
  .transform((rows) =>
    rows.sort(([a, x], [b, y]) => {
      if (a !== b) return a - b;
      if (x === y) return 0;
      return x < y ? -1 : 1;
    }),
  );
const records = z.array(z.string().max(512)).max(16);
const observedSchema = z.strictObject({
  planDigest: z.string().regex(/^[a-f0-9]{64}$/),
  observedAt: time,
  authorization: z.strictObject({
    prerequisiteReview: ticket,
    accountOwner: ticket,
    independentReviewer: ticket,
    recipientSource: z.literal("ses-mailbox-simulator"),
    budgetApproval: ticket,
    transferApproval: ticket,
    independentPaging: ticket,
    policyDenialTests: ticket,
    replyRouting: ticket,
    productionDecision: z.enum(["sandbox", "pending", "denied", "granted"]),
    expiresAt: time,
  }),
  account: z.strictObject({
    id: z.string(),
    region: z.string(),
    SendingEnabled: z.literal(true),
    ProductionAccessEnabled: z.boolean(),
    Max24HourSend: z.number().positive(),
    MaxSendRate: z.number().positive(),
    remainingBudgetMicros: z.int().nonnegative(),
  }),
  identity: z.strictObject({
    domain: host,
    Policies: z.strictObject({}),
    VerifiedForSendingStatus: z.literal(true),
    FeedbackForwardingStatus: z.literal(false),
    ConfigurationSetName: z.string(),
    SigningEnabled: z.literal(true),
    DkimStatus: z.literal("SUCCESS"),
    SigningHostedZone: host.refine((s) => s.endsWith(".amazonses.com")),
    Tokens: z.array(z.string().regex(/^[a-z0-9]{32}$/)).length(3),
    MailFromDomain: host,
    MailFromDomainStatus: z.literal("SUCCESS"),
    BehaviorOnMxFailure: z.literal("REJECT_MESSAGE"),
  }),
  dns: z.strictObject({
    parent: host,
    staffMxBefore: mx,
    staffMxAfter: mx,
    signing: z.array(z.tuple([z.string().max(253), host])).length(3),
    mailFromMx: mx,
    mailFromSpf: records,
    dmarc: records,
  }),
  bindings: z.unknown(),
  feedback: z.strictObject({
    lastCorrelatedAt: time,
    oldestPendingSeconds: z.int().nonnegative(),
    deadLetters: z.literal(0),
    intakeHealthy: z.literal(true),
  }),
});
const dossier = z.strictObject({
  target: z.unknown(),
  observed: observedSchema,
});
export type Observation = z.input<typeof observedSchema>;
export class CheckError extends Error {}
const requireCheck = (ok: boolean, reason: string) => {
  if (!ok) throw new CheckError(reason);
};

// Normalized, independently captured observations, never an authorization source.
export function review(input: unknown, approved: string, now = Date.now()) {
  const { target, observed: o } = dossier.parse(input);
  const expected = plan(target);
  const {
    application: app,
    parent,
    dmarcPolicy,
    maxMessages,
    budgetMicros,
  } = target as Target;
  const { authorization: a, account, dns, identity, feedback } = o;
  const capacity = app.capacity!;
  requireCheck(
    approved === expected.digest && o.planDigest === approved,
    "plan-drift",
  );
  requireCheck(
    o.observedAt <= now &&
      now - o.observedAt < 300000 &&
      a.expiresAt > now &&
      a.accountOwner !== a.independentReviewer,
    "review",
  );
  requireCheck(
    app.route.type === "ses-simulator" &&
      app.route.account === account.id &&
      app.route.region === account.region &&
      app.route.configurationSet === identity.ConfigurationSetName &&
      (a.productionDecision === "granted") === account.ProductionAccessEnabled,
    "account",
  );
  requireCheck(
    capacity.provider.second <= account.MaxSendRate &&
      capacity.provider.day <= account.Max24HourSend &&
      maxMessages <= capacity.provider.day,
    "quota",
  );
  const maximumMicros =
    maxMessages * estimate(capacity.tariff, features.maxEncodedBytes);
  requireCheck(
    maximumMicros <= budgetMicros &&
      budgetMicros <= account.remainingBudgetMicros &&
      budgetMicros <= capacity.provider.monthlyMicros &&
      [
        capacity.organization,
        capacity.project,
        capacity.application,
        capacity.sender,
      ].every((limit) => maximumMicros <= limit.monthlyMicros),
    "budget",
  );
  requireCheck(
    identity.domain === expected.domain &&
      identity.MailFromDomain === expected.mailFrom &&
      dns.parent === parent &&
      isDeepStrictEqual(dns.staffMxBefore, dns.staffMxAfter),
    "domain-or-staff-mx",
  );
  const tokens = new Set(identity.Tokens);
  requireCheck(
    tokens.size === 3 &&
      [...tokens].every((t) =>
        dns.signing.some(
          ([owner, cname]) =>
            owner === t + "._domainkey." + identity.domain &&
            cname === t + "." + identity.SigningHostedZone,
        ),
      ),
    "dkim",
  );
  requireCheck(
    isDeepStrictEqual(dns.mailFromMx, [
      [10, "feedback-smtp." + account.region + ".amazonses.com"],
    ]) &&
      isDeepStrictEqual(dns.mailFromSpf, ["v=spf1 include:amazonses.com ~all"]),
    "mail-from",
  );
  requireCheck(
    dns.dmarc.length === 1 &&
      dns.dmarc[0] === `v=DMARC1; p=${dmarcPolicy}; adkim=s; aspf=r`,
    "dmarc",
  );
  for (const [part, value] of Object.entries(expected.expected)) {
    requireCheck(
      isDeepStrictEqual(
        (o.bindings as Record<string, unknown> | null)?.[part],
        value,
      ),
      part,
    );
  }
  requireCheck(isDeepStrictEqual(o.bindings, expected.expected), "bindings");
  requireCheck(
    feedback.lastCorrelatedAt <= o.observedAt &&
      now - feedback.lastCorrelatedAt < 300000 &&
      feedback.oldestPendingSeconds <= 60,
    "feedback",
  );
  return {
    status: "consistent-offline",
    authorized: false,
    plan: expected.digest,
    route: expected.route,
    reviewedAt: new Date(now).toISOString(),
    evidenceExpiresAt: new Date(
      Math.min(a.expiresAt, feedback.lastCorrelatedAt + 300000),
    ).toISOString(),
    productionDecision: a.productionDecision,
    maximumMicros,
  };
}
