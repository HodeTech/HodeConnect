import { DatabaseSync } from "node:sqlite";
import { submission } from "../../src/api/openapi.js";
import { timing, Problem } from "../../src/messages/model.js";
import { testMailbox } from "../../src/delivery/routing.js";
import { randomToken } from "../../src/access/registry.js";
import type { Message, Event, Submission } from "../../src/messages/model.js";
import { canonicalize } from "json-canonicalize";

// Frozen pre-cutover rollout fixture, only for the isolated regression suite.
// For product code see scripts/integration/email.ts and docs/integrations/product.md.
// No provider access. Only a product-side delivery acknowledgement is queued.
export class DefinitiveRejection extends Error {}
export interface Client {
  submit(body: Submission, key: string): Promise<Message>;
  cancel(id: string): Promise<Message>;
  status(id: string): Promise<Message>;
  events(after?: string): Promise<{ items: Event[]; nextCursor: string }>;
}
const terminal = new Set([
  "cancelled",
  "delivered",
  "complained",
  "bounced",
  "suppressed",
  "failed",
  "expired",
]);
export class Pilot {
  private readonly db: DatabaseSync;
  constructor(
    file: string,
    scope: string,
    private readonly client: Client,
  ) {
    if (!scope.endsWith("/development") && !scope.endsWith("/staging"))
      throw new Error("Rehearsal only");
    this.db = new DatabaseSync(file);
    this.db.exec(`
 create table if not exists feed(scope text primary key, generation integer, cursor text, lock integer, frozen integer);
 create table if not exists work(business text primary key, intent text unique, body text, message text unique, rev integer, state text, opted integer,attempted integer default 0,cancelling integer default 0);
 create table if not exists seen(event text primary key);
 create table if not exists effects(business text primary key, done integer);
 `);
    if (
      !this.db
        .prepare(
          "select 1 from pragma_table_info('feed') where name='review_hold'",
        )
        .get()
    ) {
      this.atomic(() =>
        this.db.exec(
          "alter table feed add column review_hold integer not null default 0;update feed set review_hold=frozen",
        ),
      );
    }
    this.db
      .prepare(
        "insert into feed(scope,generation,cursor,lock,frozen) select ?,1,null,0,0 where not exists(select 1 from feed)",
      )
      .run(scope);
    if (!this.db.prepare("select 1 from feed where scope=?").get(scope)) {
      this.close();
      throw new Error("Wrong scope");
    }
  }
  close() {
    this.db.close();
  }
  private atomic<T>(fn: () => T) {
    this.db.exec("begin immediate");
    try {
      const result = fn();
      this.db.exec("commit");
      return result;
    } catch (e) {
      this.db.exec("rollback");
      throw e;
    }
  }
  stage(
    business: string,
    body: Submission,
    previousStopped: boolean,
    optIn: boolean,
  ) {
    submission(body);
    timing(body, Date.now());
    if (
      !business ||
      previousStopped !== true ||
      optIn !== true ||
      body.replyTo ||
      !testMailbox(body.to.address) ||
      body.sender !== "alerts" ||
      body.template.key !== "monitor-change" ||
      body.to.cc ||
      body.to.bcc ||
      body.sendAt ||
      !body.to.address.endsWith("@example.org")
    )
      throw new Error("Ineligible transition");
    const json = canonicalize(body);
    this.atomic(() => {
      this.db
        .prepare("insert or ignore into work values(?,?,?,null,0,null,1,0,0)")
        .run(business, randomToken(), json);
      if (
        !this.db
          .prepare("select 1 from work where business=? and body=? and opted=1")
          .get(business, json)
      )
        throw new Error("Conflicting transition");
    });
  }
  private feed() {
    return this.db.prepare("select * from feed").get()!;
  }
  private apply(m: Message) {
    this.db
      .prepare("update work set rev=?,state=? where message=? and rev<?")
      .run(m.revision, m.state, m.id, m.revision);
    if (m.state === "delivered")
      this.db
        .prepare(
          "insert or ignore into effects select business,0 from work where message=? and opted=1",
        )
        .run(m.id);
  }
  async send(business: string) {
    const row = this.db
      .prepare("select * from work where business=? and opted=1")
      .get(business);
    if (!row || this.feed().frozen) throw new Error("Stopped");
    if (row.message) return String(row.message);
    const body = JSON.parse(String(row.body));
    if (!row.attempted && Date.parse(body.expiresAt) <= Date.now())
      throw new Error("Expired");
    if (
      !this.db
        .prepare(
          "update work set attempted=attempted+1 where business=? and opted=1 and not exists(select 1 from work where cancelling=1 or (business<>? and attempted>0 and message is null)) and not exists(select 1 from feed where frozen=1)",
        )
        .run(business, business).changes
    )
      throw new Error("Stopped");
    const generation = this.feed().generation;
    const m = await this.client
      .submit(body, String(row.intent))
      .catch((error) => {
        if (error instanceof DefinitiveRejection)
          this.db
            .prepare(
              "update work set attempted=attempted-1,cancelling=case when attempted=1 then 0 else cancelling end where business=? and message is null and attempted>0",
            )
            .run(business);
        throw error;
      });
    if (this.feed().generation !== generation)
      throw new Error("Stale response");
    await this.bind(business, m);
    return m.id;
  }
  // Supply only independently reconciled evidence for a lost admission.
  async bind(business: string, m: Message) {
    this.atomic(() => {
      if (
        !this.db
          .prepare(
            "update work set message=? where business=? and attempted>0 and (message is null or message=?)",
          )
          .run(m.id, business, m.id).changes
      )
        throw new Error("Investigate conflicting receipt");
      this.apply(m);
    });
    if (
      !this.db
        .prepare("select 1 from work where business=? and opted=1")
        .get(business)
    )
      await this.withdraw(business);
  }
  async withdraw(business: string) {
    const row = this.db
      .prepare(
        "update work set opted=0,cancelling=attempted>0 where business=? returning message,attempted",
      )
      .get(business);
    if (!row) throw new Error("Unknown transition");
    if (row.attempted && !row.message) {
      this.db.exec("update feed set frozen=1,lock=lock+1");
      throw new Error("Unknown admission, reconcile before cancellation");
    }
    if (row.message) {
      const generation = this.feed().generation;
      const id = String(row.message);
      const m = await this.client.cancel(id).catch((error) => {
        if (
          error instanceof Problem &&
          error.status === 409 &&
          error.code === "too_late"
        )
          return this.client.status(id);
        throw error;
      });
      if (this.feed().generation !== generation)
        throw new Error("Stale response");
      if (m.id !== row.message) throw new Error("Unexpected cancellation");
      this.atomic(() => {
        if (!terminal.has(m.state))
          throw new Error("Cancellation needs review");
        this.apply(m);
        this.db
          .prepare("update work set cancelling=0 where business=?")
          .run(business);
      });
    }
  }
  private requireBound() {
    if (
      this.db
        .prepare("select 1 from work where attempted>0 and message is null")
        .get()
    )
      throw new Error("Pending admission");
  }
  async page() {
    this.requireBound();
    const current = this.feed();
    const p = await this.client
      .events(current.cursor ? String(current.cursor) : undefined)
      .catch((err) => {
        this.db
          .prepare("update feed set frozen=1,lock=lock+1 where lock=?")
          .run(current.lock!);
        throw err;
      });
    this.atomic(() => {
      this.requireBound();
      if (
        !this.db
          .prepare("update feed set cursor=?,lock=lock+1 where lock=?")
          .run(p.nextCursor, current.lock!).changes
      )
        throw new Error("Stale subscriber");
      for (const e of p.items) {
        if (
          this.db.prepare("insert or ignore into seen values(?)").run(e.eventId)
            .changes ||
          current.frozen
        )
          this.apply(e.message);
      }
      if (p.items.length && p.nextCursor === current.cursor)
        throw new Error("Non-advancing feed");
    });
    return { count: p.items.length, lock: Number(current.lock) + 1 };
  }
  // On 410 retain the revision fence. On restore start an explicit new generation.
  async reconcile(restored: boolean) {
    const start = this.db
      .prepare(
        "update feed set frozen=1,review_hold=max(review_hold,?),lock=lock+1 returning lock,review_hold",
      )
      .get(Number(restored))!;
    this.requireBound();
    const states: Message[] = [];
    for (const { message } of this.db
      .prepare("select message from work where message is not null")
      .all()) {
      const m = await this.client.status(String(message));
      if (m.id !== message) throw new Error("Unexpected restored identity");
      states.push(m);
    }
    this.atomic(() => {
      if (
        !this.db
          .prepare(
            "update feed set cursor=null,generation=generation+?,lock=lock+1 where lock=?",
          )
          .run(Number(restored), start.lock!).changes
      )
        throw new Error("Reconcile again");
      if (restored)
        this.db.exec("delete from seen;update work set rev=0,state=null");
      for (const m of states) this.apply(m);
    });
    for (let page = 0; page < 100; page++) {
      const result = await this.page();
      if (!result.count) {
        if (
          !start.review_hold &&
          !this.db
            .prepare(
              "update feed set frozen=0 where lock=? and review_hold=0 and not exists(select 1 from work where cancelling=1 or (attempted>0 and message is null))",
            )
            .run(result.lock).changes
        )
          throw new Error("Recovery requires review");
        return;
      }
    }
    throw new Error("Incomplete overlap, remain frozen");
  }
  // The downstream consumer must deduplicate the business key across retries.
  async drain(acknowledge: (business: string) => Promise<void>) {
    const pending = this.db
      .prepare(
        "select business from effects join work using(business) where done=0 and opted=1 and not exists(select 1 from feed where frozen=1) and not exists(select 1 from work where cancelling=1 or (attempted>0 and message is null)) order by business limit 1",
      )
      .get();
    if (!pending) return false;
    await acknowledge(String(pending.business));
    this.db
      .prepare("update effects set done=1 where business=?")
      .run(pending.business!);
    return true;
  }
  snapshot() {
    return {
      feed: this.feed(),
      messages: this.db
        .prepare(
          "select business,rev,state,opted,cancelling from work order by business",
        )
        .all(),
      effects: this.db.prepare("select business,done from effects").all(),
    };
  }
}
