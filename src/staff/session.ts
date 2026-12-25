import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { digest, randomToken } from "../access/registry.js";
import type { StaffRole } from "../platform/plan.js";
import type { Boundary } from "./sync.js";
import { audit, Denied, lock, tx, type DB } from "./common.js";
export type Actor = {
  id: string;
  person: string;
  label: string;
  role: StaffRole | null;
  scope: string | null;
  revision: number | null;
  fresh: boolean;
  expires: Date;
  authenticated: Date;
  ends: Date;
  readonly: boolean;
};
export async function ready(db: DB, b: Boundary) {
  const row = (
    await db.query(
      `select readonly from install where generation=$1 and issuer=$2 and not locked and synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()`,
      [b.generation, b.issuer],
    )
  ).rows[0];
  if (!row) throw new Denied(503);
  return row;
}
export const live =
  "status='active' and (until_at is null or until_at>clock_timestamp())";
export async function authorize(
  db: DB,
  b: Boundary,
  token: string,
  touch = false,
): Promise<Actor> {
  const setting = await ready(db, b);
  const row = (
    await db.query(
      `select s.id,s.person,p.label,s.scope,s.revision,m.role, m.until_at,s.authenticated,s.ends,
 s.authenticated>clock_timestamp()-interval '5 minutes' as fresh,
 least(s.ends,s.touched+interval '15 minutes',m.until_at) as expires
 from sessions s join person p on s.person=p.id and p.enabled
 left join (select * from member where ${live}) m on m.scope=s.scope and m.person=s.person and m.revision=s.revision
 where s.token=$1 and s.generation=$2 and s.ends>clock_timestamp() and s.touched>clock_timestamp()-interval '15 minutes'
 and ((s.scope is null and (exists(select from member where person=s.person and scope=any($3) and ${live}) or exists(select from invitation where target=s.person and status='approved' and scope=any($3) and expires>clock_timestamp() and (until_at is null or until_at>clock_timestamp())))) or (s.scope=any($3) and m.person is not null)) for update of s`,
      [digest(token), b.generation, b.scopes],
    )
  ).rows[0];
  if (!row) throw new Denied(401);
  if (touch) {
    const result = await db.query(
      "update sessions set touched=clock_timestamp() where id=$1 and $2::timestamptz>clock_timestamp() returning least(ends,touched+interval '15 minutes',$3::timestamptz) as expires",
      [row.id, row.expires, row.until_at],
    );
    if (!result.rowCount) throw new Denied(401);
    row.expires = result.rows[0].expires;
  }
  return { ...row, readonly: setting.readonly };
}
export async function choices(db: DB, b: Boundary, person: string) {
  return (
    await db.query(
      `select scope,role,revision,until_at from member where person=$1 and ${live} and scope=any($2) order by scope`,
      [person, b.scopes],
    )
  ).rows;
}
export async function issue(
  db: DB,
  b: Boundary,
  person: string,
  authenticated: Date,
  scope: string | null,
  ends?: Date,
) {
  const member = scope
    ? (await choices(db, b, person)).find((x) => x.scope === scope)
    : null;
  if (scope && !member) throw new Denied();
  const token = randomToken();
  await db.query(
    `insert into sessions(token,person,scope,revision,generation,authenticated,ends) values($1,$2,$3,$4,$5,$6,least(clock_timestamp()+interval '8 hours',$7,$8))`,
    [
      digest(token),
      person,
      scope,
      member?.revision,
      b.generation,
      authenticated,
      member?.until_at,
      ends,
    ],
  );
  return token;
}
export async function login(
  pool: Pool,
  b: Boundary,
  subject: string,
  authTime: number,
  previous: string,
) {
  return tx(pool, async (db) => {
    await lock(db);
    await ready(db, b);
    const row = (
      await db.query(
        "select id from person where issuer=$1 and subject=$2 and enabled and since<=to_timestamp($3) and to_timestamp($3) between clock_timestamp()-interval '5 minutes' and clock_timestamp()+interval '5 seconds'",
        [b.issuer, subject, authTime],
      )
    ).rows[0];
    if (!row) throw new Denied(401);
    const grants = await choices(db, b, row.id);
    const offers = await db.query(
      "select 1 from invitation where target=$1 and scope=any($2) and status='approved' and expires>clock_timestamp() and (until_at is null or until_at>clock_timestamp())",
      [row.id, b.scopes],
    );
    if (!grants.length && !offers.rowCount) throw new Denied(401);
    const scope = grants.length === 1 ? grants[0]!.scope : null;
    await db.query(
      "delete from sessions where token=$1 or ends<=clock_timestamp() or touched<clock_timestamp()-interval '15 minutes'",
      [digest(previous)],
    );
    const token = await issue(db, b, row.id, new Date(authTime * 1000), scope);
    await audit(
      db,
      { person: row.id, scope, role: scope ? grants[0]!.role : "self" },
      {
        action: "login",
        target: row.id,
        reason: "oidc",
        operation: randomUUID(),
        outcome: "applied",
      },
    );
    return token;
  });
}
