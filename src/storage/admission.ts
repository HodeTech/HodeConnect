import { selectedSender } from "../messages/senders.js";
import { inWindow } from "../delivery/canary.js";
import { type Caller } from "../access/registry.js";
import { Vault, opaque } from "../access/vault.js";
import { recipients, deliveryBody } from "../messages/recipients.js";
import {
  Problem,
  timing,
  invalid,
  type Message,
  type Admission,
  type Submission,
} from "../messages/model.js";
import { ensureCurrent } from "./catalog.js";
import { canaryContent, selectContent } from "./library.js";
import { matchesTemplate } from "../messages/templates.js";
import { evidenceRoute, binding } from "../messages/render.js";
import { allowedDelivery } from "../delivery/routing.js";
import { safety, safetyTags } from "./accounting.js";
import { checkLimits } from "./limits.js";
import { quota } from "../messaging/quota.js";
import { maxCopiesPerList } from "../api/openapi.js";
import {
  type Row,
  type Tx,
  columns,
  view,
  emit,
  primaryTime,
  blocked,
} from "./transaction.js";
function receipt(messages: Message[], cc: number): Admission {
  const primary = messages[0]!;
  return messages.length === 1
    ? primary
    : {
        ...primary,
        copies: { cc: messages.slice(1, 1 + cc), bcc: messages.slice(1 + cc) },
      };
}

async function prepareJobs(
  t: Tx,
  app: Caller["app"],
  b: Submission,
  list: ReturnType<typeof recipients>,
  vault: Vault,
) {
  const { db, s } = t;
  if (list.length > app.limitPerMinute!) invalid("to");
  const from = selectedSender(app, b)!;
  const jobs = list.map((destination) => ({
    destination,
    recipient: vault.recipient(
      s,
      app.messaging ? destination.address.toLowerCase() : destination.address,
    ),
    previous: vault.recipient(s, destination.address),
    previousTags: safetyTags(app, from, destination.address, vault, true),
    tags: safetyTags(app, from, destination.address, vault),
    suppressed: false,
  }));
  if (
    jobs.length === 1 &&
    jobs[0]!.destination.address === jobs[0]!.destination.address.toLowerCase()
  ) {
    const job = jobs[0]!;
    job.suppressed =
      (await blocked(t, job.recipient)) || (await safety(t, job.tags));
  } else {
    // Scope locks order local changes. Acquire the shared tag locks in the
    // same global order as hm_safety, independent of the caller's list order.
    const { rows } = await db.query<{ tag: string; held: boolean }>(
      `with ordered as materialized
      (select distinct unnest($1::text[]) tag order by 1)
      select tag,public.hm_check(array[tag]) held from ordered
      union all select recipient,true from hm_suppression where scope=$2 and recipient=any($3::text[])`,
      [
        jobs.flatMap((job) => [...job.tags, ...job.previousTags]),
        s,
        jobs.flatMap((job) => [job.recipient, job.previous]),
      ],
    );
    const denied = new Set(
      rows.filter((row) => row.held).map((row) => row.tag),
    );
    for (const job of jobs)
      job.suppressed =
        denied.has(job.recipient) ||
        denied.has(job.previous) ||
        [...job.tags, ...job.previousTags].some((tag) => denied.has(tag));
  }
  return jobs;
}
async function checkCanary(
  t: Tx,
  app: Caller["app"],
  b: Submission,
  content: Awaited<ReturnType<typeof selectContent>>,
  end: number,
  recipient: string,
) {
  const { db, s, now } = t;
  const r = app.route;
  if (r.type === "ses-canary") {
    if (
      !t.epoch ||
      !inWindow(r, +now) ||
      b.expectedScope !== s ||
      !canaryContent(content) ||
      end > Date.parse(r.closes)
    )
      throw new Problem(403, "forbidden");
    // Stream lock serializes admissions and the same intent returned above.
    const seen = await db.query(
      "select recipient from hm_message where scope=$1 and admitted>=$2 limit $3",
      [s, r.opens, r.maxAttempts],
    );
    if (
      seen.rows.length >= r.maxAttempts ||
      seen.rows.some((x) => x.recipient === recipient)
    )
      throw new Problem(403, "forbidden");
  }
}

