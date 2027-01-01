import assert from "node:assert/strict";
import { fingerprint } from "../../dist/src/platform/plan.js";
// Real PostgreSQL grants and RLS. Entire fixture, including login, rolls back.
export async function checkRenewal(db) {
  const scope = "test/renew/check/development";
  const digest = fingerprint("lease");
  const login = '"r-hc_0123456789abcdefabcd"';
  const verifier = login.replace("r-hc_", "c-hc_");
  await db.query("begin");
  try {
    await db.query(`create role ${login} login noinherit nosuperuser nobypassrls;
 create role ${verifier} login noinherit nosuperuser nobypassrls;
 grant usage on schema hc_control to ${login},${verifier};
 grant execute on function hc_control.confirm_lease to ${verifier};
 grant execute on function hc_control.renew_lease to ${login};
 insert into hc_control.changes(generation,operation,digest,phase) values(1,gen_random_uuid(),'${digest}','committed');
 insert into hc_control.renewals values('r-hc_0123456789abcdefabcd','${scope}','${digest}','${digest}',1,'${digest}','${digest}',0,now()+interval '1 minute');
 insert into hm_stream(scope,key_check) values('${scope}','synthetic');
 insert into hm_binding(scope,generation,digest,registry,identity_context,identities,route,authority,pair,epoch,revision,proposal,expires,mode,provider_observed,continuity)
 select '${scope}',n,case n when 1 then repeat('0',64) else '${digest}' end,'a','b','[]','ses-production','${digest}','${digest}',1,1,'${digest}',now()+interval '5 minutes',case n when 1 then 'check' else 'active' end,now(),'${digest}'
 from generate_series(1,2) n;
 insert into hm_intake(scope,route,epoch,healthy) values('${scope}','${digest}',1,true);
 insert into hm_gate(scope,route,epoch,valid_until,enabled) values('${scope}','${digest}',1,now()+interval '10 seconds',true);
 set local session authorization ${login};`);
    const deny = async (sql, code) => {
      await db.query("savepoint deny");
      await assert.rejects(db.query(sql), { code });
      await db.query("rollback to savepoint deny");
    };
    await deny("select * from hc_control.renewals", "42501");
    await deny("select * from hm_lease(2,repeat('a',64),now(),true)", "42501");
    const call = (from, to) =>
      `select * from hc_control.renew_lease('${digest}','${digest}',date_trunc('milliseconds',now())+interval '${from} seconds',date_trunc('milliseconds',now())+interval '${to} seconds','${digest}')`;
    const stage = (from, to) =>
      call(from, to).replace("renew_lease", "confirm_lease");
    const confirm = async (from, to) => {
      await db.query(
        `reset session authorization;set local session authorization ${verifier}`,
      );
      await deny(call(from, to), "42501");
      await deny("select * from hc_control.confirmations", "42501");
      assert.equal((await db.query(stage(from, to))).rowCount, 1);
      await db.query(
        `reset session authorization;set local session authorization ${login}`,
      );
    };
    await deny(stage(10, 20), "42501");
    await deny(
      call(10, 20)
        .replace("renew_lease", "check_lease")
        .replace(/\)$/, ",true)"),
      "42501",
    );
    await deny(call(10, 20), "P0001");
    const revoked = async (sql) => {
      await db.query("savepoint revoke_grant");
      await db.query("reset session authorization");
      await db.query(sql);
      await db.query("set local session authorization " + login);
      await deny(call(10, 20), "P0001");
      await db.query("rollback to savepoint revoke_grant");
    };
    await db.query(
      "reset session authorization;set local session authorization " + verifier,
    );
    await deny(stage(10, 11), "P0001");
    await db.query(
      "reset session authorization;set local session authorization " + login,
    );
    await confirm(10, 20);
    await revoked(
      "insert into hc_control.retired values('hc_0123456789abcdefabcd',1)",
    );
    await db.query(
      "savepoint delete_grant;reset session authorization;delete from hc_control.renewals",
    );
    assert.equal(
      (await db.query("select * from hc_control.confirmations")).rowCount,
      0,
    );
    await db.query("set local session authorization " + login);
    await deny(call(10, 20), "P0002");
    await db.query("rollback to savepoint delete_grant");
    await deny(call(10, 21), "P0001");
    await deny(
      call(10, 20).replace(/'[a-f0-9]+'\)$/, "repeat('a',64))"),
      "P0001",
    );
    await deny(call(10, 61), "P0001");
    const first = (await db.query(call(10, 20))).rows[0];
    assert.equal(first.digest, digest);
    assert.deepEqual(first.witness, {
      scope,
      head: [2, digest, "0"],
      stopped: null,
      revision: null,
    });
    assert.equal(first.enabled, true);
    assert.equal(first.mode, "active");
    assert.equal(first.generation, 2);
    assert.ok(first.valid_until > first.at_time);
    await deny(call(10, 25), "P0001");
    await deny(call(20, 30), "P0001");
    await confirm(20, 30);
    await db.query(
      `reset session authorization;update hc_control.confirmations set approved_at=clock_timestamp()-interval '30 seconds';set local session authorization ${login}`,
    );
    await deny(call(20, 30), "P0001");
    await confirm(20, 30);
    assert.equal((await db.query(call(20, 30))).rowCount, 1);
    await db.query(
      `reset session authorization;update hm_intake set healthy=false where scope='${scope}';set local session authorization ${login}`,
    );
    await deny(call(30, 40), "P0002");
  } finally {
    await db.query("rollback");
  }
}
