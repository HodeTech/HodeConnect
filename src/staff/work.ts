import { commercial } from "../access/commercial.js";
import {
  routeCheck,
  routeChange,
  compareRoutes,
  changeRoute,
} from "./routes.js";
import {
  providers,
  providerSave,
  providerTest,
  providerCheck,
  readProviders,
  saveProviders,
} from "./providers.js";
import { live, senderSlot, probeBody } from "../delivery/directory.js";
import { rehearsal } from "../delivery/portability.js";
import { providerPreview } from "../access/provider.js";
import { z } from "zod";
import type { Pool } from "pg";
import { X509Certificate } from "node:crypto";
import {
  credentialId,
  policy,
  control,
  ControlConflict,
  certificateId,
} from "../access/control.js";
import { digest, scope, type App } from "../access/registry.js";
import { Denied, ExpiredProbe } from "./common.js";
import {
  scoped,
  period,
  simulation,
  usage,
  applyRules,
  previewRules,
} from "./usage.js";
import { rules } from "../messaging/quota.js";
import { actions } from "../messaging/library.js";
import { definition } from "../messaging/content.js";
import { destination, request } from "../messaging/submission.js";
import { permitted, staffRole } from "../platform/plan.js";
import { read } from "./report.js";
const reason = z.string().regex(/^[A-Z][A-Z0-9]{1,11}-[1-9]\d{0,11}$/);
const name = z.string().regex(/^(?:custom\.)?[a-z][a-z0-9-]{0,47}$/);
const version = z.int().positive().max(2147483647);
const change = { reason, confirm: z.string() };
const revision = { ...change, id: name, revision: version };
// Separate the command schemas before the service decides whether to require
// a fresh session, confirmation, an operation ID and a pending audit entry.
const [draft, transition, history, edition, preview, list] = actions.options;
const designRead = z.discriminatedUnion("action", [
  history,
  edition,
  preview,
  list,
]);
const designWrite = z.discriminatedUnion("action", [
  draft.omit({ operation: true }).extend({
    definition: z.looseObject({
      key: definition.shape.key,
      contractVersion: version,
    }),
  }),
  transition.omit({ operation: true }),
]);
export const command = z.discriminatedUnion("action", [
  period,
  simulation,
  routeCheck,
  routeChange,
  providers,
  providerSave,
  providerTest,
  providerCheck,
  z.strictObject({
    action: z.literal("quota"),
    rules,
    revision: z.int().nonnegative(),
    ...change,
  }),
  z.strictObject({ action: z.literal("designRead"), op: designRead }),
  z.strictObject({
    action: z.literal("designWrite"),
    op: designWrite,
    ...change,
  }),
  z.strictObject({ action: z.literal("trial"), body: z.unknown() }),
  z.strictObject({
    action: z.literal("trialSend"),
    body: z.unknown(),
    intent: z.uuid(),
    ...change,
  }),
  z.strictObject({ action: z.literal("profile") }),
  z.strictObject({
    action: z.literal("report"),
    finance: z.literal(true).optional(),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  }),
  z
    .strictObject({
      action: z.literal("trace"),
      sender: z.email().max(254).optional(),
      recipient: z.string().max(512).optional(),
      days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
    })
    .refine((c) => !!(c.sender || c.recipient)),
  z.strictObject({
    action: z.literal("find"),
    id: z.string().regex(/^msg_[a-zA-Z0-9_-]{16,64}$/),
  }),
  z.strictObject({ action: z.literal("controls") }),
  z.strictObject({
    action: z.enum(["pause", "revoke", "stop", "probe", "certificate"]),
    ...change,
    revision: z.string().regex(/^(0|[1-9]\d{0,17})$/),
    key: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("head"), id: name }),
  z.strictObject({
    action: z.literal("history"),
    id: name,
    before: version.optional(),
  }),
  z.strictObject({ action: z.literal("version"), id: name, version }),
  z.strictObject({
    action: z.literal("preview"),
    id: name,
    version,
    locale: z.enum(["tr-TR", "en-US"]),
    copy: z.object({}).passthrough(),
  }),
  z.strictObject({
    action: z.literal("create"),
    id: name.refine((value) => value.startsWith("custom.")),
    base: name,
    copy: z.object({}).passthrough(),
    ...change,
  }),
  z.strictObject({
    action: z.literal("save"),
    ...revision,
    copy: z.object({}).passthrough(),
  }),
  z.strictObject({ action: z.literal("publish"), ...revision, version }),
  z.strictObject({ action: z.enum(["disable", "delete"]), ...revision }),
]);
export type Command = z.infer<typeof command>;
async function rejectProbe(
  response: Response,
  send: boolean,
  expiresAt: string,
): Promise<never> {
  if (send && response.status === 422 && Date.parse(expiresAt) <= Date.now()) {
    const problem = await response.json();
    if (problem?.field === "/expiresAt" && problem.code === "invalid_message")
      throw new ExpiredProbe();
  }
  const status = response.status === 401 ? 403 : response.status;
  throw new Denied(
    [400, 403, 404, 409, 412, 413, 422, 423, 429].includes(status)
      ? status
      : 503,
    "provider",
  );
}
function authorizeWork(role: string, c: Command, s: string) {
  const member = staffRole.safeParse(role);
  if (!member.success || !permitted(member.data, c.action, s))
    throw new Denied();
}
// Only a redacted projection of a local, public certificate copy reaches the browser.
export function certificateStatus(copy: Buffer | undefined, id: string) {
  try {
    if (!copy) return null;
    const cert = new X509Certificate(copy);
    if (
      cert.ca ||
      certificateId(cert.fingerprint256.replaceAll(":", "").toLowerCase()) !==
        id
    )
      return null;
    const issued = Date.parse(cert.validFrom),
      ends = Date.parse(cert.validTo);
    return {
      issued: new Date(issued).toISOString(),
      renewAt: new Date((issued + ends) / 2).toISOString(),
      expires: new Date(ends).toISOString(),
    };
  } catch {
    return null;
  }
}
export function trialAllowed(
  app: App,
  lib: { token: string; workload: string },
) {
  return (
    !!app.messaging &&
    !commercial(app.route) &&
    ((app.environment === "development" && app.route.type === "sink") ||
      (live(app) && app.deliveryTest?.credential === digest(lib.token))) &&
    app.enabled &&
    !!app.workload &&
    lib.workload === app.workload &&
    app.credentials.some(
      (c) =>
        c.apiVersion === 2 &&
        c.scopes.length === 1 &&
        c.scopes[0] === "messages.write" &&
        c.sha256 === digest(lib.token) &&
        Date.parse(c.expiresAt) > Date.now(),
    )
  );
}
function verifyTrialRecipients(body: unknown) {
  const check = request.safeParse(body);
  if (
    !check.success ||
    [
      ...check.data.to,
      ...(check.data.cc ?? []),
      ...(check.data.bcc ?? []),
    ].some((x) => !/@example\.(org|net|com)$/i.test(x.address))
  )
    throw new Denied(422, "to");
}
export class Work {
  get editing() {
    return false;
  }
  constructor(
    readonly app: App,
    protected readonly token: string,
    private readonly data: Pool,
    private readonly operator: Pool,
    private readonly invoices: () => unknown,
    protected readonly call: (
      path: string,
      options: RequestInit,
    ) => Promise<Response>,
    private readonly proof?: () => unknown,
    private readonly publicLeaf?: (id: string) => Buffer | undefined,
    private readonly studio?: {
      editor?: string;
      trial?: string;
      trialCall?: (path: string, init: RequestInit) => Promise<Response>;
    },
    readonly recipientLookup?: (address: string, legacy?: boolean) => string,
  ) {}
  async studioAccess() {
    const closed = { editing: false, designs: false, testing: false };
    if (!this.editing && !this.designing && !this.testing) return closed;
    const state = await control(
      this.operator,
      [this.app],
      ["status", scope(this.app)],
    );
    const head = state.head;
    if (
      state.stopped ||
      (head && (!head.matches || head.mode !== "active" || !head.unexpired))
    )
      return closed;
    const live = (token: string | undefined) => {
      const id = token && credentialId(digest(token));
      return (
        !!id &&
        state.keys.some((x) => x.id === id && !x.revoked) &&
        (!state.head ||
          state.peers.some(
            (p) =>
              p.key === id &&
              !p.revoked &&
              (!p.until || Date.parse(p.until) > Date.now()),
          ))
      );
    };
    return {
      editing: this.editing && live(this.token),
      designs: this.designing && live(this.studio?.editor),
      testing: !state.paused && this.testing && live(this.studio?.trial),
    };
  }
  preview() {
    return providerPreview(this.app, this.proof?.());
  }
  // Installation inventory includes eligible spares for the next proposal.
  // Live rights additionally require a current bound key and certificate.
  async entitlements() {
    const db = await this.data.connect();
    try {
      const s = scope(this.app);
      await db.query("begin read only");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      const live = await db.query<{ id: string; base: string; active: number }>(
        `select v.id,v.base,h.active from hm_template_version v cross join lateral
       (select active from hm_template_change c where c.scope=v.scope and c.id=v.id order by revision desc limit 1) h
       where v.scope=$1 and v.version=1 and h.active is not null order by v.id`,
        [s],
      );
      await db.query("commit");
      const status = await control(this.operator, [this.app], ["status", s]);
      return {
        head: status.head,
        revision: status.revision,
        live: live.rows,
        rights: status.keys
          .filter(
            (x) =>
              x.scopes.length === 1 &&
              !x.notificationRelay &&
              (!this.app.deliveryTest ||
                credentialId(this.app.deliveryTest.credential) !== x.id) &&
              !x.revoked &&
              !status.peers.some((peer) => peer.key === x.id && peer.revoked) &&
              Date.parse(x.expiresAt) > Date.now(),
          )
          .flatMap((x) => x.scopes),
      };
    } catch (e) {
      await db.query("rollback").catch(() => {});
      throw e;
    } finally {
      db.release();
    }
  }
  protected library(_cmd: Command): Promise<unknown> {
    return Promise.reject(new Denied());
  }
  private ready(
    token: string | undefined,
    right: "templates.manage" | "messages.write",
  ) {
    if (!token || !this.app.enabled || !this.app.messaging) return false;
    const hash = digest(token);
    return this.app.credentials.some(
      (k) =>
        k.sha256 === hash &&
        k.apiVersion === 2 &&
        k.scopes.length === 1 &&
        k.scopes[0] === right &&
        Date.parse(k.expiresAt) > Date.now(),
    );
  }
  get designing() {
    return (
      !!this.app.messaging?.managed &&
      this.ready(this.studio?.editor, "templates.manage")
    );
  }
  get testing() {
    return (
      this.app.environment === "development" &&
      this.app.route.type === "sink" &&
      !commercial(this.app.route) &&
      !this.app.deliveryTest &&
      this.ready(this.studio?.trial, "messages.write")
    );
  }
  private studioRequest(
    c: Extract<
      Command,
      { action: "trial" | "trialSend" | "designWrite" | "designRead" }
    >,
    operation?: string,
  ) {
    let endpoint: string, body: unknown, token: string;
    if ("op" in c) {
      if (!this.designing) throw new Denied();
      endpoint = "template-library";
      body =
        c.action === "designWrite" && operation ? { ...c.op, operation } : c.op;
      token = this.studio!.editor!;
    } else {
      if (!this.testing) throw new Denied();
      verifyTrialRecipients(c.body);
      body = c.body;
      endpoint = c.action === "trial" ? "messages/validate" : "messages";
      token = this.studio!.trial!;
    }
    return {
      endpoint,
      body,
      token,
      call: "op" in c ? this.call : (this.studio?.trialCall ?? this.call),
    };
  }
  private async v2(
    c: Extract<
      Command,
      { action: "trial" | "trialSend" | "designWrite" | "designRead" }
    >,
    operation?: string,
  ) {
    const { endpoint, body, token, call } = this.studioRequest(c, operation);
    const response = await call("/v2/" + endpoint, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      redirect: "error",
      headers: {
        authorization: "Bearer " + token,
        "x-hodeconnect-expected-scope": scope(this.app),
        "content-type": "application/json",
        ...(c.action === "trialSend" ? { "idempotency-key": c.intent } : {}),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Denied(
        response.status === 401 ? 403 : response.status,
        typeof result.field === "string" ? result.field : undefined,
      );
    return result;
  }
  async overview(start: Date, end: Date) {
    const s = scope(this.app);
    const access = await scoped(this.operator, s, true, (db) => policy(db, s));
    let restriction = "none";
    if (access.stopped) restriction = "stopped";
    else if (access.paused) restriction = "paused";
    else if (!this.app.enabled) restriction = "disabled";
    return scoped(this.data, s, true, async (db) => {
      const daily = (
        await db.query(
          `select (admitted at time zone 'UTC')::date::text as day,
        v2->>'delivery'='synthetic' as synthetic,
        count(*)::int as total,
        count(*) filter(where state='delivered')::int as delivered,
        count(*) filter(where state in ('scheduled','queued','retry_wait','submitted','dispatching'))::int as pending,
        count(*) filter(where state in ('failed','unknown','delayed','bounced','complained','expired'))::int as attention
        from hm_usage_message where scope=$1 and admitted >= $2 and admitted < $3
        and v2->>'delivery' in ('synthetic','provider') group by 1,2 order by 1,2`,
          [s, start, end],
        )
      ).rows;
      const activity = (
        await db.query(
          "select last_api_at,last_feed_at from hm_stream where scope=$1",
          [s],
        )
      ).rows[0];
      return {
        scope: s,
        restriction,
        synthetic: this.app.route.type === "sink",
        profiles: new Set(this.app.messaging?.senders.map((x) => x.profile))
          .size,
        daily,
        lastApi: activity?.last_api_at ?? null,
        lastFeed: activity?.last_feed_at ?? null,
      };
    });
  }
  private async trace(c: Extract<Command, { action: "trace" }>, s: string) {
    const address =
      c.recipient === undefined ? null : destination.safeParse(c.recipient);
    if (address && !address.success) throw new Denied(422, "recipient");
    if (address && !this.recipientLookup) throw new Denied(403, "recipient");
    const tag = address ? this.recipientLookup!(address.data) : null;
    const origins = c.sender
      ? (this.app.messaging?.senders ?? [])
          .filter((x) => x.address.toLowerCase() === c.sender!.toLowerCase())
          .map(senderSlot)
      : null;
    return scoped(this.data, s, true, async (db) => {
      const { rows } = await db.query(
        "select * from public.hm_trace($1,$2,$3,$4)",
        [
          tag,
          origins,
          c.days,
          address ? this.recipientLookup!(address.data, true) : null,
        ],
      );
      return { items: rows.slice(0, 50), more: rows.length > 50 };
    });
  }
  async comparison(c: Extract<Command, { action: "usage" }>, role: string) {
    const s = scope(this.app);
    if (role !== "admin" || !permitted(role, "usage", s)) throw new Denied();
    const { total, asOf, partial } = await usage(this.data, s, c, role, true);
    return { scope: s, total, asOf, partial };
  }
  private async runRules(
    c: Extract<Command, { action: "quota" | "simulate" }>,
    s: string,
    role: string,
    actor?: string,
    operation?: string,
  ) {
    if (!this.app.messaging || role !== "admin") throw new Denied();
    if (c.action === "simulate") return previewRules(this.data, s, c.rules);
    if (!actor || c.confirm !== s) throw new Denied();
    return applyRules(this.operator, s, actor, c.revision, c.rules, operation);
  }
  private canProbe() {
    const token = this.studio?.trial;
    return (
      this.ready(token, "messages.write") &&
      (rehearsal(this.app) || live(this.app)) &&
      !!token &&
      this.app.deliveryTest?.credential === digest(token)
    );
  }
  private async providerProbe(
    c: Extract<Command, { action: "providerTest" | "providerCheck" }>,
    operation?: string,
  ) {
    const sender = this.app.messaging?.senders.find(
      (s) => senderSlot(s) === c.slot,
    );
    const send = c.action === "providerTest";
    if (
      !sender ||
      !this.canProbe() ||
      (send && (!operation || c.confirm !== scope(this.app)))
    )
      throw new Denied();
    const response = await (this.studio?.trialCall ?? this.call)(
      send ? "/v2/messages" : "/v2/messages/validate",
      {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        redirect: "error",
        headers: {
          authorization: "Bearer " + this.studio!.trial!,
          "x-hodeconnect-expected-scope": scope(this.app),
          "content-type": "application/json",
          ...(send && operation && { "idempotency-key": operation }),
        },
        body: JSON.stringify(
          probeBody(this.app, sender, c.revision, c.expiresAt, c.alternate),
        ),
      },
    );
    if (!response.ok) return rejectProbe(response, send, c.expiresAt);
    return response.json();
  }
  async run(c: Command, role: string, actor?: string, operation?: string) {
    const s = scope(this.app);
    authorizeWork(role, c, s);
    if (c.action === "providers")
      return readProviders(
        this.data,
        this.operator,
        this.app,
        c.days,
        this.canProbe(),
      );
    if (c.action === "providerSave") {
      if (!actor || !operation) throw new Denied();
      return saveProviders(this.operator, this.app, c, actor, operation);
    }
    if (c.action === "providerTest" || c.action === "providerCheck")
      return this.providerProbe(c, operation);
    if (c.action === "routeCheck")
      return compareRoutes(this.data, this.app, c.profile, this.operator);
    if (c.action === "routeChange") {
      if (!actor || !operation) throw new Denied();
      return changeRoute(this.operator, this.app, c, actor, operation);
    }
    if (c.action === "usage") {
      return usage(this.data, s, c, role);
    }
    if (c.action === "quota" || c.action === "simulate") {
      return this.runRules(c, s, role, actor, operation);
    }
    if (
      c.action === "designRead" ||
      c.action === "designWrite" ||
      c.action === "trial" ||
      c.action === "trialSend"
    ) {
      if ("confirm" in c && (!actor || c.confirm !== s)) throw new Denied();
      return this.v2(c, operation);
    }
    return this.runLegacy(c, role, s);
  }
  private readReport(c: Extract<Command, { action: "report" }>, role: string) {
    if (c.finance && role !== "finance" && role !== "admin") throw new Denied();
    const finance = role === "finance" || !!c.finance;
    return read(
      this.data,
      this.app,
      { days: c.days, finance },
      finance ? this.invoices() : [],
    );
  }
  private async runLegacy(
    c: Exclude<
      Command,
      {
        action:
          | "providers"
          | "providerSave"
          | "providerTest"
          | "providerCheck"
          | "routeCheck"
          | "routeChange"
          | "usage"
          | "quota"
          | "simulate"
          | "designRead"
          | "designWrite"
          | "trial"
          | "trialSend";
      }
    >,
    role: string,
    s: string,
  ) {
    if (c.action === "trace") return this.trace(c, s);
    if (c.action === "report") {
      return this.readReport(c, role);
    }
    if (c.action === "find")
      return read(this.data, this.app, { days: 1, id: c.id });
    if (
      c.action === "controls" ||
      c.action === "pause" ||
      c.action === "revoke" ||
      c.action === "certificate" ||
      c.action === "stop" ||
      c.action === "probe"
    ) {
      if (
        c.action !== "controls" &&
        ["revoke", "certificate", "probe"].includes(c.action) !== !!c.key
      )
        throw new Denied(422);
      const args =
        c.action === "controls"
          ? ["status", s]
          : [c.action, s, c.revision, c.reason, ...(c.key ? [c.key] : [])];
      const result = await control(this.operator, [this.app], args).catch(
        (e) => {
          if (e instanceof ControlConflict) throw new Denied(409);
          throw e;
        },
      );
      return {
        revision: result.revision,
        enabled: result.enabledInRegistry,
        paused: result.paused,
        stopped: result.stopped,
        head: result.head,
        peers: result.peers.map((p) => ({
          ...p,
          validity: certificateStatus(
            this.publicLeaf?.(p.certificate),
            p.certificate,
          ),
        })),
        checks: result.checks,
        releases: result.releases,
        recent: result.recent.map(
          ({ action, revision, recorded, credential_id, ticket }) => ({
            ticket,
            action,
            revision,
            recorded,
            credential_id,
          }),
        ),
        keys: result.keys,
      };
    }
    if (this.app.route.type !== "sink") throw new Denied();
    return this.library(c);
  }
}
