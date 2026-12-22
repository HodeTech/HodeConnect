import assert from "node:assert/strict";

// Only the synthetic test harness calls this, before any application exists.
export async function verifyUpgrade(admin, migration, isolation) {
  const db = await admin.connect();
  try {
    await db.query(`create role hm_migrator nosuperuser nobypassrls;
    grant create on database postgres to hm_migrator;
    grant create on schema public to hm_migrator;
    alter table hm_stream owner to hm_migrator;
    alter table hm_evidence owner to hm_migrator;
    alter table hm_message owner to hm_migrator;
    insert into hm_stream(scope,key_check) values('upgrade','check');
    insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
     values ('upgrade','id','i','f','r','local','alerts',2,'unknown',2,now(),now(),now(),now());
    set role hm_migrator`);
    await assert.rejects(db.query(migration), /Reconcile outstanding/);
    await db.query("rollback");
    assert(
      (
        await db.query(
          "select row_security_active('public.hm_message') enabled",
        )
      ).rows[0].enabled,
    );
    await db.query(
      "reset role; delete from hm_message where scope='upgrade'; delete from hm_stream where scope='upgrade'; set role hm_migrator",
    );
    await db.query(migration);
    await db.query(isolation);
    assert(
      (
        await db.query(
          "select row_security_active('public.hm_message') enabled",
        )
      ).rows[0].enabled,
    );
    await db.query("reset role");
  } finally {
    db.release(true);
  }
}

export async function verifyGrants(admin) {
  const { verifyRuntime } = await import("../dist/src/access/database.js");
  const db = await admin.connect();
  try {
    await db.query("begin; set local role hodemail");
    await verifyRuntime(db);
    await db.query(
      "reset role; revoke execute on function hm_reserve from hodemail; set local role hodemail",
    );
    await assert.rejects(verifyRuntime(db));
  } finally {
    await db.query("rollback");
    db.release(true);
  }
}
