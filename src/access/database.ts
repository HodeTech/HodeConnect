import type { Pool, PoolClient } from "pg";

// The caller supplies only a role name through current_user. The scoped
// predicates below must match the canonical migration on supported PostgreSQL.
export const isolatedRole = `
  not(rolsuper or rolbypassrls or rolinherit or rolcreaterole or rolcreatedb or rolreplication)
  and not exists(select 1 from pg_auth_members where member=current_user::regrole)
  and not has_schema_privilege('hm_private','USAGE,CREATE')
  and not has_schema_privilege('public','CREATE')
  and not exists(select 1 from pg_class where relnamespace='hm_private'::regnamespace
    and (relowner=current_user::regrole or (relkind in ('r','v','p') and
      (has_any_column_privilege(oid,'SELECT,UPDATE,INSERT,REFERENCES') or has_table_privilege(oid,'DELETE,TRUNCATE,TRIGGER')))))
  and not exists(select 1 from pg_proc where pronamespace='hm_private'::regnamespace
    and (proowner=current_user::regrole or has_function_privilege(oid,'EXECUTE')))
  and (select count(*)=14 and bool_and(row_security_active(c.oid) and c.relforcerowsecurity
    and c.relowner<>current_user::regrole and
    (select count(*)=1 and bool_and(polname='isolate' and polcmd='*' and polpermissive and polroles='{0}'
     and pg_get_expr(polqual,polrelid) is not distinct from $policy$(scope = current_setting('hodeconnect.scope'::text, true))$policy$
     and pg_get_expr(polwithcheck,polrelid) is not distinct from $policy$(scope = current_setting('hodeconnect.scope'::text, true))$policy$)
     from pg_policy where polrelid=c.oid))
   from pg_class c where relnamespace='public'::regnamespace and relname in
   ('hm_message','hm_stream','hm_event','hm_evidence','hm_suppression','hm_control','hm_catalog_revision',
    'hm_review','hm_attempt_receipt','hm_key','hm_gate','hm_intake','hm_template_version','hm_template_change'))`;

