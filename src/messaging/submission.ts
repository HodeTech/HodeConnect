import { commercial } from "../access/commercial.js";
import { commercialReady } from "./commercial.js";
import { isDeepStrictEqual } from "node:util";
import { directory, senderSlot, probeBody } from "../delivery/directory.js";
import { selectRoute } from "../delivery/portability.js";
import { oneClick, permitsUnsubscribe } from "../delivery/unsubscribe.js";
import { z } from "zod";
import { domainToASCII } from "node:url";
import { isEmailValid } from "@hapi/address";
import type { Mailbox, RenderedMail } from "../../contracts/provider.js";
import { scope, type App, type Caller } from "../access/registry.js";
import { binding, specFor } from "../access/binding.js";
import { opaque, type Vault } from "../access/vault.js";
import { ItemForbidden, Problem, iso } from "../messages/model.js";
import { evidenceRoute, leaseRoute } from "../messages/render.js";
import { waiting } from "../messages/transitions.js";
import { allowedRecipient } from "../delivery/routing.js";
import { features } from "../delivery/features.js";
import { estimate, safetyTags, encodedBytes } from "../storage/accounting.js";
import { legacyIntents, verifyAccess } from "../storage/admission.js";
import { checkLimits } from "../storage/limits.js";
import {
  type Tx,
  type Row,
  columns,
  emit,
  move,
  primaryTime,
  view,
} from "../storage/transaction.js";
import { direct, ref, parse, bodyParts } from "./content.js";
import {
  classification,
  header,
  slug,
  horizonSeconds,
  envelopeLimit,
  batchBytes,
} from "./settings.js";
import { access, choose, copies } from "./policy.js";
import { attachments, files, published } from "./library.js";
import { quota } from "./quota.js";
import { capacity, capacityKey } from "../access/domains.js";
// Only the domain can use international labels. Restrict it to DNS input
// before URL conversion so a URL delimiter cannot silently change a mailbox.
const localPart =
  /^(?=.{1,64}@)[\w!#$%&'*+/=?^`{|}~-]+(?:\.[\w!#$%&'*+/=?^`{|}~-]+)*@/u;
// Runs of hyphens are valid only between non-hyphen characters in a label.
const dnsLabel = /[\p{L}\p{M}\p{N}]+(?:-+[\p{L}\p{M}\p{N}]+)*/u;
export const destination = z
  .string()
  .regex(
    new RegExp(
      localPart.source +
        "(?:" +
        dnsLabel.source +
        String.raw`\.)+(?!\d)` +
        dnsLabel.source +
        "$",
      "u",
    ),
  )
  .describe(
    "ASCII local part and an ASCII or international domain. At most 254 bytes after IDNA conversion.",
  )
  .transform((value) => {
    const split = value.indexOf("@") + 1;
    return value.slice(0, split) + domainToASCII(value.slice(split));
  })
  .refine((x) => x.length <= 254 && isEmailValid(x, { allowUnicode: false }));
const mailbox = z.strictObject({
  address: destination,
  name: header.optional(),
});
const list = z.array(mailbox).nonempty().max(envelopeLimit);
const stamp = z.iso.datetime({ precision: 0 });
export const request = z
  .strictObject({
    channel: z.literal("email").optional(),
    sender: z
      .strictObject({ profile: slug.optional(), address: z.email().optional() })
      .optional(),
    to: list,
    cc: list.optional(),
    bcc: list.optional(),
    visibility: z.enum(["individual", "shared"]).optional(),
    replyTo: slug.optional(),
    sendAt: stamp.optional(),
    expiresAt: stamp.optional(),
    reference: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,96}$/)
      .optional(),
    labels: z
      .record(slug, z.string().regex(/^[a-zA-Z0-9_.-]{1,96}$/))
      .optional(),
    classification: classification.optional(),
    unsubscribe: oneClick.optional(),
    content: direct.optional(),
    template: ref.optional(),
    attachments: attachments.optional(),
  })
  .refine((x) => !!x.content !== !!x.template);
