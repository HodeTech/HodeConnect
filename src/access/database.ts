import type { Pool, PoolClient } from "pg";

// The caller supplies only a role name through current_user. The scoped
// predicates below must match the canonical migration on supported PostgreSQL.
export const isolatedRole = `
  not(rolsuper or rolbypassrls or rolinherit or rolcreaterole or rolcreatedb or rolreplication)
  and not exists(select 1 from pg_auth_members where member=current_user::regrole)
  and not has_database_privilege(current_database(),'CREATE,CONNECT WITH GRANT OPTION,TEMP WITH GRANT OPTION')
  and not has_schema_privilege('hm_private','USAGE,CREATE')
  and not has_schema_privilege('public','CREATE')
  and not exists(select 1 from pg_class where relnamespace='hm_private'::regnamespace
    and (relowner=current_user::regrole or (relkind in ('r','v','p') and
      (has_any_column_privilege(oid,'SELECT,UPDATE,INSERT,REFERENCES') or has_table_privilege(oid,'DELETE,TRUNCATE,TRIGGER')))))
  and not exists(select 1 from pg_proc where pronamespace='hm_private'::regnamespace
    and (proowner=current_user::regrole or has_function_privilege(oid,'EXECUTE')))
  and (select count(*)=22 and bool_and(row_security_active(c.oid) and c.relforcerowsecurity
    and c.relowner<>current_user::regrole and
    (select count(*)=1 and bool_and(polname='isolate' and polcmd='*' and polpermissive and polroles='{0}'
     and pg_get_expr(polqual,polrelid) is not distinct from $policy$(scope = current_setting('hodeconnect.scope'::text, true))$policy$
     and pg_get_expr(polwithcheck,polrelid) is not distinct from $policy$(scope = current_setting('hodeconnect.scope'::text, true))$policy$)
     from pg_policy where polrelid=c.oid))
   from pg_class c where relnamespace='public'::regnamespace and relname in
   ('hm_route','hm_webhook','hm_design','hm_submission','hm_rules','hm_asset','hm_probe','hm_binding','hm_message','hm_stream','hm_event','hm_evidence','hm_suppression','hm_control','hm_catalog_revision',
    'hm_review','hm_attempt_receipt','hm_key','hm_gate','hm_intake','hm_template_version','hm_template_change'))`;

export type Runtime = "api" | "worker" | "intake" | "combined";
type Role = Runtime | "platform" | "operator" | "reports";
type Permissions = [
  select?: string,
  insert?: string,
  update?: string,
  remove?: boolean,
];

