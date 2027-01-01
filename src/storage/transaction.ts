import { commercial } from "../access/commercial.js";
import {
  binding,
  bound,
  expectedWitness,
  followsRenewals,
} from "../access/binding.js";
import { live } from "../delivery/directory.js";
import { importTemplates } from "./library.js";
import { authorizeKeys } from "./keys.js";
import type { Runtime } from "../access/database.js";
import { profileLimits, trustDomains } from "../access/domains.js";
import { activate, ensureCurrent, type CatalogState } from "./catalog.js";
import type { Observability, Transition } from "../observability/metrics.js";
import type { Pool, PoolClient } from "pg";
import {
  type Kind,
  type Message,
  type Event,
  type State,
  type Sender,
  Problem,
  iso,
} from "../messages/model.js";
import {
  accessWitness,
  canFinishAttempt,
  certificateId,
  credentialId,
  policy,
  renewalPossible,
} from "../access/control.js";
import {
  type App,
  scope,
  type Caller,
  type Right,
} from "../access/registry.js";
import { Vault, opaque } from "../access/vault.js";
export const columns =
  "id,profile,state,revision,admitted,changed,due,deadline,reference,trace_parent";
export interface Row {
  id: string;
  profile: Sender;
  state: State;
  revision: number;
  trace_parent: string | null;
  due: Date;
  admitted: Date;
  changed: Date;
  deadline: Date;
  reference: string | null;
}
export interface Tx {
  catalog: CatalogState;
  db: PoolClient;
  s: string;
  now: Date;
  floor: string;
  epoch?: number;
  singleUse?: boolean;
  committed: Transition[];
  replay: boolean;
  commercialUntil?: number;
  activity?: "api" | "feed";
}

