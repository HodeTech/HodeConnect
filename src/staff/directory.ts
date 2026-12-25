import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fullScope, staffRole } from "../platform/plan.js";
import {
  clearAccess,
  Denied,
  reason,
  revoke,
  uuid,
  type DB,
} from "./common.js";
import { live, type Actor } from "./session.js";

const revision = z.int().positive();
const page = { after: uuid.optional() };
export const browse = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("members"),
    ...page,
    role: staffRole.optional(),
    search: z.string().trim().max(100),
    status: z.enum([
      "all",
      "pending",
      "invited",
      "candidates",
      "active",
      "available",
      "suspended",
      "removed",
      "expired",
    ]),
  }),
  z.strictObject({ action: z.literal("approvals"), ...page }),
  z.strictObject({
    action: z.literal("audit"),
    before: z
      .string()
      .regex(/^[1-9]\d{0,17}$/)
      .optional(),
  }),
]);
const change = { reason, target: uuid, revision };
export const edit = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.enum(["request", "assign"]),
    ...change,
    revision: z.int().nonnegative(),
    role: staffRole,
    until: z.iso.datetime().nullable(),
  }),
  z.strictObject({
    action: z.enum(["remove", "suspend", "cancel"]),
    ...change,
  }),
  z.strictObject({
    action: z.literal("requestRole"),
    ...change,
    role: z.enum(["operations", "support", "finance", "editor"]),
  }),
  z.strictObject({ action: z.literal("withdraw"), ...change }),
  z.strictObject({
    action: z.literal("decide"),
    ...change,
    approve: z.boolean(),
  }),
  z.strictObject({
    action: z.enum(["accept", "decline"]),
    target: uuid,
    revision,
    scope: fullScope,
  }),
]);
type Edit = z.infer<typeof edit>;
export async function list(db: DB, a: Actor, c: z.infer<typeof browse>) {
  if (c.action === "audit")
    return (
      await db.query(
        "select seq,at,actor,role,action,target,reason,operation,outcome,prior,revision,details from event where scope=$1 and ($2::bigint is null or seq<$2) order by seq desc limit 51",
        [a.scope, c.before],
      )
    ).rows;
  if (c.action === "approvals")
    return (
      await db.query(
        `select i.id,p.label,i.target,i.requester,q.label as author,i.role,i.prior,i.revision,i.reason,i.until_at,least(i.until_at,i.expires) expires from invitation i join person p on p.id=i.target join person q on q.id=i.requester where i.scope=$1 and i.status='requested' and i.expires>clock_timestamp() and (i.until_at is null or i.until_at>clock_timestamp()) and i.id>$2 order by i.id limit 51`,
        [a.scope, c.after ?? zero],
      )
    ).rows;
  return (
    await db.query(
      `select * from (
 select e.person as id,p.label, m.role,m.until_at,coalesce(m.revision,0) revision,
 (m.role='admin' and m.status='active' and m.until_at is null and
  (select count(*) from member where scope=$1 and role='admin' and status='active' and until_at is null)=1) is true as last_admin,
 case when m.status='active' and m.until_at<=now() then 'expired' else coalesce(m.status,'available') end status,
 i.id as invitation,least(i.until_at,i.expires) expires,i.reason as ticket,i.requester=i.target as personal,i.role as proposed,i.until_at as proposed_until,i.status as pending,i.revision as version
 from eligible e join person p on e.person=p.id and p.enabled left join member m on m.scope=e.scope and m.person=e.person
 left join invitation i on i.target=e.person and i.scope=e.scope and i.status in ('requested','approved') and i.expires>now() and (i.until_at is null or i.until_at>now())
 where e.scope=$1 and e.person>$2 and (position(lower($3) in lower(p.label))>0 or left(e.person::text,length($3))=lower($3))
 ) roster where ($5::text is null or role::text=$5 or proposed::text=$5) and ($4='all' or ($4='pending' and pending='requested') or ($4='invited' and pending='approved')
 or ($4='candidates' and pending is null and status<>'active')
 or (status=$4 and ($4<>'available' or pending is null))) order by id limit 51`,
      [a.scope, c.after ?? zero, c.search, c.status, c.role ?? null],
    )
  ).rows;
}
const zero = "00000000-0000-0000-0000-000000000000";
async function member(db: DB, s: string, id: string) {
  return (
    await db.query(
      `select status,role,until_at,revision,(${live}) as active from member where scope=$1 and person=$2`,
      [s, id],
    )
  ).rows[0];
}
async function grant(
  db: DB,
  s: string,
  id: string,
  role: string,
  until: string | Date | null,
) {
  await clearAccess(db, id, s);
  const result = await db.query(
    `insert into member(scope,person,role,until_at,status)
     select scope,person,$3,$4,'active' from eligible e join person p on p.id=e.person
     where scope=$1 and person=$2 and p.enabled and ($4::timestamptz is null or $4>clock_timestamp())
     on conflict(scope,person) do update set status='active',started=now(),role=excluded.role,until_at=excluded.until_at,revision=member.revision+1 returning revision`,
    [s, id, role, until],
  );
  if (!result.rowCount) throw new Denied(409);
  return {
    revision: result.rows[0].revision,
    state: "active",
    role,
    member: id,
  };
}

