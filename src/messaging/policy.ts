import { commercial } from "../access/commercial.js";
import { commercialReady } from "./commercial.js";
import { activeAt, storedRules } from "./quota.js";
import { Problem } from "../messages/model.js";
import { scope, type App, type Caller } from "../access/registry.js";
import { binding, specFor } from "../access/binding.js";
import type { Tx } from "../storage/transaction.js";

// Covers a full local calendar month, including clock changes.
export const retentionDays = 32;

export function access(c: Caller) {
  const v = c.app.messaging;
  if (!v || c.key.apiVersion !== 2) throw new Problem(403, "forbidden");
  const allowed = c.key.profiles;
  if (!allowed) return v;
  const senders = v.senders.filter((s) => allowed.includes(s.profile));
  const { defaultProfile, defaultAddress, ...rest } = v;
  const showDefault = senders.some(
    (s) =>
      (!defaultProfile || s.profile === defaultProfile) &&
      (!defaultAddress || s.address === defaultAddress),
  );
  return {
    ...rest,
    senders,
    ...(showDefault && { defaultProfile, defaultAddress }),
  };
}
export function copies(app: App) {
  return !!app.messaging?.copies && (!binding(app) || !!specFor(app)?.copies);
}
export function choose(
  app: App,
  sender?: { profile?: string | undefined; address?: string | undefined },
) {
  const v = app.messaging!;
  const profile =
    sender?.profile ??
    (sender?.address === undefined ? v.defaultProfile : undefined);
  const address = sender?.address;
  const found = v.senders.filter(
    (s) =>
      (profile === undefined || s.profile === profile) &&
      (address === undefined || s.address === address),
  );
  if (
    address === undefined &&
    v.defaultAddress &&
    (!v.defaultProfile || profile === v.defaultProfile)
  ) {
    const preferred = found.find((s) => s.address === v.defaultAddress);
    if (preferred) return preferred;
  }
  if (found.length !== 1)
    throw new Problem(422, "sender_unavailable", "/sender");
  return found[0]!;
}
// A connection probe can read capabilities before provider qualification.
// Configured origins alone confer no live delivery capability.
export function oneClickOriginsFor(app: App) {
  if (app.route.type === "sink") return app.route.oneClickOrigins;
  const policy = binding(app)?.policy;
  if (
    app.route.type === "ses-production" &&
    policy?.mode === "active" &&
    policy.provider?.oneClickVerified
  )
    return app.route.oneClickOrigins;
}
function senderCapabilities(v: ReturnType<typeof access>) {
  return {
    content: v.managed ? ["direct", "template"] : ["direct"],
    senders: v.senders.map(({ transport: _transport, reply, ...s }) => ({
      ...s,
      replyProfiles: Object.keys(reply ?? {}),
    })),
    ...(v.defaultProfile ? { defaultProfile: v.defaultProfile } : {}),
    ...(v.defaultAddress ? { defaultAddress: v.defaultAddress } : {}),
  };
}
export async function describeV2(t: Tx, c: Caller, paused = false) {
  const v = access(c);
  const spec = specFor(c.app);
  const writer =
    c.key.scopes.includes("messages.write") &&
    (!binding(c.app) || spec?.keys.includes("messages.write"));
  const write =
    writer &&
    (!commercial(c.app.route) ||
      (!paused && (await commercialReady(t, c.app))));
  const r = (
    await t.db.query(
      "select revision,rules from hm_rules where scope=$1 order by revision desc limit 1",
      [t.s],
    )
  ).rows[0];
  const active = storedRules(r?.rules ?? []).filter((rule) =>
    activeAt(rule, t.now),
  );
  const oneClickOrigins = write && oneClickOriginsFor(c.app);
  const passive = active.length ? "warn" : "off";
  return {
    apiVersion: 2,
    scope: scope(c.app),
    rights: [...new Set(c.key.scopes)],
    credentialExpiresAt: c.key.expiresAt,
    policyRevision: v.revision,
    ...(write
      ? senderCapabilities(v)
      : { content: writer ? senderCapabilities(v).content : [], senders: [] }),
    validitySeconds: v.validitySeconds,
    copies: !!write && copies(c.app),
    assets: !!write && !!v.assets,
    schedule: !!write && v.schedule,
    ...(write &&
      v.classifications?.length && { classifications: v.classifications }),
    ...(oneClickOrigins && { oneClickOrigins }),
    retentionDays,
    quota: {
      revision: r?.revision ?? 0,
      mode: active.some((x) => x.mode === "enforce") ? "enforce" : passive,
    },
  };
}