type Request = z.output<typeof request>;
const box = (r: z.output<typeof mailbox>): Mailbox => ({
  address: r.address,
  ...(r.name && { displayName: r.name }),
});
function timing(t: Tx, c: Caller, q: Request) {
  const v = access(c);
  const due = q.sendAt ? new Date(q.sendAt) : t.now;
  const latest = +t.now + horizonSeconds * 1000;
  if (q.sendAt && (!v.schedule || due < t.now || +due >= latest))
    throw new Problem(422, "invalid_message", "/sendAt");
  let end: Date;
  if (q.expiresAt) end = new Date(q.expiresAt);
  else {
    if (v.validitySeconds === undefined)
      throw new Problem(422, "invalid_message", "/expiresAt");
    end = new Date((Math.floor(+due / 1000) + v.validitySeconds) * 1000);
  }
  if (
    !Number.isFinite(+end) ||
    +end <= +due ||
    +end > latest ||
    end.getUTCFullYear() > 9999
  )
    throw new Problem(422, "invalid_message", "/expiresAt");
  return { due, end };
}
function destinations(app: App, q: Request) {
  const shared = q.visibility === "shared";
  if (!shared && (q.cc || q.bcc))
    throw new Problem(422, "invalid_message", "/visibility");
  const all = (["to", "cc", "bcc"] as const).flatMap((role) =>
    (q[role] ?? []).map((r, index) => ({ role, index, to: box(r) })),
  );
  if (all.length > envelopeLimit)
    throw new Problem(422, "invalid_message", "/to");
  if (all.length > 1 && !copies(app)) throw new ItemForbidden();
  const set = new Set<string>();
  for (const { to, role, index } of all) {
    const key = to.address.toLowerCase();
    if (
      set.has(key) ||
      (app.route.type !== "sink" && !allowedRecipient(app.route, to.address))
    )
      throw new Problem(422, "invalid_message", `/${role}/${index}/address`);
    set.add(key);
  }
  return all;
}
export function routePin(app: App, vault: Vault) {
  return vault.tag(scope(app), "v2-route", [leaseRoute(app), app.messaging]);
}
// hm_message.profile is the bounded delivery lane used by retry, feedback,
// queue and operator reports. Only a profile-bound sender digest is used for exact searches.
const deliveryClass = {
  marketing: { lane: "billing", priority: 3, purpose: "marketing" },
  identity: { lane: "accounts", priority: 1, purpose: "authentication" },
  transactional: { lane: "billing", priority: 3, purpose: "transactional" },
  notification: { lane: "alerts", priority: 2, purpose: "alert" },
} as const;
function measureBatch(
  base: Omit<RenderedMail, "to" | "attemptId">,
  all: ReturnType<typeof destinations>,
  q: Request,
) {
  const shared = q.visibility === "shared";
  const sample = { ...base, attemptId: opaque("att") };
  let bytes = 0;
  for (const x of shared ? all.slice(0, 1) : all) {
    bytes = Math.max(bytes, encodedBytes({ ...sample, to: x.to }));
    if (bytes > features.maxEncodedBytes) throw new Problem(413, "oversized");
  }
  // Limit total sealed writes, including duplicated headers, files and labels.
  const fixed =
    Buffer.byteLength(JSON.stringify({ ...base, labels: q.labels })) + 64;
  if (
    all.reduce(
      (n, x) => n + fixed + Buffer.byteLength(JSON.stringify(x.to)),
      0,
    ) > batchBytes
  )
    throw new Problem(413, "oversized", "/to");
  return bytes;
}
function validateOptions(c: Caller, q: Request, count: number) {
  const v = access(c);
  if (
    q.classification &&
    (!q.content ||
      !v.classifications?.some(
        (x) =>
          x.key === q.classification?.key &&
          x.version === q.classification.version,
      ))
  )
    throw new Problem(422, "invalid_message", "/classification");
  if (
    q.unsubscribe &&
    (count !== 1 ||
      q.visibility === "shared" ||
      !permitsUnsubscribe(c.app.route, q.unsubscribe.url))
  )
    throw new Problem(422, "invalid_message", "/unsubscribe");
}
async function checkProbe(
  t: Tx,
  c: Caller,
  q: Request,
  sender: ReturnType<typeof choose>,
) {
  if (c.key.sha256 !== c.app.deliveryTest?.credential) return false;
  if (!q.expiresAt || Date.parse(q.expiresAt) > +t.now + 600000)
    throw new Problem(403, "forbidden");
  const revision = (await directory(t.db, t.s))?.revision ?? 0;
  const expected = request.safeParse(
    probeBody(
      c.app,
      sender,
      revision,
      q.expiresAt,
      q.reference?.endsWith("_alternate"),
    ),
  );
  if (!expected.success || !isDeepStrictEqual(q, expected.data))
    throw new Problem(403, "forbidden");
  return true;
}
function resolveReply(
  sender: ReturnType<typeof choose>,
  key: Request["replyTo"],
) {
  if (!key) return;
  if (!sender.reply || !Object.hasOwn(sender.reply, key) || !sender.reply[key])
    throw new Problem(422, "invalid_message", "/replyTo");
  return sender.reply[key];
}
async function requireCommercial(
  t: Tx,
  c: Caller,
  q: Request,
  sender: ReturnType<typeof choose>,
) {
  if (sender.class === "marketing") {
    if (!commercial(c.app.route) || !c.key.profiles?.includes(sender.profile))
      throw new ItemForbidden();
    if (!q.unsubscribe)
      throw new Problem(422, "invalid_message", "/unsubscribe");
    if (!(await commercialReady(t, c.app)))
      throw new Problem(503, "unavailable", undefined, 30, "commercial");
  }
}

