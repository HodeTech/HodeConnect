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
import { scope, randomToken, type App } from "../../src/access/registry.js";
import { Directory, Denied } from "./access.js";
import { sesProfile } from "../../src/delivery/ses/profile.js";

import { OriginalStaffWork as Work } from "../../test/retired/staff.js";
import { command, type Command } from "../../src/staff/work.js";
import { templateAction } from "../../src/platform/plan.js";
function requiredRoles(action: Command["action"]) {
  if (action === "profile") return;
  if (action === "report") return ["operations", "finance"] as const;
  if (action === "find") return ["operations", "support"] as const;
  if (["pause", "revoke", "controls"].includes(action))
    return ["operations"] as const;
  if (templateAction(action)) return ["editor"] as const;
  throw new Denied();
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
  private run(c: Command, role: string) {
    return new Work(
      this.app,
      this.token,
      this.data,
      this.operator,
      () => this.loadInvoices(),
      (path, options) => fetch("http://127.0.0.1:3100" + path, options),
    ).run(c, role);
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
    const targetScope = "key" in c ? (c.key ?? user.scope) : user.scope;
    const record = {
      id,
      actor: user.actor,
      role: user.role,
      scope: user.scope,
      action: c.action,
      reason: c.reason,
      target: "id" in c ? c.id : targetScope,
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
