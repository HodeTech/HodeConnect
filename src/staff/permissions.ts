import type { Pool } from "pg";

// Letter grants apply to every column. Lists allow only the named columns.
const grants: Record<string, Record<string, string>> = {
  hc_panel: {
    install: "s",
    person: "s",
    eligible: "s",
    member: "siu",
    invitation: "siu",
    operation: "si u:state,result",
    sessions: "siud",
    challenge: "siud",
    throttle: "siud",
    event: "si",
    creation: "s",
    application: "si u:anchor,revision,phase,updated",
    proposal: "si",
  },
  hc_sync: {
    eligible: "sid",
    person:
      "s i:issuer,subject,label,factor,auth_stamp u:label,enabled,factor,since,auth_stamp",
    member: "s u:status,revision",
    invitation: "s u:status,revision",
    sessions: "d s:person,scope",
    install: "s i:issuer,generation,synced,sequence u:synced,sequence",
    operation: "s u:state",
    event: "i",
    creation: "sid",
  },
  hc_archive: { event: "s", archived: "s i:seq", install: "- s:generation" },
};
function matches(rule: string, column: string, actual: string) {
  const [all, ...partial] = rule.split(" ");
  const allowed = partial
    .filter((x) => x.slice(2).split(",").includes(column))
    .map((x) => x[0])
    .join("");
  return [..."siud"].every(
    (p) => actual.includes(p) === (all + allowed).includes(p),
  );
}
export async function verifyStaff(pool: Pool, role: string) {
  const expected = grants[role];
  if (!expected) throw new Error("Unknown staff role");
  const { rows } = await pool.query(
    `select c.relname as name, a.attname as col,
    concat(case when has_column_privilege(c.oid,a.attnum,'SELECT') then 's' end,
      case when has_column_privilege(c.oid,a.attnum,'INSERT') then 'i' end,
      case when has_column_privilege(c.oid,a.attnum,'UPDATE') then 'u' end,
      case when has_table_privilege(c.oid,'DELETE') then 'd' end) as rights,
    current_user=$1 and c.relowner='hm_migrator'::regrole and not has_schema_privilege('staff','CREATE')
    and not has_table_privilege(c.oid,'TRUNCATE,TRIGGER,REFERENCES')
    and has_function_privilege('staff.seed_member(text,text,text,staff.staff_role)','EXECUTE')=($1='hc_sync')
    and (c.relname not in ('application','proposal') or (c.relrowsecurity and c.relforcerowsecurity and exists(
      select from pg_policy p where p.polrelid=c.oid and p.polname='visible')))
    and (c.relname not in ('member','invitation') or exists(
      select from pg_trigger t where t.tgrelid=c.oid and t.tgname='restrict_sync'
        and t.tgenabled='O' and t.tgfoid='staff.check_revocation()'::regprocedure))
    as safe
    from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
    where c.relnamespace='staff'::regnamespace and c.relkind in ('r','v','p','m')`,
    [role],
  );
  const names = new Set(rows.map((x) => x.name));
  if (
    Object.keys(expected).some((x) => !names.has(x)) ||
    rows.some(
      (x) => !x.safe || !matches(expected[x.name] ?? "", x.col, x.rights),
    )
  )
    throw new Error("Staff grants or schema mismatch");
}
