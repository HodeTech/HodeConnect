import { credentialId } from "../access/control.js";
import type { Caller } from "../access/registry.js";
import { previewInput } from "../api/openapi.js";
import {
  retainedPins,
  type Catalog,
  type Product,
} from "../messages/catalog.js";
import { compose, type Locale } from "../messages/engine.js";
import {
  checkedContent,
  definition,
  editable,
  validCopy,
} from "../messages/library.js";
import { Problem } from "../messages/model.js";
import { head, list, readVersion, type Head } from "./library.js";
import type { Tx } from "./transaction.js";

type Change = { id: string; expected: number };
export type Command =
  | { action: "list" }
  | { action: "get"; id: string }
  | { action: "history"; id: string; before?: number }
  | { action: "version"; id: string; version: number }
  | {
      action: "preview";
      id: string;
      version: number;
      locale: Locale;
      variables: unknown;
      copy?: unknown;
    }
  | { action: "create"; id: string; base: string; copy: unknown }
  | (Change & { action: "save"; copy: unknown })
  | (Change & { action: "publish"; version: number })
  | (Change & { action: "disable" })
  | (Change & { action: "delete" });

const conflict = () => new Problem(409, "conflict");
const missing = () => new Problem(404, "missing");

function grants(c: Catalog, base: string) {
  return c.grants.filter((g) => g.template === base && g.state === "active");
}
function describe(c: Catalog, row: Head) {
  return {
    ...row,
    owner: c.scope,
    locales: grants(c, row.base).flatMap((g) => g.locales),
  };
}
function approved(c: Catalog, base: string) {
  const product = c.products.find((p) => p.revision === base);
  if (!product || !grants(c, base).length) throw new Problem(403, "forbidden");
  return product;
}
async function save(
  t: Tx,
  id: string,
  version: number,
  product: Product,
  copy: unknown,
  actor: string,
) {
  const source = definition(product, validCopy(product, copy));
  await t.db.query(
    `insert into hm_template_version(scope,id,version,base,definition,actor) values($1,$2,$3,$4,$5,$6)`,
    [t.s, id, version, product.revision, source, actor],
  );
}
async function withdraw(t: Tx, c: Catalog, row: Head) {
  // Jobs admitted before 008 have no template id. Only a default can own
  // those immutable pins. Previously removed grants have already revoked them.
  const legacy =
    row.id === row.base
      ? retainedPins({
          ...c,
          grants: c.grants.filter((g) => g.template === row.id),
        })
      : [];
  // The stream lock excludes concurrent admissions. Each page leaves the
  // pending partial index and the transaction commits the withdrawal once.
  const groups: [string, string | string[]][] = [["template_id=$2", row.id]];
  if (legacy.length)
    groups.push([
      "template_id is null and content_pin=any($2::text[])",
      legacy,
    ]);
  for (const [match, value] of groups) {
    for (;;) {
      const result = await t.db.query(
        `with page as materialized (select id from hm_message where scope=$1 and ` +
          match +
          `
          and state in ('scheduled','queued','retry_wait','dispatching') and not content_revoked limit 500)
        update hm_message m set content_revoked=true from page p where m.scope=$1 and m.id=p.id`,
        [t.s, value],
      );
      if (result.rowCount !== 500) break;
    }
  }
}

async function history(t: Tx, cmd: Extract<Command, { action: "history" }>) {
  const { id } = cmd;
  const { rows } = await t.db.query(
    `select revision,action,latest,active,state,actor,changed_at as "changedAt" from hm_template_change
        where scope=$1 and id=$2 and ($3::integer is null or revision<$3) order by revision desc limit 51`,
    [t.s, id, cmd.before ?? null],
  );
  return {
    items: rows.slice(0, 50),
    nextBefore: rows.length > 50 ? rows[49].revision : null,
  };
}

async function versionFor(t: Tx, current: Head, version: number) {
  const row = await readVersion(t, current.id, version);
  if (!row) throw missing();
  if (row.base !== current.base) throw new Problem(503, "unavailable");
  return row;
}

async function preview(
  t: Tx,
  app: Caller["app"],
  c: Catalog,
  current: Head,
  cmd: Extract<Command, { action: "preview" }>,
) {
  const row = await versionFor(t, current, cmd.version);
  const product = approved(c, current.base);
  const content = checkedContent(app, row);
  const grant = grants(c, current.base).find((g) =>
    g.locales.includes(cmd.locale),
  );
  const brand = c.brands.find((b) => b.revision === grant?.brand);
  if (!brand) throw new Problem(403, "forbidden");
  const input = previewInput({
    key: product.key,
    version: product.version,
    locale: cmd.locale,
    variables: cmd.variables,
  });
  const source =
    cmd.copy === undefined ? content.copy : validCopy(product, cmd.copy);
  return compose(input, app.accountOrigin, {
    brand,
    copy: source[cmd.locale],
  });
}

type Publication = Pick<Head, "latest" | "active" | "state">;

async function revise(
  t: Tx,
  app: Caller["app"],
  c: Catalog,
  current: Head,
  cmd: Extract<Command, Change>,
  actor: string,
): Promise<Publication> {
  if (cmd.expected !== current.revision)
    throw new Problem(412, "stale_revision");
  const { latest, active, state } = current;
  switch (cmd.action) {
    case "save":
      await save(
        t,
        current.id,
        latest + 1,
        approved(c, current.base),
        cmd.copy,
        actor,
      );
      return { latest: latest + 1, active, state };
    case "publish": {
      const row = await versionFor(t, current, cmd.version);
      approved(c, current.base);
      checkedContent(app, row);
      if (active === cmd.version) throw conflict();
      return { latest, active: cmd.version, state: "published" };
    }
    case "disable":
      if (state !== "published") throw conflict();
      await withdraw(t, c, current);
      return { latest, active: null, state: "disabled" };
    case "delete":
      if (active !== null) throw conflict();
      return { latest, active: null, state: "deleted" };
  }
}

// Every command runs under the scoped stream lock, including the comparison
// with the editor's revision. A failed write rolls back both rows together.
export async function editTemplates(t: Tx, caller: Caller, cmd: Command) {
  const { app, key } = caller;
  const c = app.catalog;
  if (!editable(app) || !c) throw new Problem(403, "forbidden");
  const actor = credentialId(key.sha256);
  if (cmd.action === "list")
    return { items: (await list(t, c)).map((row) => describe(c, row)) };
  const { id, action } = cmd;
  const current = await head(t, id);
  let next: Publication;
  if (cmd.action === "create") {
    if (
      current ||
      (await list(t, c)).filter((row) => row.id !== row.base).length >= 64
    )
      throw conflict();
    await save(t, id, 1, approved(c, cmd.base), cmd.copy, actor);
    next = { latest: 1, active: null, state: "draft" };
  } else {
    if (!current || current.state === "deleted") throw missing();
    switch (cmd.action) {
      case "get":
        return describe(c, current);
      case "history":
        return history(t, cmd);
      case "version":
        return { owner: t.s, ...(await versionFor(t, current, cmd.version)) };
      case "preview":
        return preview(t, app, c, current, cmd);
      default:
        next = await revise(t, app, c, current, cmd, actor);
    }
  }
  const { latest, active, state } = next;
  await t.db.query(
    `insert into hm_template_change(scope,id,revision,latest,active,state,action,actor)
    values($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      t.s,
      id,
      (current?.revision ?? 0) + 1,
      latest,
      active,
      state,
      action,
      actor,
    ],
  );
  return describe(c, (await head(t, id))!);
}
