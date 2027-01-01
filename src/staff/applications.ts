import { commercial } from "../access/commercial.js";
import { senderAddresses } from "../messages/senders.js";
import { ensureSettled } from "./common.js";
import type { Work } from "./work.js";
import { z } from "zod";
import { fingerprint, fullScope } from "../platform/plan.js";
import { syntheticCapacity } from "../access/capacity.js";
import { fields } from "../messages/engine.js";
import { scope, type App } from "../access/registry.js";
import { audit, Denied, reason, type DB } from "./common.js";
import type { Actor } from "./session.js";
import type { Boundary } from "./sync.js";

import {
  flexible,
  proposal,
  matchesProvision,
  commercialProposal,
} from "../access/proposal.js";
import { technicalLimits } from "../access/provider.js";
export { proposal };
export const applications = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("applicationStatus"),
    currentOnly: z.boolean().optional(),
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
type Access = Pick<
  Awaited<ReturnType<Work["entitlements"]>>,
  "rights" | "live"
>;
export function inventory(app: App, access: Access, administrator = false) {
  const configured = !!app.capacity || app.route.type === "sink";
  const capacity = app.capacity ?? syntheticCapacity;
  const catalog = app.catalog;
  const grants =
    catalog?.grants.flatMap((g) => {
      const p = catalog.products.find(
        (x) => x.revision === g.template && x.owner === scope(app),
      );
      if (!p || g.state !== "active") return [];
      return access.live
        .filter((x) => x.base === p.revision)
        .flatMap((content) =>
          g.locales.map((locale) => ({
            id: [
              g.brand,
              p.revision,
              p.version,
              locale,
              content.id,
              content.active,
            ].join("/"),
            key: p.key,
            sender: p.sender,
            brand: g.brand,
            locale,
            version: p.version,
            example:
              content.active === 1 && content.id === p.revision
                ? p.copy[locale].subject
                : "",
            parameters: fields[p.key],
            copies: !!p.allowCopies,
          })),
        );
    }) ?? [];
  const keys = [...new Set(access.rights)];
  return {
    grants,
    keys,
    reply: app.support ? "support" : null,
    routes:
      app.route.type === "sink" && !app.route.commercial
        ? ["sink", "sink-secondary"]
        : [app.route.type],
    senders: Object.entries(app.from).map(([profile, address]) => ({
      profile,
      domain: address!.split("@")[1]!.toLowerCase(),
      ...(access.rights.length && {
        addresses: senderAddresses(app, profile as keyof App["from"]) ?? [
          address,
        ],
      }),
    })),
    concurrent: configured
      ? Math.min(
          ...[
            capacity.organization,
            capacity.project,
            capacity.sender,
            capacity.provider,
            capacity.application,
          ].map((x) => x.concurrent),
        )
      : 0,
    ...(flexible(app)
      ? {
          apiVersion: 2,
          ...((administrator || access.rights.length) && {
            messaging: app.messaging,
            ...(administrator &&
              "commercial" in app.route &&
              app.route.commercial && {
                oneClickOrigins: app.route.oneClickOrigins,
              }),
          }),
        }
      : {}),
    recipientHour: app.recipientLimitPerHour,
    allocation: technicalLimits(app, true),
    limits: technicalLimits(app) ?? { second: 0, day: 0, monthlyMicros: 0 },
    tariff: configured ? capacity.tariff : null,
  };
}
function validateProvision(
  app: App,
  spec: z.infer<typeof proposal>,
  installed: boolean,
  keys: ReturnType<typeof inventory>["keys"],
  submit: boolean,
) {
  if (
    spec.provision?.senders.some((s) => s.class === "marketing") &&
    !(
      (app.environment === "development" && spec.route === "sink") ||
      (app.environment === "production" && spec.route === "ses-production")
    )
  )
    throw new Denied(422, "route");
  if (
    installed &&
    (spec.provision?.senders.some(
      (s) => (s.class === "marketing") !== commercial(app.route),
    ) ||
      (submit && !commercialProposal(app, spec)))
  )
    throw new Denied(422, "provision");
  if (
    installed &&
    submit &&
    spec.provision &&
    (!matchesProvision(app, spec.provision) ||
      spec.provision.rights.some((k) => !keys.includes(k)))
  )
    throw new Denied(422, "provision");
}
export function validatePolicy(
  app: App,
  spec: z.infer<typeof proposal>,
  installed: boolean,
  access: Access & { head?: { unexpired: boolean } | undefined },
  submit = true,
) {
  const inv = inventory(app, access);
  // A new revision supersedes staff.requested. Keep the archived request
  // available for commercial checks and renewals, including while paused.
  if (installed && commercial(app.route) && access.head?.unexpired)
    throw new Denied(423, "publication");
  validateProvision(app, spec, installed, inv.keys, submit);
  if (installed && (spec.apiVersion === 2) !== flexible(app))
    throw new Denied(422, "apiVersion");
  const selected = inv.grants.filter((x) => spec.grants.includes(x.id));
  if (
    (!installed && spec.grants.length) ||
    selected.length !== spec.grants.length
  )
    throw new Denied(422, "grants");
  if (
    spec.copies &&
    (!installed ||
      (spec.apiVersion === 2
        ? !app.messaging?.copies
        : !selected.length || !selected.every((x) => x.copies)))
  )
    throw new Denied(422, "copies");
  if (
    (!installed && spec.keys.length) ||
    spec.keys.some((k) => !inv.keys.includes(k))
  )
    throw new Denied(422, "keys");
  if (!inv.routes.includes(spec.route)) throw new Denied(422, "route");
  for (const field of ["second", "day", "monthlyMicros"] as const)
    if ((spec[field] ?? 0) > inv.limits[field]) throw new Denied(422, field);
}
type ApplicationCommand = z.infer<typeof applications>;
const setupRoute: z.infer<typeof proposal>["route"] = "ses-production";
function emptyInventory(limits: NonNullable<Boundary["onboarding"]>) {
  return {
    limits,
    grants: [],
    keys: [],
    senders: [],
    routes: [setupRoute],
    reply: null,
    concurrent: 0,
    recipientHour: 0,
    tariff: null,
  };
}
async function applicationStatus(
  db: DB,
  b: Boundary,
  a: Actor,
  work: Work | undefined,
  c: Extract<ApplicationCommand, { action: "applicationStatus" }>,
  create: boolean,
) {
  const admin = a.role === "admin";
  const rows = admin
    ? (
        await db.query(
          `select a.scope,case when p.generation=$9 then a.phase else 'stale' end phase,a.phase saved_phase,a.revision,a.updated,p.spec,p.digest,
 count(*) filter(where p.generation=$9 and a.phase='draft') over()::int as drafts from application a join proposal p using(scope,revision)
 where (a.scope=$1 or (a.creator=$2 and a.anchor=$1 and $3 and not a.scope=any($8::text[]))) and ($4::text is null or a.scope>$4)
 and ($5::text is null or a.phase=$5) and ($6::text is null or p.spec->>'route'=$6)
 and (strpos(lower(a.scope),lower($7))>0 or strpos(lower(translate(p.spec->>'name','İı','ii')),lower(translate($7,'İı','ii')))>0)
 order by a.scope limit 21`,
          [
            a.scope,
            a.person,
            (create || (!work && !!b.onboarding)) && !c.currentOnly,
            c.after,
            c.phase,
            c.provider,
            c.search,
            b.scopes,
            b.generation,
          ],
        )
      ).rows
    : [];
  const access = admin ? await work?.entitlements() : undefined;
  const head = access?.head;
  const effective = head?.requested
    ? (
        await db.query(
          "select spec,digest from proposal where scope=$1 and revision=$2 and digest=$3 and phase='requested' and generation=$4",
          [a.scope, head.revision, head.proposal, b.generation],
        )
      ).rows[0]
    : undefined;
  return {
    scope: a.scope,
    ...(a.scope &&
      b.endpoints?.[a.scope] && { endpoint: b.endpoints[a.scope] }),
    effective,
    generation: head?.generation,
    controlRevision: access?.revision,
    create,
    preview: admin ? (work?.preview?.() ?? null) : null,
    inventory: work
      ? inventory(work.app, access ?? { live: [], rights: [] }, admin)
      : emptyInventory(b.onboarding!),
    drafts: rows[0]?.drafts ?? 0,
    items: rows.slice(0, 20).map(({ drafts: _total, ...item }) => item),
    more: rows.length > 20,
  };
}
async function validateSave(
  work: Work,
  c: Extract<ApplicationCommand, { action: "applicationSave" }>,
  installed: boolean,
) {
  const app = work.app;
  validatePolicy(app, c.spec, installed, await work.entitlements(), c.submit);
  if (
    installed &&
    c.submit &&
    (!c.spec.keys.length ||
      (c.spec.keys.includes("messages.write") &&
        c.spec.apiVersion !== 2 &&
        !c.spec.grants.length))
  )
    throw new Denied(422, c.spec.keys.length ? "grants" : "keys");
  if (installed && c.submit && app.route.type !== "sink") {
    const preview = work.preview();
    const limits = technicalLimits(app, c.spec.apiVersion === 2);
    if (
      !preview ||
      !limits ||
      preview.rows.some((x) => x.errors.length) ||
      (c.spec.day ?? limits.day) > preview.ceiling.day ||
      (c.spec.second ?? limits.second) > preview.ceiling.second
    )
      throw new Denied(422, "route");
  }
}
async function saveProposal(
  db: DB,
  b: Boundary,
  a: Actor,
  c: Extract<ApplicationCommand, { action: "applicationSave" }>,
  operation: string,
  hash: string,
  options: { installed: boolean; create: boolean },
) {
  const { installed, create } = options;
  const submitted = installed ? "requested" : "closed";
  const phase = c.submit ? submitted : "draft";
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
  if (!r.rowCount)
    throw new Denied(409, !c.revision && !installed ? "slug" : undefined);
  const digest = fingerprint({
    scope: c.subject,
    phase,
    operation,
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
    {
      action: c.action,
      target: c.subject,
      reason: c.reason,
      operation,
      outcome: "applied",
      prior: c.revision,
      revision,
      details: result,
    },
  );
  return result;
}
function isInstalled(
  c: Extract<ApplicationCommand, { action: "applicationSave" }>,
  a: Actor,
  b: Boundary,
  create: boolean,
) {
  const installed = c.subject === a.scope;
  if (installed && b.onboarding && a.scope === b.scopes[0]) throw new Denied();
  const [o, p, , env] = c.subject.split("/");
  const [organization, project, , environment] = a.scope!.split("/");
  if (
    !installed &&
    (!create ||
      b.scopes.includes(c.subject) ||
      o !== organization ||
      p !== project ||
      env !== environment)
  )
    throw new Denied();
  return installed;
}
export async function manage(
  db: DB,
  b: Boundary,
  a: Actor,
  work: Work | undefined,
  c: z.infer<typeof applications>,
  operation: string | undefined,
  hash: string,
) {
  if (
    !a.scope ||
    (work
      ? (!!b.onboarding && a.scope === b.scopes[0]) ||
        scope(work.app) !== a.scope
      : !b.onboarding || a.scope !== b.scopes[0] || a.role !== "admin") ||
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
    [
      a.scope,
      create ||
      (!work && b.onboarding && admin && c.action === "applicationStatus")
        ? a.person
        : "",
    ],
  );
  if (c.action === "applicationStatus") {
    return applicationStatus(db, b, a, work, c, create);
  }
  if (!admin || !operation || c.confirm !== c.subject) throw new Denied();
  if (!a.fresh) throw new Denied(403, "reauth");
  if (a.readonly) throw new Denied(423);
  const installed = isInstalled(c, a, b, create);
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
  await ensureSettled(db, a.scope);
  if (work) await validateSave(work, c, installed);
  else validateDraft(c.spec, b.onboarding!);
  return saveProposal(db, b, a, c, operation, hash, {
    installed,
    create,
  });
}

function validateDraft(
  spec: z.infer<typeof proposal>,
  limits: NonNullable<Boundary["onboarding"]>,
) {
  if (spec.grants.length) throw new Denied(422, "grants");
  if (spec.keys.length) throw new Denied(422, "keys");
  if (spec.copies) throw new Denied(422, "copies");
  if (spec.route !== setupRoute) throw new Denied(422, "route");
  for (const field of ["second", "day", "monthlyMicros"] as const)
    if ((spec[field] ?? 0) > limits[field]) throw new Denied(422, field);
}