// Each position is a privilege. A star denotes every column, empty denies it.
// Compare effective grants (including PUBLIC), not the text of GRANT statements.
function permissions(role: Role): Record<string, Permissions> {
  if (role === "platform")
    return {
      binding: [
        "*",
        "scope generation digest authority pair epoch revision proposal expires mode monthly identities route identity_context after_stop registry flexible provider_observed continuity",
      ],
      gate: ["*"],
      control: ["scope action revision credential_id"],
      probe: ["scope generation credential certificate completed"],
    };
  if (role === "reports")
    return {
      message: [
        "scope id state profile revision admitted changed due attempt initial_due acknowledged_at deadline cancel_requested",
      ],
      route_health: ["*"],
      route: ["scope profile revision target plan recorded"],
      webhook: ["scope received results"],
      usage_message: ["*"],
      stream: ["scope history_from last_api_at last_feed_at"],
      rules: ["*"],
      evidence: ["scope message_id kind occurred_at received_at"],
      review: ["scope attempt"],
      template_version: ["scope id base version"],
      template_change: ["scope id revision active"],
      ledger: ["scope attempt message_id created tariff micros outcome"],
      intake: ["scope route epoch checked healthy"],
    };
  if (role === "operator")
    return {
      route_health: ["*"],
      route: ["*", "scope profile revision target plan actor operation"],
      rules: ["*", "*"],
      asset: [],
      stream: ["scope"],
      probe: ["*", "scope generation credential certificate"],
      binding: [
        "scope generation revision proposal identities mode route after_stop expires recorded monthly registry epoch identity_context pair digest flexible",
      ],
      control: ["*", "scope revision action ticket credential_id"],
    };
  return runtimePermissions(role);
}
function providerPermissions(
  all: boolean,
  reader: boolean,
  inbox: boolean,
): Record<string, Permissions> {
  let route: Permissions = [],
    webhook: Permissions = [];
  if (reader) route = [all ? "*" : "scope profile revision target plan"];
  if (inbox)
    webhook = all
      ? ["*", "*", "", true]
      : ["*", "scope request_hash payload_hash results"];
  return { route, webhook, route_health: reader ? ["*"] : [] };
}
function runtimePermissions(role: Role): Record<string, Permissions> {
  const all = role === "combined",
    api = all || role === "api",
    worker = all || role === "worker",
    inbox = all || role === "intake";
  const read = api || worker ? "*" : "",
    create = api ? "*" : "",
    upload = api ? "scope id expires payload version created" : "",
    settlement = worker || inbox;
  const catalog: Permissions = api ? ["*", "*"] : [],
    evidence: Permissions = settlement ? ["*", "*"] : [];
  return {
    stream: [
      "*",
      create,
      [
        "sequence",
        api
          ? "catalog_generation catalog_digest payload_version messaging_revision messaging_pin last_api_at last_feed_at"
          : "",
        worker ? "floor" : "",
      ].join(" "),
    ],
    ...auxiliary(role, api, worker),
    ...providerPermissions(all, api || worker, inbox),
    submission: [read, create, "", worker],
    design: [read, create],
    asset: assetPermissions(all, worker, read, upload),
    rules: [read, all ? "*" : ""],
    probe: api ? ["*", "", "opened completed"] : [],
    template_change: catalog,
    catalog_revision: catalog,
    gate: worker ? ["*"] : [],
    event: [read, "*", "", worker],
    delivery: api ? ["scope id cancel_requested state accepted delivered"] : [],
    message: messagePermissions(api, worker, all),
    suppression: [read, inbox ? "*" : ""],
    ledger: settlement ? ["*"] : [],
    attempt_receipt: evidence,
    review: evidence,
  };
}

function assetPermissions(
  all: boolean,
  worker: boolean,
  read: string,
  upload: string,
): Permissions {
  return [
    worker && !all ? "scope id state expires version created" : read,
    all ? "*" : upload,
    all ? "state" : "",
    worker,
  ];
}
function messagePermissions(
  api: boolean,
  worker: boolean,
  all: boolean,
): Permissions {
  const read =
    "scope id state profile revision admitted changed due deadline reference trace_parent recipient payload_version";
  const change = "state changed revision payload";
  let update = change + " receipt attempt";
  if (api) update = change + " content_revoked cancel_requested";
  if (worker)
    update =
      change + " payload_version tries attempt receipt due acknowledged_at";
  if (all) update = "*";
  const extra = api
    ? " v2 cancel_requested template_id template_version base_pin intent fingerprint content_pin content_revoked"
    : " attempt receipt route evidence_route tries safety_tags";
  return [worker ? "*" : read + extra, api ? "*" : "", update, worker];
}
function auxiliary(
  role: Role,
  api: boolean,
  worker: boolean,
): Record<string, Permissions> {
  const tables: Record<string, Permissions> = {};
  if (role !== "intake") tables.binding = ["*"];
  if (role !== "intake")
    tables.control = [
      role === "combined" ? "*" : "scope action revision credential_id",
    ];
  if (worker) {
    tables.template_version = ["scope id version base definition created_at"];
    tables.key = ["*"];
    tables.intake = ["*"];
  }
  if (api) {
    tables.template_version = ["*", "*"];
    tables.key = ["*", "*"];
  }
  if (role === "intake") {
    tables.intake = ["*", "scope route epoch healthy", "epoch healthy"];
    tables.evidence = [
      "*",
      "scope route event_key message_id kind attempt occurred_at",
    ];
  }
  if (role === "combined") tables.evidence = ["*", "*"];
  return tables;
}
const routines: Record<string, Role[]> = {
  "hm_check(text[])": ["api", "worker"],
  "hm_trust(text[],text)": ["api"],
  "hm_publish(jsonb,boolean)": ["api"],
  "hm_policies(jsonb)": ["worker"],
  "hm_lease(integer,text,timestamptz,boolean)": ["platform"],
  "hm_budget()": ["api"],
  "hm_rule_usage(jsonb,text,boolean,integer,text,text)": ["reports"],
  "hm_window()": ["worker"],
  "hm_prune_usage()": ["worker"],
  "hm_record_tls(text,integer,text,boolean,boolean)": ["worker"],
  "hm_prune_webhooks()": ["worker"],
  "hm_safety(text[],boolean)": ["intake"],
  "hm_resolve(text,text,text,timestamptz)": ["worker", "intake"],
  "hm_reserve(text,text,text,text,timestamptz,jsonb,jsonb,integer,bigint)": [
    "worker",
  ],
  "hm_lock_limits(jsonb)": ["worker"],
};

