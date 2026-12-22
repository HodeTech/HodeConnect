import { type Caller } from "../access/registry.js";
import { Vault, opaque } from "../access/vault.js";
import { Problem, timing, type Submission } from "../messages/model.js";
import { ensureCurrent } from "./catalog.js";
import { edition } from "../messages/catalog.js";
import { matchesTemplate } from "../messages/templates.js";
import { evidenceRoute, binding } from "../messages/render.js";
import { allowedRecipient } from "../delivery/routing.js";
import { safety, safetyTags } from "./accounting.js";
import { checkLimits } from "./limits.js";
import {
  type Row,
  type Tx,
  columns,
  view,
  emit,
  primaryTime,
  blocked,
} from "./transaction.js";
export async function admit(
  t: Tx,
  paused: boolean,
  caller: Caller,
  clock: () => number,
  vault: Vault,
  b: Submission,
  key: string,
  parent?: string,
) {
  const { app } = caller;
  const { db, s } = t;
  const intent = vault.tag(s, "intent", key);
  const fingerprint = vault.tag(s, "request", b);
  const original = (
    await db.query<Row & { fingerprint: string }>(
      `select ${columns},fingerprint from hm_message where scope=$1 and intent=$2`,
      [s, intent],
    )
  ).rows[0];
  if (original) {
    if (original.fingerprint !== fingerprint)
      throw new Problem(409, "conflict");
    t.replay = true;
    return view(original);
  }
  ensureCurrent(t, app);
  if (t.catalog.payload_version !== vault.version)
    throw new Problem(503, "unavailable");
  const content = app.catalog ? edition(app.catalog, b) : undefined;
  if (paused) throw new Problem(503, "unavailable", undefined, 30);
  if (
    (app.catalog && !content) ||
    !matchesTemplate(b) ||
    !app.from[b.sender] ||
    (b.replyTo && !app.support) ||
    (app.route.type !== "sink" && !allowedRecipient(app.route, b.to.address))
  )
    throw new Problem(403, "forbidden");
  const recipient = vault.recipient(s, b.to.address);
  const tags = safetyTags(app, app.from[b.sender]!, b.to.address, vault);
  const suppressed = (await blocked(t, recipient)) || (await safety(t, tags));
  const now = (t.now =
    t.epoch !== undefined ? await primaryTime(db, clock) : new Date(clock()));
  if (Date.parse(caller.key.expiresAt) <= +now)
    throw new Problem(401, "unauthenticated");
  const { due, end } = timing(b, +now);
  await checkLimits(
    db,
    s,
    now,
    recipient,
    app.limitPerMinute,
    app.recipientLimitPerHour,
  );
  const id = opaque("msg");
  const payload = suppressed ? null : vault.seal(s, id, b);
  const state = suppressed ? "suppressed" : due > +now ? "scheduled" : "queued";
  const result = await db.query<Row>(
    `insert into hm_message
   (scope,id,intent,fingerprint,recipient,route,profile,priority,payload,reference,state,revision,admitted,changed,due,deadline,trace_parent,evidence_route,content_pin,safety_tags,payload_version)
   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,$12,$13,$14,$15,$16,$17,$18,$19) returning ${columns}`,
    [
      s,
      id,
      intent,
      fingerprint,
      recipient,
      binding(app, b),
      b.sender,
      { accounts: 1, alerts: 2, billing: 3 }[b.sender],
      payload,
      b.reference,
      state,
      now,
      new Date(due),
      new Date(end),
      parent,
      evidenceRoute(app),
      content?.pin ?? null,
      tags,
      vault.version,
    ],
  );
  return emit(t, result.rows[0]!, "admission");
}
