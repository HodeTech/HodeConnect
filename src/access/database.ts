import type { Pool, PoolClient } from "pg";
export async function verifyRuntime(pool: Pool | PoolClient) {
  const result = await pool.query<{
    safe: boolean;
  }>(`select not (rolsuper or rolbypassrls) and
   (select bool_and(row_security_active(oid)) and count(*)=9 from pg_class
   where relnamespace='public'::regnamespace and relname in ('hm_message','hm_stream','hm_event','hm_evidence','hm_suppression','hm_control','hm_catalog_revision','hm_review','hm_attempt_receipt'))
   and has_table_privilege('public.hm_attempt_receipt','SELECT') and has_table_privilege('public.hm_attempt_receipt','INSERT')
   and has_table_privilege('public.hm_ledger','SELECT')
   and has_table_privilege('public.hm_review','SELECT')
   and has_table_privilege('public.hm_review','INSERT')
   and (select count(*)=4 and bool_and(has_function_privilege(oid,'EXECUTE')) from pg_proc
    where pronamespace='public'::regnamespace and proname in ('hm_safety','hm_resolve','hm_reserve','hm_lock_limits'))
   and has_table_privilege('public.hm_catalog_revision','SELECT')
   and has_table_privilege('public.hm_catalog_revision','INSERT')
   and not has_any_column_privilege('public.hm_catalog_revision','UPDATE')
   and not has_table_privilege('public.hm_catalog_revision','DELETE,TRUNCATE')
   and has_table_privilege('public.hm_control','SELECT')
   and not has_any_column_privilege('public.hm_control','INSERT,UPDATE')
   and not has_table_privilege('public.hm_control','DELETE,TRUNCATE') safe
   from pg_roles where rolname=current_user`);
  if (!result.rows[0]?.safe) throw Error();
  await pool.query(
    "select trace_parent,evidence_route,content_pin,safety_tags from public.hm_message limit 0",
  );
}
