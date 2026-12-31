import type { statusResponse } from "../platform/status.js";
import { commercial } from "../access/commercial.js";
import type { Pool } from "pg";
import { z } from "zod";
import {
  fingerprint,
  fullScope,
  permitted,
  templateAction,
} from "../platform/plan.js";
import {
  ensureSettled,
  audit,
  Denied,
  ExpiredProbe,
  lock,
  scopeLock,
  tx,
  uuid,
  type DB,
} from "./common.js";
import { apply, browse, edit, list } from "./directory.js";
import { authorize, choices, issue, type Actor } from "./session.js";
import type { Boundary } from "./sync.js";
import { command, type Work, type Command } from "./work.js";
import { live } from "../delivery/directory.js";
import { rehearsal } from "../delivery/portability.js";
import { digest } from "../access/registry.js";

import { applications, manage } from "./applications.js";
const self = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("overview"),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  }),
  z.strictObject({ action: z.literal("profile") }),
  z.strictObject({
    action: z.literal("result"),
    id: uuid,
    closeMissing: z.literal(true).optional(),
  }),
  z.strictObject({ action: z.literal("switch"), scope: fullScope }),
  z.strictObject({
    action: z.literal("close"),
    target: z.union([uuid, z.literal("all")]),
  }),
  z.strictObject({ action: z.literal("extend") }),
]);
export const envelope = z.strictObject({
  scope: fullScope.nullable(),
  operation: uuid.optional(),
  command: z.union([self, browse, edit, command, applications]),
});
type Request = z.infer<typeof envelope>;
type Write = Extract<Command, { confirm: string }>;
type Response = { body: unknown; token?: string };
const logActor = (a: Actor) => ({ ...a, role: a.role ?? "self" });
export const csrf = (token: string) => digest("staff-csrf:" + token);
function parseOperation(raw: unknown) {
  const result = envelope.safeParse(raw);
  if (!result.success) throw new Denied(422);
  const r = result.data,
    c = r.command;
  const write =
    "confirm" in c && c.action !== "applicationSave" ? c : undefined;
  const mutating =
    !!write ||
    c.action === "applicationSave" ||
    "target" in c ||
    c.action === "switch" ||
    c.action === "extend";
  if (mutating !== !!r.operation) throw new Denied(422);
  return { r, c, write, mutating };
}
function metadata(c: Write, a: Actor) {
  if (c.action === "providerSave" || c.action === "providerTest")
    return {
      membership: a.revision,
      revision: c.revision,
      digest: fingerprint(c),
    };
  if (c.action === "routeChange")
    return {
      membership: a.revision,
      profile: c.profile,
      target: c.target,
      revision: c.revision,
    };
  if (c.action === "designWrite") {
    const op = c.op;
    return {
      membership: a.revision,
      action: op.action,
      contractVersion:
        op.action === "draft"
          ? op.definition.contractVersion
          : op.contractVersion,
      contentVersion: "contentVersion" in op ? op.contentVersion : null,
    };
  }
  return {
    membership: a.revision,
    base: "base" in c ? c.base : null,
    version: "version" in c ? c.version : null,
  };
}
function auditTarget(c: Request["command"], fallback: string) {
  if (c.action === "routeChange") return fallback;
  if (c.action === "designWrite")
    return c.op.action === "draft" ? c.op.definition.key : c.op.key;
  if ("target" in c) return c.target;
  if ("id" in c) return c.id;
  if ("key" in c && c.key) return c.key;
  return fallback;
}
function available(work: Work | undefined, action: string) {
  if (templateAction(action)) return !!work?.editing;
  if (action === "designRead" || action === "designWrite")
    return !!work?.designing;
  if (action === "trial" || action === "trialSend") return !!work?.testing;
  if (action === "routeCheck" || action === "routeChange")
    return !!work?.app.messaging?.portability;
  if (action === "simulate" || action === "quota") return !!work?.app.messaging;
  return true;
}
type LocalCommand = Exclude<
  Request["command"],
  { action: "applicationSave" | "applicationStatus" } | Write
