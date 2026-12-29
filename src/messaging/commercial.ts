import { binding } from "../access/binding.js";
import { commercial, lifecycleRights } from "../access/commercial.js";
import { certificateId, credentialId } from "../access/control.js";
import type { App } from "../access/registry.js";
import type { Tx } from "../storage/transaction.js";

// Called under the scope lock after bound(). A relay is not the product's
// reader. Only the current, signed generation can keep the lifecycle open.
export async function commercialReady(t: Tx, app: App) {
  if (!commercial(app.route)) return true;
  const active = binding(app);
  if (
    active
      ? active.policy.mode !== "active"
      : app.workload ||
        app.route.type !== "sink" ||
        app.environment !== "development"
  )
    return false;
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
  return lifecycleRights.every((right) =>
    ids.some(
      (k) =>
        k.right === right &&
        k.expires > +t.now &&
        !k.identifiers.some((id) => revoked.has(id)),
    ),
  );
}
