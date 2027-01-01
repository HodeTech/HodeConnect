import { commercialReady } from "../messaging/commercial.js";
import {
  blockedRoute,
  candidate,
  zohoBytes,
  type Pin,
} from "../delivery/portability.js";
import {
  capacity,
  findAttempt,
  dispute,
  encodedBytes,
  estimate,
  bindReceipt,
  reserve,
  resolve,
  review,
  safety,
  safetyTags,
} from "./accounting.js";
import { liveRoute } from "../delivery/directory.js";
import { selectedSender } from "../messages/senders.js";
import { profileLimits } from "../access/domains.js";
import { verifyGate } from "./gate.js";
import { features } from "../delivery/features.js";
import { allowedDelivery } from "../delivery/routing.js";
import { ensureCurrent } from "./catalog.js";
import { canaryContent, pinned, type Binding } from "./library.js";
import { randomInt } from "node:crypto";
import { type App } from "../access/registry.js";
import { bound, binding as identity, specFor } from "../access/binding.js";
import { policy } from "../access/control.js";
import { Vault, opaque } from "../access/vault.js";
import { Problem } from "../messages/model.js";
import { submission } from "../api/openapi.js";
import { binding, legacyBinding, render } from "../messages/render.js";
import { recipients } from "../messages/recipients.js";
import { matchesTemplate } from "../messages/templates.js";
import { settlement, waiting } from "../messages/transitions.js";
import {
  type Tx,
  type Row,
  columns,
  move,
  blocked,
  primaryTime,
} from "./transaction.js";
import type { DispatchResult } from "../../contracts/provider.js";
import { dimension, dimensionsSql, quota } from "../messaging/quota.js";
import { verifiedMail } from "../messaging/submission.js";
export type Position = { priority: number; due: string; id: string };
export type Deferred = {
  id?: string;
  dimension: Record<string, unknown>;
  recipient?: string;
};

type Job = Row &
  Binding & {
    priority: number;
    order_due: string;
    v2:
      | (Parameters<typeof quota>[1] & { capacity: string } & Partial<Pin>)
      | null;
    secondary: boolean;
    safety_tags: string[];
    content_revoked: boolean;
    payload_version: number;
    payload: Buffer | null;
    route: string;
    evidence_route: string | null;
    recipient: string;
  };
