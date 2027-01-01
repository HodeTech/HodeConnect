import { commercial } from "../access/commercial.js";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { ItemForbidden, Problem } from "../messages/model.js";
import { features } from "../delivery/features.js";
import { opaque, type Vault } from "../access/vault.js";
import type { Caller } from "../access/registry.js";
import type { Tx } from "../storage/transaction.js";
import { access } from "./policy.js";
import { canonicalize } from "json-canonicalize";
import { digest } from "../access/registry.js";
import { credentialId } from "../access/control.js";
import { slug, horizonSeconds } from "./settings.js";
import {
  parse,
  compose,
  design,
  publishable,
  ref,
  type Design,
} from "./content.js";
const version = z.int().min(1).max(2147483647);
const edition = z.strictObject({ key: slug, contractVersion: version });
const cursor = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,63}\.[1-9]\d{0,9}$/)
  .refine((s) => version.safeParse(Number(s.split(".")[1])).success);
export const catalogQuery = z.strictObject({
  after: cursor.optional(),
  q: slug.optional(),
});
export const actions = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("draft"),
    operation: z.uuid().optional(),
    revision: version.or(z.literal(0)),
    definition: z.unknown(),
  }),
  edition.extend({
    action: z.enum(["publish", "disable", "archive"]),
    operation: z.uuid().optional(),
    revision: version,
    contentVersion: version.optional(),
  }),
  edition.extend({ action: z.literal("history"), before: version.optional() }),
  edition.extend({ action: z.literal("version"), contentVersion: version }),
  z.strictObject({
    action: z.literal("preview"),
    definition: z.unknown(),
    variables: ref.shape.variables,
    locale: ref.shape.locale,
    exactLocale: ref.shape.exactLocale,
  }),
  catalogQuery.extend({ action: z.literal("list") }),
]);
type Row = {
  name: string;
  contract: number;
  revision: number;
  action: string;
  content: number;
  definition: Design;
};
const latest =
  "select * from hm_design where scope=$1 and name=$2 and contract=$3";