export const bindingGuard = `exists(select 1 from pg_trigger where tgrelid='public.hm_binding'::regclass and tgname='order_binding' and tgfoid='public.hm_order_binding()'::regprocedure and tgtype=7 and tgenabled='O')`;
export async function verifyPrivileges(pool: Pool | PoolClient, role: Role) {
  const grants = permissions(role);
  const login = role === "intake" ? "hm_inbox" : "hm_" + role;
  const functions = Object.entries(routines).map(([name, roles]) => ({
    name: "public." + name,
    allowed:
      role === "combined"
        ? roles.some((r) => r !== "platform" && r !== "reports")
        : roles.includes(role),
  }));
  // Installed with the staff reporting role only. All other roles must lack EXECUTE.
  if (role === "reports")
    functions.push({
      name: "public.hm_trace(text,text[],integer,text)",
      allowed: true,
    });
  const result = await pool.query<{ safe: boolean }>(
    `
 with expected as (select to_regprocedure(name) oid, allowed from jsonb_to_recordset($1::jsonb) as x(name text,allowed boolean)),
 relation as (select oid, $2::jsonb->substr(relname,4) perms from pg_class
  where relnamespace='public'::regnamespace and relkind in ('r','p','v','m','f') and left(relname,3)='hm_')
 select ` +
      isolatedRole +
      ` and ($3::text is null or current_user=$3)
 and exists(select from pg_constraint where conrelid='public.hm_route'::regclass and conname='hm_route_kind' and contype='c' and convalidated)
 and exists(select from pg_class where relname='provider_tls' and relnamespace='hm_private'::regnamespace and relkind='r')
 and (select count(*)=4 from pg_index i join pg_class c on i.indexrelid=c.oid
   where c.relnamespace='public'::regnamespace and i.indisvalid and i.indisready
   and ((i.indrelid='public.hm_message'::regclass and c.relname in ('hm_zoho_wait','hm_recent_probes','hm_sender_trace'))
     or (i.indrelid='public.hm_webhook'::regclass and c.relname='hm_webhook_received')))
 and exists(select 1 from pg_attribute where attrelid='public.hm_message'::regclass
   and attname='v2' and atttypid='jsonb'::regtype and not attisdropped)
 and exists(select 1 from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
   where a.attrelid='public.hm_asset'::regclass and a.attname='state' and a.attnotnull
    and pg_get_expr(d.adbin,d.adrelid)=$state$'quarantine'::text$state$)
 and exists(select from pg_trigger t join pg_attribute a on a.attrelid=t.tgrelid and a.attnum=t.tgattr[0]
   join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
   join pg_proc f on f.oid=t.tgfoid
   where t.tgrelid='public.hm_message'::regclass and t.tgname='guard_cancel' and t.tgenabled='O' and t.tgtype=19
   and f.pronamespace='hm_private'::regnamespace and f.proname='guard_cancel'
   and a.attname='cancel_requested' and a.attnotnull and a.atttypid='boolean'::regtype and pg_get_expr(d.adbin,d.adrelid)='false')
 and (select count(*)=2 from pg_attribute where attrelid='public.hm_stream'::regclass and not attisdropped
   and attname in ('last_api_at','last_feed_at') and atttypid='timestamptz'::regtype)
 and (select count(*)=4 from pg_class where relnamespace='public'::regnamespace and relname in ('hm_delivery','hm_ledger','hm_usage_message','hm_route_health') and relkind='v'
   and reloptions = array['security_barrier=true']
   and relowner=(select nspowner from pg_namespace where nspname='hm_private'))
 and (select count(*)=6 from pg_attribute where attrelid=to_regclass('public.hm_delivery') and not attisdropped
   and ((attname in ('scope','id','state') and atttypid='text'::regtype)
    or (attname in ('accepted','delivered') and atttypid='timestamptz'::regtype)
    or (attname='cancel_requested' and atttypid='boolean'::regtype)))
 and not exists(select from pg_namespace n where n.nspname='staff' and (
    has_schema_privilege(n.oid,'CREATE') or (not $4 and $3 is distinct from 'hm_platform' and has_schema_privilege(n.oid,'USAGE'))
    or exists(select from pg_class c where c.relnamespace=n.oid and c.relkind in ('r','p','v','m','f') and (not $4 or c.relname<>'install') and
     (has_any_column_privilege(c.oid,'UPDATE,INSERT,REFERENCES') or has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER')
      or (has_any_column_privilege(c.oid,'SELECT') and not coalesce($3='hm_platform' and c.relname='requested',false))))))
 and (select count(*)=4 from pg_trigger t join pg_proc f on f.oid=t.tgfoid
   where t.tgenabled='O' and (
   (t.tgrelid='public.hm_binding'::regclass and t.tgname='verify_publication' and t.tgtype=7
    and f.pronamespace='hm_private'::regnamespace and f.proname='guard_publication')
   or (t.tgrelid='public.hm_gate'::regclass and t.tgname='order_gate' and t.tgtype=23 and t.tgfoid='public.hm_order_gate()'::regprocedure)
   or (t.tgrelid='public.hm_control'::regclass and t.tgname='order_control' and t.tgtype=7 and t.tgfoid='public.hm_order_control()'::regprocedure)
   or (t.tgrelid='public.hm_intake'::regclass and t.tgname='intake_time' and t.tgtype=23 and t.tgfoid='public.hm_intake_time()'::regprocedure)))
 and ${bindingGuard} and exists(select 1 from pg_trigger where tgrelid='public.hm_probe'::regclass and tgname='order_probe' and tgfoid='public.hm_order_probe()'::regprocedure and tgtype=19 and tgenabled='O') and exists(select 1 from pg_trigger where tgrelid='public.hm_message'::regclass and tgname='guard_message' and tgenabled='O' and tgtype=27
    and tgfoid=(select oid from pg_proc where pronamespace='hm_private'::regnamespace and proname='guard_message' and pronargs=0)
    and (select array_agg(attname::text order by attname) from pg_attribute where attrelid=tgrelid and attnum=any(tgattr))=array['payload','state'])
 and (select count(*)=3 from pg_trigger where tgenabled='O' and (
   (tgrelid='public.hm_message'::regclass and tgname='guard_delivery' and tgtype=27 and tgfoid=(select oid from pg_proc where pronamespace='hm_private'::regnamespace and proname='guard_delivery' and pronargs=0))
   or (tgrelid in ('public.hm_asset'::regclass,'public.hm_submission'::regclass) and tgname='guard_cleanup' and tgtype=11 and tgfoid=(select oid from pg_proc where pronamespace='hm_private'::regnamespace and proname='guard_cleanup' and pronargs=0))))
 and (select count(*)=4 from pg_constraint where convalidated and conrelid in
   ('hm_submission'::regclass,'hm_design'::regclass,'hm_rules'::regclass,'hm_asset'::regclass)
   and conname in ('hm_receipt_shape','hm_definition_shape','hm_rule_shape','hm_asset_key'))
 and exists(select from pg_index where indexrelid=to_regclass('public.hm_message_v2') and indisvalid and indisready)
 and (select count(*)=26 and bool_and(
   not has_table_privilege(oid,'TRUNCATE,TRIGGER,DELETE WITH GRANT OPTION') and not has_any_column_privilege(oid,'REFERENCES')
   and has_table_privilege(oid,'DELETE')=coalesce((perms->>3)::boolean,false)) from relation)
 and not exists(select 1 from relation r join pg_attribute a on a.attrelid=r.oid and a.attnum>0 and not a.attisdropped
  cross join (values ('SELECT',0),('INSERT',1),('UPDATE',2)) as p(priv,idx)
  where has_column_privilege(r.oid,a.attnum,p.priv || ' WITH GRANT OPTION') or has_column_privilege(r.oid,a.attnum,p.priv) is distinct from
    coalesce((r.perms->>p.idx)='*' or a.attname=any(string_to_array(r.perms->>p.idx,' ')),false))
 and not exists(select 1 from expected e left join pg_proc p on p.oid=e.oid
   where p.oid is null or not p.prosecdef or p.proowner<>(select nspowner from pg_namespace where nspname='hm_private')
    or p.proconfig is distinct from array['search_path=pg_catalog'] or has_function_privilege(p.oid,'EXECUTE WITH GRANT OPTION') or has_function_privilege(p.oid,'EXECUTE')<>e.allowed)
 and not exists(select 1 from pg_proc p where pronamespace='public'::regnamespace
    and (prosecdef or left(proname,3)='hm_') and has_function_privilege(p.oid,'EXECUTE')
    and not exists(select 1 from expected e where e.oid=p.oid and e.allowed))
 as safe from pg_roles where rolname=current_user`,
    [
      JSON.stringify(functions),
      grants,
      role === "operator" || role === "combined" ? null : login,
      role === "combined",
    ],
  );
  return result.rows[0]?.safe === true;
}

