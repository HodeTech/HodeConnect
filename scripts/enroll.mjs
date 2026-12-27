// Invoked by the verified owner controller while the release is pending.
// The directory alone can revoke eligibility but never confer membership.
import { fingerprint } from "../dist/src/platform/plan.js";
export async function enrollOwner(db, plan, scopes, operation) {
  await db.query("select pg_advisory_xact_lock(78001,1)");
  const owner = await db.query(
    `select p.id,p.subject from staff.install i
 join staff.person p on p.issuer=i.issuer and p.enabled
 join staff.member m on m.person=p.id and m.scope=$1 and m.role='admin'
 join staff.eligible e on e.person=m.person and e.scope=m.scope
 where m.status='active' and m.until_at is null and i.generation=$2 and i.issuer=$3
 and i.readonly and not i.locked and i.synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()
 for update of p,m`,
    [plan.scopes[0], plan.generation, plan.issuer],
  );
  const owners = owner.rows.filter(
    (p) =>
      fingerprint({ issuer: plan.issuer, sub: p.subject }) ===
      plan.solo.adminSubject,
  );
  if (owners.length !== 1)
    throw new Error("Missing eligible installation owner");
  const id = owners[0].id;
  for (const scope of scopes) {
    const member = await db.query(
      `select role,status,until_at,exists(
         select from staff.eligible where scope=$1 and person=$2
       ) as eligible from staff.member where scope=$1 and person=$2 for update`,
      [scope, id],
    );
    if (member.rowCount) {
      const m = member.rows[0];
      if (
        !m.eligible ||
        m.role !== "admin" ||
        m.status !== "active" ||
        m.until_at
      )
        throw new Error("Reconcile existing membership");
      continue;
    }
    // Observation may verify existing memberships but never add one.
    if (!operation) throw new Error("Missing product membership");
    const added = await db.query(
      `insert into staff.member(scope,person,role,status)
 select scope,person,'admin','active' from staff.eligible e where e.scope=$1 and person=$2
 and not exists(select from staff.member where scope=$1)`,
      [scope, id],
    );
    if (added.rowCount !== 1)
      throw new Error("Product eligibility or enrollment conflict");
    await db.query(
      `insert into staff.event(scope,role,action,target,reason,operation,outcome,revision,details)
 values($1,'owner','enroll_product',$2,'RELEASE-1',$3,'readonly',1,jsonb_build_object('generation',$4::uuid,'plan',$5::text))`,
      [scope, id, operation, plan.generation, fingerprint(plan)],
    );
  }
}
