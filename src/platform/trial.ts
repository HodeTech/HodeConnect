import { z } from "zod";
import type { RenderedMail } from "../../contracts/provider.js";
import { fingerprint } from "./plan.js";
import type { Tx } from "../storage/transaction.js";
import type { App } from "../access/registry.js";
import { leaseRoute } from "../messages/render.js";
import { Problem } from "../messages/model.js";
import { mailbox } from "../delivery/canary.js";
import { header } from "../messaging/settings.js";

export const experiment = z.strictObject({
  operation: z.uuid().lowercase(),
  inventory: z.string().regex(/^[a-f0-9]{64}$/),
  until: z.int().positive(),
});
export type Experiment = z.infer<typeof experiment>;
function invalidExpiry(value: string | undefined, until: number) {
  const expiry = Date.parse(value ?? "");
  return !Number.isFinite(expiry) || expiry > until;
}

export function trialConfig(
  raw: string | undefined,
  isolated: boolean,
  HC_MODE: string,
  apps: readonly App[],
) {
  if (raw === undefined) return;
  let trial: Experiment;
  try {
    trial = experiment.parse(JSON.parse(raw));
  } catch {
    throw new Error("TRIAL_CONFIG");
  }
  if (
    !isolated ||
    HC_MODE !== "worker" ||
    apps.length !== 1 ||
    apps[0]?.route.type !== "ses-production" ||
    apps[0].route.commercial ||
    apps[0].messaging?.copies !== false ||
    !apps[0].enabled ||
    !apps[0].credentials.some((k) => k.scopes.includes("messages.write")) ||
    apps[0].credentials.some(
      (k) =>
        k.apiVersion !== 2 ||
        k.scopes.length !== 1 ||
        k.scopes.includes("templates.manage") ||
        k.batch ||
        k.notifications ||
        invalidExpiry(k.expiresAt, trial.until),
    ) ||
    apps[0]?.zoho
  )
    throw new Error("TRIAL_CONFIG");
  return trial;
}
// Use the exact rendered envelope. The random per-attempt correlation ID is
// assigned after approval and is independently recorded in the primary ledger.
const box = z.strictObject({
  address: mailbox,
  displayName: header.max(256).optional(),
});
export const trialMail = z
  .strictObject({
    from: box,
    to: box,
    replyTo: z.strictObject({ address: mailbox }).optional(),
    purpose: z.enum(["alert", "transactional"]),
    subject: header.max(512),
    text: z.string().max(65536),
    html: z.string().max(65536),
    expiresAt: z.iso.datetime({ precision: 0 }),
    tracking: z.literal("disabled"),
    version2: z.strictObject({
      transport: z.enum(["alerts", "billing"]),
      parts: z.enum(["text", "html", "both"]),
      extraTo: z.tuple([]),
      files: z.tuple([]),
    }),
  })
  .refine(
    ({ version2, text, html }) =>
      (version2.parts !== "html") === Boolean(text) &&
      (version2.parts !== "text") === Boolean(html),
  );
export async function trialTarget(t: Tx, trial: Experiment) {
  const { rows } = await t.db.query<{ id: string | null }>(
    "select hc_control.trial_target($1,$2,$3) id",
    [trial.operation, trial.inventory, t.epoch],
  );
  return rows[0]?.id ?? null;
}
export async function spend(
  t: Tx,
  app: App,
  trial: Experiment,
  attempt: string,
  mail?: RenderedMail,
) {
  if (
    mail?.attemptId !== attempt ||
    !t.epoch ||
    app.route.type !== "ses-production"
  )
    throw new Problem(503, "unavailable");
  const { attemptId: _, ...body } = mail;
  const parsed = trialMail.safeParse(body);
  if (!parsed.success) throw new Problem(503, "unavailable");
  const envelope = parsed.data;
  const { rows } = await t.db.query<{ cutoff: Date }>(
    "select hc_control.spend_trial($1,$2,$3,$4,$5,$6) cutoff",
    [
      trial.operation,
      trial.inventory,
      t.epoch,
      attempt,
      leaseRoute(app),
      fingerprint(envelope),
    ],
  );
  const until = rows[0]?.cutoff;
  if (!(until instanceof Date) || !Number.isFinite(+until))
    throw new Problem(503, "unavailable");
  return Math.min(+until, trial.until);
}
