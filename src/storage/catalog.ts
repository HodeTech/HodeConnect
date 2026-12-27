import { syntheticCapacity } from "../access/capacity.js";
import { fingerprint } from "../platform/plan.js";
import type { Tx } from "./transaction.js";
import { scope, type App } from "../access/registry.js";
import { artifacts, catalogDigest, retainedPins } from "../messages/catalog.js";
import { Problem } from "../messages/model.js";

export interface CatalogState {
  payload_version: number;
  messaging_revision: string;
  messaging_pin: string | null;
  history_from: Date | null;
  catalog_generation: number;
  catalog_digest: string | null;
}
// The validated registry is JSON. Cache only deeply frozen process-local
// profiles, so an idle worker never serializes the whole catalog on every poll.
const sealed = new WeakMap<App, string>();
const policies = new WeakMap<App, string>();
function freeze(value: unknown) {
  if (value === null || typeof value !== "object") return;
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
}
export function sealCatalogProfile(app: App) {
  if (!app.catalog && !app.messaging) return;
  freeze(app);
  if (app.catalog) sealed.set(app, digest(app)!);
  if (app.messaging) policies.set(app, messagingPin(app)!);
}
function digest(app: App) {
  if (!app.catalog) return null;
  if (app.catalog.scope !== scope(app)) throw new Problem(503, "unavailable");
  return (
    sealed.get(app) ??
    catalogDigest(
      app.catalog,
      app.from,
      app.support,
      app.accountOrigin,
      app.route,
    )
  );
}
export function messagingPin(app: App) {
  return app.messaging
    ? (policies.get(app) ??
        fingerprint([
          app.route,
          app.messaging,
          !!app.catalog,
          ...(app.zoho || app.deliveryTest
            ? [
                app.zoho ?? null,
                app.deliveryTest ?? null,
                app.capacity ?? syntheticCapacity,
                app.enabled,
              ]
            : []),
          ...(app.messaging.portability
            ? [
                app.capacity ?? syntheticCapacity,
                app.enabled,
                app.from,
                app.support ?? null,
              ]
            : []),
        ]))
    : null;
}
export function ensureCurrent(t: Tx, app: App) {
  if (t.catalog.messaging_pin !== messagingPin(app))
    throw new Problem(503, "unavailable");
  // A drained catalog remains archived, never reset its high-water mark.
  if (app.messaging && !app.catalog) return;
  if (
    t.catalog.catalog_generation !== (app.catalog?.generation ?? 0) ||
    t.catalog.catalog_digest !== digest(app)
  )
    throw new Problem(503, "unavailable");
}

// The application stream lock orders activation, admission and the last
// reversible step before handoff. An old process cannot downgrade a scope.
export async function activate(t: Tx, app: App) {
  const pin = messagingPin(app);
  if (pin !== t.catalog.messaging_pin) {
    if (
      !app.messaging ||
      app.messaging.revision <= Number(t.catalog.messaging_revision)
    )
      throw new Error("Stale messaging policy revision");
    // A registry edit changes the envelope binding for every profile. Only
    // the route ledger may switch new work while prior jobs are outstanding.
    if (
      t.catalog.messaging_pin &&
      (
        await t.db.query(
          `select from hm_message where scope=$1 and v2 is not null
       and ($2 or v2?'provider') and state in ('queued','scheduled','retry_wait','dispatching','unknown','delayed','submitted') limit 1`,
          [
            t.s,
            !!app.messaging.portability || app.route.type === "ses-production",
          ],
        )
      ).rowCount
    )
      throw new Error("Drain portable messages before replacing the registry");
    if (
      !app.catalog &&
      (
        await t.db.query(
          "select 1 from hm_message where scope=$1 and v2 is null and state in ('queued','scheduled','retry_wait','dispatching','unknown','delayed','submitted') limit 1",
          [t.s],
        )
      ).rowCount
    )
      throw new Error(
        "Drain and reconcile prior messages before removing the catalog",
      );
    await t.db.query(
      "update hm_stream set messaging_revision=$2,messaging_pin=$3 where scope=$1",
      [t.s, app.messaging.revision, pin],
    );
    t.catalog.messaging_pin = pin;
  }
  if (!app.catalog || app.catalog.generation <= t.catalog.catalog_generation) {
    ensureCurrent(t, app);
    return;
  }
  if (t.catalog.catalog_generation === 0) {
    const waiting = await t.db.query(
      "select 1 from hm_message where scope=$1 and v2 is null and state in ('queued','scheduled','retry_wait','dispatching') limit 1",
      [t.s],
    );
    if (waiting.rowCount)
      throw new Error("Drain pending pilot jobs before catalog activation");
  }
  const revisions = artifacts(app.catalog);
  const values = JSON.stringify(revisions);
  const incoming =
    "jsonb_to_recordset($2::jsonb) as x(kind text,revision text,digest text)";
  await t.db.query(
    `insert into hm_catalog_revision(scope,kind,revision,digest)
   select $1,x.kind,x.revision,x.digest from ${incoming} on conflict do nothing`,
    [t.s, values],
  );
  const known = await t.db.query(
    `select 1 from hm_catalog_revision r join ${incoming}
   using(kind,revision,digest) where r.scope=$1`,
    [t.s, values],
  );
  if (known.rowCount !== revisions.length)
    throw new Error("Catalog revision content changed");
  // Withdrawal is irreversible for already admitted jobs, including a job
  // that may receive a safe refusal while the worker is on the network.
  const pins = retainedPins(app.catalog);
  let after = "";
  for (;;) {
    const page = await t.db.query<{ last: string; n: number }>(
      `with page as (select id,state,content_revoked,coalesce(base_pin,content_pin) content_pin from hm_message
        where scope=$1 and v2 is null and id>$3 order by id limit 500),
       withdrawn as (update hm_message m set content_revoked=true from page p
        where m.scope=$1 and m.id=p.id and p.state in ('scheduled','queued','retry_wait','dispatching')
        and not p.content_revoked and p.content_pin is not null and p.content_pin<>all($2::text[]))
       select max(id) as last,count(*)::int as n from page`,
      [t.s, pins, after],
    );
    if (page.rows[0]!.n < 500) break;
    after = page.rows[0]!.last;
  }
  await t.db.query(
    "update hm_stream set catalog_generation=$2,catalog_digest=$3 where scope=$1",
    [t.s, app.catalog.generation, digest(app)],
  );
}