async function invitation(db: DB, s: string, id: string, version: number) {
  const row = (
    await db.query(
      `select * from invitation where scope=$1 and id=$2 and expires>clock_timestamp() and (until_at is null or until_at>clock_timestamp()) and status in('requested','approved') for update`,
      [s, id],
    )
  ).rows[0];
  if (row?.revision !== version) throw new Denied(412);
  return row;
}

async function requireRole(db: DB, s: string, id: string, ...roles: string[]) {
  const m = await member(db, s, id);
  if (!m?.active || !roles.includes(m.role)) throw new Denied(409);
}

type Invite = Awaited<ReturnType<typeof invitation>>;
type Member = Awaited<ReturnType<typeof member>>;
async function decide(
  db: DB,
  a: Actor,
  s: string,
  approve: boolean,
  editing: boolean,
  i: Invite,
  m: Member,
) {
  const personal = i.requester === i.target;
  if (i.status !== "requested" || [i.target, i.requester].includes(a.person))
    throw new Denied();
  if (personal) {
    if (
      !m?.active ||
      m.role !== i.prior ||
      (m.until_at?.getTime() ?? null) !== (i.until_at?.getTime() ?? null)
    )
      throw new Denied(409);
  } else {
    // Existing pre-002 invitations still require their original independent decision.
    await requireRole(db, s, i.requester, "admin");
    if (m?.active) throw new Denied(409);
  }
  if (approve && i.role === "editor" && !editing) throw new Denied();
  const approved = personal ? "accepted" : "approved";
  const state = approve ? approved : "denied";
  await db.query(
    "update invitation set approver=$1,status=$2,revision=revision+1 where id=$3",
    [a.person, state, i.id],
  );
  if (approve && personal && m.role === "admin")
    await protectAdmin(db, s, i.target);
  if (approve && personal) return grant(db, s, i.target, i.role, i.until_at);
  return {
    revision: i.revision + 1,
    state,
    member: i.target,
    role: i.role,
  };
}
async function respond(db: DB, a: Actor, s: string, c: Edit, editing: boolean) {
  const i = await invitation(db, s, c.target, c.revision);
  const personal = i.requester === i.target;
  if (
    c.action === "withdraw" &&
    (!personal || i.target !== a.person || i.status !== "requested")
  )
    throw new Denied();
  if (c.action === "cancel" || c.action === "withdraw") {
    if (!personal)
      await db.query("delete from sessions where person=$1 and scope is null", [
        i.target,
      ]);
    await db.query(
      "update invitation set status='cancelled',revision=revision+1 where id=$1",
      [i.id],
    );
    return { revision: i.revision + 1, state: "cancelled", member: i.target };
  }
  const m = await member(db, s, i.target);
  if ((m?.revision ?? 0) !== i.expected) throw new Denied(412);
  if (c.action === "decide") {
    return decide(db, a, s, c.approve, editing, i, m);
  }
  if (
    (c.action !== "accept" && c.action !== "decline") ||
    i.status !== "approved" ||
    i.target !== a.person ||
    c.scope !== s ||
    personal ||
    m?.active
  )
    throw new Denied();
  if (c.action === "decline") {
    await db.query(
      "update invitation set status='denied',revision=revision+1 where id=$1",
      [i.id],
    );
    await db.query("delete from sessions where person=$1 and scope is null", [
      a.person,
    ]);
    return { state: "denied", revision: i.revision + 1, member: a.person };
  }
  await requireRole(db, s, i.requester, "admin");
  if (i.approver) await requireRole(db, s, i.approver, "approver", "admin");
  if (i.role === "editor" && !editing) throw new Denied();
  await db.query(
    "update invitation set status='accepted',revision=revision+1 where id=$1",
    [i.id],
  );
  return grant(db, s, a.person, i.role, i.until_at);
}
function changeExpiry(
  c: Extract<Edit, { role: string }>,
  a: Actor,
  s: string,
  editing: boolean,
  m: Member,
) {
  const self = c.action === "requestRole";
  if (c.role === "editor" && (!editing || !s.endsWith("/development")))
    throw new Denied();
  if (self && (!m?.active || m.role !== a.role)) throw new Denied();
  if (c.action === "request" && m?.active) throw new Denied(409);
  const until = self ? (m.until_at?.toISOString() ?? null) : c.until;
  if (
    m?.active &&
    m.role === c.role &&
    (m.until_at?.getTime() ?? null) === (until ? Date.parse(until) : null)
  )
    throw new Denied(409, "unchanged");
  if (until && Date.parse(until) <= Date.now()) throw new Denied(422);
  return until;
}
async function currentMember(db: DB, s: string, c: Edit) {
  const m = await member(db, s, c.target);
  if ((m?.revision ?? 0) !== c.revision) throw new Denied(412);
  if (m?.active && m.role === "admin") await protectAdmin(db, s, c.target);
  return m;
}
async function protectAdmin(db: DB, s: string, person: string) {
  const other = await db.query(
    "select 1 from member where scope=$1 and role='admin' and person<>$2 and status='active' and until_at is null",
    [s, person],
  );
  if (!other.rowCount) throw new Denied(409, "last");
}
export async function apply(
  db: DB,
  a: Actor,
  s: string,
  c: Edit,
  editing: boolean,
) {
  // Callers hold the per-scope lock. Decisions use the current membership, never a client role.
  if (
    c.action === "cancel" ||
    c.action === "withdraw" ||
    c.action === "accept" ||
    c.action === "decline" ||
    c.action === "decide"
  ) {
    return respond(db, a, s, c, editing);
  }
  const self = c.action === "requestRole";
  if (
    self !== (c.target === a.person) ||
    !(
      await db.query("select 1 from eligible where scope=$1 and person=$2", [
        s,
        c.target,
      ])
    ).rowCount
  )
    throw new Denied();
  const m = await currentMember(db, s, c);
  if (c.action === "remove" || c.action === "suspend") {
    if (m?.status !== "active" || (c.action === "suspend" && !m.active))
      throw new Denied(409);
    const state = c.action === "suspend" ? "suspended" : "removed";
    await revoke(db, c.target, s, state);
    return { state, revision: m.revision + 1 };
  }
  if (!("role" in c)) throw new Denied();
  const until = changeExpiry(c, a, s, editing, m);
  await db.query(
    "update invitation set status='cancelled',revision=revision+1 where scope=$1 and target=$2 and status in('requested','approved') and (expires<=now() or until_at<=now())",
    [s, c.target],
  );
  if (
    (
      await db.query(
        "select 1 from invitation where scope=$1 and target=$2 and status in('requested','approved')",
        [s, c.target],
      )
    ).rowCount
  )
    throw new Denied(409);
  if (c.action === "assign")
    return {
      ...(await grant(db, s, c.target, c.role, until)),
      previous: m?.role ?? null,
    };
  if (!self && m?.status === "active") await revoke(db, c.target, s, "removed");
  const id = randomUUID(),
    state = self ? "requested" : "approved";
  const expected = c.revision + Number(!self && m?.status === "active");
  await db.query(
    `insert into invitation(id,scope,target,requester,role,prior,expected,until_at,reason,status)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      s,
      c.target,
      a.person,
      c.role,
      m?.role,
      expected,
      until,
      c.reason,
      state,
    ],
  );
  return {
    id,
    state,
    revision: 1,
    previous: m?.role ?? null,
    role: c.role,
    membership: expected,
  };
}
