import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { Problem } from "../messages/model.js";
import { features } from "../delivery/features.js";
import { opaque, type Vault } from "../access/vault.js";
import type { Caller } from "../access/registry.js";
import type { Tx } from "../storage/transaction.js";
import { access } from "./policy.js";
import { slug } from "./settings.js";
import { parse, compose, design, ref, type Design } from "./content.js";
const version = z.int().min(1).max(2147483647);
const edition = z.strictObject({ key: slug, contractVersion: version });
const cursor = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,63}\.[1-9][0-9]{0,9}$/)
  .refine((s) => version.safeParse(Number(s.split(".")[1])).success);
export const catalogQuery = z.strictObject({
  after: cursor.optional(),
  q: slug.optional(),
});
export const actions = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("draft"),
    revision: version.or(z.literal(0)),
    definition: z.unknown(),
  }),
  edition.extend({
    action: z.enum(["publish", "disable", "archive"]),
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
  const last = result.rows[49];
  return {
    scope: t.s,
    templates: result.rows
      .slice(0, 50)
      .map(({ name, contract, revision, content, definition: d, action }) => ({
        key: name,
        contractVersion: contract,
        contentVersion: content,
        revision,
        action,
        name: d.name,
        profiles: d.profiles,
        variables: d.variables,
        locales: Object.keys(d.translations),
        fallbacks: d.fallbacks,
        defaultLocale: d.defaultLocale,
        class: d.class,
      })),
    more: result.rows.length > 50,
    ...(last && result.rows.length > 50
      ? { nextCursor: last.name + "." + last.contract }
      : {}),
  };
}
export async function edit(t: Tx, c: Caller, raw: unknown) {
  if (!access(c).managed) throw new Problem(403, "forbidden");
  const op = parse(actions, raw);
  if (op.action === "list") return catalog(t, c, op, true);
  if (op.action === "preview") {
    const d = design(op.definition);
    return compose(d, {
      key: d.key,
      contractVersion: d.contractVersion,
      variables: op.variables,
      locale: op.locale,
      exactLocale: op.exactLocale,
    });
  }
  const draft = op.action === "draft" ? design(op.definition) : null;
  const { key, contractVersion } = op.action === "draft" ? draft! : op;
  parse(version, contractVersion);
  const args = [t.s, key, contractVersion];
  if (op.action === "history")
    return {
      history: (
        await t.db.query(
          "select revision,content,action,recorded from hm_design where scope=$1 and name=$2 and contract=$3 and ($4::int is null or revision<$4) order by revision desc limit 50",
          [...args, op.before ?? null],
        )
      ).rows,
    };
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
  const def = draft ?? chosen?.definition;
  if (!def) throw new Problem(404, "missing");
  if (op.action === "version") return { definition: def };
  if (
    head &&
    (!isDeepStrictEqual(head.definition.variables, def.variables) ||
      head.definition.class !== def.class)
  )
    throw new Problem(409, "contract_changed");
  if (
    (op.action === "publish" || op.action === "draft") &&
    ((op.action === "publish" &&
      !access(c).senders.some((s) => s.class === def.class)) ||
      def.profiles?.some(
        (p) =>
          !access(c).senders.some(
            (s) => s.profile === p && s.class === def.class,
          ),
      ))
  )
    throw new Problem(403, "forbidden");
  const revision = parse(version, op.revision + 1);
  const content = op.action === "draft" ? revision : chosen!.content;
  await t.db.query(
    "insert into hm_design(scope,name,contract,revision,content,action,definition) values($1,$2,$3,$4,$5,$6,$7)",
    [...args, revision, content, op.action, def],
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
  if (!access(c).managed) throw new Problem(403, "forbidden");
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
  const d = row.definition;
  if (
    d.class !== sender.class ||
    (d.profiles && !d.profiles.includes(sender.profile))
  )
    throw new Problem(403, "forbidden");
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
  data: z.base64(),
  expiresAt: z.iso.datetime(),
});
export async function upload(t: Tx, c: Caller, vault: Vault, raw: unknown) {
  if (!access(c).assets) throw new Problem(403, "forbidden");
  if (t.catalog.payload_version !== vault.version)
    throw new Problem(503, "unavailable");
  const f = parse(asset, raw);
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
  if (
    !suffix[f.type].test(f.name) ||
    !bytes.subarray(0, 8).toString("hex").startsWith(magic[f.type]) ||
    Date.parse(f.expiresAt) <= +t.now
  )
    throw new Problem(422, "invalid_asset");
  const id = opaque("asset");
  await t.db.query(
    "insert into hm_asset(scope,id,expires,payload,version) values($1,$2,$3,$4,$5)",
    [t.s, id, f.expiresAt, vault.seal(t.s, id, f), vault.version],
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
  .refine((a) => new Set(a.map((x) => x.assetId)).size === a.length);
export async function files(
  t: Tx,
  c: Caller,
  vault: Vault,
  refs: z.output<typeof attachments>,
  expires: Date,
) {
  if (!access(c).assets) throw new Problem(403, "forbidden");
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
  return refs.map((r) => {
    const row = byId.get(r.assetId);
    if (!row) throw new Problem(422, "asset_unavailable", "/attachments");
    if (!row.payload) throw new Problem(413, "oversized", "/attachments");
    const f = parse(asset, vault.open(t.s, row.id, row.payload, row.version));
    if (r.inline && !f.type.startsWith("image/"))
      throw new Problem(422, "invalid_asset");
    return {
      name: f.name,
      type: f.type,
      data: f.data,
      id: row.id as string,
      inline: r.inline ?? false,
    };
  });
}
