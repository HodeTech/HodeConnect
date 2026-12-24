import { protectedFile } from "../../src/access/tls.js";
import { decode } from "../../src/shared/json.js";
import {
  appendFileSync,
  existsSync,
  constants,
  openSync,
  closeSync,
  fsyncSync,
  fstatSync,
} from "node:fs";
import type { Pool } from "pg";
import { z } from "zod";
import { control, ControlConflict } from "../../src/access/control.js";
import { scope, randomToken, type App } from "../../src/access/registry.js";
import { Directory, Denied } from "./access.js";
import { read } from "./report.js";
import { sesProfile } from "../../src/delivery/ses/profile.js";

const reason = z.string().regex(/^[A-Z][A-Z0-9]{1,11}-[1-9]\d{0,11}$/);
const name = z.string().regex(/^(?:custom\.)?[a-z][a-z0-9-]{0,47}$/);
const version = z.int().positive().max(2147483647);
const change = { reason, confirm: z.string() };
const revision = { ...change, id: name, revision: version };
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("profile") }),
  z.strictObject({
    action: z.literal("report"),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  }),
  z.strictObject({
    action: z.literal("find"),
    id: z.string().regex(/^msg_[a-zA-Z0-9_-]{16,64}$/),
  }),
  z.strictObject({ action: z.literal("controls") }),
  z.strictObject({
    action: z.enum(["pause", "revoke"]),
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
type Command = z.infer<typeof command>;
const trials: Record<string, unknown> = {
  alerts: { monitor: "Sample API", state: "degraded", incidentId: "inc_01ABC" },
  accounts: { code: "000000", validMinutes: 5 },
  billing: {
    plan: "Standard",
    renewalDate: "2027-02-05",
    accountPage: "billing",
  },
};
function requiredRoles(action: Command["action"]) {
  if (action === "profile") return;
  if (action === "report") return ["operations", "finance"] as const;
  if (action === "find") return ["operations", "support"] as const;
  if (["pause", "revoke", "controls"].includes(action))
    return ["operations"] as const;
  return ["editor"] as const;
}
function appendAudit(file: string, entry: string) {
  const fd = openSync(
    file,
    constants.O_CREAT |
      constants.O_APPEND |
      constants.O_WRONLY |
      constants.O_NOFOLLOW |
      constants.O_NONBLOCK,
    0o600,
  );
  try {
    const info = fstatSync(fd);
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.uid !== process.getuid?.() ||
      info.mode & 0o077
    )
      throw new Error("Unsafe audit file");
    appendFileSync(fd, entry);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
export class Backend {
  private frozen = false;
  private busy = false;
  constructor(
    private readonly app: App,
    private readonly token: string,
    private readonly data: Pool,
    private readonly operator: Pool,
    private readonly directory: Directory,
    private readonly journal: string,
    profile?: string,
  ) {
    if (profile !== undefined) {
      if (
        token !== "" ||
        app.route.type !== "ses-sandbox" ||
        app.environment !== "staging" ||
        sesProfile(app) !== profile
      )
        throw new Error("Expected a reviewed test profile");
    } else if (
      app.environment !== "development" ||
      app.route.type !== "sink" ||
      !app.catalog
    )
      throw new Error("Development sink required");
    // Each disposable instance has its own new journal. Never reuse a pending one.
    if (existsSync(journal))
      throw new Error("Check prior audit before restarting");
  }
  private async library(cmd: Command) {
    const get = async (
      path: string,
      body?: object,
      method = "GET",
      expected?: number,
    ) => {
      const response = await fetch(
        "http://127.0.0.1:3100/v1/template-library" + path,
        {
          method,
          redirect: "error",
          signal: AbortSignal.timeout(5000),
          headers: {
            authorization: "Bearer " + this.token,
            "x-hodeconnect-expected-scope": scope(this.app),
            ...(expected ? { "if-match": '"' + expected + '"' } : {}),
            ...(body ? { "content-type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Denied(
          response.status === 401 ? 403 : response.status,
          typeof result.field === "string" ? result.field : undefined,
        );
      return result;
    };
    const path = "id" in cmd ? "/" + cmd.id : "";
    switch (cmd.action) {
      case "list": {
        const { items } = await get("");
        return {
          items: items.map((item: { base: string }) => ({
            ...item,
            sender: this.app.catalog!.products.find(
              (p) => p.revision === item.base,
            )?.sender,
          })),
        };
      }
      case "head":
        return get(path);
      case "version":
        return get(path + "/versions/" + cmd.version);
      case "history": {
        const result = await get(
          path + "/history" + (cmd.before ? "?before=" + cmd.before : ""),
        );
        for (const item of result.items) delete item.actor;
        return result;
      }
      case "preview": {
        const saved = await get(path + "/versions/" + cmd.version);
        return get(
          path + "/preview",
          {
            version: cmd.version,
            locale: cmd.locale,
            variables: trials[saved.definition.sender],
            copy: cmd.copy,
          },
          "POST",
        );
      }
      case "create":
        return get("", { id: cmd.id, base: cmd.base, copy: cmd.copy }, "POST");
      case "save":
        return get(
          path + "/versions",
          { copy: cmd.copy },
          "POST",
          cmd.revision,
        );
      case "publish":
        return get(
          path + "/publish",
          { version: cmd.version },
          "POST",
          cmd.revision,
        );
      case "disable":
        return get(path + "/disable", undefined, "POST", cmd.revision);
      case "delete":
        return get(path, undefined, "DELETE", cmd.revision);
      default:
        throw new Denied();
    }
  }
  private loadInvoices() {
    const path = this.journal + ".invoices";
    let invoices: unknown = [];
    if (existsSync(path)) {
      try {
        invoices = decode(protectedFile(path, 65536));
      } catch {
        invoices = null;
      }
    }
    return invoices;
  }
  private async run(c: Command, role: string) {
    const s = scope(this.app);
    if (c.action === "report") {
      return read(
        this.data,
        this.app,
        { days: c.days, finance: role === "finance" },
        this.loadInvoices(),
      );
    }
    if (c.action === "find")
      return read(this.data, this.app, { days: 1, id: c.id });
    if (
      c.action === "controls" ||
      c.action === "pause" ||
      c.action === "revoke"
    ) {
      if ((c.action === "revoke" && !c.key) || (c.action === "pause" && c.key))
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
        paused: result.paused,
        keys: result.keys,
      };
    }
    if (this.app.route.type !== "sink") throw new Denied();
    return this.library(c);
  }
  async execute(ticket: string, raw: unknown) {
    const validation = command.safeParse(raw);
    if (!validation.success) throw new Denied(422);
    const c = validation.data;
    const roles = requiredRoles(c.action);
    const authorize = () =>
      this.directory.current(ticket, scope(this.app), roles);
    const user = authorize();
    if (this.app.route.type !== "sink" && user.role === "editor")
      throw new Denied();
    if (c.action === "profile") {
      const {
        project,
        organization,
        app,
        environment,
        route,
        limitPerMinute,
        recipientLimitPerHour,
      } = this.app;
      return {
        ...user,
        project,
        organization,
        app,
        environment,
        ...(user.role === "operations"
          ? {
              provider: route.type,
              limitPerMinute,
              recipientLimitPerHour,
              senders: Object.keys(this.app.from),
            }
          : {}),
      };
    }
    if (!("confirm" in c)) {
      const result = await this.run(c, user.role);
      authorize();
      return result;
    }
    if (c.confirm !== user.scope) throw new Denied();
    if (this.frozen) throw new Denied(423);
    if (this.busy) throw new Denied(429);
    const output = await this.write(c, user);
    try {
      authorize();
    } catch {
      throw new Denied(503);
    }
    return output;
  }
  private async write(
    c: Extract<Command, { confirm: string }>,
    user: ReturnType<Directory["current"]>,
  ) {
    this.busy = true;
    const id = randomToken();
    const record = {
      id,
      actor: user.actor,
      role: user.role,
      scope: user.scope,
      action: c.action,
      reason: c.reason,
      target: "id" in c ? c.id : (c.key ?? user.scope),
      base: "base" in c ? c.base : null,
      expected: "revision" in c ? c.revision : null,
      version: "version" in c ? c.version : null,
    };
    const append = (result: string, revision?: number | string) =>
      appendAudit(
        this.journal,
        JSON.stringify({
          ...record,
          result,
          revision,
          at: new Date().toISOString(),
        }) + "\n",
      );
    let output;
    try {
      append("pending");
      output = await this.run(c, user.role);
      append("applied", output.revision);
    } catch (e) {
      if (
        e instanceof Denied &&
        [400, 401, 403, 404, 409, 412, 413, 422, 428, 429].includes(e.status)
      ) {
        try {
          append("denied");
        } catch {
          this.frozen = true;
          throw new Denied(503);
        }
        throw e;
      }
      this.frozen = true;
      throw new Denied(503);
    } finally {
      this.busy = false;
    }
    return output;
  }
}
