import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fullScope, staffRole } from "../platform/plan.js";
import { Denied, reason, revoke, uuid, type DB } from "./common.js";
import { live, type Actor } from "./session.js";

const revision = z.int().positive();
const page = { after: uuid.optional() };
export const browse = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("members"),
    ...page,
    search: z.string().trim().max(100),
    status: z.enum([
      "all",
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
    action: z.literal("request"),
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
    action: z.literal("decide"),
    ...change,
    approve: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("accept"),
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
        `select i.id,p.label,i.target,i.requester,q.label as author,i.role,i.prior,i.revision,i.reason,i.until_at,i.expires from invitation i join person p on p.id=i.target join person q on q.id=i.requester where i.scope=$1 and i.status='requested' and i.expires>clock_timestamp() and (i.until_at is null or i.until_at>clock_timestamp()) and i.id>$2 order by i.id limit 51`,
        [a.scope, c.after ?? zero],
      )
    ).rows;
  return (
    await db.query(
      `select * from (
 select e.person as id,p.label, m.role,m.until_at,coalesce(m.revision,0) revision,
 case when m.status='active' and m.until_at<=now() then 'expired' else coalesce(m.status,'available') end status,
 i.id as invitation,i.role as proposed,i.until_at as proposed_until,i.status as pending,i.revision as version
 from eligible e join person p on e.person=p.id and p.enabled left join member m on m.scope=e.scope and m.person=e.person
 left join invitation i on i.target=e.person and i.scope=e.scope and i.status in ('requested','approved') and i.expires>now() and (i.until_at is null or i.until_at>now())
 where e.scope=$1 and e.person>$2 and position(lower($3) in lower(p.label))>0
 ) roster where $4='all' or status=$4 order by id limit 51`,
      [a.scope, c.after ?? zero, c.search, c.status],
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
async function authorized(db: DB, s: string, id: string, role: string) {
  const m = await member(db, s, id);
  if (!m?.active || m.role !== role) throw new Denied(409);
}
export async function apply(db: DB, a: Actor, s: string, c: Edit) {
  if (c.action === "accept" || c.action === "decide" || c.action === "cancel") {
    const i = (
      await db.query(
        `select * from invitation where scope=$1 and id=$2 and expires>clock_timestamp() and (until_at is null or until_at>clock_timestamp()) and status in('requested','approved') for update`,
        [s, c.target],
      )
    ).rows[0];
    if (!i || i.revision !== c.revision) throw new Denied(412);
    if (c.action === "cancel") {
      await db.query("delete from sessions where person=$1 and scope is null", [
        i.target,
      ]);
      await db.query(
        "update invitation set status='cancelled',revision=revision+1 where id=$1",
        [i.id],
      );
      return { revision: i.revision + 1, state: "cancelled" };
    }
    await authorized(db, s, i.requester, "admin");
    const m = await member(db, s, i.target);
    if ((m?.revision ?? 0) !== i.expected || m?.active) throw new Denied(409);
    if (c.action === "decide") {
      if (
        i.status !== "requested" ||
        [i.target, i.requester].includes(a.person)
      )
        throw new Denied();
      const state = c.approve ? "approved" : "denied";
      await db.query(
        "update invitation set approver=$1,status=$2,revision=revision+1 where id=$3",
        [a.person, state, i.id],
      );
      return {
        revision: i.revision + 1,
        state,
        member: i.target,
        role: i.role,
      };
    }
    if (
      i.status !== "approved" ||
      i.target !== a.person ||
      c.action !== "accept" ||
      c.scope !== s
    )
      throw new Denied();
    await authorized(db, s, i.approver, "approver");
    const result = await db.query(
      `insert into member(scope,person,role,until_at,status) select scope,person,$3,$4,'active' from eligible where scope=$1 and person=$2
 on conflict(scope,person) do update set status='active',started=now(),role=excluded.role,until_at=excluded.until_at,revision=member.revision+1 returning revision`,
      [s, a.person, i.role, i.until_at],
    );
    if (!result.rowCount) throw new Denied();
    await db.query(
      "update invitation set status='accepted',revision=revision+1 where id=$1",
      [i.id],
    );
    await db.query("delete from sessions where person=$1 and scope is null", [
      a.person,
    ]);
    return {
      revision: result.rows[0].revision,
      state: "active",
      role: i.role,
      member: i.target,
    };
  }
  if (
    c.target === a.person ||
    !(
      await db.query("select 1 from eligible where scope=$1 and person=$2", [
        s,
        c.target,
      ])
    ).rowCount
  )
    throw new Denied();
  const m = await member(db, s, c.target);
  if ((m?.revision ?? 0) !== c.revision) throw new Denied(412);
  if (m?.active && ["admin", "approver"].includes(m.role)) {
    const other = await db.query(
      `select 1 from member where scope=$1 and role=$2 and person<>$3 and status='active' and until_at is null`,
      [s, m.role, c.target],
    );
    if (!other.rowCount) throw new Denied(409, "last");
  }
  if (c.action !== "request") {
    if (!m?.active) throw new Denied(409);
    const state = c.action === "suspend" ? "suspended" : "removed";
    await revoke(db, c.target, s, state);
    return { state, revision: m.revision + 1 };
  }
  if (
    m?.active &&
    m.role === c.role &&
    (m.until_at?.getTime() ?? null) === (c.until ? Date.parse(c.until) : null)
  )
    throw new Denied(409, "unchanged");
  if (c.role === "editor" && !s.endsWith("/development")) throw new Denied();
  if (c.until && Date.parse(c.until) <= Date.now()) throw new Denied(422);
  await db.query(
    `update invitation set status='cancelled',revision=revision+1 where scope=$1 and target=$2 and status in('requested','approved') and (expires<=now() or until_at<=now())`,
    [s, c.target],
  );
  if (
    (
      await db.query(
        "select 1 from invitation where scope=$1 and target=$2 and status in ('requested','approved')",
        [s, c.target],
      )
    ).rowCount
  )
    throw new Denied(409);
  if (m?.status === "active") await revoke(db, c.target, s, "removed");
  const id = randomUUID();
  await db.query(
    `insert into invitation(id,scope,target,requester,role,prior,expected,until_at,reason,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,'requested')`,
    [
      id,
      s,
      c.target,
      a.person,
      c.role,
      m?.role,
      c.revision + Number(m?.status === "active"),
      c.until,
      c.reason,
    ],
  );
  return {
    id,
    state: "requested",
    revision: 1,
    previous: m?.role ?? null,
    role: c.role,
    membership: c.revision + Number(m?.status === "active"),
  };
}
