import type { PoolClient } from "pg";
import { z } from "zod";
import { digest, type App } from "../access/registry.js";
import { slug } from "../messaging/settings.js";
import { messagingPin } from "../storage/catalog.js";
import { Problem } from "../messages/model.js";
import { zohoRoute } from "./zoho/send.js";

export const slot = z.string().regex(/^[a-f0-9]{64}$/);
const target = z.enum(["primary", "zoho", "hold"]);
export const configuration = z.strictObject({
  zoho: z
    .strictObject({
      name: z
        .string()
        .trim()
        .min(1)
        .max(48)
        .regex(/^[\p{L}\p{M}\p{N} ._()-]+$/u),
      senders: z.array(slot).nonempty().max(128),
    })
    .nullable(),
  primary: target,
  overrides: z
    .array(
      z.strictObject({ profile: slug, slot: slot.optional(), use: target }),
    )
    .max(256),
});
export type Configuration = z.infer<typeof configuration>;
export type Sender = NonNullable<App["messaging"]>["senders"][number];
export const senderSlot = (s: Pick<Sender, "profile" | "address">) =>
  digest(s.profile + "/" + s.address);
export const primaryPlan = (): Configuration => ({
  primary: "primary",
  overrides: [],
  zoho: null,
});
export function effective(plan: Configuration, profile: string, id: string) {
  const rules = plan.overrides.filter((x) => x.profile === profile);
  return (
    rules.find((x) => x.slot === id)?.use ??
    rules.find((x) => !x.slot)?.use ??
    plan.primary
  );
}
export const live = (app: App) =>
  app.environment === "production" &&
  app.route.type === "ses-production" &&
  !!app.messaging &&
  app.credentials.every((k) => k.apiVersion === 2);
export function gaps(app: App, s: Sender) {
  const v = app.messaging!;
  return [
    ...(s.class !== "transactional" ? ["class"] : []),
    ...(v.copies ? ["copies"] : []),
    ...(v.assets ? ["files"] : []),
    ...("oneClickOrigins" in app.route && app.route.oneClickOrigins?.length
      ? ["unsubscribe"]
      : []),
    ...(live(app) && !app.zoho?.senders.includes(s.address) ? ["sender"] : []),
  ];
}
export function liveRoute(app: App, revision: number) {
  const link = app.zoho;
  if (!link || !live(app)) throw new Problem(503, "unavailable");
  return zohoRoute.parse({
    revision,
    region: link.region,
    agent: link.agent,
    senders: link.senders,
    ...(app.support && { reply: app.support }),
    tracking: "disabled",
    savedContent: false,
    feedback: "signed",
    retentionDays: link.retentionDays,
    second: link.provider.second,
    day: link.provider.day,
    tariff: link.tariff,
    expiresAt: link.approvedUntil,
  });
}
const snapshot = z.strictObject({
  policy: slot,
  config: configuration,
  previous: configuration.nullable(),
});
export type Snapshot = z.infer<typeof snapshot>;
export async function directory(db: PoolClient, s: string, revision?: number) {
  const row = (
    await db.query(
      "select revision,plan from hm_route where scope=$1 and profile='@'" +
        (revision === undefined
          ? " order by revision desc limit 1"
          : " and revision=$2"),
      revision === undefined ? [s] : [s, revision],
    )
  ).rows[0];
  if (!row) return;
  return { revision: row.revision as number, ...snapshot.parse(row.plan) };
}
export async function linkHealth(db: PoolClient, app: App) {
  const row = (
    await db.query(
      "select delayed,policy_pin,zoho_ready,tls_at,ses_tls,zoho_tls,statement_timestamp() as checked from hm_route_health",
    )
  ).rows[0];
  return {
    tlsAt: row?.tls_at?.toISOString() ?? null,
    sesTls: row?.ses_tls ?? null,
    zohoTls: row?.zoho_tls ?? null,
    outdated: !row || row.policy_pin !== messagingPin(app),
    delayed: row?.delayed !== false,
    ready:
      !live(app) ||
      !app.zoho ||
      !!(row?.zoho_ready && Date.parse(app.zoho.approvedUntil) > +row.checked),
  };
}
export function permittedSlot(app: App, plan: Configuration, sender: Sender) {
  return (
    !!plan.zoho?.senders.includes(senderSlot(sender)) &&
    !gaps(app, sender).length
  );
}

// A dedicated, scope-bound test writer can submit only this single envelope.
// The server derives the destination. Tests share quotas, evidence and deduplication.
export function probeBody(
  app: App,
  s: Sender,
  revision: number,
  expiresAt: string,
  alternate = false,
) {
  const recipient = app.deliveryTest?.recipient;
  if (!recipient) throw new Problem(403, "forbidden");
  return {
    sender: { profile: s.profile, address: s.address },
    to: [{ address: recipient }],
    expiresAt,
    reference: "hc_check_" + revision + (alternate ? "_alternate" : ""),
    content: {
      subject: "HodeConnect delivery check",
      text: "This is a delivery test requested by your HodeConnect administrator.",
    },
  };
}
