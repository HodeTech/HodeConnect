import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fingerprint, fullScope, type Plan } from "../platform/plan.js";
import { type DB, audit, lock, reason, scopeLock, tx, uuid } from "./common.js";

const subject = z.string().regex(/^[\x21-\x7e]{1,255}$/);
export const snapshot = z.strictObject({
  issuer: z.string(),
  generation: uuid,
  sequence: z.int().positive(),
  at: z.iso.datetime(),
  people: z
    .array(
      z.strictObject({
        sub: subject,
        label: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .regex(/^[^\p{C}]+$/u),
        factor: z.int().positive(),
        auth_stamp: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        scopes: z.array(fullScope).max(32),
      }),
    )
    .max(50000),
  creators: z
    .array(
      z.strictObject({
        scope: fullScope,
        sub: subject,
        membership: z.int().positive().default(1),
        until: z.iso.datetime(),
      }),
    )
    .max(512)
    .default([]),
  setup: z
    .array(
      z.strictObject({
        scope: fullScope,
        admins: z.array(subject).min(1).max(2),
        approver: subject.optional(),
      }),
    )
    .optional(),
  reason,
});
export type Boundary = {
  endpoints?: Record<string, string>;
  onboarding?: Plan["onboarding"];
  solo?: Plan["solo"];
  destinations?: { scope: string; domain: string }[] | undefined;
  issuer: string;
  generation: string;
  scopes: string[];
};
export function validAdmins(b: Boundary, admins: string[]) {
  if (!b.solo) return admins.length === 2 && admins[0] !== admins[1];
  return (
    admins.length === 1 &&
    b.solo.adminSubject === fingerprint({ issuer: b.issuer, sub: admins[0] })
  );
}
const system = { person: null, role: "sync", scope: null };
async function bootstrap(db: DB, b: Boundary, data: z.infer<typeof snapshot>) {
  if (
    data.setup?.length !== b.scopes.length ||
    new Set(data.setup.map((x) => x.scope)).size !== b.scopes.length
  )
    throw new Error("Bootstrap required");
  for (const item of data.setup) {
    if (!b.scopes.includes(item.scope)) throw new Error("Unknown scope");
    if (!validAdmins(b, item.admins))
      throw new Error("Unexpected bootstrap authority");
    const subjects = [
      ...item.admins,
      ...(item.approver ? [item.approver] : []),
    ];
    if (new Set(subjects).size !== subjects.length)
      throw new Error("Duplicate bootstrap identity");
    for (const sub of subjects) {
      const role = sub === item.approver ? "approver" : "admin";
      const r = await db.query(
        "select staff.seed_member($1,$2,$3,$4) as person",
        [item.scope, sub, b.issuer, role],
      );

      await audit(
        db,
        { ...system, scope: item.scope },
        {
          // seed_member requires an empty install table until every scope is seeded.
          bootstrapGeneration: b.generation,
          action: "bootstrap_" + role,
          target: r.rows[0].person,
          reason: data.reason,
          operation: randomUUID(),
          outcome: "applied",
          prior: 0,
          revision: 1,
        },
      );
    }
  }
}
export async function synchronize(pool: Pool, b: Boundary, input: unknown) {
  const data = snapshot.parse(input);
  if (
    data.issuer !== b.issuer ||
    data.generation !== b.generation ||
    data.people.some((p) => p.scopes.some((s) => !b.scopes.includes(s)))
  )
    throw new Error("Unexpected directory");
  await tx(pool, async (db) => {
    await lock(db, true);
    const prior = (await db.query("select * from install")).rows[0];
    const at = Date.parse(data.at);
    const now = Number(
      (await db.query("select extract(epoch from clock_timestamp())*1000 as n"))
        .rows[0].n,
    );
    if (
      at > now ||
      at < now - 30000 ||
      (prior &&
        (prior.issuer !== b.issuer ||
          prior.generation !== b.generation ||
          Number(prior.sequence) >= data.sequence ||
          prior.synced.getTime() > at ||
          data.setup))
    )
      throw new Error("Stale directory");
    await db.query(
      "create temporary table incoming(sub text primary key,label text,factor bigint,scopes text[],auth_stamp text) on commit drop",
    );
    await db.query(
      "insert into incoming select * from jsonb_to_recordset($1::jsonb) x(sub text,label text,factor bigint,scopes text[],auth_stamp text)",
      [JSON.stringify(data.people)],
    );
    if (
      (
        await db.query(
          "select 1 from person p join incoming i on p.subject=i.sub where p.issuer=$1 and p.factor>i.factor limit 1",
          [b.issuer],
        )
      ).rowCount
    )
      throw new Error("Stale factor");
    await db.query("select set_config('hc.issuer',$1,true)", [b.issuer]);
    await db.query(`create temporary table lost on commit drop as
      select p.id, null::text as scope from person p left join incoming i on i.sub=p.subject
        where p.issuer=current_setting('hc.issuer') and p.enabled and (i.sub is null or p.factor<>i.factor)
      union all select p.id,e.scope from eligible e join person p on p.id=e.person
        join incoming i on i.sub=p.subject where p.issuer=current_setting('hc.issuer') and not e.scope=any(i.scopes) and p.factor=i.factor;
      analyze lost;
      -- A directory-wide sign-out or updated credential approval invalidates
      -- sessions even without a manual factor bump. Keep authorized memberships.
      delete from sessions s using person p,incoming i where s.person=p.id
       and p.issuer=current_setting('hc.issuer') and p.subject=i.sub
       and p.auth_stamp is distinct from i.auth_stamp;
      delete from sessions s using lost l where s.person=l.id and (l.scope is null or s.scope=l.scope or s.scope is null);
      update member m set status='removed',revision=revision+1 from lost l where m.person=l.id and (l.scope is null or m.scope=l.scope) and m.status='active';
      update invitation i set status='cancelled',revision=revision+1 from lost l where l.id in(i.target,i.requester,i.approver) and (l.scope is null or i.scope=l.scope) and i.status in('requested','approved')`);
    await db.query(
      `insert into event(role,scope,action,target,reason,operation,outcome,details)
      select 'sync',scope,case when scope is null then 'identity_revoked' else 'eligibility_revoked' end,
      id::text,$1,gen_random_uuid(),'applied',jsonb_build_object('generation',$2::uuid) from lost`,
      [data.reason, b.generation],
    );
    await db.query(
      "update person set enabled=false,label='—' where issuer=$1 and enabled and not exists (select from incoming where sub=subject)",
      [b.issuer],
    );
    await db.query(
      `insert into person(issuer,subject,label,factor,auth_stamp) select $1,sub,label,factor,auth_stamp from incoming
 on conflict(issuer,subject) do update set label=excluded.label,enabled=true,factor=excluded.factor,auth_stamp=excluded.auth_stamp,
 since=case when person.auth_stamp is distinct from excluded.auth_stamp then clock_timestamp() when not person.enabled or person.factor<>excluded.factor then date_trunc('second',clock_timestamp()) else person.since end
 where person.auth_stamp is distinct from excluded.auth_stamp or not person.enabled or person.label<>excluded.label or person.factor<>excluded.factor`,
      [b.issuer],
    );
    await db.query(`delete from eligible e using person p where p.id=e.person and p.issuer=current_setting('hc.issuer') and not exists(select from incoming i where i.sub=p.subject and e.scope=any(i.scopes));
 insert into eligible select unnest(scopes),p.id from incoming i join person p on p.subject=i.sub and p.issuer=current_setting('hc.issuer') on conflict do nothing`);
    if (!prior) await bootstrap(db, b, data);
    await db.query(
      "update invitation set status='cancelled',revision=revision+1 where status in ('requested','approved') and (expires<=now() or until_at<=now())",
    );
    await db.query(
      "insert into install(issuer,generation,synced,sequence) values($1,$2,$3,$4) on conflict(singleton) do update set synced=excluded.synced,sequence=excluded.sequence",
      [b.issuer, b.generation, data.at, data.sequence],
    );
    // Grants are an explicit, expiring part of each directory snapshot.
    await db.query(
      "create temporary table new_creation (like staff.creation including indexes) on commit drop",
    );
    // Filter stale grants in the same snapshot as revocations. A removed
    // administrator or expired grant must never roll back directory changes.
    await db.query(
      `insert into new_creation
       select m.scope,m.person,$2,m.revision,g.expires
       from jsonb_to_recordset($1::jsonb) g(scope text,sub text,membership bigint,expires timestamptz)
       join person p on p.subject=g.sub and p.issuer=current_setting('hc.issuer') and p.enabled
       join member m on m.person=p.id and m.scope=g.scope and m.revision=g.membership
       where m.scope=any($3) and m.role='admin' and m.status='active'
       and g.expires>clock_timestamp() and g.expires<=clock_timestamp()+interval '24 hours'
       and (m.until_at is null or m.until_at>=g.expires)`,
      [
        JSON.stringify(
          data.creators.map(({ until, ...g }) => ({ ...g, expires: until })),
        ),
        b.generation,
        b.scopes,
      ],
    );
    await db.query(
      `insert into event(role,scope,action,target,reason,operation,outcome,details)
    select 'sync',coalesce(n.anchor,o.anchor),case when n.person is null then 'creation_removed' else 'creation_granted' end,
      coalesce(n.person,o.person)::text,$1,gen_random_uuid(),'applied',jsonb_build_object('generation',$2::uuid,'until',n.expires)
      from creation o full join new_creation n using(anchor,person) where row(o.*) is distinct from row(n.*)`,
      [data.reason, b.generation],
    );
    await db.query(
      "delete from creation;insert into creation select * from new_creation",
    );
  });
}
export async function reconcile(
  pool: Pool,
  expected: { scope: string; generation: string },
  id: string,
  ticket: string,
  outcome: "applied" | "denied",
) {
  await tx(pool, async (db) => {
    await lock(db, true);
    const row = (
      await db.query(
        "select scope from operation where id=$1 and state='pending' and scope=$2 and (select generation from install)=$3",
        [
          uuid.parse(id),
          fullScope.parse(expected.scope),
          uuid.parse(expected.generation),
        ],
      )
    ).rows[0];
    if (!row) throw new Error("No pending operation");
    await scopeLock(db, row.scope);
    await db.query("update operation set state=$2 where id=$1", [id, outcome]);
    await audit(
      db,
      { ...system, scope: row.scope },
      {
        action: "reconcile",
        target: id,
        reason: reason.parse(ticket),
        operation: id,
        outcome,
      },
    );
  });
}
