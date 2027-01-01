import { spend, trialTarget } from "../platform/trial.js";
import { commercialReady } from "../messaging/commercial.js";
import { describeV2, access } from "../messaging/policy.js";
import { profileLimits } from "../access/domains.js";
import { bound, specFor, binding } from "../access/binding.js";
import { credentialId, certificateId, policy } from "../access/control.js";
import type {
  Feedback,
  DispatchResult,
  RenderedMail,
} from "../../contracts/provider.js";
import { type Event, type Submission, Problem } from "../messages/model.js";
import { waiting } from "../messages/transitions.js";
import { type App, type Caller, capabilities } from "../access/registry.js";
import {
  type Tx,
  Transactions,
  find,
  move,
  view,
  blocked,
} from "./transaction.js";
import { ensureCurrent } from "./catalog.js";
import { publishedContent } from "./library.js";
import { editTemplates, type Command } from "./editor.js";
import { describeTemplates } from "../api/templates.js";
import { admit } from "./admission.js";
import { findAttempt, safety } from "./accounting.js";
import { verifyGate } from "./gate.js";
import { rotate } from "./keys.js";
import { expire, prune } from "./retention.js";
import {
  claim,
  legacyBlocked,
  releaseUnsent,
  settle,
  type Position,
  type Deferred,
} from "./dispatch.js";
import { live } from "../delivery/directory.js";
import { blockedRoute, rehearsal, type Pin } from "../delivery/portability.js";
import type { EvidenceBatch } from "../delivery/zoho/events.js";
import { persistBatch } from "./webhook.js";
import { persistFeedback } from "./feedback.js";
import { edit, catalog, upload } from "../messaging/library.js";
import {
  submitV2,
  lookup,
  routePin,
  requestCancellation,
} from "../messaging/submission.js";
export class Store extends Transactions {
  submitV2(c: Caller, raw: unknown, key?: string, parent?: string) {
    return this.authorized(
      c,
      "messages.write",
      (t, paused) =>
        submitV2(t, c, this.vault, this.clock, paused, raw, { key, parent }),
      false,
      !key,
    );
  }
  lookupV2(c: Caller, key: string, cancel: boolean) {
    return this.authorized(
      c,
      cancel ? "messages.cancel" : "messages.read",
      (t) => lookup(t, c, this.vault, key, cancel),
      false,
      !cancel,
    );
  }

  templatesV2(
    c: Caller,
    query?: Parameters<typeof catalog>[2],
    item?: Parameters<typeof catalog>[4],
  ) {
    return this.authorized(
      c,
      "messages.write",
      (t) => catalog(t, c, query, false, item),
      false,
      true,
    );
  }
  editV2(c: Caller, op: unknown) {
    const read =
      op &&
      typeof op === "object" &&
      "action" in op &&
      ["list", "history", "version", "preview"].includes(String(op.action));
    return this.authorized(
      c,
      "templates.manage",
      (t) => edit(t, c, op),
      false,
      !!read,
    );
  }
  assetStatusV2(c: Caller, id: string) {
    return this.authorized(
      c,
      "messages.write",
      async (t) => {
        if (!access(c).assets) throw new Problem(403, "forbidden");
        const {
          rows: [file],
        } = await t.db.query(
          "select state,expires from hm_asset where scope=$1 and id=$2",
          [t.s, id],
        );
        if (!file) throw new Problem(404, "missing");
        return {
          assetId: id,
          state: +file.expires <= +t.now ? "expired" : file.state,
          expiresAt: file.expires,
        };
      },
      false,
      true,
    );
  }
  uploadV2(c: Caller, op: unknown) {
    return this.authorized(c, "messages.write", (t) =>
      upload(t, c, this.vault, op),
    );
  }

