import { z } from "zod";
import { fingerprint, fullScope } from "../platform/plan.js";
import { syntheticCapacity } from "../access/capacity.js";
import { fields } from "../messages/engine.js";
import { scope, type App } from "../access/registry.js";
import { audit, Denied, reason, type DB } from "./common.js";
import type { Actor } from "./session.js";
import type { Boundary } from "./sync.js";

const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[\p{L}\p{M}\p{N} ._()-]+$/u);
const rights = z.enum([
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
  "templates.manage",
]);
const unique = <T>(v: T[]) => new Set(v).size === v.length;
export const proposal = z.strictObject({
  name: label,
  team: label,
  backup: label,
  purpose: label,
  grants: z.array(z.string().max(160)).max(32).refine(unique),
  keys: z.array(rights).max(5).refine(unique),
  copies: z.boolean(),
  route: z.enum([
    "sink",
    "sink-secondary",
    "ses-canary",
    "ses-simulator",
    "ses-test",
    "ses-sandbox",
  ]),
  second: z.int().positive(),
  day: z.int().positive(),
  monthlyMicros: z.int().positive(),
});
export const applications = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("applicationStatus"),
    after: fullScope.optional(),
    search: z.string().trim().max(64).default(""),
    phase: z.enum(["draft", "closed", "requested"]).optional(),
    provider: proposal.shape.route.optional(),
  }),
  z.strictObject({
    action: z.literal("applicationSave"),
    confirm: fullScope,
    subject: fullScope,
    revision: z.int().nonnegative(),
    reason,
    spec: proposal,
    submit: z.boolean(),
  }),
]);
export function inventory(app: App) {
  const capacity = app.capacity ?? syntheticCapacity;
  const limit = (k: "second" | "day" | "monthlyMicros") =>
    Math.min(
      ...[
        capacity.organization,
        capacity.provider,
        capacity.project,
        capacity.sender,
        capacity.application,
      ].map((c) => c[k]),
    );
  const catalog = app.catalog;
  const grants =
    catalog?.grants.flatMap((g) => {
      const p = catalog.products.find(
        (x) => x.revision === g.template && x.owner === scope(app),
      );
      if (!p || g.state !== "active") return [];
      return g.locales.map((locale) => ({
        id: [g.brand, p.revision, p.version, locale].join("/"),
        key: p.key,
        sender: p.sender,
        brand: g.brand,
        locale,
        version: p.version,
        example: p.copy[locale].subject,
        parameters: fields[p.key],
        copies: !!p.allowCopies,
      }));
    }) ?? [];
  const keys = [...new Set(app.credentials.flatMap((k) => k.scopes))];
  return {
    grants,
    keys,
    reply: app.support ? "support" : null,
    routes: [app.route.type],
    limits: {
      second: limit("second"),
      day: limit("day"),
      monthlyMicros: limit("monthlyMicros"),
    },
    tariff: capacity.tariff,
  };
}
export function validatePolicy(
  app: App,
  spec: z.infer<typeof proposal>,
  installed: boolean,
) {
  const inv = inventory(app);
  const selected = inv.grants.filter((x) => spec.grants.includes(x.id));
  if (
    (!installed && (spec.grants.length || spec.keys.length)) ||
    selected.length !== spec.grants.length ||
    (spec.copies && (!selected.length || !selected.every((x) => x.copies))) ||
    spec.keys.some((k) => !inv.keys.includes(k)) ||
    !inv.routes.some((r) => r === spec.route) ||
    spec.second > inv.limits.second ||
    spec.day > inv.limits.day ||
    spec.monthlyMicros > inv.limits.monthlyMicros
  )
    throw new Denied(422);
}
export async function manage(
  db: DB,
  b: Boundary,
  a: Actor,
  app: App,
  c: z.infer<typeof applications>,
  operation: string | undefined,
  hash: string,
) {
  if (
    !a.scope ||
    scope(app) !== a.scope ||
    !["admin", "operations"].includes(a.role ?? "")
  )
    throw new Denied();
  const admin = a.role === "admin";
  const create =
    admin &&
    !!(
      await db.query(
        "select from creation where anchor=$1 and person=$2 and generation=$3 and membership=$4 and expires>clock_timestamp()",
        [a.scope, a.person, b.generation, a.revision],
      )
    ).rowCount;
  await db.query(
    "select set_config('hc.anchor',$1,true),set_config('hc.creator',$2,true)",
    [a.scope, create ? a.person : ""],
  );
  if (c.action === "applicationStatus") {
    const rows = admin
      ? (
          await db.query(
            `select a.scope,a.phase,a.revision,a.updated,p.spec,p.digest from application a join proposal p using(scope,revision)
 where (a.scope=$1 or (a.creator=$2 and a.anchor=$1 and $3 and not a.scope=any($8::text[]))) and ($4::text is null or a.scope>$4)
 and ($5::text is null or a.phase=$5) and ($6::text is null or p.spec->>'route'=$6)
 and (strpos(lower(a.scope),lower($7))>0 or strpos(lower(p.spec->>'name'),lower($7))>0)
 order by a.scope limit 21`,
            [
              a.scope,
              a.person,
              create,
              c.after,
              c.phase,
              c.provider,
              c.search,
              b.scopes,
            ],
          )
        ).rows
      : [];
    return {
      scope: a.scope,
      create,
      inventory: admin ? inventory(app) : { ...inventory(app), grants: [] },
      items: rows.slice(0, 20),
      more: rows.length > 20,
    };
  }
  if (!admin || !operation || c.confirm !== c.subject) throw new Denied();
  if (!a.fresh) throw new Denied(403, "reauth");
  if (a.readonly) throw new Denied(423);
  const installed = c.subject === a.scope;
  const [o, p, , env] = c.subject.split("/");
  if (
    !installed &&
    (!create ||
      b.scopes.includes(c.subject) ||
      o !== app.organization ||
      p !== app.project ||
      env !== app.environment)
  )
    throw new Denied();
  const old = (
    await db.query("select * from operation where id=$1", [operation])
  ).rows[0];
  if (old) {
    if (
      old.actor !== a.person ||
      old.fingerprint !== hash ||
      old.scope !== a.scope
    )
      throw new Denied(409);
    return old.result;
  }
  validatePolicy(app, c.spec, installed);
  const phase = c.submit ? (installed ? "requested" : "closed") : "draft";
  const revision = c.revision + 1;
  // First target-side edit transfers visibility to the installed scope. Its
  // original creator may still have an unrelated project creation grant.
  const r =
    c.revision === 0
      ? await db.query(
          "insert into application(scope,anchor,creator,revision,phase) values($1,$2,$3,1,$4) on conflict do nothing",
          [c.subject, a.scope, a.person, phase],
        )
      : await db.query(
          "update application set anchor=$4,revision=revision+1,phase=$3,updated=clock_timestamp() where scope=$1 and revision=$2 and (scope=$4 or (creator=$5 and anchor=$4 and $6 and phase='draft'))",
          [c.subject, c.revision, phase, a.scope, a.person, create],
        );
  if (!r.rowCount) throw new Denied(409);
  const digest = fingerprint({
    scope: c.subject,
    generation: b.generation,
    revision,
    spec: c.spec,
  });
  const result = { revision, phase, digest };
  await db.query("insert into operation values($1,$2,$3,$4,'applied',$5)", [
    operation,
    a.person,
    a.scope,
    hash,
    result,
  ]);
  await db.query("insert into proposal values($1,$2,$3,$4,$5,$6,$7)", [
    c.subject,
    revision,
    b.generation,
    operation,
    c.spec,
    phase,
    digest,
  ]);
  await audit(
    db,
    { person: a.person, scope: a.scope, role: "admin" },
    c.action,
    c.subject,
    c.reason,
    operation,
    "applied",
    c.revision,
    revision,
    result,
  );
  return result;
}
