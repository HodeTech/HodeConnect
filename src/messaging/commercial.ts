import { binding } from "../access/binding.js";
import { commercial, lifecycleRights } from "../access/commercial.js";
import { certificateId, credentialId } from "../access/control.js";
import type { App } from "../access/registry.js";
import type { Tx } from "../storage/transaction.js";

// Called under the scope lock after bound(). A relay is not the product's
// reader. Only the current, signed generation can keep the lifecycle open.
export async function commercialReady(t: Tx, app: App) {
  if (!commercial(app.route)) return true;
  // Revocations serialize on the scope lock. Cache the deadline only
  // for this transaction so lock waits can recheck it without another read.
  t.commercialUntil ??= await commercialDeadline(t, app);
  return t.commercialUntil > +t.now;
}
export async function commercialDeadline(t: Pick<Tx, "s" | "db">, app: App) {
  const active = binding(app);
  if (
    active
      ? active.policy.mode !== "active"
      : app.workload ||
        app.route.type !== "sink" ||
        app.environment !== "development"
  )
    return 0;
  const leaf = active?.leaf;
  const pairs = leaf && [leaf, ...(leaf.extra ?? [])];
  const ids = app.credentials.flatMap((key) => {
    const pair = pairs?.find((p) => p.credential === key.sha256);
    if (key.notifications || (pairs && !pair)) return [];
    return [
      {
        right: key.scopes[0],
        expires: Date.parse(key.expiresAt),
        identifiers: [
          credentialId(key.sha256),
          ...(pair ? [certificateId(pair.certificate)] : []),
        ],
      },
    ];
  });
  const result = await t.db.query<{ credential_id: string }>(
    "select credential_id from hm_control where scope=$1 and action='revoke' and credential_id=any($2::text[])",
    [t.s, ids.flatMap((x) => x.identifiers)],
  );
  const revoked = new Set(result.rows.map((r) => r.credential_id));
  const through = new Map<string, number>();
  for (const key of ids) {
    if (key.right && !key.identifiers.some((id) => revoked.has(id)))
      through.set(
        key.right,
        Math.max(through.get(key.right) ?? 0, key.expires),
      );
  }
  return Math.min(
    leaf ? Date.parse(leaf.expires) : Infinity,
    ...lifecycleRights.map((right) => through.get(right) ?? 0),
  );
}