export async function prepare(t: Tx, c: Caller, vault: Vault, q: Request) {
  const v = access(c),
    sender = choose(c.app, q.sender);
  if (!v.senders.includes(sender))
    throw new Problem(422, "sender_unavailable", "/sender");
  await requireCommercial(t, c, q, sender);
  const probe = await checkProbe(t, c, q, sender);
  const all = destinations(c.app, q);
  validateOptions(c, q, all.length);
  const { due, end } = timing(t, c, q);
  const reply = resolveReply(sender, q.replyTo);
  const { body, selection } = q.template
    ? await published(t, c, q.template, sender)
    : {
        body: q.content!,
        selection: {
          mode: "direct",
          ...(q.content?.locale && { resolvedLocale: q.content.locale }),
        },
      };
  const attached = q.attachments
    ? await files(t, c, vault, q.attachments, end)
    : [];
  const shared = q.visibility === "shared";
  const base: Omit<RenderedMail, "to" | "attemptId"> = {
    from: box(sender),
    ...(reply && { replyTo: { address: reply } }),
    ...(shared && {
      visible: { to: box(q.to[0]!), cc: (q.cc ?? []).map(box) },
    }),
    purpose: deliveryClass[sender.class].purpose,
    tracking: "disabled",
    expiresAt: iso(+end),
    subject: body.subject,
    html: body.html ?? "",
    text: body.text ?? "",
    version2: {
      ...(q.unsubscribe && { unsubscribe: q.unsubscribe.url }),
      files: attached,
      transport: sender.transport,
      parts: bodyParts(body),
      extraTo: shared ? q.to.slice(1).map(box) : [],
    },
  };
  const mimeBytes = measureBatch(base, all, q);

  const alternate = probe && q.reference?.endsWith("_alternate") === true;
  const choice = await selectRoute(
    t,
    c.app,
    sender.profile,
    base,
    all,
    alternate,
  );
  const bytes = Math.max(mimeBytes, choice?.wireBytes ?? 0);
  if (probe && !choice) throw new Problem(403, "forbidden");
  const plan = capacity(c.app, sender.address, choice?.pin.provider);
  return {
    choice,
    probe,
    maxCost: plan ? estimate(plan.tariff, bytes) : 0,
    due,
    end,
    base,
    sender,
    all,
    selection: {
      ...selection,
      senderProfile: sender.profile,
      policyRevision: v.revision,
    },
  };
}
async function existing(t: Tx, intent: string, vault: Vault, key: string) {
  const row = (
    await t.db.query(
      "select fingerprint,receipt from hm_submission where scope=$1 and intent=$2",
      [t.s, intent],
    )
  ).rows[0];
  if (
    !row &&
    (
      await t.db.query(
        "select from hm_message where scope=$1 and intent=any($2::text[]) limit 1",
        [t.s, legacyIntents(vault, t.s, key)],
      )
    ).rowCount
  )
    throw new Problem(409, "conflict");
  return row;
}
function writer(t: Tx, c: Caller) {
  access(c);
  const app = c.app,
    spec = specFor(app);
  if (
    (app.environment === "production" && (!t.epoch || !spec)) ||
    (spec && !spec.keys.includes("messages.write"))
  )
    throw new Problem(403, "forbidden");
  return { app, spec };
}
async function replay(
  t: Tx,
  vault: Vault,
  intent: string,
  key: string,
  fingerprint: string,
) {
  const saved = await existing(t, intent, vault, key);
  if (saved) {
    if (saved.fingerprint !== fingerprint)
      throw new Problem(409, saved.receipt ? "conflict" : "cancelled");
    t.replay = true;
  }
  return saved;
}
async function recheck(
  t: Tx,
  c: Caller,
  vault: Vault,
  clock: () => number,
  q: Request,
  preparedEnd: Date,
  recipientTags: string[],
) {
  const app = c.app;
  // A shared restriction can hold the transaction past a credential or
  // envelope deadline. Charge this admission to the period after that wait.
  t.now =
    t.epoch !== undefined || clock === Date.now
      ? await primaryTime(t.db, clock)
      : new Date(clock());
  verifyAccess(c, t.now);
  if (t.commercialUntil !== undefined && +t.now >= t.commercialUntil)
    throw new Problem(503, "unavailable", undefined, 30, "commercial");
  const { due, end } = timing(t, c, q);
  if (+end !== +preparedEnd) {
    if (q.attachments) await files(t, c, vault, q.attachments, end);
  }
  if (app.credentials.some((k) => !k.apiVersion)) {
    if (recipientTags.length > app.limitPerMinute!)
      throw new Problem(422, "quota_request_too_large", "/to");
    await checkLimits(
      t.db,
      t.s,
      t.now,
      recipientTags,
      app.limitPerMinute!,
      app.recipientLimitPerHour!,
    );
  }
  return { due, end };
}
async function heldTags(
  t: Tx,
  jobs: { tags: string[]; previousTags: string[]; previous: string }[],
  recipientTags: string[],
) {
  const holds = await t.db.query<{ tag: string; held: boolean }>(
    `with ordered as materialized (select distinct unnest($1::text[]) tag order by 1)
    select tag,public.hm_check(array[tag]) held from ordered
    union all select recipient,true from hm_suppression where scope=$2 and recipient=any($3::text[])`,
    [
      jobs.flatMap((j) => [...j.tags, ...j.previousTags]),
      t.s,
      [...recipientTags, ...jobs.map((j) => j.previous)],
    ],
  );
  return new Set(holds.rows.filter((x) => x.held).map((x) => x.tag));
}
async function priorReceipt(
  t: Tx,
  c: Caller,
  vault: Vault,
  key: string | undefined,
  raw: unknown,
) {
  const intent = vault.tag(t.s, "intent", key ?? "");
  const fingerprint = vault.tag(t.s, "v2-request", raw);
  const saved = key && (await replay(t, vault, intent, key, fingerprint));
  if (saved) {
    if (
      c.key.profiles &&
      !c.key.profiles.includes(saved.receipt.selection.senderProfile)
    )
      throw new ItemForbidden();
    return { intent, fingerprint, saved: saved.receipt };
  }
  return { intent, fingerprint, saved: undefined };
}
function submissionMetadata(
  app: App,
  q: Request,
  id: string,
  {
    base,
    selection,
    sender,
    choice,
    probe,
  }: Awaited<ReturnType<typeof prepare>>,
) {
  return {
    ...selection,
    ...(!choice?.pin.slot && { originSlot: senderSlot(sender) }),
    ...choice?.pin,
    ...(probe && { probe: true }),
    ...(q.classification && { classification: q.classification }),
    delivery: app.route.type === "sink" ? "synthetic" : "provider",
    submission: id,
    assets: base.version2!.files.map((f) => f.id),
    class: sender.class,
    capacity: capacityKey(sender, choice?.pin.provider),
  };
}
async function verifyAdmissionTime(
  t: Tx,
  c: Caller,
  clock: () => number,
  end: Date,
) {
  // Quota reads can outlive a grant, credential or message in any scope.
  const now =
    t.epoch !== undefined || clock === Date.now
      ? await primaryTime(t.db, clock)
      : new Date(clock());
  if (t.commercialUntil !== undefined && +now >= t.commercialUntil)
    throw new Problem(503, "unavailable", undefined, 30, "commercial");
  t.now = now;
  verifyAccess(c, now);
  if (now >= end) throw new Problem(422, "invalid_message", "/expiresAt");
}