export async function catalog(
  t: Tx,
  c: Caller,
  query: z.output<typeof catalogQuery> = {},
  editing = false,
  item?: z.output<typeof edition>,
) {
  if (!access(c).managed) throw new Problem(403, "forbidden");
  const [name = "", contract = "0"] = query.after?.split(".") ?? [];
  const senders = access(c).senders.map((x) => ({
    profile: x.profile,
    class: x.class,
  }));
  const result = await t.db.query<Row>(
    `select * from (select distinct on(name,contract) * from hm_design where scope=$1
 and (name,contract)>($2::text,$3::int)
 and ($4::text is null or starts_with(name,$4))
 and ($5::int is null or (contract=$5 and name=$6))
 ${editing ? "" : "and action<>'draft'"} order by name,contract,revision desc) h
 ${
   editing
     ? ""
     : `where action='publish' and exists (
  select from jsonb_to_recordset($7::jsonb) a(profile text,class text)
  where a.class=h.definition->>'class' and (not h.definition?'profiles' or h.definition->'profiles'?a.profile))`
 }
 order by name,contract limit 51`,
    [
      t.s,
      name,
      Number(contract),
      query.q ?? null,
      item?.contractVersion ?? null,
      item?.key ?? null,
      ...(editing ? [] : [JSON.stringify(senders)]),
    ],
  );
  if (item && !result.rowCount) throw new Problem(404, "missing");
  const active = editing
    ? await t.db.query<{
        name: string;
        contract: number;
        content: number;
        action: string;
      }>(
        `select k.*,a.action,a.content from unnest($2::text[],$3::int[]) k(name,contract)
    join lateral (select action,content from hm_design where scope=$1 and name=k.name and contract=k.contract and action<>'draft' order by revision desc limit 1) a on true`,
        [
          t.s,
          result.rows.map((x) => x.name),
          result.rows.map((x) => x.contract),
        ],
      )
    : null;
  if (!editing && c.key.profiles)
    for (const { definition: d } of result.rows) {
      d.profiles = [
        ...new Set(
          senders
            .filter(
              (s) =>
                s.class === d.class &&
                (!d.profiles || d.profiles.includes(s.profile)),
            )
            .map((s) => s.profile),
        ),
      ];
    }
  return catalogPage(t.s, result.rows, active?.rows, editing);
}
function catalogPage(
  scope: string,
  rows: Row[],
  active: Pick<Row, "name" | "contract" | "content" | "action">[] | undefined,
  editing: boolean,
) {
  const templates = [];
  let bytes = 0;
  for (const {
    name,
    contract,
    revision,
    content,
    definition: d,
    action,
  } of rows.slice(0, 50)) {
    const live = active?.find(
      (x) => x.name === name && x.contract === contract,
    );
    const entry = {
      key: name,
      contractVersion: contract,
      contentVersion: content,
      revision,
      action,
      ...(editing
        ? { publishedVersion: live?.action === "publish" ? live.content : null }
        : {}),
      name: d.name,
      profiles: d.profiles,
      variables: d.variables,
      locales: Object.keys(d.translations),
      fallbacks: d.fallbacks,
      defaultLocale: d.defaultLocale,
      class: d.class,
    };
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (bytes > 768 * 1024 && templates.length) break;
    templates.push(entry);
  }
  const last = rows[templates.length - 1];
  return {
    scope,
    templates,
    more: rows.length > templates.length,
    ...(last && rows.length > templates.length
      ? { nextCursor: last.name + "." + last.contract }
      : {}),
  };
}
async function previousEdit(
  t: Tx,
  operation: string,
  actor: string,
  hash: string,
) {
  const previous = (
    await t.db.query(
      "select actor,request_hash,name,contract,content,revision,action from hm_design where scope=$1 and operation=$2",
      [t.s, operation],
    )
  ).rows[0];
  if (previous) {
    if (previous.actor !== actor || previous.request_hash !== hash)
      throw new Problem(409, "conflict");
    return {
      key: previous.name,
      contractVersion: previous.contract,
      contentVersion: previous.content,
      revision: previous.revision,
      action: previous.action,
    };
  }
}
function checkPublication(
  c: Caller,
  action: string,
  head: Row | undefined,
  def: Design,
) {
  if (
    head &&
    (!isDeepStrictEqual(head.definition.variables, def.variables) ||
      head.definition.class !== def.class)
  )
    throw new Problem(409, "contract_changed");
  if (
    (action === "publish" || action === "draft") &&
    (commercial(c.app.route) !== (def.class === "marketing") ||
      (action === "publish" &&
        !access(c).senders.some((s) => s.class === def.class)) ||
      def.profiles?.some(
        (p) =>
          !access(c).senders.some(
            (s) => s.profile === p && s.class === def.class,
          ),
      ))
  )
    throw new Problem(403, "forbidden");
  if (action === "publish") publishable(def);
}
async function selectEdition(
  t: Tx,
  args: (string | number)[],
  op: Exclude<
    z.output<typeof actions>,
    { action: "list" | "preview" | "history" }
  >,
) {
  const head = (
    await t.db.query<Row>(latest + " order by revision desc limit 1", args)
  ).rows[0];
  if (
    op.action !== "version" &&
    (op.revision !== (head?.revision ?? 0) || head?.action === "archive")
  )
    throw new Problem(409, "conflict");
  const chosen =
    op.action !== "draft" && op.contentVersion
      ? (
          await t.db.query<Row>(latest + " and content=$4 and action='draft'", [
            ...args,
            op.contentVersion,
          ])
        ).rows[0]
      : head;
  if (head && !chosen && op.action !== "version")
    throw new Problem(409, "conflict", "/contentVersion");
  return { head, chosen };
}
async function checkStoredSize(t: Tx, draft: Design) {
  if (
    (
      await t.db.query(
        "select octet_length($1::jsonb::text)>524288 as oversized",
        [draft],
      )
    ).rows[0].oversized
  )
    throw new Problem(413, "oversized", "/definition");
}
async function editIdentity(t: Tx, c: Caller, op: z.output<typeof actions>) {
  const actor = credentialId(c.key.sha256);
  const operation = "operation" in op ? op.operation : undefined;
  if (!operation) return { actor };
  const hash = digest(canonicalize(op));
  const receipt = await previousEdit(t, operation, actor, hash);
  return { actor, operation, hash, receipt };
}
export async function edit(t: Tx, c: Caller, raw: unknown) {
  if (!access(c).managed) throw new Problem(403, "forbidden");
  const op = parse(actions, raw);
  if (op.action === "list") return catalog(t, c, op, true);
  if (op.action === "preview") {
    const d = design(op.definition);
    checkPublication(c, "draft", undefined, d);
    return compose(d, {
      key: d.key,
      contractVersion: d.contractVersion,
      variables: op.variables,
      locale: op.locale,
      exactLocale: op.exactLocale,
    });
  }
  const { actor, operation, hash, receipt } = await editIdentity(t, c, op);
  if (receipt) return receipt;
  const draft = op.action === "draft" ? design(op.definition) : null;
  const { key, contractVersion } = op.action === "draft" ? draft! : op;
  parse(version, contractVersion);
  const args = [t.s, key, contractVersion];
  if (op.action === "history") {
    const rows = (
      await t.db.query(
        "select revision,content,action,actor,recorded from hm_design where scope=$1 and name=$2 and contract=$3 and ($4::int is null or revision<$4) order by revision desc limit 51",
        [...args, op.before ?? null],
      )
    ).rows;
    return { history: rows.slice(0, 50), more: rows.length > 50 };
  }
  const { head, chosen } = await selectEdition(t, args, op);
  const def = draft ?? (chosen && storedDesign(chosen.definition));
  if (draft) await checkStoredSize(t, draft);
  if (!def) throw new Problem(404, "missing");
  if (op.action === "version") return { definition: def };
  checkPublication(c, op.action, head, def);
  const revision = parse(version, op.revision + 1);
  const content = op.action === "draft" ? revision : chosen!.content;
  await t.db.query(
    "insert into hm_design(scope,name,contract,revision,content,action,definition,actor,operation,request_hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [...args, revision, content, op.action, def, actor, operation, hash],
  );
  if (op.action === "disable" || op.action === "archive")
    await t.db.query(
      `update hm_message set content_revoked=true where scope=$1 and v2->>'key'=$2 and (v2->>'contractVersion')::int=$3 and state in ('scheduled','queued','retry_wait','dispatching')`,
      args,
    );
  return {
    key,
    contractVersion,
    contentVersion: content,
    revision,
    action: op.action,
  };
}
export async function published(
  t: Tx,
  c: Caller,
  r: z.output<typeof ref>,
  sender: { profile: string; class: string },
) {
  if (!access(c).managed) throw new ItemForbidden();
  parse(version, r.contractVersion);
  const row = (
    await t.db.query<Row>(
      latest + " and action<>'draft' order by revision desc limit 1",
      [t.s, r.key, r.contractVersion],
    )
  ).rows[0];
  if (
    row?.action !== "publish" ||
    (r.contentVersion && r.contentVersion !== row.content)
  )
    throw new Problem(422, "template_unavailable", "/template");
  const d = storedDesign(row.definition);
  publishable(d);
  if (
    d.class !== sender.class ||
    (d.profiles && !d.profiles.includes(sender.profile))
  )
    throw new ItemForbidden();
  const body = compose(d, r);
  return {
    body,
    selection: {
      mode: "template",
      key: r.key,
      contractVersion: r.contractVersion,
      contentVersion: row.content,
      requestedLocale: r.locale ?? d.defaultLocale,
      resolvedLocale: body.locale,
    },
  };
}
export const asset = z.strictObject({
  name: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/)
    .max(90),
  type: z.enum(["image/png", "image/jpeg", "application/pdf"]),
  data: z.base64().min(1).max(32768),
  expiresAt: z.iso.datetime(),
});
export async function upload(t: Tx, c: Caller, vault: Vault, raw: unknown) {
  if (!access(c).assets) throw new Problem(403, "forbidden");
  if (t.catalog.payload_version !== vault.version)
    throw new Problem(503, "unavailable");
  const parsed = asset.safeParse(raw);
  if (!parsed.success)
    throw new Problem(
      422,
      "invalid_asset",
      "/" + String(parsed.error.issues[0]?.path[0] ?? ""),
    );
  const f = parsed.data;
  if (
    Date.parse(f.expiresAt) <= +t.now ||
    Date.parse(f.expiresAt) > +t.now + horizonSeconds * 1000
  )
    throw new Problem(422, "invalid_asset", "/expiresAt");
  const bytes = Buffer.from(f.data, "base64");
  const magic = {
    "image/png": "89504e470d0a1a0a",
    "image/jpeg": "ffd8ff",
    "application/pdf": "255044462d",
  };
  const suffix = {
    "image/png": /\.png$/i,
    "image/jpeg": /\.jpe?g$/i,
    "application/pdf": /\.pdf$/i,
  };
  if (!suffix[f.type].test(f.name))
    throw new Problem(422, "invalid_asset", "/name");
  const ends = {
    "image/png": "49454e44ae426082",
    "image/jpeg": "ffd9",
    "application/pdf": "2525454f46",
  };
  const tail = bytes.subarray(-32).toString("latin1").trimEnd();
  if (
    !bytes.subarray(0, 8).toString("hex").startsWith(magic[f.type]) ||
    !(f.type === "application/pdf"
      ? tail.endsWith("%%EOF")
      : bytes.subarray(-8).toString("hex").endsWith(ends[f.type]))
  )
    throw new Problem(422, "invalid_asset", "/data");
  // Admission holds the scope stream lock. Count even expired ciphertext
  // until maintenance actually reclaims the space.
  const id = opaque("asset");
  const payload = vault.seal(t.s, id, f);
  const capacity = access(c).assetStorageBytes ?? 64 * 1024 * 1024;
  const {
    rows: [storage],
  } = await t.db.query(
    "select coalesce(sum(octet_length(payload)),0) used from hm_asset where scope=$1",
    [t.s],
  );
  if (Number(storage.used) + payload.length > capacity)
    throw new Problem(503, "unavailable", "/data", 60);
  await t.db.query(
    "insert into hm_asset(scope,id,expires,payload,version,created) values($1,$2,$3,$4,$5,$6)",
    [t.s, id, new Date(f.expiresAt), payload, vault.version, t.now],
  );
  return { assetId: id, state: "quarantine", expiresAt: f.expiresAt };
}
export const attachments = z
  .array(
    z.strictObject({
      assetId: z.string().regex(/^asset_[a-zA-Z0-9_-]{24}$/),
      inline: z.boolean().optional(),
    }),
  )
  .nonempty()
  .max(32)
  .refine((a) => new Set(a.map((x) => x.assetId)).size === a.length);