export async function claim(
  t: Tx,
  app: App,
  vault: Vault,
  clock: () => number,
  skipped: Deferred[],
  {
    maxBytes = features.maxEncodedBytes,
    target,
    after,
  }: {
    maxBytes?: number | undefined;
    target?: string | undefined;
    after?: Position | undefined;
  } = {},
) {
  const r = await nextJob(t, app, vault, clock, skipped, target, after);
  if (!r) return;
  if (r.v2?.provider) {
    const dimension = await blockedRoute(t, app, r.v2 as Pin);
    if (dimension)
      return {
        position: { priority: r.priority, due: r.order_due, id: r.id },
        deferred: { dimension },
      };
  }
  if (
    r.v2 &&
    ((await blocked(t, r.recipient)) || (await safety(t, r.safety_tags)))
  ) {
    await move(t, r, "suppressed", "policy");
    return { revoked: true };
  }
  if (!r.payload || r.content_revoked) {
    await move(t, r, "failed", "policy");
    return { revoked: true };
  }
  const attempt = opaque("att");
  // Key or integrity failures abort the transaction. Only a deciphered, incompatible
  // submission is a per-record policy rejection and may let the next job proceed.
  if (t.epoch !== undefined) {
    t.now = await primaryTime(t.db, clock);
    if (!(await verifyGate(t, app, t.epoch))) return;
    if (t.now >= r.deadline) {
      await move(t, r, "expired", "expiry");
      return { revoked: true };
    }
  }
  const mail = await prepareMail(t, app, vault, r, r.payload, attempt);
  if (!mail) return { revoked: true };
  if (!r.v2 && (await legacyBlocked(t, app, vault, r, mail))) {
    await move(t, r, "suppressed", "policy");
    return { revoked: true };
  }
  return reserveMail(t, app, r, mail, maxBytes, clock, attempt);
}
// Legacy queued envelopes can contain case-preserving fingerprints. Check
// both generations in one lock order, including just before transport.
export async function legacyBlocked(
  t: Tx,
  app: App,
  vault: Vault,
  r: {
    id: string;
    recipient: string;
    safety_tags: string[];
    payload?: Buffer | null;
    payload_version?: number;
  },
  mail?: { from: { address: string }; to: { address: string } },
) {
  if (!mail) {
    if (!r.payload || r.payload_version === undefined) return true;
    const body = submission(
      vault.open(t.s, r.id, r.payload, r.payload_version),
    );
    const address = selectedSender(app, body);
    const to = recipients(body).find((item) =>
      [item.address, item.address.toLowerCase()].some(
        (a) => vault.recipient(t.s, a) === r.recipient,
      ),
    );
    if (!address || !to) return true;
    mail = { from: { address }, to };
  }
  const canonical = vault.recipient(t.s, mail.to.address.toLowerCase());
  const tags = safetyTags(app, mail.from.address, mail.to.address, vault);
  if (
    canonical === r.recipient &&
    tags.length === r.safety_tags.length &&
    tags.every((tag, i) => r.safety_tags[i] === tag)
  )
    return (await blocked(t, r.recipient)) || safety(t, tags);
  const result = await t.db.query(
    `with ordered as materialized
    (select distinct unnest($1::text[]) tag order by 1)
    select from ordered where public.hm_check(array[tag])
    union all select from hm_suppression where scope=$2 and recipient=any($3::text[])`,
    [[...tags, ...r.safety_tags], t.s, [canonical, r.recipient]],
  );
  return !!result.rowCount;
}
async function nextJob(
  t: Tx,
  app: App,
  vault: Vault,
  clock: () => number,
  skipped: Deferred[],
  target?: string,
  after?: Position,
) {
  if (app.environment === "production" && t.epoch === undefined)
    throw new Problem(503, "unavailable");
  ensureCurrent(t, app);
  if (t.catalog.payload_version !== vault.version)
    throw new Error("Stale worker key");
  await bound(t.db, app, undefined, true);
  if (identity(app)?.policy.mode === "check") return;
  if (
    !app.enabled ||
    (await policy(t.db, t.s)).paused ||
    !(await commercialReady(t, app))
  )
    return;
  // A stale process must not even reject or erase a newer job.
  if (t.epoch !== undefined) if (!(await verifyGate(t, app, t.epoch))) return;
  if (t.epoch === undefined) t.now = new Date(clock());
  const { db, s, now } = t;
  // Until the throttled message settles, no other canary may pass it.
  const retryOnly =
    app.route.type === "ses-canary"
      ? "and (state='retry_wait' or not exists(select 1 from hm_message where scope=$1 and state='retry_wait'))"
      : "";
  const spec = specFor(app);
  const params: unknown[] = [s, waiting, now, JSON.stringify(skipped)];
  let filter = app.messaging ? "" : " and v2 is null";
  if (spec) {
    params.push(spec.grants, spec.copies, spec.keys.includes("messages.write"));
    filter +=
      " and ((v2 is null and grant_ref=any($5::text[])) or v2 is not null) and (not has_copies or $6) and $7 and policy_revision is not null";
  }
  if (target !== undefined) filter += " and id=$" + params.push(target);
  else if (after)
    filter +=
      " and (priority<$" +
      params.push(after.priority) +
      " or (priority,due,id)>($" +
      params.length +
      ",$" +
      params.push(after.due) +
      "::timestamptz,$" +
      params.push(after.id) +
      "))";
  return (
    await db.query<Job>(
      `select ${columns},priority,due::text as order_due,v2,payload_version,payload,route,evidence_route,recipient,template_id,template_version,base_pin,content_pin,content_revoked,safety_tags,secondary from hm_message m where scope=$1 and state=any($2)
   ${retryOnly} and due<=$3 and deadline>$3 and not exists (
      select from jsonb_array_elements($4::jsonb) d
      where ${dimensionsSql} @> (d->'dimension')
      and (not (d ? 'id') or d->>'id'=m.id)
      and (not (d ? 'recipient') or d->>'recipient'=m.recipient)
   ) ${filter} order by priority,due,id limit 1 for update`,
      params,
    )
  ).rows[0];
}
async function prepareMail(
  t: Tx,
  app: App,
  vault: Vault,
  r: Job,
  payload: Buffer,
  attempt: string,
) {
  const { s } = t;
  const input = vault.open(s, r.id, payload, r.payload_version);
  if (r.v2) {
    const mail = await verifiedMail(t, app, vault, r, input, attempt);
    if (!mail) await move(t, r, "failed", "policy");
    return mail;
  }
  let body;
  try {
    body = submission(input);
  } catch (error) {
    if (!(error instanceof Problem) || error.status !== 422) throw error;
    await move(t, r, "failed", "policy");
    return;
  }
  const list = recipients(body);
  const destination = list.find(
    (item) =>
      vault.recipient(s, item.address) === r.recipient ||
      (app.messaging &&
        vault.recipient(s, item.address.toLowerCase()) === r.recipient),
  );
  const expected =
    r.evidence_route === null ? legacyBinding(app) : binding(app, body);
  const content = await pinned(t, app, body, r);
  if (
    !content ||
    (app.route.type === "ses-canary" &&
      (!canaryContent(content.source) ||
        +r.deadline > Date.parse(app.route.closes))) ||
    expected !== r.route ||
    !destination ||
    ((app.route.type === "ses-production" ||
      body.expectedScope !== undefined) &&
      body.expectedScope !== s) ||
    !selectedSender(app, body) ||
    !allowedDelivery(app, body.sender, list) ||
    body.sender !== r.profile ||
    !matchesTemplate(body)
  ) {
    await move(t, r, "failed", "policy");
    return;
  }
  return render(
    app,
    body,
    attempt,
    r.content_pin ?? undefined,
    destination,
    content.source,
  );
}
async function withinSignedLimits(t: Tx, app: App, cost: number) {
  const { db } = t;
  // The shared application pool is locked above. Reuse its historical usage,
  // including opening balances and unsettled attempts from older policies.
  const spec = specFor(app);
  if (spec && spec.apiVersion !== 2) {
    const ok = await db.query(
      `select statement_timestamp() instant from hm_window() where daily<$1
       and opening+(ledger#>>'{held,micros}')::bigint+(ledger#>>'{debit,micros}')::bigint+$2::bigint<=$3
       and not exists(select from hm_ledger where scope=$4 and created>date_trunc('milliseconds',statement_timestamp())-interval '1 second' offset $5 limit 1)`,
      [spec.day, cost, spec.monthlyMicros, t.s, spec.second! - 1],
    );
    if (!ok.rowCount) return false;
    t.now = ok.rows[0].instant;
  }
  return true;
}
type Capacity = NonNullable<ReturnType<typeof capacity>>;
async function lockCapacity(
  t: Tx,
  app: App,
  limits: Capacity,
  clock: () => number,
) {
  const { db } = t;
  // The offline combined harness also supports lazy initialization.
  if (t.epoch === undefined)
    await db.query("select public.hm_publish($1,true)", [profileLimits(app)]);
  await db.query("select public.hm_lock_limits($1)", [limits.limits]);
  // In the running service every replica uses the primary's time for budget
  // windows and the last deadline check. Offline tests inject a virtual clock.
  t.now =
    clock === Date.now || t.epoch !== undefined
      ? (await db.query<{ instant: Date }>("select clock_timestamp() instant"))
          .rows[0]!.instant
      : new Date(clock());
  if (t.epoch !== undefined) {
    if (Math.abs(+t.now - clock()) > 2000) throw new Error("Clock drift");
    if (!(await verifyGate(t, app, t.epoch))) return false;
  }
  return true;
}
async function quotaDelay(
  t: Tx,
  r: Job,
  cost: number,
  limits: Capacity,
  position: Position,
) {
  const meta = r.v2 ?? {
    mode: "legacy",
    senderProfile: r.profile,
    class: {
      accounts: "identity",
      billing: "transactional",
      alerts: "notification",
    }[r.profile],
  };
  const result = await quota(t, meta, [r.recipient], cost);
  if (result !== true)
    return {
      position,
      deferred: {
        dimension: dimension(result.rule),
        ...(result.rule.recipient && { recipient: r.recipient }),
        ...(result.remaining >= estimate(limits.tariff, 1025) && {
          id: r.id,
        }),
      },
    };
}
function capacityDelay(
  app: App,
  r: Job,
  position: Position,
  limits: Capacity,
  cost: number,
) {
  // A tiny message can fit a remaining balance even if this one cannot.
  // Only skip the entire selector if every matching charge is too high.
  return {
    position,
    deferred: {
      ...(app.messaging &&
        cost > estimate(limits.tariff, r.v2 ? 1025 : 8193) && { id: r.id }),
      dimension: r.v2
        ? { capacity: r.v2.capacity }
        : { mode: "legacy", senderProfile: r.profile },
    },
  };
}
function deliveryBytes(
  t: Tx,
  app: App,
  r: Job,
  mail: ReturnType<typeof render>,
) {
  let bytes = encodedBytes(mail);
  if (r.v2?.provider === "zoho") {
    bytes = Math.max(
      bytes,
      zohoBytes(mail, liveRoute(app, r.v2.routeRevision!), +t.now),
    );
  } else if (r.v2?.provider === "zoho-test") {
    const { route } = candidate(app, r.v2.senderProfile!, r.v2.routeRevision!);
    bytes = Math.max(bytes, zohoBytes(mail, route, +t.now));
  }
  return bytes;
}
async function checkAfterQuota(t: Tx, app: App, r: Job, clock: () => number) {
  t.now =
    t.epoch !== undefined || clock === Date.now
      ? await primaryTime(t.db, clock)
      : new Date(clock());
  if (t.commercialUntil !== undefined && +t.now >= t.commercialUntil) return;
  if (t.now >= r.deadline) {
    await move(t, r, "expired", "expiry");
    return { revoked: true };
  }
  if (
    t.now < r.due ||
    (t.epoch !== undefined && !(await verifyGate(t, app, t.epoch)))
  )
    return;
  return true;
}
// Only a positive quota decision can proceed to reserve. A missing result
// after waiting means the gate or deadline must be checked on a later poll.
async function quotaDecision(
  t: Tx,
  app: App,
  r: Job,
  cost: number,
  limits: Capacity,
  position: Position,
  clock: () => number,
) {
  if (!app.messaging) return true;
  const wait = await quotaDelay(t, r, cost, limits, position);
  if (wait) return wait;
  if (t.epoch !== undefined || t.commercialUntil !== undefined)
    return checkAfterQuota(t, app, r, clock);
  return true;
}
async function reserveMail(
  t: Tx,
  app: App,
  r: Job,
  mail: ReturnType<typeof render>,
  maxBytes: number,
  clock: () => number,
  attempt: string,
) {
  const bytes = deliveryBytes(t, app, r, mail);
  if (bytes > Math.min(maxBytes, features.maxEncodedBytes)) {
    await move(t, r, "failed", "policy");
    return { revoked: true };
  }
  // All addresses in this profile share its registered sender budget.
  const limits = capacity(
    app,
    r.v2 ? mail.from.address : app.from[r.profile]!,
    r.v2?.provider,
  );
  if (!limits) return;
  const cost = estimate(limits.tariff, bytes);
  if (
    cost > (specFor(app)?.monthlyMicros ?? Infinity) ||
    Object.values(limits.limits).some((c) => cost > c.monthlyMicros)
  ) {
    await move(t, r, "failed", "policy");
    return { revoked: true };
  }
  if (!(await lockCapacity(t, app, limits, clock))) return;
  if (t.commercialUntil !== undefined && +t.now >= t.commercialUntil) return;
  const position: Position = {
    priority: r.priority,
    due: r.order_due,
    id: r.id,
  };
  const capacityWait = capacityDelay(app, r, position, limits, cost);
  if (t.now < r.deadline && !(await withinSignedLimits(t, app, cost)))
    return capacityWait;
  if (t.now >= r.deadline) {
    await move(t, r, "expired", "expiry");
    return { revoked: true };
  }
  if (t.now < r.due) return capacityWait;
  const decision = await quotaDecision(
    t,
    app,
    r,
    cost,
    limits,
    position,
    clock,
  );
  if (decision !== true) return decision;
  if (
    !(await reserve(t, limits, r.id, r.v2?.capacity ?? r.profile, mail, bytes))
  )
    return capacityWait;
  await move(t, r, "dispatching", "dispatch", { attempt });
  return dispatchJob(r, mail);
}
function dispatchJob(r: Job, mail: ReturnType<typeof render>) {
  const pin = r.v2?.provider
    ? {
        provider: r.v2.provider,
        ...(r.v2.slot && { slot: r.v2.slot }),
        routeRevision: r.v2.routeRevision!,
        senderProfile: r.v2.senderProfile!,
      }
    : undefined;
  return {
    ...mail,
    ...(pin && { pin }),
    secondary: r.secondary,
    traceParent: r.trace_parent,
  };
}
async function retry(t: Tx, r: Row, due: Date) {
  const dispute = await t.db.query(
    `select 1 from hm_ledger l join hm_review v using(scope,attempt)
      where l.scope=$1 and l.message_id=$2 and v.reason='settlement' limit 1`,
    [t.s, r.id],
  );
  if (dispute.rowCount) return move(t, r, "unknown", "reconciliation");
  if (
    (
      await t.db.query(
        "select from hm_message where scope=$1 and id=$2 and cancel_requested",
        [t.s, r.id],
      )
    ).rowCount
  )
    return move(t, r, "cancelled", "cancellation");
  // A trial has one approved handoff. A failed final check or a throttle
  // must not retain its payload and make another reservation on the next tick.
  if (t.singleUse) return move(t, r, "failed", "dispatch");
  return move(t, r, "retry_wait", "dispatch", { due });
}