export async function submitV2(
  t: Tx,
  c: Caller,
  vault: Vault,
  clock: () => number,
  paused: boolean,
  raw: unknown,
  { key, parent }: { key: string | undefined; parent: string | undefined },
) {
  const { app, spec } = writer(t, c);
  const { intent, fingerprint, saved } = await priorReceipt(
    t,
    c,
    vault,
    key,
    raw,
  );
  if (saved) return saved;
  const q = parse(request, raw);
  if (t.catalog.payload_version !== vault.version)
    throw new Problem(503, "unavailable");
  if (paused) throw new Problem(503, "unavailable", undefined, 30, "paused");
  const prepared = await prepare(t, c, vault, q);
  const {
    base,
    end: preparedEnd,
    sender,
    all,
    selection,
    maxCost,
    choice,
  } = prepared;
  if (!key) return { valid: true, selection, recipientCount: all.length };
  const id = opaque("sub"),
    route = routePin(app, vault);
  const meta = submissionMetadata(app, q, id, prepared);
  const jobs = all.map((x) => ({
    ...x,
    recipient: vault.recipient(t.s, x.to.address.toLowerCase()),
    previous: vault.recipient(t.s, x.to.address),
    previousTags: safetyTags(app, sender.address, x.to.address, vault, true),
    tags: safetyTags(app, sender.address, x.to.address, vault),
  }));
  const recipientTags = jobs.map((j) => j.recipient);
  const denied = await heldTags(t, jobs, recipientTags);
  const { due, end } = await recheck(
    t,
    c,
    vault,
    clock,
    q,
    preparedEnd,
    recipientTags,
  );
  await quota(t, meta, recipientTags, undefined, { maxCost, end });
  await verifyAdmissionTime(t, c, clock, end);
  const recipients = [];
  const readyState = due > t.now ? "scheduled" : "queued";
  for (const [i, j] of jobs.entries()) {
    const messageId = opaque("msg");
    const suppressed = [
      j.recipient,
      j.previous,
      ...j.tags,
      ...j.previousTags,
    ].some((tag) => denied.has(tag));
    const payload = suppressed
      ? null
      : vault.seal(t.s, messageId, {
          ...base,
          expiresAt: iso(+end),
          to: j.to,
          ...(q.labels && { labels: q.labels }),
        });
    const state = suppressed ? "suppressed" : readyState;
    const data = await t.db.query<Row>(
      `insert into hm_message
 (scope,id,intent,fingerprint,recipient,route,profile,priority,payload,reference,state,revision,admitted,changed,due,deadline,trace_parent,evidence_route,safety_tags,payload_version,initial_due,secondary,policy_revision,has_copies,v2)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,$12,$13,$14,$15,$16,$17,$18,$13,$19,$20,$21,$22) returning ${columns}`,
      [
        t.s,
        messageId,
        i ? vault.tag(t.s, "copy-intent", [key, i]) : intent,
        fingerprint,
        j.recipient,
        route,
        deliveryClass[sender.class].lane,
        deliveryClass[sender.class].priority,
        payload,
        q.reference,
        state,
        t.now,
        due,
        end,
        parent,
        choice?.source ?? evidenceRoute(app),
        j.tags,
        vault.version,
        spec?.route === "sink-secondary",
        binding(app)?.policy.revision,
        all.length > 1,
        {
          ...meta,

          role: j.role,
          index: j.index,
        },
      ],
    );
    await emit(t, data.rows[0]!, "admission");
    recipients.push({
      role: j.role,
      index: j.index,
      messageId,
      state,
      revision: 1,
    });
  }
  const receipt = {
    id,
    selection,
    acceptedAt: iso(+t.now),
    expiresAt: iso(+end),
    recipients,
  };
  await t.db.query(
    "insert into hm_submission(scope,intent,fingerprint,receipt,created) values($1,$2,$3,$4,$5)",
    [t.s, intent, fingerprint, receipt, t.now],
  );
  return receipt;
}
export async function requestCancellation(t: Tx, id: string) {
  await t.db.query(
    "update hm_message set cancel_requested=true where scope=$1 and id=$2 and state='dispatching' and not cancel_requested",
    [t.s, id],
  );
}
export async function lookup(
  t: Tx,
  c: Caller,
  vault: Vault,
  key: string,
  cancel: boolean,
) {
  access(c);
  const intent = vault.tag(t.s, "intent", key);
  const old = await existing(t, intent, vault, key);
  if (!old && !cancel) throw new Problem(404, "missing");
  if (!old)
    await t.db.query(
      "insert into hm_submission(scope,intent,created) values($1,$2,$3)",
      [t.s, intent, t.now],
    );
  if (!old?.receipt) return { cancelled: true };
  if (!cancel) return old.receipt;
  const results = [];
  const rows = await t.db.query<Row>(
    `select ${columns} from hm_message where scope=$1 and v2 is not null and v2->>'submission'=$2
     order by case v2->>'role' when 'to' then 1 when 'cc' then 2 else 3 end, (v2->>'index')::integer`,
    [t.s, old.receipt.id],
  );
  if (rows.rows.length !== old.receipt.recipients.length)
    throw new Problem(409, "too_late");
  for (const row of rows.rows) {
    if (row.state === "dispatching") await requestCancellation(t, row.id);
    results.push(
      waiting.includes(row.state)
        ? await move(t, row, "cancelled", "cancellation")
        : view(row),
    );
  }
  return {
    id: old.receipt.id,
    recipientCount: old.receipt.recipients.length,
    results,
  };
}
export async function verifiedMail(
  t: Tx,
  app: App,
  vault: Vault,
  r: Row & {
    recipient: string;
    route: string;
    v2: {
      senderProfile: string;
      class: string;
      capacity: string;
      provider?: string;
      slot?: string;
    } | null;
  },
  raw: unknown,
  attemptId: string,
) {
  const { labels: _labels, ...mail } = raw as Omit<
    RenderedMail,
    "attemptId"
  > & { labels?: unknown };
  if (
    !app.messaging ||
    r.route !== routePin(app, vault) ||
    !mail.version2 ||
    (commercial(app.route) && !mail.version2.unsubscribe) ||
    (mail.version2.unsubscribe !== undefined &&
      (!!mail.visible ||
        mail.version2.extraTo.length > 0 ||
        !permitsUnsubscribe(app.route, mail.version2.unsubscribe))) ||
    !app.messaging.senders.some(
      (sender) =>
        sender.profile === r.v2?.senderProfile &&
        sender.class === r.v2.class &&
        capacityKey(sender, r.v2.provider) === r.v2.capacity &&
        (!r.v2.slot || senderSlot(sender) === r.v2.slot) &&
        deliveryClass[sender.class].lane === r.profile &&
        deliveryClass[sender.class].purpose === mail.purpose &&
        sender.address === mail.from.address &&
        sender.transport === mail.version2?.transport,
    ) ||
    vault.recipient(t.s, mail.to.address.toLowerCase()) !== r.recipient ||
    (app.route.type !== "sink" && !allowedRecipient(app.route, mail.to.address))
  )
    return;
  const ids = mail.version2.files.map((x) => x.id);
  if (
    ids.length &&
    (
      await t.db.query(
        "select from hm_asset where scope=$1 and id=any($2) and expires>$3 and state='ready'",
        [t.s, ids, t.now],
      )
    ).rowCount !== ids.length
  )
    return;
  return { ...mail, attemptId };
}