  describeV2(caller: Caller) {
    return this.authorized(caller, null, (t, paused) =>
      describeV2(t, caller, paused),
    );
  }
  private async probeResponse(
    t: import("./transaction.js").Tx,
    caller: Caller,
    templates: boolean,
    paused: boolean,
  ) {
    if (caller.key.apiVersion === 2) return describeV2(t, caller, paused);
    ensureCurrent(t, caller.app);
    if (templates)
      return describeTemplates(caller, await publishedContent(t, caller.app));
    return this.capabilities(t, caller);
  }
  async probe(caller: Caller, ticket: string, templates: boolean) {
    return this.authorized(
      caller,
      null,
      async (t, paused) => {
        const head = binding(caller.app);
        const v2 = caller.key.apiVersion === 2;
        if (v2) {
          access(caller);
          if (templates || !head?.policy.request)
            throw new Problem(403, "forbidden");
        }
        if (
          !head ||
          !caller.peer ||
          (!v2 &&
            !templates &&
            ticket !== "pending" &&
            caller.key.scopes.includes("messages.write")) ||
          (templates && !caller.key.scopes.includes("messages.write"))
        )
          throw new Problem(403, "forbidden");
        const response = await this.probeResponse(t, caller, templates, paused);
        if (
          templates &&
          (!head.policy.request ||
            !("templates" in response) ||
            !response.templates.length)
        )
          throw new Problem(403, "forbidden");
        const opening = ticket === "pending";
        if (
          !v2 &&
          opening &&
          caller.key.scopes.includes("messages.write") &&
          (!head.policy.request ||
            !describeTemplates(caller, await publishedContent(t, caller.app))
              .templates.length)
        )
          throw new Problem(403, "forbidden");
        const result = await t.db.query<{ id: string }>(
          `update hm_probe set ${opening ? "opened" : "completed"}=clock_timestamp()
       where scope=$1 and generation=$2 and credential=$3 and certificate=$4
       and issued>clock_timestamp()-interval '2 minutes' and completed is null and clock_timestamp()<$5::timestamptz
       and ${opening ? "opened is null" : "opened is not null and id=$6"} returning id`,
          [
            t.s,
            head.leaf.generation,
            credentialId(caller.key.sha256),
            certificateId(caller.peer),
            head.leaf.expires,
            ...(opening ? [] : [ticket]),
          ],
        );
        if (result.rowCount !== 1) throw new Problem(409, "conflict");
        return { id: result.rows[0]!.id, response };
      },
      true,
    );
  }
  private async capabilities(t: import("./transaction.js").Tx, caller: Caller) {
    ensureCurrent(t, caller.app);
    const live = await publishedContent(t, caller.app);
    const result = capabilities(
      caller,
      new Set(
        live
          .filter((row) => specFor(caller.app) || row.id === row.base)
          .map((row) => row.base),
      ),
    );
    if (binding(caller.app) && !specFor(caller.app)) result.templates = [];
    if (specFor(caller.app)) {
      const visible = describeTemplates(caller, live).templates;
      result.templates = result.templates
        .map((t) => ({
          ...t,
          locales: t.locales.filter((l) =>
            visible.some(
              (v) => v.sender.profile === t.sender && v.locale === l,
            ),
          ),
        }))
        .filter((t) => t.locales.length);
    }
    return result;
  }
  describe(caller: Caller) {
    return this.authorized(caller, null, async (t) => {
      return this.capabilities(t, caller);
    });
  }
  templates(caller: Caller) {
    return this.authorized(caller, null, async (t) => {
      if (!caller.key.scopes.includes("messages.write"))
        throw new Problem(403, "forbidden");
      ensureCurrent(t, caller.app);
      if (binding(caller.app) && !specFor(caller.app)) return { templates: [] };
      return describeTemplates(caller, await publishedContent(t, caller.app));
    });
  }
  library(caller: Caller, command: Command) {
    return this.authorized(caller, "templates.manage", async (t) => {
      ensureCurrent(t, caller.app);
      return editTemplates(t, caller, command);
    });
  }
  submit(caller: Caller, b: Submission, key: string, parent?: string) {
    return this.authorized(caller, "messages.write", (t, paused) =>
      admit(t, paused, caller, this.clock, this.vault, b, { key, parent }),
    );
  }
  get(caller: Caller, id: string) {
    return this.authorized(caller, "messages.read", async (t) =>
      view(await find(t, id)),
    );
  }
  delivery(caller: Caller, id: string) {
    return this.authorized(caller, "messages.read", async (t) => {
      const {
        rows: [r],
      } = await t.db.query(
        "select state,cancel_requested,accepted,delivered from hm_delivery where scope=$1 and id=$2",
        [t.s, id],
      );
      if (!r) throw new Problem(404, "missing");
      return {
        id,
        state: r.state,
        cancellationRequested: r.cancel_requested || r.state === "cancelled",
        ...(r.accepted && { providerAcceptedAt: r.accepted.toISOString() }),
        ...(r.delivered && { deliveredAt: r.delivered.toISOString() }),
      };
    });
  }
  async cancel(caller: Caller, id: string) {
    const result = await this.authorized(
      caller,
      "messages.cancel",
      async (t) => {
        const r = await find(t, id);
        if (r.state === "cancelled") return view(r);
        if (r.state === "dispatching") {
          await requestCancellation(t, id);
          return null;
        }
        if (!waiting.includes(r.state)) throw new Problem(409, "too_late");
        return move(t, r, "cancelled", "cancellation");
      },
    );
    // Preserve strict clients' too_late response after committing the intent.
    if (!result) throw new Problem(409, "too_late");
    return result;
  }
  events(caller: Caller, after: string | undefined, limit: number) {
    return this.authorized(caller, "events.read", async ({ db, s }) => {
      const afterPos = after ? this.vault.position(s, after) : null;
      // Read the prefix, high water mark and page in one statement snapshot.
      const { rows } = await db.query<{
        floor: string;
        head: string;
        sequence: string | null;
        body: Event | null;
      }>(
        `select st.floor,st.sequence as head,e.sequence,e.body from hm_stream st
         left join lateral (select sequence,body from hm_event
           where scope=st.scope and sequence>coalesce($2::bigint,st.floor)
           order by sequence limit $3) e on true where st.scope=$1 order by e.sequence`,
        [s, afterPos, limit],
      );
      const { floor, head } = rows[0]!;
      const pos = afterPos ?? floor;
      if (BigInt(pos) < BigInt(floor) || BigInt(pos) > BigInt(head))
        throw new Problem(410, "cursor_expired");
      return {
        items: rows.flatMap((r) => (r.body ? [r.body] : [])),
        nextCursor: this.vault.cursor(s, rows.at(-1)?.sequence ?? pos),
      };
    });
  }

