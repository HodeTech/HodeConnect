import { syntheticCapacity } from "../access/capacity.js";
import type { RenderedMail } from "../../contracts/provider.js";
import { digest, scope, type App } from "../access/registry.js";
import type { Vault } from "../access/vault.js";
import type { Tx } from "./transaction.js";

function groups(app: App, from: string) {
  const r = app.route;
  const org = app.organization + "/" + app.environment;
  return {
    organization: org,
    provider:
      r.type === "sink" ? "sink/" + org : "ses/" + r.account + "/" + r.region,
    project: org + "/" + app.project,
    sender: org + "/" + digest(from.toLowerCase()),
    application: scope(app),
  };
}
export function safetyTags(app: App, from: string, to: string, vault: Vault) {
  if (!app.sharedSafety) return [];
  const { project, sender, provider } = groups(app, from);
  return ["project/" + project, "sender/" + sender, "provider/" + provider].map(
    (k) => vault.recipient("safety/" + k, to),
  );
}
export async function safety(t: Tx, tags: string[], deny = false) {
  if (!tags.length) return false;
  return (
    await t.db.query<{ held: boolean }>("select public.hm_safety($1,$2) held", [
      tags,
      deny,
    ])
  ).rows[0]!.held;
}
// Bound the UTF-8 transfer for the current text + HTML port. Allow worst-case
// quoted-printable expansion, folding and fixed MIME/transport headers.
export function encodedBytes(mail: RenderedMail) {
  const n = Buffer.byteLength(JSON.stringify(mail));
  return 8192 + 3 * n + Math.ceil((3 * n) / 72) * 3;
}
export function capacity(app: App, from: string) {
  const policy =
    app.capacity ?? (app.route.type === "sink" ? syntheticCapacity : undefined);
  if (!policy) return;
  const g = groups(app, from);
  const limits = Object.fromEntries(
    (Object.keys(g) as (keyof typeof g)[]).map((k) => [
      k + "/" + g[k],
      { ...policy[k], tariff: policy.tariff },
    ]),
  );
  return { limits, tariff: policy.tariff };
}
export async function reserve(
  t: Tx,
  policy: NonNullable<ReturnType<typeof capacity>>,
  id: string,
  profile: string,
  mail: RenderedMail,
  bytes: number,
) {
  const { limits, tariff } = policy;
  const cost =
    tariff.recipientMicros + Math.ceil(bytes / 1024) * tariff.kibMicros;
  return (
    await t.db.query<{ reserved: boolean }>(
      "select public.hm_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9) reserved",
      [t.s, mail.attemptId, id, profile, t.now, limits, tariff, bytes, cost],
    )
  ).rows[0]!.reserved;
}
export async function review(
  t: Tx,
  attempt: string,
  reason: "terminal" | "settlement" | "receipt" | "event",
) {
  await t.db.query(
    "insert into hm_review(scope,attempt,reason) values($1,$2,$3) on conflict do nothing",
    [t.s, attempt, reason],
  );
}
export async function resolve(
  t: Tx,
  attempt: string,
  outcome: "debit" | "release",
) {
  const decision = (
    await t.db.query<{ prior: string | null }>(
      "select public.hm_resolve($1,$2,$3,$4) prior",
      [t.s, attempt, outcome, t.now],
    )
  ).rows[0]!.prior;
  if (decision && decision !== outcome) await review(t, attempt, "settlement");
  return decision;
}