export async function verifyRuntime(
  pool: Pool | PoolClient,
  role: Runtime | "reports" = "combined",
) {
  const evidence = await pool.query(
    `select 1 from pg_attribute where ((attrelid='public.hm_evidence'::regclass and attname in ('occurred_at','received_at')) or (attrelid='public.hm_message'::regclass and attname in ('initial_due','acknowledged_at'))) and atttypid='timestamptz'::regtype and not attisdropped
    and exists(select 1 from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
      where d.adrelid='public.hm_evidence'::regclass and a.attname='received_at' and pg_get_expr(d.adbin,d.adrelid)='clock_timestamp()')
    and exists(select 1 from pg_index i where indexrelid=to_regclass('public.hm_evidence_received')
      and indrelid='public.hm_evidence'::regclass and indisvalid and indisready and indpred is null and indnkeyatts=2
      and pg_get_indexdef(indexrelid,1,true)='scope' and pg_get_indexdef(indexrelid,2,true)='received_at')`,
  );
  if (evidence.rowCount !== 4)
    throw new Error("Apply migration 010 before startup");
  if (!(await verifyPrivileges(pool, role)))
    throw new Error("Unexpected runtime grants");
}

// pg-pool handles idle errors. A checked-out Client can emit a separate
// error between queries, including after the server aborts a transaction.
// Listen for the connection lifetime, with no per-checkout accumulation.
export function observeConnectionLoss(pool: Pool, report: () => void) {
  pool.on("connect", (client) => client.on("error", report));
  pool.on("error", report);
}
