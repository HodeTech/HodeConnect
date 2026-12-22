import { v1Namespace } from "../shared/protocol.js";
import type { Pool, PoolClient } from "pg";
import { isolatedRole } from "./database.js";
import { z } from "zod";
import { digest, scope, type App } from "./registry.js";

// A public identifier derived from the verifier. Never emit either token or verifier.
export const credentialId = (verifier: string) =>
  digest(v1Namespace + ":credential:v1:" + verifier);
export async function policy(db: PoolClient, s: string, id?: string) {
  const result = await db.query<{
    paused: boolean;
    revoked: boolean;
    revision: string;
  }>(
    `select coalesce((select action='pause' from public.hm_control
    where scope=$1 and action in ('pause','resume') order by revision desc limit 1),false) as paused,
    exists(select 1 from public.hm_control where scope=$1 and credential_id=$2) as revoked,
    coalesce((select max(revision) from public.hm_control where scope=$1),0)::text as revision`,
    [s, id],
  );
  return result.rows[0]!;
}

const revision = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const ticket = z.string().regex(/^[A-Z][A-Z0-9]{1,11}-[1-9][0-9]{0,11}$/);
const command = z.union([
  z.tuple([z.literal("status"), z.string()]),
  z.tuple([z.enum(["pause", "resume"]), z.string(), revision, ticket]),
  z.tuple([
    z.literal("revoke"),
    z.string(),
    revision,
    ticket,
    z.string().regex(/^[a-f0-9]{64}$/),
  ]),
]);

export async function control(pool: Pool, apps: App[], args: string[]) {
  const [action, s, expected, issue, id] = command.parse(args);
  const app = apps.find((a) => scope(a) === s);
  if (!app) throw Error("Unknown scope");
  const keys = app.credentials.map((c) => ({
    id: credentialId(c.sha256),
    expiresAt: c.expiresAt,
    scopes: c.scopes,
  }));
  if (id && !keys.some((key) => key.id === id))
    throw Error("Unknown credential");
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin isolation level read committed");
    await db.query("set local lock_timeout='3s'");
    await db.query(
      "select set_config('hodeconnect.scope',$1,true),pg_advisory_xact_lock(hashtextextended($1,0))",
      [s],
    );
    const authorized = await db.query(
      `select 1 from public.hm_stream
   where scope=$1 and exists(select 1 from pg_roles where rolname=current_user and ${isolatedRole})
   and not has_any_column_privilege('public.hm_control','UPDATE')
   and not has_any_column_privilege('public.hm_stream','INSERT,UPDATE')
   and not has_table_privilege('public.hm_stream','DELETE,TRUNCATE')
   and not has_table_privilege('public.hm_control','DELETE,TRUNCATE')
   and not has_function_privilege('public.hm_lease(integer,text,timestamptz,boolean)','EXECUTE')
   and has_column_privilege('public.hm_control','action','INSERT')
   and not exists(select 1 from unnest(array['hm_template_version','hm_template_change']) tbl
     where has_any_column_privilege('public.'||tbl,'SELECT,INSERT,UPDATE')
       or has_table_privilege('public.'||tbl,'DELETE,TRUNCATE'))
   and not has_any_column_privilege('public.hm_message','SELECT')`,
      [s],
    );
    if (!authorized.rowCount) throw Error("Scope or role unavailable");
    const before = await policy(db, s, id);
    if (action !== "status") {
      if (
        expected !== before.revision ||
        before.revoked ||
        (action === "resume" && !before.paused) ||
        (action === "pause" && before.paused)
      )
        throw Error("Refresh status before acting");
      await db.query(
        `insert into public.hm_control(scope,revision,action,ticket,credential_id)
     values ($1,$2::bigint+1,$3,$4,$5)`,
        [s, expected, action, issue, id],
      );
    }
    const { paused, revision } = await policy(db, s);
    const records = await db.query<{ credential_id: string }>(
      "select credential_id from public.hm_control where scope=$1 and action='revoke'",
      [s],
    );
    const revoked = new Set(records.rows.map((r) => r.credential_id));
    const recent = await db.query(
      "select revision,action,ticket,actor,recorded,credential_id from public.hm_control where scope=$1 order by revision desc limit 10",
      [s],
    );
    await db.query("commit");
    return {
      scope: s,
      enabledInRegistry: app.enabled,
      revision,
      paused,
      keys: keys.map((k) => ({ ...k, revoked: revoked.has(k.id) })),
      recent: recent.rows,
    };
  } catch (error) {
    try {
      await db.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    db.release(discard);
  }
}