// Keep the committed attempt in history even though transport never started.
export async function releaseUnsent(t: Tx, attempt: string) {
  const r = await findAttempt(t, attempt);
  if (r?.attempt !== attempt || r.released) return;
  // A concurrent sweep already erased the payload. Close as a late refusal.
  if (r.state === "unknown")
    return settle(t, attempt, { outcome: "not_accepted", reason: "policy" });
  if (r.state !== "dispatching") return;
  if ((await resolve(t, attempt, "release")) !== "release") return;
  // Only provider calls consume the retry budget. The ledger entry remains.
  await t.db.query(
    "update hm_message set tries=tries-1 where scope=$1 and id=$2 and attempt=$3",
    [t.s, r.id, attempt],
  );
  if (t.now >= r.deadline) return move(t, r, "expired", "expiry");
  return retry(t, r, t.now);
}

async function settledAttempt(t: Tx, attempt: string, result: DispatchResult) {
  const r = await findAttempt(t, attempt);
  if (!r) return;
  if (
    result.outcome === "accepted" &&
    !(await bindReceipt(t, attempt, r, result.receiptId))
  ) {
    if (r.released) await dispute(t, r, attempt);
    return;
  }
  if (r.released) {
    if (result.outcome === "accepted") await dispute(t, r, attempt);
    return;
  }
  if (r.attempt !== attempt) return;
  if (result.outcome === "unknown") return r;
  const decision = result.outcome === "accepted" ? "debit" : "release";
  const prior = await resolve(t, attempt, decision);
  if (prior !== decision) return;
  if (
    result.outcome === "accepted" &&
    r.receipt &&
    result.receiptId !== r.receipt
  ) {
    await review(t, attempt, "receipt");
    return;
  }
  return r;
}
export async function settle(t: Tx, attempt: string, result: DispatchResult) {
  const { now } = t;
  const r = await settledAttempt(t, attempt, result);
  if (!r) return;
  // A correlated direct response may arrive after feedback or the unknown sweep.
  if (result.outcome === "accepted" && r.state !== "dispatching") {
    await t.db.query(
      "update hm_message set acknowledged_at=$3 where scope=$1 and attempt=$2 and acknowledged_at is null",
      [t.s, attempt, now],
    );
  }
  const decision = settlement(
    r.state,
    result,
    now,
    r.deadline,
    r.tries,
    r.profile === "accounts" ? 2 : 3,
    randomInt(500),
  );
  if (!decision) return;
  if (decision.state === "retry_wait") return retry(t, r, decision.due);
  return move(
    t,
    r,
    decision.state,
    r.state === "unknown" ? "reconciliation" : "dispatch",
    decision,
  );
}