>;
function auditResult(
  db: DB,
  actor: ReturnType<typeof logActor>,
  c: LocalCommand,
  body: Record<string, unknown>,
  context: {
    target: string;
    ticket: string;
    id: string;
    prior: number | string | undefined;
  },
) {
  const { target, ticket, id, prior } = context;
  return audit(db, actor, {
    action: c.action,
    target: typeof body.id === "string" ? body.id : target,
    reason: ticket,
    operation: id,
    outcome: "applied",
    prior: typeof body.id === "string" ? 0 : prior,
    revision: Number(body.revision) || undefined,
    details: typeof body.id === "string" ? { ...body, member: target } : body,
  });
}
// An explicitly closed missing ID can never commit later. A concurrent insert
// wins or rolls back atomically on the same operation primary key.
async function closeMissing(db: DB, a: Actor, id: string) {
  if (a.readonly) throw new Denied(423);
  if (!a.fresh) throw new Denied(403, "reauth");
  const claimed = await db.query(
    "insert into operation(id,actor,scope,fingerprint,state) values($1,$2,$3,'closed','denied') on conflict(id) do nothing",
    [id, a.person, a.scope],
  );
  if (claimed.rowCount)
    await audit(db, logActor(a), {
      action: "closeMissing",
      target: id,
      operation: id,
      reason: "self",
      outcome: "denied",
    });
}
function priorRevision(c: Request["command"]) {
  if (c.action === "designWrite") return c.op.revision;
  return "revision" in c ? c.revision : undefined;
}
// Store only the opaque receipt for a downstream replay.
function replayReceipt(c: Write, body: Awaited<ReturnType<Work["run"]>>) {
  if (c.action !== "trialSend" && c.action !== "providerTest")
    return { revision: body.revision };
  return {
    id: body.id,
    recipients: body.recipients.map((x: { messageId: string }) => ({
      messageId: x.messageId,
    })),
  };
}
function recoverableAction(action: string) {
  return [
    "providerSave",
    "providerTest",
    "routeChange",
    "quota",
    "trialSend",
    "designWrite",
  ].includes(action);
}
async function requireStudioAccess(work: Work | undefined, action: string) {
  if (action === "trial" || action === "trialSend") {
    if (!(await work?.studioAccess())?.testing)
      throw new Denied(403, "testing");
  } else if (
    (action === "designRead" || action === "designWrite") &&
    !(await work?.studioAccess())?.designs
  )
    throw new Denied(403, "designs");
}
async function operationResult(
  db: DB,
  id: string,
  person: string,
  scope: string | null,
  hash: string,
  action: string,
): Promise<Response | { retry: true } | undefined> {
  const prev = (await db.query("select * from operation where id=$1", [id]))
    .rows[0];
  if (prev) {
    if (
      prev.actor !== person ||
      prev.scope !== scope ||
      prev.fingerprint !== hash
    )
      throw new Denied(409);
    // A new attempt must carry the same authenticated actor, scope, body
    // and operation ID. Only commands with downstream deduplication replay.
    if (prev.state === "pending" && recoverableAction(action))
      return { retry: true };
    return { body: prev.result ?? { state: prev.state } };
  }
}
export class Service {
  constructor(
    private readonly pool: Pool,
    readonly b: Boundary,
    private readonly work: Map<string, Work>,
    private readonly platform?: () => z.infer<typeof statusResponse>,
  ) {}
  private searchOptions(a: Actor) {
    const app = a.scope ? this.work.get(a.scope)?.app : null;
    return {
      ...(a.role === "admin" && app?.messaging
        ? {
            providerManagement: live(app) || rehearsal(app),
            traceSenders: [
              ...new Set(app.messaging.senders.map((x) => x.address)),
            ],
            recipientSearch: !!this.work.get(a.scope!)?.recipientLookup,
          }
        : {}),
    };
  }
  private applicationProfile(a: Actor, app: Work["app"]) {
    return {
      organization: app.organization,
      project: app.project,
      app: app.app,
      environment: app.environment,
      ...(a.role === "finance" ? { provider: app.route.type } : {}),
      ...(a.role === "operations" || a.role === "admin"
        ? {
            provider: app.route.type,
            limitPerMinute: app.limitPerMinute,
            recipientLimitPerHour: app.recipientLimitPerHour,
            senders: app.messaging
              ? [...new Set(app.messaging.senders.map((x) => x.profile))]
              : Object.keys(app.from),
          }
        : {}),
    };
  }
  async profile(db: DB, a: Actor, token: string) {
    const app = a.scope ? this.work.get(a.scope)?.app : null;
    const canUseStudio = a.role === "admin" || a.role === "editor";
    const closed = { testing: false, designs: false, editing: false };
    // A development user can request an available editor role before holding it.
    const studio =
      (a.scope &&
        (canUseStudio || app?.environment === "development") &&
        (await this.work.get(a.scope)?.studioAccess())) ||
      closed;
    const offers = (
      await db.query(
        `select id,scope,role,revision,least(until_at,expires) expires,until_at from invitation where target=$1 and status='approved' and expires>now() and (until_at is null or until_at>now()) and scope=any($2)`,
        [a.person, this.b.scopes],
      )
    ).rows;
    const sessions = (
      await db.query(
        "select id,scope,touched,ends from sessions where person=$1 and touched>now()-interval '15 minutes' and ends>now() order by touched desc",
        [a.person],
      )
    ).rows;
    return {
      ...a,
      destinations: a.scope
        ? this.b.destinations?.filter(
            (d) =>
              d.scope.slice(0, d.scope.lastIndexOf("/")) ===
              a.scope!.slice(0, a.scope!.lastIndexOf("/")),
          )
        : [],
      ...(this.b.onboarding && a.scope && a.scope === this.b.scopes[0]
        ? {
            management: true,
            organization: a.scope.split("/")[0],
            project: a.scope.split("/")[1],
            app: "management",
            environment: "production",
            provider: "ses-production",
          }
        : {}),
      ...(canUseStudio ? studio : closed),
      editorAvailable: studio.designs || studio.editing,
      freshUntil: new Date(+a.authenticated + 300000),
      messaging: !!app?.messaging,
      ...(app && commercial(app.route) && { commercial: true }),
      ...this.searchOptions(a),
      csrf: csrf(token),
      offers,
      roleRequest: a.scope
        ? ((
            await db.query(
              "select id,role,least(until_at,expires) expires,revision,reason from invitation where scope=$1 and target=$2 and requester=target and status='requested' and expires>now() and (until_at is null or until_at>now())",
              [a.scope, a.person],
            )
          ).rows[0] ?? null)
        : null,
      sessions,
      grants: await choices(db, this.b, a.person),
      ...(app && this.applicationProfile(a, app)),
    };
  }
  private async limitTrace(db: DB, a: Actor, scope: string) {
    if (!this.work.get(scope)?.app.messaging) throw new Denied();
    const hits = await db.query(
      `insert into throttle(bucket,source,hits) values(floor(extract(epoch from now())/60),$1,1)
        on conflict(bucket,source) do update set hits=throttle.hits+1 returning hits`,
      [digest("trace:" + a.person)],
    );
    if (hits.rows[0].hits > 30) throw new Denied(429);
  }
  private async scopedCommand(db: DB, a: Actor, r: Request, mutating: boolean) {
    const c = r.command;
    if (!a.scope || !a.role || !permitted(a.role, c.action, a.scope))
      throw new Denied();
    if (
      c.action === "members" ||
      c.action === "approvals" ||
      c.action === "audit"
    ) {
      const rows = await list(db, a, c);
      return { body: { items: rows.slice(0, 50), more: rows.length > 50 } };
    }
    if (c.action === "trace") await this.limitTrace(db, a, a.scope);
    if (!available(this.work.get(a.scope), c.action)) throw new Denied();
    if (mutating) {
      if (!a.fresh) throw new Denied(403, "reauth");
      if (a.readonly && c.action !== "stop") throw new Denied(423);
      return this.mutate(db, a, r, a.scope);
    }
    const work = this.work.get(a.scope);
    if (!work) throw new Denied();
    const read = command.parse(c);
    if (read.action === "usage" && read.export) read.compare = false;
    const comparison =
      read.action === "usage" && read.compare && a.role === "admin"
        ? (await choices(db, this.b, a.person))
            .filter(
              (g) =>
                g.role === "admin" &&
                g.scope !== a.scope &&
                this.work.has(g.scope),
            )
            .map((g) => g.scope as string)
        : [];
    return { work, read, role: a.role, comparison };
  }
  private async handleAuthorized(
    db: DB,
    a: Actor,
    r: Request,
    token: string,
    scope: string | null,
    mutating: boolean,
  ) {
    const c = r.command;
    if (c.action === "profile")
      return { body: await this.profile(db, a, token) };
    if (a.scope !== r.scope) throw new Denied(409);
    if (c.action === "overview") {
      const grants = await this.administrated(db, a);
      return { overview: grants, days: c.days };
    }
    if (c.action === "result") {
      if (c.closeMissing) await closeMissing(db, a, c.id);
      const row = (
        await db.query(
          "select state,result from operation where id=$1 and actor=$2 and scope is not distinct from $3",
          [c.id, a.person, a.scope],
        )
      ).rows[0];
      if (!row) throw new Denied(404);
      return { body: row };
    }
    if (c.action === "applicationSave" || c.action === "applicationStatus") {
      if (!a.scope) throw new Denied();
      const app = this.work.get(a.scope);
      return {
        body: await manage(db, this.b, a, app, c, r.operation, fingerprint(r)),
      };
    }
    return this.handleSession(db, a, r, scope, mutating);
  }
  private async handleSession(
    db: DB,
    a: Actor,
    r: Request,
    scope: string | null,
    mutating: boolean,
  ) {
    const c = r.command;
    if (
      c.action === "close" ||
      c.action === "switch" ||
      c.action === "extend" ||
      c.action === "accept" ||
      c.action === "decline"
    ) {
      if (c.action === "accept" || c.action === "decline") {
        if (!this.b.scopes.includes(c.scope)) throw new Denied();
        if (!a.fresh) throw new Denied(403, "reauth");
        if (a.readonly) throw new Denied(423);
      }
      return this.mutate(db, a, r, scope);
    }
    return this.scopedCommand(db, a, r, mutating);
  }
  private async administrated(db: DB, a: Actor) {
    if (a.scope && a.role !== "admin") throw new Denied();
    const grants = (await choices(db, this.b, a.person)).filter(
      (g) => g.role === "admin",
    );
    if (!grants.length) throw new Denied();
    return grants.map((g) => ({
      scope: g.scope as string,
      revision: g.revision as number,
    }));
  }
  private async overview(
    token: string,
    active: string | null,
    grants: { scope: string; revision: number }[],
    days: number,
  ) {
    const end = new Date(),
      start = new Date(end);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() + 1 - days);
    const apps = [];
    // Do not hold the shared staff lock while reading delivery statistics.
    for (let i = 0; i < grants.length; i += 3) {
      const batch = grants.slice(i, i + 3);
      apps.push(
        ...(await Promise.all(
          batch.map(async ({ scope }) => {
            const work = this.work.get(scope);
            if (!work) return { scope, status: "management" };
            try {
              return await work.overview(start, end);
            } catch {
              return { scope, status: "unavailable" };
            }
          }),
        )),
      );
    }
    await tx(this.pool, async (db) => {
      await lock(db);
      const current = await authorize(db, this.b, token);
      const valid = new Map(
        (await this.administrated(db, current)).map((g) => [
          g.scope,
          g.revision,
        ]),
      );
      if (
        current.scope !== active ||
        grants.some((g) => valid.get(g.scope) !== g.revision)
      )
        throw new Denied();
    });
    const management =
      this.b.onboarding &&
      active === this.b.scopes[0] &&
      grants.some((g) => g.scope === active);
    return {
      body: {
        start,
        end,
        apps,
        ...(management && { platform: this.platform?.() ?? null }),
      },
    };
  }
  private async compareUsage(
    query: Extract<Command, { action: "usage" }>,
    role: string,
    scopes: string[],
  ) {
    const comparison = [];
    for (let i = 0; i < scopes.length; i += 3) {
      comparison.push(
        ...(await Promise.all(
          scopes
            .slice(i, i + 3)
            .map((other) => this.work.get(other)!.comparison(query, role)),
        )),
      );
    }
    return comparison;
  }
  private async checkComparison(db: DB, current: Actor, scopes: string[]) {
    const visible = new Set(
      (await choices(db, this.b, current.person))
        .filter((g) => g.role === "admin")
        .map((g) => g.scope),
    );
    if (scopes.some((s) => !visible.has(s))) throw new Denied();
  }
  async execute(token: string, raw: unknown): Promise<Response> {
    const { r, c, write, mutating } = parseOperation(raw);
    const response = await tx(this.pool, async (db) => {
      await lock(db);
      const scope =
        c.action === "accept" || c.action === "decline" || c.action === "switch"
          ? c.scope
          : r.scope;
      if (scope && mutating) await scopeLock(db, scope);
      const a = await authorize(
        db,
        this.b,
        token,
        c.action !== "profile" && c.action !== "result",
      );
      return this.handleAuthorized(db, a, r, token, scope, mutating);
    });
    if (response && "overview" in response && response.overview)
      return this.overview(token, r.scope, response.overview, response.days);
    if (response && "work" in response) {
      await requireStudioAccess(response.work, response.read.action);
      const body = await response.work.run(response.read, response.role);
      if (response.read.action === "usage" && response.comparison.length) {
        body.comparison = await this.compareUsage(
          response.read,
          response.role,
          response.comparison,
        );
      }
      await tx(this.pool, async (db) => {
        await lock(db);
        const current = await authorize(db, this.b, token);
        if (current.scope !== r.scope || current.role !== response.role)
          throw new Denied();
        if (response.comparison.length) {
          await this.checkComparison(db, current, response.comparison);
        }
        if (response.read.action === "usage" && response.read.export)
          await audit(db, logActor(current), {
            action: "usageExport",
            target: r.scope!,
            reason: "export",
            operation: crypto.randomUUID(),
            outcome: "read",
            details: {
              ...response.read,
              rows: body.items.length,
              asOf: body.asOf,
              partial: body.partial,
              revision: body.revision,
            },
          });
        if (response.read.action === "trace")
          await audit(db, logActor(current), {
            action: "trace",
            target: r.scope!,
            reason: "lookup",
            operation: crypto.randomUUID(),
            outcome: "read",
            details: {
              sender: !!response.read.sender,
              recipient: !!response.read.recipient,
              days: response.read.days,
              rows: body.items.length,
            },
          });
        if (response.read.action === "find")
          await audit(db, logActor(current), {
            action: "find",
            target: response.read.id,
            reason: "lookup",
            operation: crypto.randomUUID(),
            outcome: "read",
          });
      });
      return { body };
    }
    if (response && "retry" in response) {
      if (!write) throw new Denied();
      return this.dispatch(token, r.operation!, write, r.scope!, true);
    }
    if (!response && write)
      return this.dispatch(token, r.operation!, write, r.scope!);
    if (!response) throw new Denied(503);
    return response;
  }
  private async applyLocal(
    db: DB,
    a: Actor,
    scope: string | null,
    c: LocalCommand,
  ) {
    let body: Record<string, unknown> = { state: "applied" };
    let token: string | undefined;
    if (c.action === "close") {
      const res = await db.query(
        "delete from sessions where person=$1 and ($2='all' or id::text=$2)",
        [a.person, c.target],
      );
      if (!res.rowCount) throw new Denied(404);
      if (c.target === "all" || c.target === a.id) token = "";
    } else if (c.action === "decline") {
      body = await apply(db, a, c.scope, c, false);
      if (!a.scope) token = "";
    } else if (c.action === "switch" || c.action === "accept") {
      if (c.action === "accept")
        body = await apply(
          db,
          a,
          c.scope,
          c,
          !!this.work.get(c.scope)?.editing ||
            !!this.work.get(c.scope)?.designing,
        );
      await db.query("delete from sessions where id=$1", [a.id]);
      token = await issue(
        db,
        this.b,
        a.person,
        a.authenticated,
        c.scope,
        a.ends,
      );
    } else if (c.action !== "extend")
      body = await apply(
        db,
        a,
        scope!,
        edit.parse(c),
        !!this.work.get(scope!)?.editing || !!this.work.get(scope!)?.designing,
      );
    return { body, token };
  }
  private async mutate(
    db: DB,
    a: Actor,
    r: Request,
    scope: string | null,
  ): Promise<Response | { retry: true } | undefined> {
    if (
      r.command.action === "applicationSave" ||
      r.command.action === "applicationStatus"
    )
      throw new Denied();
    const c = r.command,
      id = r.operation!,
      hash = fingerprint(r);
    const priorOperation = await operationResult(
      db,
      id,
      a.person,
      scope,
      hash,
      c.action,
    );
    if (priorOperation) return priorOperation;
    const actor = { ...logActor(a), scope };
    const target = auditTarget(c, scope ?? a.person);
    const ticket = "reason" in c ? c.reason : "self";
    const prior = priorRevision(c);
    if (!["extend", "close", "switch"].includes(c.action))
      await ensureSettled(db, scope, c.action === "stop");
    await requireStudioAccess(
      scope ? this.work.get(scope) : undefined,
      c.action,
    );
    if ("confirm" in c) {
      if (c.confirm !== scope) throw new Denied();
      await db.query(
        "insert into operation(id,actor,scope,fingerprint,state,emergency) values($1,$2,$3,$4,'pending',$5)",
        [id, a.person, scope, hash, c.action === "stop"],
      );
      await audit(db, actor, {
        action: c.action,
        target,
        reason: ticket,
        operation: id,
        outcome: "pending",
        prior,
        details: metadata(c, a),
      });
      return;
    }
    const { body, token } = await this.applyLocal(db, a, scope, c);
    await db.query("insert into operation values($1,$2,$3,$4,'applied',$5)", [
      id,
      a.person,
      scope,
      hash,
      body,
    ]);
    if (token && (c.action === "switch" || c.action === "accept"))
      actor.role = (await authorize(db, this.b, token)).role ?? "self";
    await auditResult(db, actor, c, body, { target, ticket, id, prior });
    return { body, ...(token === undefined ? {} : { token }) };
  }
  private async dispatch(
    token: string,
    id: string,
    c: Write,
    scope: string,
    retry = false,
  ): Promise<Response> {
    const out = await tx(this.pool, async (db) => {
      await lock(db);
      await scopeLock(db, scope);
      const pending = (
        await db.query(
          "select o.actor,e.role,e.details from operation o join event e on e.operation=o.id where o.scope=$1 and o.id=$2 and o.state='pending' and e.outcome='pending' for update of o",
          [scope, id],
        )
      ).rows[0];
      if (!pending) throw new Denied(409);
      const recoverable = recoverableAction(c.action);
      let body, denial;
      let sent = false;
      try {
        const a = await authorize(db, this.b, token);
        const work = this.work.get(scope);
        if (
          !work ||
          !available(work, c.action) ||
          (a.readonly && c.action !== "stop") ||
          !a.fresh ||
          a.person !== pending.actor ||
          a.scope !== scope ||
          !a.role ||
          !permitted(a.role, c.action, scope)
        )
          throw new Denied();
        await requireStudioAccess(work, c.action);
        sent = true;
        body = await work.run(c, a.role, a.person, id);
      } catch (e) {
        // A new denial cannot prove a prior downstream attempt did not commit.
        if (
          !(e instanceof Denied) ||
          (retry &&
            !(
              sent &&
              c.action === "providerTest" &&
              e instanceof ExpiredProbe
            )) ||
          (sent && e.status >= 500)
        )
          throw e;
        denial = e;
      }
      const state = denial ? "denied" : "applied";
      const receipt = !denial && recoverable ? replayReceipt(c, body) : null;
      await db.query("update operation set state=$1,result=$3 where id=$2", [
        state,
        id,
        receipt,
      ]);
      await audit(
        db,
        { person: pending.actor, scope, role: pending.role },
        {
          action: c.action,
          target: auditTarget(c, scope),
          reason: c.reason,
          operation: id,
          outcome: state,
          revision: body?.revision ?? undefined,
          details: {
            ...pending.details,
            ...(c.action === "designWrite" && body?.contentVersion
              ? { contentVersion: body.contentVersion }
              : {}),
          },
        },
      );
      return { body, denial };
    });
    if (out.denial) throw out.denial;
    return { body: out.body };
  }
}
