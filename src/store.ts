import { checkLimits } from "./limits.js";
import { randomInt } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  Feedback,
  DispatchResult,
  RenderedMail,
} from "../contracts/provider.js";
import {
  type Message,
  type Kind,
  type Event,
  type State,
  type Submission,
  Problem,
  iso,
  timing,
  submission,
} from "./contract.js";
import { credentialId, policy } from "./control.js";
import {
  type App,
  scope,
  type Caller,
  type Right,
  capabilities,
} from "./settings.js";
import { binding, render } from "./render.js";
import { Vault, opaque } from "./vault.js";

interface Row {
  id: string;
  fingerprint: string;
  recipient: string;
  route: string;
  profile: string;
  state: State;
  revision: number;
  admitted: Date;
  changed: Date;
  deadline: Date;
  payload: Buffer | null;
  reference: string | null;
  tries: number;
  attempt: string | null;
  receipt: string | null;
}
interface Tx {
  db: PoolClient;
  s: string;
  now: Date;
  floor: string;
}
const waiting = ["scheduled", "queued", "retry_wait"];
const day = 86400000;
export const simulatorAddress = (address: string) =>
  /^(success|bounce|complaint|ooto|suppressionlist)@simulator\.amazonses\.com$/.test(
    address,
  );
function view(r: Row): Message {
  return {
    id: r.id,
    state: r.state,
    acceptedAt: iso(+r.admitted),
    updatedAt: iso(+r.changed),
    expiresAt: iso(+r.deadline),
    revision: r.revision,
    ...(r.reference ? { reference: r.reference } : {}),
  };
}
async function emit({ db, s, now }: Tx, r: Row, kind: Kind) {
  const message = view(r);
  const body: Event = {
    eventId: opaque("evt"),
    kind,
    recordedAt: iso(+now),
    message,
  };
  await db.query(
    `with next as (update hm_stream set sequence=sequence+1 where scope=$1 returning sequence)
 insert into hm_event(scope,sequence,recorded,body) select $1,sequence,$2,$3 from next`,
    [s, now, body],
  );
  return message;
}
async function move(
  t: Tx,
  r: Row,
  state: State,
  kind: Kind,
  options: { attempt?: string; receipt?: string; due?: Date } = {},
) {
  const result = await t.db.query<Row>(
    `update hm_message set changed=$3,revision=revision+1,state=$4,
 payload=case when $4 in ('dispatching','retry_wait') then payload else null end,
 tries=tries+case when $4='dispatching' then 1 else 0 end,
 attempt=case when $4='retry_wait' then null else coalesce($5,attempt) end,
 receipt=coalesce($6,receipt),due=coalesce($7,due)
 where scope=$1 and id=$2 returning *`,
    [t.s, r.id, t.now, state, options.attempt, options.receipt, options.due],
  );
  return emit(t, result.rows[0]!, kind);
}
async function blocked(t: Tx, recipient: string) {
  return (
    (
      await t.db.query(
        "select 1 from hm_suppression where scope=$1 and recipient=$2",
        [t.s, recipient],
      )
    ).rows.length > 0
  );
}
async function find(t: Tx, id: string) {
  const r = (
    await t.db.query<Row>("select * from hm_message where scope=$1 and id=$2", [
      t.s,
      id,
    ])
  ).rows[0];
  if (!r) throw new Problem(404, "missing");
  return r;
}
export class Store {
  constructor(
    private readonly pool: Pool,
    private readonly vault: Vault,
    readonly clock = Date.now,
  ) {}
  // One stream lock per application orders commits, reservations and cursor positions.
  private async run<T>(app: App, action: (tx: Tx) => Promise<T>) {
    const db = await this.pool.connect();
    const s = scope(app);
    let discard = false;
    try {
      await db.query("begin isolation level read committed");
      await db.query(
        "select set_config('hodemail.scope',$1,true),pg_advisory_xact_lock_shared(hashtextextended($1,0))",
        [s],
      );
      const check = this.vault.tag(s, "key-check", "v1");
      await db.query(
        "insert into hm_stream(scope,key_check) values ($1,$2) on conflict do nothing",
        [s, check],
      );
      const { rows } = await db.query<{ floor: string; key_check: string }>(
        "select floor,key_check from hm_stream where scope=$1 for update",
        [s],
      );
      if (rows[0]?.key_check !== check) throw Error("Master key mismatch");
      const result = await action({
        db,
        s,
        now: new Date(this.clock()),
        floor: rows[0]!.floor,
      });
      await db.query("commit");
      return result;
    } catch (error) {
      try {
        await db.query("rollback");
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      db.release(discard);
    }
  }
  async ready(app: App) {
    await this.run(app, async () => {});
  }
  private authorized<T>(
    caller: Caller,
    right: Right | null,
    action: (t: Tx, paused: boolean) => Promise<T>,
  ) {
    const { app, key } = caller;
    return this.run(app, async (t) => {
      const state = await policy(t.db, t.s, credentialId(key.sha256));
      t.now = new Date(this.clock());
      if (
        !app.credentials.includes(key) ||
        state.revoked ||
        Date.parse(key.expiresAt) <= +t.now
      )
        throw new Problem(401, "unauthenticated");
      if (!app.enabled || (right && !key.scopes.includes(right)))
        throw new Problem(403, "forbidden");
      return action(t, state.paused);
    });
  }
  describe(caller: Caller) {
    return this.authorized(caller, null, async () => capabilities(caller));
  }
  submit(caller: Caller, b: Submission, key: string) {
    const { app } = caller;
    return this.authorized(caller, "messages.write", async (t, paused) => {
      const { db, s, now } = t;
      const intent = this.vault.tag(s, "intent", key);
      const fingerprint = this.vault.tag(s, "request", b);
      const original = (
        await db.query<Row>(
          "select * from hm_message where scope=$1 and intent=$2",
          [s, intent],
        )
      ).rows[0];
      if (original) {
        if (original.fingerprint !== fingerprint)
          throw new Problem(409, "conflict");
        return view(original);
      }
      if (paused) throw new Problem(503, "unavailable", undefined, 30);
      if (
        !app.from[b.sender] ||
        (b.replyTo && !app.support) ||
        (app.route.type === "ses-simulator" && !simulatorAddress(b.to.address))
      )
        throw new Problem(403, "forbidden");
      const { due, end } = timing(b, +now);
      const recipient = this.vault.recipient(s, b.to.address);
      await checkLimits(
        db,
        s,
        now,
        recipient,
        app.limitPerMinute,
        app.recipientLimitPerHour,
      );
      const id = opaque("msg");
      const suppressed = await blocked(t, recipient);
      const payload = suppressed ? null : this.vault.seal(s, id, b);
      const state = suppressed
        ? "suppressed"
        : due > +now
          ? "scheduled"
          : "queued";
      const result = await db.query<Row>(
        `insert into hm_message
   (scope,id,intent,fingerprint,recipient,route,profile,priority,payload,reference,state,revision,admitted,changed,due,deadline)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,$12,$13,$14) returning *`,
        [
          s,
          id,
          intent,
          fingerprint,
          recipient,
          binding(app),
          b.sender,
          { accounts: 1, alerts: 2, billing: 3 }[b.sender],
          payload,
          b.reference,
          state,
          now,
          new Date(due),
          new Date(end),
        ],
      );
      return emit(t, result.rows[0]!, "admission");
    });
  }
  get(caller: Caller, id: string) {
    return this.authorized(caller, "messages.read", async (t) =>
      view(await find(t, id)),
    );
  }
  cancel(caller: Caller, id: string) {
    return this.authorized(caller, "messages.cancel", async (t) => {
      const r = await find(t, id);
      if (r.state === "cancelled") return view(r);
      if (!waiting.includes(r.state)) throw new Problem(409, "too_late");
      return move(t, r, "cancelled", "cancellation");
    });
  }
  events(caller: Caller, after: string | undefined, limit: number) {
    return this.authorized(caller, "events.read", async ({ db, s, floor }) => {
      const pos = after ? this.vault.position(s, after) : floor;
      if (BigInt(pos) < BigInt(floor)) throw new Problem(410, "cursor_expired");
      const { rows } = await db.query<{ sequence: string; body: Event }>(
        "select sequence,body from hm_event where scope=$1 and sequence>$2 order by sequence limit $3",
        [s, pos, limit],
      );
      return {
        items: rows.map((r) => r.body),
        nextCursor: this.vault.cursor(s, rows.at(-1)?.sequence ?? pos),
      };
    });
  }
  async sweep(app: App) {
    return this.run(app, async (t) => {
      const { db, s, now } = t;
      const { rows } = await db.query<Row>(
        `select * from hm_message where scope=$1 and
    ((state=any($2) and deadline<=$3) or (state='dispatching' and (changed<=$4 or deadline<=$3))) limit 100`,
        [s, waiting, now, new Date(+now - 60000)],
      );
      for (const r of rows) {
        if (r.state === "dispatching")
          await move(t, r, "unknown", "reconciliation");
        else await move(t, r, "expired", "expiry");
      }
      // Purge a contiguous prefix only, even if the wall clock stepped backwards.
      await db.query(
        `update hm_stream set floor=coalesce((select min(sequence)-1 from hm_event
    where scope=$1 and recorded>$2),sequence) where scope=$1`,
        [s, new Date(+now - 7 * day)],
      );
      await db.query(
        "delete from hm_event where scope=$1 and sequence<=(select floor from hm_stream where scope=$1)",
        [s],
      );
      await db.query(
        "delete from hm_message where scope=$1 and admitted<=$2 and state not in ('dispatching','unknown')",
        [s, new Date(+now - 30 * day)],
      );
    });
  }
  claim(app: App) {
    return this.run(app, async (t) => {
      if (!app.enabled || (await policy(t.db, t.s)).paused) return;
      t.now = new Date(this.clock());
      const { db, s, now } = t;
      const r = (
        await db.query<Row>(
          `select * from hm_message where scope=$1 and state=any($2)
   and due<=$3 and deadline>$3 order by priority,due,id limit 1 for update`,
          [s, waiting, now],
        )
      ).rows[0];
      if (!r) return;
      if (await blocked(t, r.recipient)) {
        await move(t, r, "suppressed", "policy");
        return;
      }
      if (binding(app) !== r.route || !r.payload) {
        await move(t, r, "failed", "policy");
        return;
      }
      const attempt = opaque("att");
      const body = submission(this.vault.open(s, r.id, r.payload));
      const mail = render(app, body, attempt);
      await move(t, r, "dispatching", "dispatch", { attempt });
      return mail;
    });
  }
  settle(app: App, mail: RenderedMail, result: DispatchResult) {
    return this.run(app, async (t) => {
      const { db, s, now } = t;
      const r = (
        await db.query<Row>(
          "select * from hm_message where scope=$1 and attempt=$2",
          [s, mail.attemptId],
        )
      ).rows[0];
      if (!r || !["dispatching", "unknown"].includes(r.state)) return;
      if (result.outcome === "accepted")
        return move(t, r, "submitted", "dispatch", {
          receipt: result.receiptId,
        });
      if (r.state === "unknown") return;
      if (result.outcome === "unknown")
        return move(t, r, "unknown", "dispatch");
      if (
        result.reason === "throttled" &&
        r.tries < (r.profile === "accounts" ? 2 : 3)
      ) {
        const due = new Date(
          +now +
            Math.max(
              1000 * 2 ** (r.tries - 1) + randomInt(500),
              1000 * (result.retryAfterSeconds ?? 0),
            ),
        );
        if (due < r.deadline)
          return move(t, r, "retry_wait", "dispatch", { due });
      }
      return move(t, r, +now >= +r.deadline ? "expired" : "failed", "dispatch");
    });
  }
  feedback(app: App, e: Feedback) {
    return this.run(app, async (t) => {
      const { db, s } = t;
      if (!e.receiptId || !e.attemptId) return false;
      const r = (
        await db.query<Row>(
          "select * from hm_message where scope=$1 and attempt=$2",
          [s, e.attemptId],
        )
      ).rows[0];
      if (
        !r ||
        r.route !== binding(app) ||
        r.recipient !== this.vault.recipient(s, e.destination) ||
        (r.receipt && r.receipt !== e.receiptId) ||
        (!r.receipt && !["dispatching", "unknown"].includes(r.state))
      )
        return false;
      const write = await db.query(
        "insert into hm_evidence(scope,route,event_key,message_id,kind) values ($1,$2,$3,$4,$5) on conflict do nothing",
        [s, r.route, e.eventKey, r.id, e.kind],
      );
      if (!write.rowCount) return true;
      if (["complaint", "hard_bounce", "suppressed"].includes(e.kind)) {
        await db.query(
          "insert into hm_suppression(scope,recipient,reason) values ($1,$2,$3) on conflict do nothing",
          [s, r.recipient, e.kind],
        );
      }
      const state: State = (
        {
          accepted: "submitted",
          delivered: "delivered",
          delayed: "delayed",
          hard_bounce: "bounced",
          soft_bounce: "bounced",
          complaint: "complained",
          rejected: "failed",
          suppressed: "suppressed",
        } as const
      )[e.kind];
      if (r.state === state || r.state === "complained") return true;
      if (
        state !== "complained" &&
        !["dispatching", "unknown", "submitted", "delayed"].includes(r.state)
      )
        return true;
      if (r.state === "delayed" && state === "submitted") return true;
      await move(t, r, state, "feedback", { receipt: e.receiptId });
      return true;
    });
  }
}
