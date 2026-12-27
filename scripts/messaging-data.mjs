import { verifyLab } from "./upgrade-check.mjs";
// Only called on the freshly migrated disposable server in scripts/local.mjs.
// Odd scopes mix direct and managed content, even scopes are direct only.
// Distinct per-scope profiles catch a stale or misrouted report that would
// otherwise have exactly the same totals. No worker or real data is used.
export async function seed(db, nonce) {
  await verifyLab(db, nonce, "postgres");
  await db.query(`insert into hm_stream(scope,key_check)
 select 'bench/group/app'||n||'/development','fixture' from generate_series(0,99) n`);
  for (let i = 0; i < 100; i += 5) {
    await db.query(
      `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,v2)
  select 'bench/group/app'||k||'/development','m'||n,'i'||n,'fixture','r'||n,'fixture','alerts',3,'cancelled',2,
  now()- interval '250 seconds'*n,now(),now(),now(),
  jsonb_build_object('submission','sub_'||lpad(n::text,24,'0'),'senderProfile','sender-'||k,'class','notification')
    || case when k%2=1 and n%2=0 then jsonb_build_object('mode','template','key','report-'||((n/2)%10),
      'contractVersion',1,'contentVersion',1+2*((n/20)%2),'resolvedLocale',case when (n/40)%2=0 then 'en' else 'tr' end)
    else '{"mode":"direct"}'::jsonb end
  from generate_series($1::int,$1::int+4) k,generate_series(1,10000) n`,
      [i],
    );
  }
  await db.query("analyze hm_message");
}
