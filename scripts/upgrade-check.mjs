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
      "reset role; delete from hm_message where scope='upgrade'; insert into hm_stream(scope,key_check,sequence) values('legacy','check',1); set role hm_migrator",
    );
    await db.query(migration);
    // Exercise the owner step with FORCE RLS still in effect. A disabled
    // profile without sharedSafety keeps the legacy false value.
    await db.query("begin");
    for (const [scope, safety] of [
      ["upgrade", true],
      ["legacy", false],
    ]) {
      await db.query("select set_config('hodemail.scope',$1,true)", [scope]);
      const result = await db.query(
        "update public.hm_stream set safety=$2 where scope=$1 returning scope,safety",
        [scope, safety],
      );
      assert.deepEqual(result.rows, [{ scope, safety }]);
    }
    await db.query("commit");
    await db.query(`reset role;
    delete from hm_stream where scope='upgrade';
    insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,payload)
      values ('legacy','id','i','f','r','local','alerts',2,'queued',1,now(),now(),now(),now()+interval '5 minutes',decode('abcd','hex'));
    insert into hm_event values('legacy',1,now(),'{}');
    set role hm_migrator`);
    // Backfill more than the former monitoring cutoff before the upgrade.
    await db.query(`insert into hm_private.attempt
      select 'history','att'||n,'msg'||n,'alerts',now()-interval '45 days',
        array['application/history'],'{"currency":"USD"}',1,110
      from generate_series(1,50001) n;
      insert into hm_private.resolution select attempt,'release',created
      from hm_private.attempt where scope='history'`);
    await db.query(isolation);
    await db.query("select set_config('hodemail.scope','history',false)");
    assert.equal(
      (
        await db.query(
          "select attempts::int n from hm_private.totals where scope='history'",
        )
      ).rows[0].n,
      50001,
    );
    assert.deepEqual(
      (
        await db.query(
          "select ledger->'release' released,daily from hm_window()",
        )
      ).rows[0],
      { released: { micros: 0, attempts: 0 }, daily: 0 },
    );
    await db.query(`begin;
      insert into hm_private.attempt values ('history','future','future','alerts',now()+interval '1 hour',array['application/history'],'{"currency":"USD"}',1,110);
      insert into hm_private.usage select 'application/history',now()-interval '50 hours','u'||n from generate_series(1,2001) n;
      insert into hm_private.usage values ('application/history',now()-interval '23 hours','recent')`);
    assert.equal(
      (await db.query("select ledger from hm_window()")).rows[0].ledger,
      null,
    );
    assert.equal((await db.query("select hm_prune_usage() n")).rows[0].n, 2000);
    assert.equal((await db.query("select hm_prune_usage() n")).rows[0].n, 1);
    assert.equal(
      (await db.query("select count(*)::int n from hm_private.usage")).rows[0]
        .n,
      1,
    );
    await db.query("rollback");
    await db.query("select set_config('hodemail.scope','legacy',false)");
    assert.equal(
      (
        await db.query(
          "select 1 from hm_message m join hm_stream s using(scope) where m.payload=decode('abcd','hex') and m.payload_version=0 and s.payload_version=0 and s.sequence=1 and m.intent='i'",
        )
      ).rowCount,
      1,
    );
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
    for (const [login, role, grant] of [
      ["hm_api", "api", "select(fingerprint)"],
      ["hm_api", "api", "select(scope)"],
      ["hm_inbox", "intake", "select(safety_tags)"],
      ["hm_inbox", "intake", "update(state)"],
      ["hm_worker", "worker", "update(tries)"],
    ]) {
      await db.query(`rollback; begin; set local role ${login}`);
      await verifyRuntime(db, role);
      await db.query(
        `reset role; revoke ${grant} on hm_message from ${login}; set local role ${login}`,
      );
      await assert.rejects(verifyRuntime(db, role));
    }
    await db.query("rollback; begin; set local role hm_inbox");
    await verifyRuntime(db, "intake");
    await db.query(
      "reset role; revoke update(route,epoch) on hm_intake from hm_inbox; set local role hm_inbox",
    );
    await assert.rejects(verifyRuntime(db, "intake"));
  } finally {
    await db.query("rollback");
    db.release(true);
  }
}