export async function primaryTime(db: PoolClient, clock: () => number) {
  const primary = (
    await db.query<{ instant: Date }>("select clock_timestamp() instant")
  ).rows[0]!.instant;
  if (Math.abs(+primary - clock()) > 2000) throw new Error("Clock drift");
  return primary;
}
export function view(r: Row): Message {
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
export async function emit({ db, s, now, committed }: Tx, r: Row, kind: Kind) {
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
  committed.push({
    state: r.state,
    kind,
    profile: r.profile,
    parent: r.trace_parent,
    ...(r.state === "dispatching" ? { due: +r.due } : {}),
  });
  return message;
}
export async function move(
  t: Tx,
  r: Row,
  state: State,
  kind: Kind,
  options: { attempt?: string; receipt?: string; due?: Date } = {},
) {
  // A cancellation or evidence writer has no permission to read encrypted
  // payloads. Only dispatch may retain the ciphertext for another transition.
  const disputed =
    kind === "reconciliation" && state === "unknown" && !!options.attempt;
  if (kind === "cancellation" || kind === "feedback" || disputed) {
    const values: unknown[] = [t.s, r.id, t.now, state];
    let assignment = "";
    if (kind === "feedback") {
      assignment = ",receipt=coalesce($5,receipt)";
      values.push(options.receipt);
    } else if (disputed) {
      assignment = ",attempt=$5";
      values.push(options.attempt);
    }
    const result = await t.db.query<Row>(
      `update hm_message set changed=$3,revision=revision+1,state=$4,payload=null${assignment}
        where scope=$1 and id=$2 returning ${columns}`,
      values,
    );
    return emit(t, result.rows[0]!, kind);
  }
  // Late feedback and reconciliation may settle a debit without a direct acknowledgement.
  const ack =
    kind === "dispatch" && state === "submitted" ? ",acknowledged_at=$3" : "";
  const result = await t.db.query<Row>(
    `update hm_message set changed=$3,revision=revision+1,state=$4,
 payload=case when $4 in ('dispatching','retry_wait') then payload else null end,
 tries=tries+case when $4='dispatching' then 1 else 0 end,
 attempt=case when $4='retry_wait' then null else coalesce($5,attempt) end,
 receipt=coalesce($6,receipt),due=coalesce($7,due)${ack}
 where scope=$1 and id=$2 returning ${columns}`,
    [t.s, r.id, t.now, state, options.attempt, options.receipt, options.due],
  );
  return emit(t, result.rows[0]!, kind);
}
export async function blocked(t: Tx, recipient: string) {
  return (
    (
      await t.db.query(
        "select 1 from hm_suppression where scope=$1 and recipient=$2",
        [t.s, recipient],
      )
    ).rows.length > 0
  );
}
export async function find(t: Tx, id: string) {
  const r = (
    await t.db.query<Row>(
      `select ${columns} from hm_message where scope=$1 and id=$2`,
      [t.s, id],
    )
  ).rows[0];
  if (!r) throw new Problem(404, "missing");
  return r;
}
async function beginScopedTransaction(
  db: PoolClient,
  s: string,
  read: boolean | "snapshot",
) {
  const mode = read
    ? "begin isolation level read committed read only"
    : "begin isolation level read committed";
  // For repeatable reads the caller acquires a session gate before BEGIN.
  await db.query(
    read === "snapshot"
      ? "begin isolation level repeatable read read only"
      : mode,
  );
  await db.query(
    "select set_config('hodeconnect.scope',$1,true),set_config('hodeconnect.schema','13',true),pg_advisory_xact_lock_shared(hashtextextended($1,0))",
    [s],
  );
}
async function readStream(
  db: PoolClient,
  s: string,
  app: App,
  check: string,
  read: boolean | "snapshot",
) {
  const { rows } = await db.query<
    CatalogState & { floor: string; key_check: string; safety: boolean }
  >(
    "select safety,floor,key_check,catalog_generation,catalog_digest,payload_version,messaging_revision,messaging_pin,history_from from hm_stream where scope=$1" +
      (read ? "" : " for update"),
    [s],
  );
  if (rows[0]?.key_check !== check) throw new Error("Master key mismatch");
  if (rows[0].safety !== (app.sharedSafety ?? false))
    throw new Error("Safety domain mismatch");
  return rows[0];
}
async function releaseSnapshotLock(db: PoolClient, s: string) {
  try {
    const { rows } = await db.query<{ released: boolean }>(
      "select pg_advisory_unlock_shared(hashtextextended($1,0)) released",
      [s],
    );
    return rows[0]?.released === true;
  } catch {
    return false;
  }
}
export function streamVerifier(vault: Vault, app: App) {
  return vault.tag(
    scope(app),
    "key-check",
    commercial(app.route) ? "v1-commercial" : "v1",
  );
}

export class Transactions {
  constructor(
    private readonly pool: Pool,
    protected readonly vault: Vault,
    readonly clock = Date.now,
    protected readonly obs?: Pick<
      Observability,
      | "transaction"
      | "acquired"
      | "replay"
      | "transition"
      | "sweep"
      | "feedback"
    >,
    readonly deployment?: {
      role: Exclude<Runtime, "combined">;
      epoch: number;
      trial?: import("../platform/trial.js").Experiment;
    },
  ) {}
  private primary?: string;
  private changed: "access" | "primary" | undefined;
  private reconcile(app: App): never {
    if (this.changed === "access" && commercial(app.route)) {
      const blocked = new Problem(
        503,
        "unavailable",
        undefined,
        30,
        "commercial",
      );
      blocked.message = "Reconcile access before restart";
      throw blocked;
    }
    throw new Error("Primary or access changed, reconcile before restart");
  }
  private readonly verified = new WeakSet<PoolClient>();
  private checkPrimary(
    app: App,
    server: string | undefined,
  ): asserts server is string {
    if (!server || (this.primary && this.primary !== server))
      this.changed = "primary";
    if (this.changed === "primary") this.reconcile(app);
  }
  private async confirmConnection(
    db: PoolClient,
    app: App,
    s: string,
    finishing: boolean,
  ) {
    if (
      !this.deployment ||
      this.deployment.role === "intake" ||
      app.environment !== "production"
    )
      return;
    const finishOnly =
      finishing && this.deployment.role === "worker" && commercial(app.route);
    if (this.changed && (!finishOnly || this.changed === "primary"))
      this.reconcile(app);
    // A warm connection can outlive both a pause and a resume. The scope
    // gate serializes this check with control and publication changes.
    if (this.verified.has(db) && !commercial(app.route)) return;
    const {
      rows: [row],
    } = await db.query(
      "select json_build_array(pg_postmaster_start_time(),oid)::text as server from pg_database where datname=current_database()",
    );
    const server: string | undefined = row?.server;
    this.checkPrimary(app, server);
    const witness = await accessWitness(db, s);
    const expected = expectedWitness(app);
    const previous =
      finishOnly &&
      this.primary === server &&
      expected &&
      witness !== expected &&
      (await canFinishAttempt(db, s, expected));
    if (!previous)
      await this.checkRenewal(db, app, s, server, witness, expected);
    // A concurrent connection can observe a new primary while we await
    // the control history or a renewal. Never downgrade that stop.
    this.checkPrimary(app, server);
    if (previous) {
      this.changed = "access";
      return;
    }
    if (witness !== expectedWitness(app) || this.changed) {
      this.changed = this.primary ? "access" : "primary";
      this.reconcile(app);
    }
    this.primary = server;
    this.verified.add(db);
  }
  private async checkRenewal(
    db: PoolClient,
    app: App,
    s: string,
    server: string | undefined,
    witness: string,
    expected: string | undefined,
  ) {
    const prior = binding(app);
    // A staged file can lag a legitimate publication. Only that transition
    // may retry without latching an unrelated control or primary change.
    if (
      !this.changed &&
      this.primary &&
      this.primary === server &&
      followsRenewals(app) &&
      expected &&
      witness !== expected &&
      prior &&
      (await renewalPossible(
        db,
        s,
        [prior.leaf.generation, prior.digest, prior.policy.afterStop ?? "0"],
        expected,
      ))
    )
      await bound(db, app, undefined, true);
  }
  private async initializeStream(
    db: PoolClient,
    app: App,
    s: string,
    check: string,
    initializeOnly: boolean,
  ) {
    if (app.sharedSafety)
      await db.query("select hm_trust($1,$2)", [
        trustDomains(app),
        this.vault.tag("shared", "safety-check", "v1"),
      ]);
    const inserted = await db.query(
      "insert into hm_stream(scope,key_check,safety) values ($1,$2,$3) on conflict do nothing",
      [s, check, app.sharedSafety ?? false],
    );
    if (initializeOnly && inserted.rowCount !== 1)
      throw new Error("Scope already initialized");
  }
  private async begin(
    db: PoolClient,
    app: App,
    s: string,
    read: boolean | "snapshot",
    initializeOnly: boolean,
    finishing: boolean,
  ) {
    await beginScopedTransaction(db, s, read);
    await this.confirmConnection(db, app, s, finishing);
    // The immutable stream verifier binds the entire history (including
    // read-only and intake connections) to its original traffic family.
    const check = streamVerifier(this.vault, app);
    if (!read && (!this.deployment || this.deployment.role === "api"))
      await this.initializeStream(db, app, s, check, initializeOnly);
    return readStream(db, s, app, check, read);
  }
  private commit(db: PoolClient, app: App, finishing: boolean) {
    // The primary may also have changed during the settlement writes.
    if (finishing && this.changed === "primary") this.reconcile(app);
    return db.query("commit");
  }
  private transactionTime(db: PoolClient) {
    return this.deployment
      ? primaryTime(db, this.clock)
      : new Date(this.clock());
  }
  // One stream lock per application orders commits, reservations and cursor positions.
  protected async run<T>(
    app: App,
    action: (tx: Tx) => Promise<T>,
    mode: boolean | "snapshot" | "finishAttempt" = false,
    initializeOnly = false,
  ) {
    const finishing = mode === "finishAttempt";
    const read = finishing ? false : mode;
    const start = performance.now();
    const db = await this.pool.connect().catch((err: unknown) => {
      this.obs?.transaction(start, "error");
      throw err;
    });
    this.obs?.acquired(start);
    const s = scope(app);
    let discard = false;
    let locked = false;
    try {
      if (read === "snapshot") {
        discard = true;
        locked = (
          await db.query(
            "select pg_try_advisory_lock_shared(hashtextextended($1,0)) acquired",
            [s],
          )
        ).rows[0]?.acquired;
        discard = false;
        if (!locked) throw new Problem(503, "unavailable", undefined, 1);
      }
      const catalog = await this.begin(
        db,
        app,
        s,
        read,
        initializeOnly,
        finishing,
      );
      const tx: Tx = {
        ...(this.deployment ? { epoch: this.deployment.epoch } : {}),
        ...(this.deployment?.trial && { singleUse: true }),
        catalog,
        committed: [],
        replay: false,
        db,
        s,
        now: await this.transactionTime(db),
        floor: catalog.floor,
      };
      const result = await action(tx);
      await this.commit(db, app, finishing);
      this.observeCommit(start, app, tx);
      if (tx.activity && !(await this.sampleActivity(tx))) discard = true;
      return result;
    } catch (error) {
      try {
        await db.query("rollback");
      } catch {
        discard = true;
      }
      this.obs?.transaction(
        start,
        error instanceof Problem ? "rollback" : "error",
      );
      throw error;
    } finally {
      if (locked && !discard) discard = !(await releaseSnapshotLock(db, s));
      db.release(discard);
    }
  }
  private readonly sampleAt = new Map<string, { api: number; feed: number }>();
  // Keep status and feed transactions read-only. Sampling after commit cannot
  // change their result. Skip a busy stream rather than queue behind admission.
  private async sampleActivity(t: Tx) {
    const { db, s, activity } = t;
    if (!activity) return true;

    const previous = this.sampleAt.get(s) ?? { api: 0, feed: 0 };
    const now = performance.now();
    if (previous[activity] > now) return true;
    // Suppress concurrent samples, but retry a skipped busy row promptly.
    previous[activity] = now + 1000;
    this.sampleAt.set(s, previous);
    try {
      await db.query("begin; set local statement_timeout='100ms'");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      const sample = await db.query(
        `update hm_stream set last_api_at=statement_timestamp()${activity === "feed" ? ",last_feed_at=statement_timestamp()" : ""}
 where scope in (select scope from hm_stream where scope=$1 for update skip locked)`,
        [s],
      );
      await db.query("commit");
      if (sample.rowCount === 1) {
        previous[activity] = now + 10000;
        if (activity === "feed") previous.api = now + 10000;
      }
      return true;
    } catch {
      try {
        await db.query("rollback");
        return true;
      } catch {
        return false;
      }
    }
  }
  private observeCommit(start: number, app: App, tx: Tx) {
    // The business outcome is final. A failed observer must never trigger a rollback path.
    try {
      const committedAt = this.clock();
      this.obs?.transaction(start, "commit");
      if (this.obs) {
        if (tx.replay) this.obs.replay(app);
        for (const event of tx.committed)
          this.obs.transition(app, event, committedAt);
      }
    } catch {
      console.error("Post-commit observation failed");
    }
  }
  async refreshBinding(app: App) {
    if (followsRenewals(app))
      await this.run(app, (t) => bound(t.db, app), true);
  }
  async ready(app: App, initializeOnly = false) {
    if (app.messaging?.portability && this.deployment)
      throw new Error("Provider rehearsal requires combined delivery");
    await this.run(
      app,
      async (t) => {
        const publish = !this.deployment || this.deployment.role === "api";
        if (this.deployment?.role !== "intake") {
          if (this.deployment && app.environment === "production")
            await accessWitness(t.db, t.s, expectedWitness(app) ?? "");
          await bound(t.db, app, undefined, true);
          // A pre-015 envelope has no route decision. Never start a split
          // production fleet that could repeatedly reserve such work.
          if (
            live(app) &&
            (
              await t.db.query(
                `select from hm_message where scope=$1 and v2 is not null and not v2?'provider'
              and state in ('queued','scheduled','retry_wait','dispatching') limit 1`,
                [t.s],
              )
            ).rowCount
          )
            throw new Error("Drain unpinned work before the provider upgrade");
          if ((await policy(t.db, t.s)).stopped)
            throw new Problem(403, "forbidden");
          await authorizeKeys(t, this.vault, publish);
        }
        if (publish) {
          await activate(t, app);
          if (app.catalog) await importTemplates(t, app.catalog);
          if (app.enabled)
            await t.db.query("select public.hm_publish($1)", [
              profileLimits(app),
            ]);
        } else if (this.deployment?.role === "worker") ensureCurrent(t, app);
      },
      false,
      initializeOnly,
    );
  }
  protected authorized<T>(
    caller: Caller,
    right: Right | null,
    action: (t: Tx, paused: boolean) => Promise<T>,
    receipt = false,
    snapshot = false,
  ) {
    const { app, key } = caller;
    return this.run(
      app,
      async (t) => {
        if (key.apiVersion === 2) ensureCurrent(t, app);
        await bound(t.db, app, caller, right === null);
        const state = await policy(
          t.db,
          t.s,
          credentialId(key.sha256),
          caller.peer ? certificateId(caller.peer) : undefined,
        );
        t.now = await this.transactionTime(t.db);
        if (
          !app.credentials.includes(key) ||
          state.stopped ||
          state.revoked ||
          Date.parse(key.expiresAt) <= +t.now
        )
          throw new Problem(401, "unauthenticated");
        if (!app.enabled || (right && !key.scopes.includes(right)))
          throw new Problem(403, "forbidden");
        const result = await action(t, state.paused);
        // The relay is independent of the product's own feed reader.
        if (result !== null && !key.notifications)
          t.activity = right === "events.read" ? "feed" : "api";
        return result;
      },
      snapshot
        ? "snapshot"
        : !receipt &&
            (right === null ||
              right === "messages.read" ||
              right === "events.read"),
    );
  }
}
