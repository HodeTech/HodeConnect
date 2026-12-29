import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { bindingDigest, cursor, page, type Plan } from "./protocol.js";

export type Transport = {
  read: (after: string | undefined) => Promise<unknown>;
  approval: () => Promise<unknown>;
  post: (
    item: z.output<typeof page>["items"][number],
  ) => Promise<"ack" | "retry" | "refused">;
};
export class Gap extends Error {}
export class Denied extends Error {}
export class Temporary extends Error {
  constructor(public readonly retryAfter = 0) {
    super();
  }
}
// Only stable endpoint coordinates belong in the checkpoint. Renewals of
// approved pins and signers still require a fresh live plan digest.
function endpoints({ api, target }: Plan) {
  return createHash("sha256")
    .update(
      JSON.stringify(
        [api, target].map(({ name, address, port }) => [name, address, port]),
      ),
    )
    .digest("hex");
}
export async function approved(plan: Plan, transport: Transport) {
  return z
    .strictObject({
      scope: z.literal(plan.scope),
      batch: z.null(),
      notifications: z.literal(bindingDigest(plan)),
    })
    .safeParse(await transport.approval()).success;
}
const retry = [1000, 5000, 30000];
const state = z.strictObject({
  endpoints: z.string(),
  scope: z.string(),
  subscription: z.string(),
  generation: z.string(),
  after: cursor.optional(),
  recent: z.array(cursor).max(64).default([]),
  pending: z
    .strictObject({
      eventId: z.string(),
      hash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .optional(),
  attempts: z
    .int()
    .min(0)
    .max(retry.length + 1),
  next: z.int().nonnegative(),
  hold: z.enum(["gap", "refused", "exhausted", "disabled"]).optional(),
});
type State = z.output<typeof state>;
export type Result = {
  status:
    | "idle"
    | "delivered"
    | "waiting"
    | "retry"
    | "source_error"
    | "contended"
    | NonNullable<State["hold"]>;
  delay: number;
};
export class Relay {
  private readonly db: DatabaseSync;
  private failures = 0;
  lastReadAt: number | null = null;
  constructor(
    file: string,
    private readonly plan: Plan,
    private readonly transport: Transport | undefined,
    private readonly clock = Date.now,
    init = false,
  ) {
    this.db = new DatabaseSync(file);
    try {
      this.db.exec("PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000;");
      if (init) {
        this.db.exec(
          "CREATE TABLE IF NOT EXISTS progress(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL) STRICT",
        );
        const { scope, subscription, generation } = plan;
        this.db.prepare("INSERT INTO progress VALUES(1,?)").run(
          JSON.stringify({
            endpoints: endpoints(plan),
            scope,
            subscription,
            generation,
            attempts: 0,
            next: 0,
          }),
        );
      }
      this.current();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  close() {
    this.db.close();
  }
  status() {
    const { s } = this.current();
    return {
      hold: s.hold ?? null,
      attempts: s.attempts,
      pending: !!s.pending,
      checkpoint: !!s.after,
    };
  }
  resumeVerified() {
    const { s, raw } = this.current();
    if (
      !s.hold ||
      s.hold === "gap" ||
      Date.parse(this.plan.validUntil) <= this.clock()
    )
      throw new Error("Reconciliation required");
    const { hold: _, ...rest } = s;
    if (!this.save(raw, { ...rest, next: 0, attempts: 0 }))
      throw new Error("Concurrent checkpoint change");
  }
  private current() {
    const raw = this.db
      .prepare("SELECT value FROM progress WHERE id=1")
      .get()?.value;
    if (typeof raw !== "string") throw new Error("Missing notification state");
    const s = state.parse(JSON.parse(raw));
    if (
      s.endpoints !== endpoints(this.plan) ||
      s.scope !== this.plan.scope ||
      s.subscription !== this.plan.subscription ||
      s.generation !== this.plan.generation
    )
      throw new Error("Notification generation mismatch");
    return { s, raw };
  }
  private save(raw: string, next: State) {
    const value = JSON.stringify(next);
    return this.db
      .prepare("UPDATE progress SET value=? WHERE id=1 AND value=?")
      .run(value, raw).changes === 1
      ? value
      : undefined;
  }
  async tick(signal?: AbortSignal): Promise<Result> {
    const { s, raw } = this.current();
    if (s.hold) return { status: s.hold, delay: 0 };
    const wait = s.next - this.clock();
    if (wait > 30000) return this.stop(raw, s, "disabled");
    if (wait > 0) return { status: "waiting", delay: wait };
    if (s.attempts > retry.length) return this.stop(raw, s, "exhausted");
    if (Date.parse(this.plan.validUntil) <= this.clock())
      return this.stop(raw, s, "disabled");
    if (signal?.aborted) return { status: "idle", delay: 0 };
    const io = this.transport;
    if (!io) throw new Error("Transport required");
    let response: z.output<typeof page>, authorized: boolean;
    try {
      response = page.parse(await io.read(s.after));
      this.lastReadAt = this.clock();
      if (signal?.aborted) return { status: "idle", delay: 0 };
      authorized = await approved(this.plan, io);
      this.failures = 0;
    } catch (error) {
      if (error instanceof Gap) return this.stop(raw, s, "gap");
      if (error instanceof Denied || error instanceof z.ZodError)
        return this.stop(raw, s, "disabled");
      const base = 1000 * 2 ** Math.min(5, this.failures++);
      const delay = Math.min(
        60000,
        Math.max(
          Math.ceil(base * (1 + Math.random() / 2)),
          error instanceof Temporary ? error.retryAfter : 0,
        ),
      );
      return { status: "source_error", delay };
    }
    // Keep local checkpoint failures fatal, even after an acknowledged POST.
    if (signal?.aborted) return { status: "idle", delay: 0 };
    if (!authorized || Date.parse(this.plan.validUntil) <= this.clock())
      return this.stop(raw, s, "disabled");
    const { items, nextCursor } = response;
    const item = items[0];
    if (!item) {
      if (s.pending || (s.after && s.after !== nextCursor))
        return this.stop(raw, s, "gap");
      if (!s.after && !this.save(raw, { ...s, after: nextCursor }))
        return { status: "contended", delay: 2000 };
      return { status: "idle", delay: 2000 };
    }
    const hash = createHash("sha256")
      .update(JSON.stringify([item, nextCursor]))
      .digest("hex");
    if (
      nextCursor === s.after ||
      s.recent.includes(nextCursor) ||
      (s.pending &&
        (s.pending.eventId !== item.eventId || s.pending.hash !== hash))
    )
      return this.stop(raw, s, "gap");
    return this.deliver(s, raw, item, nextCursor, hash, io);
  }
  private stop(
    raw: string,
    s: State,
    status: NonNullable<State["hold"]>,
  ): Result {
    return this.save(raw, { ...s, hold: status })
      ? { status, delay: 0 }
      : { status: "contended", delay: 2000 };
  }
  private async deliver(
    s: State,
    raw: string,
    item: z.output<typeof page>["items"][number],
    after: string,
    hash: string,
    io: Transport,
  ): Promise<Result> {
    // Consume an attempt durably BEFORE network I/O, including on process loss.
    const pending = {
      ...s,
      pending: { eventId: item.eventId, hash },
      attempts: s.attempts + 1,
      next: this.clock() + 10000,
    };
    const claim = this.save(raw, pending);
    if (!claim) return { status: "contended", delay: 2000 };
    const outcome = await io.post(item).catch(() => "retry");
    if (outcome === "refused") return this.stop(claim, pending, "refused");
    if (outcome === "ack") {
      const { scope, subscription, generation } = s;
      if (
        this.save(claim, {
          endpoints: s.endpoints,
          scope,
          subscription,
          generation,
          after,
          recent: s.after ? [...s.recent, s.after].slice(-64) : s.recent,
          attempts: 0,
          next: 0,
        })
      )
        return { status: "delivered", delay: 0 };
    } else {
      const delay = retry[s.attempts];
      if (!delay) return this.stop(claim, pending, "exhausted");
      if (this.save(claim, { ...pending, next: this.clock() + delay }))
        return { status: "retry", delay };
    }
    return { status: "contended", delay: 2000 };
  }
}
