import { verifyLab } from "./upgrade-check.mjs";
// Only called on the freshly migrated disposable server in scripts/local.mjs.
// Fixed data shape isolates the admission and template read paths. No worker,
// evidence, delivery attempts or external destinations participate in this run.
export async function seed(db, nonce) {
  await verifyLab(db, nonce, "postgres");
  await db.query(`insert into hm_stream(scope,key_check)
 select 'bench/group/app'||n||'/development','fixture' from generate_series(0,99) n`);
  for (let i = 0; i < 100; i += 5) {
    await db.query(
      `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,v2)
  select 'bench/group/app'||k||'/development','m'||n,'i'||n,'fixture','r'||n,'fixture','alerts',3,'cancelled',2,
  now()- interval '250 seconds'*n,now(),now(),now(),jsonb_build_object('mode','direct','submission','s'||n,'senderProfile','alerts','class','notification')
  from generate_series($1::int,$1::int+4) k,generate_series(1,10000) n`,
      [i],
    );
  }
  await db.query("analyze hm_message");
}
