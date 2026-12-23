import { DatabaseSync } from "node:sqlite";
import { randomToken } from "../../src/access/registry.js";
import type { Message, Event, Submission } from "../../src/messages/model.js";
import { canonicalize } from "json-canonicalize";

// Synthetic producer reference. One database per application and subscriber.
// No provider access. Only a product-side delivery acknowledgement is queued.
export class DefinitiveRejection extends Error {}
export interface Client {
  submit(body: Submission, key: string): Promise<Message>;
  cancel(id: string): Promise<Message>;
  status(id: string): Promise<Message>;
  events(after?: string): Promise<{ items: Event[]; nextCursor: string }>;
}
export class Pilot {
  private readonly db: DatabaseSync;
  constructor(
    file: string,
    scope: string,
    private client: Client,
  ) {
    if (!scope.endsWith("/development") && !scope.endsWith("/staging"))
      throw Error("Rehearsal only");
    this.db = new DatabaseSync(file);
    this.db.exec(`
 create table if not exists feed(scope text primary key, generation integer, cursor text, lock integer, frozen integer);
 create table if not exists work(business text primary key, intent text unique, body text, message text unique, rev integer, state text, opted integer,attempted integer default 0,cancelling integer default 0);
 create table if not exists seen(event text primary key);
 create table if not exists effects(business text primary key, done integer);
 `);
    this.db
      .prepare(
        "insert into feed select ?,1,null,0,0 where not exists(select 1 from feed)",
      )
      .run(scope);
    if (!this.db.prepare("select 1 from feed where scope=?").get(scope)) {
      this.close();
      throw Error("Wrong scope");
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
    if (
      !business ||
      !previousStopped ||
      !optIn ||
      body.sender !== "alerts" ||
      body.template.key !== "monitor-change" ||
      body.to.cc ||
      body.to.bcc ||
      body.sendAt ||
      !body.to.address.endsWith("@example.org")
    )
      throw Error("Ineligible transition");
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
        throw Error("Conflicting transition");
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
    if (!row || this.feed().frozen) throw Error("Stopped");
    if (row.message) return String(row.message);
    const body = JSON.parse(String(row.body));
    if (Date.parse(body.expiresAt) <= Date.now()) throw Error("Expired");
    if (
      !this.db
        .prepare(
          "update work set attempted=attempted+1 where business=? and opted=1 and not exists(select 1 from work where cancelling=1) and not exists(select 1 from feed where frozen=1)",
        )
        .run(business).changes
    )
      throw Error("Stopped");
    const generation = this.feed().generation;
    const m = await this.client
      .submit(body, String(row.intent))
      .catch((error) => {
        if (!row.attempted && error instanceof DefinitiveRejection)
          this.db
            .prepare(
              "update work set attempted=0 where business=? and message is null and attempted=1",
            )
            .run(business);
        throw error;
      });
    if (this.feed().generation !== generation) throw Error("Stale response");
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
        throw Error("Investigate conflicting receipt");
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
    if (!row) throw Error("Unknown transition");
    if (row.attempted && !row.message) {
      this.db.exec("update feed set frozen=1,lock=lock+1");
      throw Error("Unknown admission, reconcile before cancellation");
    }
    if (row.message) {
      const generation = this.feed().generation;
      const m = await this.client.cancel(String(row.message));
      if (this.feed().generation !== generation) throw Error("Stale response");
      if (m.id !== row.message) throw Error("Unexpected cancellation");
      this.atomic(() => {
        if (m.state !== "cancelled") throw Error("Cancellation needs review");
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
      throw Error("Pending admission");
  }
  async page() {
    this.requireBound();
    const current = this.feed();
    const p = await this.client.events(
      current.cursor ? String(current.cursor) : undefined,
    );
    this.atomic(() => {
      this.requireBound();
      if (
        !this.db
          .prepare("update feed set cursor=?,lock=lock+1 where lock=?")
          .run(p.nextCursor, current.lock!).changes
      )
        throw Error("Stale subscriber");
      for (const e of p.items) {
        if (
          this.db.prepare("insert or ignore into seen values(?)").run(e.eventId)
            .changes ||
          current.frozen
        )
          this.apply(e.message);
      }
      if (p.items.length && p.nextCursor === current.cursor)
        throw Error("Non-advancing feed");
    });
    return { count: p.items.length, lock: Number(current.lock) + 1 };
  }
  // On 410 retain the revision fence. On restore start an explicit new generation.
  async reconcile(restored: boolean) {
    const wasFrozen = this.feed().frozen;
    const start = this.db
      .prepare("update feed set frozen=1,lock=lock+1 returning lock")
      .get()!;
    this.requireBound();
    const states: Message[] = [];
    for (const { message } of this.db
      .prepare("select message from work where message is not null")
      .all()) {
      const m = await this.client.status(String(message));
      if (m.id !== message) throw Error("Unexpected restored identity");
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
        throw Error("Reconcile again");
      if (restored)
        this.db.exec("delete from seen;update work set rev=0,state=null");
      for (const m of states) this.apply(m);
    });
    for (let page = 0; page < 100; page++) {
      const result = await this.page();
      if (!result.count) {
        if (
          !restored &&
          !wasFrozen &&
          !this.db
            .prepare(
              "update feed set frozen=0 where lock=? and not exists(select 1 from work where cancelling=1)",
            )
            .run(result.lock).changes
        )
          throw Error("Recovery requires review");
        return;
      }
    }
    throw Error("Incomplete overlap, remain frozen");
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