// v1 predates grouped receipts. Its primary can age out while a secondary
// remains unresolved. Never treat that outstanding copy as a new intent.
export function legacyIntents(vault: Vault, s: string, key: string) {
  return [
    vault.tag(s, "intent", key),
    ...Array.from({ length: maxCopiesPerList * 2 }, (_, i) =>
      vault.tag(s, "copy-intent", [key, i + 1]),
    ),
  ];
}
async function originalReceipt(
  t: Tx,
  intents: string[],
  count: number,
  fingerprint: string,
  cc: number,
) {
  const { db, s } = t;
  const { rows: originals } = await db.query<
    Row & { intent: string; fingerprint: string }
  >(
    `select ${columns},intent,fingerprint from hm_message where scope=$1 and intent=any($2::text[])`,
    [s, intents],
  );
  if (originals.length) {
    const expected = intents.slice(0, count);
    if (
      originals.length !== count ||
      originals.some(
        (row) =>
          row.fingerprint !== fingerprint || !expected.includes(row.intent),
      )
    )
      throw new Problem(409, "conflict");
    t.replay = true;
    return receipt(
      expected.map((intent) =>
        view(originals.find((row) => row.intent === intent)!),
      ),
      cc,
    );
  }
}
import {
  specFor,
  matchPeer,
  binding as accessBinding,
} from "../access/binding.js";
import { grantId } from "../access/proposal.js";
async function approvedContent(
  t: Tx,
  app: Caller["app"],
  b: Submission,
  count: number,
) {
  const { db } = t;
  const content = await selectContent(t, app, b);
  const spec = specFor(app);
  const grant =
    content &&
    grantId(app, content.base, b.template.locale, content.id, content.version);
  if (
    spec &&
    (!spec.keys.includes("messages.write") ||
      !grant ||
      !spec.grants.includes(grant) ||
      (count > 1 && !spec.copies))
  )
    throw new Problem(403, "forbidden");
  if (
    spec &&
    !(await db.query("select from public.hm_budget() allowed where allowed"))
      .rowCount
  )
    throw new Problem(503, "unavailable", undefined, 30, "budget");
  return { content, spec, grant };
}
export function verifyAccess(caller: Caller, now: Date) {
  const app = caller.app;
  if (
    accessBinding(app) &&
    (!caller.peer || !matchPeer(caller, caller.peer, +now))
  )
    throw new Problem(403, "forbidden");
  if (Date.parse(caller.key.expiresAt) <= +now)
    throw new Problem(401, "unauthenticated");
}
function checkLegacyScope(t: Tx, caller: Caller, b: Submission) {
  const { app } = caller;
  if (caller.key.apiVersion) throw new Problem(403, "forbidden");
  const { s } = t;
  if (
    (app.route.type === "ses-production" &&
      (!t.epoch || b.expectedScope !== s)) ||
    (b.expectedScope !== undefined && b.expectedScope !== s)
  )
    throw new Problem(403, "forbidden");
}
async function legacyQuota(t: Tx, b: Submission, recipientTags: string[]) {
  try {
    await quota(
      t,
      {
        mode: "legacy",
        senderProfile: b.sender,
        class: {
          accounts: "identity",
          billing: "transactional",
          alerts: "notification",
        }[b.sender],
      },
      recipientTags,
    );
  } catch (error) {
    // The v1 wire contract has a closed set of codes and field names.
    if (error instanceof Problem && error.status === 429)
      throw new Problem(429, "throttled", undefined, error.retryAfter);
    if (error instanceof Problem && error.code === "quota_request_too_large")
      invalid("to");
    throw error;
  }
}
export async function admit(
  t: Tx,
  paused: boolean,
  caller: Caller,
  clock: () => number,
  vault: Vault,
  b: Submission,
  { key, parent }: { key: string; parent: string | undefined },
) {
  const { app } = caller;
  const { db, s } = t;
  checkLegacyScope(t, caller, b);
  const list = recipients(b);
  const cc = b.to.cc?.length ?? 0;
  const intents = legacyIntents(vault, s, key);
  if (
    (
      await db.query("select from hm_submission where scope=$1 and intent=$2", [
        s,
        intents[0],
      ])
    ).rowCount
  )
    throw new Problem(409, "conflict");
  const fingerprint = vault.tag(s, "request", b);
  const replay = await originalReceipt(
    t,
    intents,
    list.length,
    fingerprint,
    cc,
  );
  if (replay) return replay;
  ensureCurrent(t, app);
  if (t.catalog.payload_version !== vault.version)
    throw new Problem(503, "unavailable");
  if (paused) throw new Problem(503, "unavailable", undefined, 30, "paused");
  if (
    !matchesTemplate(b) ||
    !selectedSender(app, b) ||
    (b.replyTo && !app.support) ||
    !allowedDelivery(app, b.sender, list)
  )
    throw new Problem(403, "forbidden");
  const { content, spec, grant } = await approvedContent(
    t,
    app,
    b,
    list.length,
  );
  const jobs = await prepareJobs(t, app, b, list, vault);
  const now = (t.now =
    t.epoch !== undefined ? await primaryTime(db, clock) : new Date(clock()));
  verifyAccess(caller, now);
  const { due, end } = timing(b, +now);
  await checkCanary(t, app, b, content, end, jobs[0]!.recipient);
  const recipientTags = jobs.map((job) => job.recipient);
  await checkLimits(
    db,
    s,
    now,
    recipientTags,
    app.limitPerMinute!,
    app.recipientLimitPerHour!,
  );
  if (app.messaging) await legacyQuota(t, b, recipientTags);
  const route = binding(app, b),
    evidence = evidenceRoute(app);
  const messages: Message[] = [];
  const initialState = due > +now ? "scheduled" : "queued";
  for (const [
    index,
    { destination, recipient, tags, suppressed },
  ] of jobs.entries()) {
    const id = opaque("msg");
    const payload = suppressed
      ? null
      : vault.seal(s, id, deliveryBody(b, destination));
    const state = suppressed ? "suppressed" : initialState;
    const result = await db.query<Row>(
      `insert into hm_message
   (scope,id,intent,fingerprint,recipient,route,profile,priority,payload,reference,state,revision,admitted,changed,due,deadline,trace_parent,evidence_route,content_pin,safety_tags,payload_version,template_id,template_version,base_pin,initial_due,secondary,policy_revision,grant_ref,has_copies)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$13,$23,$24,$25,$26) returning ${columns}`,
      [
        s,
        id,
        intents[index],
        fingerprint,
        recipient,
        route,
        b.sender,
        { accounts: 1, alerts: 2, billing: 3 }[b.sender],
        payload,
        b.reference,
        state,
        now,
        new Date(due),
        new Date(end),
        parent,
        evidence,
        content?.pin ?? null,
        tags,
        vault.version,
        content?.id ?? null,
        content?.version ?? null,
        content?.basePin ?? null,
        spec?.route === "sink-secondary",
        accessBinding(app)?.policy.revision ?? null,
        grant ?? null,
        list.length > 1,
      ],
    );
    messages.push(await emit(t, result.rows[0]!, "admission"));
  }
  return receipt(messages, cc);
}