export async function files(
  t: Tx,
  c: Caller,
  vault: Vault,
  refs: z.output<typeof attachments>,
  expires: Date,
) {
  if (!access(c).assets) throw new ItemForbidden();
  const rows = (
    await t.db.query(
      // Do not move an oversized batch of encrypted assets into the API.
      // The encrypted JSON includes base64 and a small metadata envelope.
      `select id,version,case when sum(octet_length(payload)) over() <= $4
       then payload end as payload from hm_asset where scope=$1
       and id=any($2) and state='ready' and expires>=$3`,
      [t.s, refs.map((r) => r.assetId), expires, features.maxEncodedBytes],
    )
  ).rows;
  const byId = new Map(rows.map((row) => [row.id, row]));
  return refs.map((r, index) => {
    const row = byId.get(r.assetId);
    if (!row) throw new Problem(422, "asset_unavailable", "/attachments");
    if (!row.payload) throw new Problem(413, "oversized", "/attachments");
    const f = parse(asset, vault.open(t.s, row.id, row.payload, row.version));
    if (r.inline && !f.type.startsWith("image/"))
      throw new Problem(
        422,
        "invalid_asset",
        "/attachments/" + index + "/inline",
      );
    return {
      name: f.name,
      type: f.type,
      data: f.data,
      id: row.id as string,
      inline: r.inline ?? false,
    };
  });
}

function storedDesign(input: unknown) {
  try {
    return design(input);
  } catch (error) {
    if (error instanceof Problem) throw new Problem(503, "unavailable");
    throw error;
  }
}