export type Runtime = "api" | "worker" | "intake" | "combined";
export async function verifyRuntime(
  pool: Pool | PoolClient,
  role: Runtime = "combined",
) {
  const combined = role === "combined",
    api = combined || role === "api",
    worker = combined || role === "worker",
    intake = combined || role === "intake";
  const result = await pool.query<{ safe: boolean }>(
    `
 select ${isolatedRole}
   and ($5::text is null or current_user=$5)
   and exists(select 1 from pg_trigger where tgrelid='public.hm_message'::regclass and tgname='guard_message' and tgenabled='O')
   and has_table_privilege('public.hm_stream','SELECT')
   and has_any_column_privilege('public.hm_control','SELECT')=($1 or $2)
   and has_column_privilege('public.hm_control','ticket','SELECT')=($1 and $2)
   and has_table_privilege('public.hm_gate','SELECT')=$2
   and not has_function_privilege('public.hm_lease(integer,text,timestamptz,boolean)','EXECUTE')
   and has_table_privilege('public.hm_key','SELECT')=($1 or $2)
   and has_table_privilege('public.hm_intake','SELECT')=($2 or $3)
   and has_column_privilege('public.hm_stream','sequence','UPDATE')
   and has_column_privilege('public.hm_stream','payload_version','UPDATE')=$1
   and has_column_privilege('public.hm_stream','catalog_generation','UPDATE')=$1
   and has_column_privilege('public.hm_stream','catalog_digest','UPDATE')=$1
   and has_column_privilege('public.hm_stream','floor','UPDATE')=$2
   and has_table_privilege('public.hm_stream','INSERT')=$1
   and has_table_privilege('public.hm_event','INSERT')
   and has_table_privilege('public.hm_event','SELECT')=($1 or $2)
   and has_table_privilege('public.hm_event','DELETE')=$2
   and has_table_privilege('public.hm_suppression','SELECT')=($1 or $2)
   and has_table_privilege('public.hm_evidence','SELECT')=$3
   and has_column_privilege('public.hm_message','payload','UPDATE')
   and has_column_privilege('public.hm_message','attempt','UPDATE')=($2 or $3)
   and has_column_privilege('public.hm_message','receipt','UPDATE')=($2 or $3)
   and has_column_privilege('public.hm_message','tries','UPDATE')=$2
   and has_column_privilege('public.hm_message','due','UPDATE')=$2
   and has_column_privilege('public.hm_message','payload_version','UPDATE')=$2
   and has_column_privilege('public.hm_message','route','UPDATE')=($1 and $2)
   and has_any_column_privilege('public.hm_intake','UPDATE')=$4
   and has_column_privilege('public.hm_intake','route','UPDATE')=$4
   and has_column_privilege('public.hm_intake','epoch','UPDATE')=$4
   and has_column_privilege('public.hm_intake','healthy','UPDATE')=$4
   and has_table_privilege('public.hm_catalog_revision','SELECT')=$1
   and has_column_privilege('public.hm_template_version','actor','SELECT')=$1
   and not exists(select 1 from unnest(array['scope','id','version','base','definition','created_at']) col
     where has_column_privilege('public.hm_template_version',col,'SELECT')<>($1 or $2))
   and has_table_privilege('public.hm_template_change','SELECT')=$1
   and has_table_privilege('public.hm_template_change','INSERT')=$1
   and has_table_privilege('public.hm_template_version','INSERT')=$1
   and has_column_privilege('public.hm_message','template_id','SELECT')=($1 or $2)
   and has_column_privilege('public.hm_message','template_version','SELECT')=($1 or $2)
   and has_column_privilege('public.hm_message','base_pin','SELECT')=($1 or $2)
   and has_column_privilege('public.hm_message','base_pin','UPDATE')=($1 and $2)
   and has_column_privilege('public.hm_message','template_id','UPDATE')=($1 and $2)
   and has_column_privilege('public.hm_message','template_version','UPDATE')=($1 and $2)
   and ($1 or not (has_any_column_privilege('public.hm_template_change','SELECT,INSERT')
     or has_any_column_privilege('public.hm_template_version','INSERT')
     or (not $2 and has_any_column_privilege('public.hm_template_version','SELECT'))))
   and has_table_privilege('public.hm_catalog_revision','INSERT')=$1
   and has_table_privilege('public.hm_key','INSERT')=$1
   and has_any_column_privilege('public.hm_message','INSERT')=$1
   and has_table_privilege('public.hm_message','INSERT')=$1
   and has_column_privilege('public.hm_message','state','UPDATE')
   and has_column_privilege('public.hm_message','changed','UPDATE')
   and has_column_privilege('public.hm_message','revision','UPDATE')
   and has_column_privilege('public.hm_message','content_revoked','UPDATE')=$1
   and has_column_privilege('public.hm_message','fingerprint','SELECT')=($1 or $2)
   and has_column_privilege('public.hm_message','safety_tags','SELECT')=($2 or $3)
   and has_column_privilege('public.hm_message','payload','SELECT')=$2
   and has_table_privilege('public.hm_message','DELETE')=$2
   and has_table_privilege('public.hm_evidence','INSERT')=$3
   and has_table_privilege('public.hm_suppression','INSERT')=$3
   and has_any_column_privilege('public.hm_intake','INSERT')=$4
   and has_column_privilege('public.hm_intake','scope','INSERT')=$4
   and has_column_privilege('public.hm_intake','route','INSERT')=$4
   and has_column_privilege('public.hm_intake','epoch','INSERT')=$4
   and has_column_privilege('public.hm_intake','healthy','INSERT')=$4
   and has_table_privilege('public.hm_ledger','SELECT')=($2 or $3)
   and has_table_privilege('public.hm_attempt_receipt','SELECT')=($2 or $3)
   and has_table_privilege('public.hm_attempt_receipt','INSERT')=($2 or $3)
   and has_table_privilege('public.hm_review','SELECT')=($2 or $3)
   and has_table_privilege('public.hm_review','INSERT')=($2 or $3)
   and has_column_privilege('public.hm_message','safety_tags','UPDATE')=($1 and $2)
   and (select count(*)=11 and bool_and(prosecdef and proowner=(select nspowner from pg_namespace where nspname='hm_private')
    and proconfig is not distinct from array['search_path=pg_catalog'] and has_function_privilege(oid,'EXECUTE')=case
    when proname='hm_lease' then false when proname='hm_check' then $1 or $2 when proname in ('hm_trust','hm_publish') then $1
    when proname='hm_safety' then $3 when proname='hm_resolve' then $2 or $3 else $2 end)
    from pg_proc where pronamespace='public'::regnamespace and proname in
    ('hm_check','hm_trust','hm_publish','hm_policies','hm_lease','hm_window','hm_prune_usage','hm_safety','hm_resolve','hm_reserve','hm_lock_limits'))
   and not exists(select 1 from unnest(array['hm_control','hm_gate','hm_catalog_revision','hm_template_change','hm_template_version','hm_key','hm_review','hm_attempt_receipt','hm_evidence','hm_suppression']) tbl
    where has_any_column_privilege('public.'||tbl,'UPDATE')
     or has_table_privilege('public.'||tbl,'DELETE,TRUNCATE')
     or (tbl in ('hm_control','hm_gate') and has_any_column_privilege('public.'||tbl,'INSERT')))
    safe from pg_roles where rolname=current_user`,
    [
      api,
      worker,
      intake,
      role === "intake",
      combined ? null : role === "intake" ? "hm_inbox" : "hm_" + role,
    ],
  );
  if (!result.rows[0]?.safe) throw Error("Unexpected runtime grants");
  await pool.query(
    "select scope,id,profile,state,revision,admitted,changed,due,deadline,reference,trace_parent,recipient,payload_version from public.hm_message limit 0",
  );
  if (api || worker)
    await pool.query(
      "select scope,revision,action,credential_id from public.hm_control limit 0",
    );
  if (api)
    await pool.query(
      "select intent,fingerprint,content_pin,content_revoked from public.hm_message limit 0",
    );
  if (worker || intake)
    await pool.query(
      "select attempt,receipt,tries,route,evidence_route,safety_tags from public.hm_message limit 0",
    );
  if (worker)
    await pool.query(
      "select priority,payload,content_pin,content_revoked from public.hm_message limit 0",
    );
}

// pg-pool handles idle errors. A checked-out Client can emit a separate
// error between queries, including after the server aborts a transaction.
// Listen for the connection lifetime, with no per-checkout accumulation.
export function observeConnectionLoss(pool: Pool, report: () => void) {
  pool.on("connect", (client) => client.on("error", report));
  pool.on("error", report);
}
