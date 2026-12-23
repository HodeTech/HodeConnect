import { type App } from "../access/registry.js";
import { activeProduct, edition, type Catalog } from "../messages/catalog.js";
import {
  checkedContent,
  compatible,
  IncompatibleTemplate,
  definition,
  type Version,
} from "../messages/library.js";
import { Problem, type Submission } from "../messages/model.js";
import type { PublishedContent } from "../api/templates.js";
import type { Tx } from "./transaction.js";

// Startup is serialized by hm_stream, including first startup after 007.
// Never overwrite an edit, tombstone, or previously imported contract.
export async function importTemplates(t: Tx, catalog: Catalog) {
  const seeds = catalog.products.map((p) => ({
    id: p.revision,
    definition: definition(p),
  }));
  const incoming =
    "jsonb_to_recordset($2::jsonb) as x(id text,definition jsonb)";
  const args = [t.s, JSON.stringify(seeds)];
  await t.db.query(
    `with created as (
    insert into hm_template_version(scope,id,version,base,definition,actor)
    select $1,x.id,1,x.id,x.definition,'registry' from ${incoming}
    on conflict do nothing returning id)
    insert into hm_template_change(scope,id,revision,latest,active,state,action,actor)
    select $1,id,1,1,1,'published','import','registry' from created`,
    args,
  );
  const known = await t.db.query<{
    stored: Version["definition"];
    expected: Version["definition"];
  }>(
    `select v.definition stored,x.definition expected from hm_template_version v join ` +
      incoming +
      `
    using(id) where v.scope=$1 and v.version=1 and v.base=v.id and v.actor='registry'
    and exists(select 1 from hm_template_change c where c.scope=v.scope and c.id=v.id
      and c.revision=1 and c.action='import' and c.actor='registry')`,
    args,
  );
  if (
    known.rowCount !== seeds.length ||
    known.rows.some(({ stored, expected }) => !compatible(stored, expected))
  )
    throw new Error(
      "Stored template import mismatch. Drain and migrate the catalog with a new product revision before startup.",
    );
}

export type Head = {
  id: string;
  base: string;
  revision: number;
  latest: number;
  active: number | null;
  state: "draft" | "published" | "disabled" | "deleted";
  changedAt: Date;
};
const heads = `select v.id,v.base,h.revision,h.latest,h.active,h.state,h.changed_at as "changedAt"
  from hm_template_version v cross join lateral
  (select * from hm_template_change c where c.scope=v.scope and c.id=v.id order by revision desc limit 1) h
  where v.scope=$1 and v.version=1`;
export async function head(t: Tx, id: string) {
  return (await t.db.query<Head>(heads + " and v.id=$2", [t.s, id])).rows[0];
}
export async function list(t: Tx, catalog: Catalog) {
  return (
    await t.db.query<Head>(
      heads +
        " and (v.id<>v.base or v.base=any($2::text[])) and h.state<>'deleted' order by v.id",
      [t.s, catalog.products.map((p) => p.revision)],
    )
  ).rows;
}
export async function publishedContent(t: Tx, app: App) {
  if (!app.catalog) return [];
  return (
    await t.db.query<PublishedContent>(
      heads +
        " and v.base=any($2::text[]) and h.active is not null order by v.id",
      [t.s, app.catalog.products.map((p) => p.revision)],
    )
  ).rows;
}

export async function readVersion(t: Tx, id: string, version: number) {
  return (
    await t.db.query<Version & { createdAt: Date }>(
      `select id,base,version,definition,created_at as "createdAt"
    from hm_template_version where scope=$1 and id=$2 and version=$3`,
      [t.s, id, version],
    )
  ).rows[0];
}

export function canaryContent(source?: {
  id: string;
  base: string;
  version: number;
}) {
  return source?.version === 1 && source.id === source.base;
}
export async function selectContent(t: Tx, app: App, b: Submission) {
  const { content, locale } = b.template;
  if (!app.catalog) {
    if (content) throw new Problem(403, "forbidden");
    return;
  }
  const base = activeProduct(app.catalog, b.sender, locale)?.revision;
  if (!base || (content && b.expectedScope !== t.s))
    throw new Problem(403, "forbidden");
  const row = (
    await t.db.query<Version>(
      `select v.id,v.base,v.version,v.definition from
    (select active from hm_template_change where scope=$1 and id=$2 order by revision desc limit 1) h
    join hm_template_version v on v.scope=$1 and v.id=$2 and v.version=h.active and v.base=$3`,
      [t.s, content?.id ?? base, base],
    )
  ).rows[0];
  if (!row || (content && content.version !== row.version))
    throw new Problem(403, "forbidden");
  const source = checkedContent(app, row);
  const selected = edition(app.catalog, b, undefined, source);
  if (!selected) throw new Problem(403, "forbidden");
  return {
    id: source.id,
    base: source.base,
    version: source.version,
    pin: selected.pin,
    basePin: selected.basePin,
  };
}

export interface Binding {
  template_id: string | null;
  template_version: number | null;
  content_pin: string | null;
  base_pin: string | null;
}
export async function pinned(t: Tx, app: App, body: Submission, row: Binding) {
  if (!app.catalog)
    return !body.template.content && row.content_pin === null ? {} : undefined;
  if (!row.content_pin) return;
  // Before 008 a job had only the immutable registry pin.
  if (row.template_id === null)
    return edition(app.catalog, body, row.content_pin) ? {} : undefined;
  const version = await readVersion(t, row.template_id, row.template_version!);
  if (!version) return;
  if (!app.catalog.products.some((p) => p.revision === version.base)) return;
  let source;
  try {
    source = checkedContent(app, version);
  } catch (error) {
    if (
      error instanceof IncompatibleTemplate ||
      (error instanceof Problem && error.status === 403)
    )
      return;
    throw error;
  }
  const selected = edition(app.catalog, body, row.content_pin, source);
  if (selected && selected.basePin === row.base_pin) return { source };
}