  private async maintain<T>(
    app: App,
    action: (t: import("./transaction.js").Tx) => Promise<T>,
  ) {
    return this.run(app, async (t) => {
      if (this.deployment && app.environment === "production") {
        await bound(t.db, app, undefined, true);
        if (
          (await policy(t.db, t.s)).stopped ||
          t.epoch === undefined ||
          !(await verifyGate(t, app, t.epoch))
        )
          throw new Problem(503, "unavailable");
      }
      return action(t);
    });
  }
  async sweep(app: App) {
    const resolved = await this.maintain(app, expire);
    this.obs?.sweep(app, "resolved", resolved);
    const counts = await this.maintain(app, (t) => prune(t));
    this.obs?.sweep(app, "events", counts.events);
    this.obs?.sweep(app, "messages", counts.messages);
    if (this.vault.version) {
      const rotated = await this.maintain(app, (t) => rotate(t, this.vault));
      if (rotated.corrupt) throw new Error("Incomplete payload rotation");
    }
    this.obs?.sweep(app, "assets", counts.assets);
    // Corrupt groups stay intact for reconciliation. Report after commit so
    // an orphan cannot roll back the rest of the scope's retention work.
    if (counts.orphan)
      throw new Error("Missing submission receipt during retention");
    return { resolved, events: counts.events, messages: counts.messages };
  }
  private async checkRoute(t: Tx, app: App, attempt: string) {
    const spec = specFor(app);
    if (
      spec &&
      (!spec.keys.includes("messages.write") ||
        !(
          await t.db.query(
            "select from hm_message where scope=$1 and attempt=$2 and policy_revision is not null and ((v2 is null and grant_ref=any($3::text[])) or (v2 is not null and route=$5)) and (not has_copies or $4)",
            [
              t.s,
              attempt,
              spec.grants,
              spec.copies,
              app.messaging ? routePin(app, this.vault) : null,
            ],
          )
        ).rowCount)
    )
      throw new Problem(403, "forbidden");
    if (app.messaging?.portability || live(app)) {
      const pin = (
        await t.db.query<{ v2: Pin | null }>(
          "select v2 from hm_message where scope=$1 and attempt=$2",
          [t.s, attempt],
        )
      ).rows[0]?.v2;
      if (pin && (!pin.provider || (await blockedRoute(t, app, pin))))
        throw new Problem(503, "unavailable");
    }
  }
  async fence(app: App, attempt: string, mail?: RenderedMail) {
    // Serialize with same-scope evidence and acquire the shared recipient
    // locks before the last clock and lease checks. Never hold across I/O.
    return this.run(app, async (t) => {
      ensureCurrent(t, app);
      if (t.catalog.payload_version !== this.vault.version)
        throw new Error("Stale worker key");
      await bound(t.db, app);
      if (
        !app.enabled ||
        (await policy(t.db, t.s)).paused ||
        !(await commercialReady(t, app))
      )
        throw new Problem(503, "unavailable");
      await this.checkRoute(t, app, attempt);
      const r = await findAttempt(t, attempt, true);
      if (r?.attempt !== attempt || r.state !== "dispatching" || r.released)
        throw new Error("Stale dispatch");
      if (
        r.legacy
          ? await legacyBlocked(t, app, this.vault, r)
          : (await blocked(t, r.recipient)) || (await safety(t, r.safety_tags))
      )
        throw new Problem(503, "unavailable");
      const result = await t.db.query(
        `select 1 from hm_message m where m.scope=$1 and m.attempt=$2
         and public.hm_policies($4)
         and not m.cancel_requested and not m.content_revoked and (m.v2 is null or (m.route=$5 and not exists(select from jsonb_array_elements_text(m.v2->'assets') a where not exists(select from hm_asset f where f.scope=m.scope and f.id=a.value and f.state='ready' and f.expires>=m.deadline)))) and m.deadline>coalesce($3::timestamptz,clock_timestamp())
         and m.changed>coalesce($3::timestamptz,clock_timestamp())-interval '10 seconds'
         and not exists (select 1 from hm_ledger l join hm_review v using(scope,attempt)
           where l.scope=m.scope and l.message_id=m.id and v.reason='settlement')`,
        [
          t.s,
          attempt,
          t.epoch === undefined ? t.now : null,
          profileLimits(app),
          app.messaging ? routePin(app, this.vault) : null,
        ],
      );
      if (!result.rowCount) throw new Error("Stale dispatch");
      const expires = binding(app)?.leaf.expires;
      let until = Math.min(
        expires ? Date.parse(expires) : Infinity,
        t.commercialUntil ?? Infinity,
      );
      if (t.epoch === undefined && until === Infinity) return;
      if (t.epoch !== undefined) await verifyGate(t, app, t.epoch, attempt);
      if (this.deployment?.trial)
        until = Math.min(
          until,
          await spend(t, app, this.deployment.trial, attempt, mail),
        );
      // Bound the provider timeout by the database deadline. Charge the
      // last round trip and commit against the measured remaining duration.
      const start = performance.now();
      const { rows } = await t.db.query<{ instant: Date }>(
        "select clock_timestamp() instant",
      );
      const instant = Number(rows[0]!.instant);
      if (!Number.isFinite(instant) || Number.isNaN(until) || instant >= until)
        throw new Problem(503, "unavailable");
      return {
        start,
        remaining: +r.deadline - instant,
        access: until - instant,
      };
    });
  }
  // Only the worker holding the original claim can cross one control change.
  // Bare attempt IDs still require the current witness (e.g. normal recovery).
  private readonly claims = new WeakMap<
    RenderedMail,
    { app: App; attempt: string }
  >();
  private rememberClaim(app: App, item: RenderedMail | undefined) {
    if (
      item &&
      this.deployment?.role === "worker" &&
      app.route.type === "ses-production" &&
      app.route.commercial
    )
      this.claims.set(item, { app, attempt: item.attemptId });
  }
  private finishMode(app: App, mail: RenderedMail) {
    const owner = this.claims.get(mail);
    if (owner?.app !== app || owner.attempt !== mail.attemptId) return false;
    this.claims.delete(mail);
    return "finishAttempt" as const;
  }
  releaseUnsent(app: App, claim: string | RenderedMail) {
    const attempt = typeof claim === "string" ? claim : claim.attemptId;
    return this.run(
      app,
      (t) => releaseUnsent(t, attempt),
      typeof claim !== "string" && this.finishMode(app, claim),
    );
  }
  async settleSink(app: App, mail: RenderedMail, receiptId: string) {
    if (app.route.type !== "sink") throw new Error("Local confirmation only");
    const attempt = mail.attemptId;
    const fresh = await this.run(app, async (t) => {
      await settle(t, attempt, { outcome: "accepted", receiptId });
      const r = await findAttempt(t, attempt);
      if (
        r?.attempt !== attempt ||
        r.state !== "submitted" ||
        r.receipt !== receiptId
      )
        return;
      if (this.deployment) {
        await move(t, r, "delivered", "feedback");
        return;
      }
      return persistFeedback(t, app, this.vault, {
        destination: mail.to.address,
        attemptId: attempt,
        receiptId,
        eventKey: receiptId,
        occurredAt: t.now.toISOString(),
        kind: "delivered",
      });
    });
    if (fresh === "fresh") this.obs?.feedback(app, "delivered", 0);
  }
  // Store only an ordering hint. Every new tick checks live policy and
  // reservations again. A targeted claim always ignores the hint.
  private readonly continuation = new WeakMap<App, Position>();
  async claim(app: App, maxBytes?: number, target?: string) {
    // Release shared locks before trying another sender to keep one lock order.
    const skipped: Deferred[] = [];
    const scanLimit = 16;
    let revoked = 0;
    const after = target === undefined ? this.continuation.get(app) : undefined;
    if (target === undefined) this.continuation.delete(app);
    // A v2 rule can block one recipient or design while another message
    // on the same transport is eligible. Keep work per worker tick bounded.
    while (revoked < scanLimit && skipped.length < scanLimit) {
      const item = await this.run(app, async (t) => {
        const trial = this.deployment?.trial;
        const selected = trial ? await trialTarget(t, trial) : target;
        if (selected === null || (target !== undefined && selected !== target))
          return undefined;
        return claim(t, app, this.vault, this.clock, skipped, {
          maxBytes,
          target: selected,
          after,
        });
      });
      // A trial names one exact message. There is no second candidate to scan.
      if (
        this.deployment?.trial &&
        item &&
        ("revoked" in item || "deferred" in item)
      )
        return undefined;
      if (item && "revoked" in item) {
        revoked++;
        continue;
      }
      if (!item || !("deferred" in item)) {
        this.rememberClaim(app, item);
        return item;
      }
      skipped.push(item.deferred);
      if (target === undefined && item.position && skipped.length === scanLimit)
        this.continuation.set(app, item.position);
    }
    return undefined;
  }
  settle(app: App, mail: RenderedMail, result: DispatchResult) {
    const attempt = mail.attemptId;
    return this.run(
      app,
      (t) => settle(t, attempt, result),
      this.finishMode(app, mail),
    );
  }
  async settleRehearsal(
    app: App,
    mail: RenderedMail,
    receiptId: string,
    batch: EvidenceBatch,
  ) {
    if (this.deployment || !rehearsal(app))
      throw new Error("Invalid rehearsal");
    const outcomes = await this.run(app, async (t) => {
      await settle(t, mail.attemptId, { outcome: "accepted", receiptId });
      const results = await persistBatch(t, app, this.vault, batch);
      if (results.length !== 1 || results[0] !== "fresh")
        throw new Error("Rehearsal feedback mismatch");
      return results;
    });
    this.observeBatch(app, batch, outcomes);
  }
  async zohoFeedback(app: App, batch: EvidenceBatch) {
    if (
      !rehearsal(app) &&
      !(live(app) && app.zoho && this.deployment?.role === "intake")
    )
      throw new Error("Unqualified Agent");
    const outcomes = await this.run(app, (t) =>
      persistBatch(t, app, this.vault, batch),
    );
    return this.observeBatch(app, batch, outcomes);
  }
  private observeBatch(
    app: App,
    batch: EvidenceBatch,
    outcomes: Awaited<ReturnType<typeof persistBatch>>,
  ) {
    outcomes.forEach((result, i) => {
      if (result === "fresh") {
        const event = batch.items[i]!;
        this.obs?.feedback(
          app,
          event.kind,
          event.occurredAt === null
            ? Number.NaN
            : (this.clock() - Date.parse(event.occurredAt)) / 1000,
        );
      } else
        this.obs?.feedback(
          app,
          result === "invalid" || result === "conflict" ? "quarantine" : result,
        );
    });
    return outcomes;
  }
  async feedback(app: App, e: Feedback) {
    const result = await this.run(app, (t) =>
      persistFeedback(t, app, this.vault, e),
    );
    if (result === "fresh")
      this.obs?.feedback(
        app,
        e.kind,
        e.occurredAt === null
          ? Number.NaN
          : (this.clock() - Date.parse(e.occurredAt)) / 1000,
      );
    else this.obs?.feedback(app, result);
    return result !== "unmatched";
  }
}
