// Synthetic fixtures only, inside the disposable local PostgreSQL test container.
import assert from "node:assert/strict";
import { demonstration } from "./trial-fixture.mjs";
import { record, close, reconcile } from "./trial.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
import { spend, trialTarget } from "../../dist/src/platform/trial.js";
import { approved } from "./qualification.mjs";
import { transaction } from "../deploy.mjs";
export async function checkTrial(db, pool) {
  const c = demonstration(),
    { d, packet } = c;
  const { app } = approved(packet, c, c.now);
  const grant = {
    inventory: d.inventory,
    operation: d.operation,
    until: d.until,
  };
  const attemptId = "att_" + "b".repeat(24),
    mail = { ...c.mail, attemptId };
  const scope = d.scope;
  const setup = async (conn, role) => {
    await conn.query("set role " + role);
    await conn.query("select set_config('hodeconnect.scope',$1,false)", [
      scope,
    ]);
  };
  const change = async (p) =>
    db.query(
      "insert into hc_control.changes(generation,operation,digest,phase) values($1,$2,$3,'committed')",
      [p.decision.generation, p.decision.operation, h(p.decision)],
    );
  await db.query(
    "create schema hc_release;create table hc_release.log(sequence int,status text,decision jsonb);grant usage on schema hc_release to hm_migrator;grant select on hc_release.log to hm_migrator",
  );
  await db.query("insert into hc_release.log values(1,'observed',$1)", [
    c.release,
  ]);
  await change(c.empty);
  await change(c.installed);
  await db.query("insert into hm_stream(scope,key_check) values($1,'sample')", [
    scope,
  ]);
  await db.query(
    "insert into hm_gate(scope,route,epoch,valid_until,enabled) values($1,$2,1,now()+interval '180 seconds',true)",
    [scope, d.route],
  );
  await db.query(
    `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
 values($1,$2,'i','f','r','route','alerts',2,'queued',1,now(),now(),now(),now()+interval '6 minutes')`,
    [scope, d.message],
  );
  const other = await pool.connect();
  try {
    await setup(db, "hm_migrator");
    const install = (ctx) =>
      transaction(db, () => record(db, packet, ctx, Date.now()));
    await assert.rejects(install({ ...c, head: c.headFor(c.empty) }));
    await install(c);
    await assert.rejects(install(c), { code: "23505" });
    await db.query("reset role");
    await db.query(
      "update hm_message set state='dispatching',attempt=$1 where scope=$2",
      [attemptId, scope],
    );
    await db.query(
      "insert into hm_private.attempt values($1,$2,$3,'alerts',now(),'{}','{}',1,51)",
      [scope, attemptId, d.message],
    );
    await setup(db, "hm_worker");
    await setup(other, "hm_worker");
    const tx = { db, epoch: 1 };
    assert.equal(await trialTarget(tx, grant), d.message);
    assert.equal(await trialTarget({ ...tx, epoch: 2 }, grant), null);
    await assert.rejects(db.query("select * from hc_control.trials"), {
      code: "42501",
    });
    const use = (t, body = mail) => spend(t, app, grant, attemptId, body);
    await assert.rejects(use(tx), { code: "P0002" });
    await db.query("reset role");
    await db.query("update hm_private.attempt set micros=50 where attempt=$1", [
      attemptId,
    ]);
    await setup(db, "hm_worker");
    await assert.rejects(
      use(tx, { ...mail, to: { address: "other@example.org" } }),
      { code: "P0002" },
    );
    await db.query("begin");
    await use(tx);
    await db.query("rollback");
    const outcomes = await Promise.allSettled([
      use(tx),
      use({ ...tx, db: other }),
    ]);
    assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(await trialTarget(tx, grant), null);
    await assert.rejects(use(tx));
    await setup(db, "hm_migrator");
    await close(db, d);
    await close(db, d);
    await db.query("reset role");
    await change(c.returned);
    const r = {
      approval: h(d),
      returned: h(c.returned.decision),
      attempt: attemptId,
      receipt: h("receipt"),
      micros: 50,
      recipientConfirmation: h(1),
      delivery: h(2),
      revocation: h(3),
      archive: h(4),
      zeroTraffic: h(5),
    };
    const finish = () =>
      reconcile(db, d, { ...c, head: c.headFor(c.returned) }, Date.now(), r);
    await assert.rejects(finish());
    await db.query(
      "insert into hm_private.resolution values($1,'debit',now())",
      [attemptId],
    );
    await db.query("insert into hm_attempt_receipt values($1,$2,$3,$4)", [
      scope,
      attemptId,
      d.route,
      r.receipt,
    ]);
    await db.query("update hm_message set state='delivered' where scope=$1", [
      scope,
    ]);
    await assert.rejects(finish());
    await db.query("update hm_gate set enabled=false where scope=$1", [scope]);
    await setup(db, "hm_migrator");
    assert.equal(await finish(), h(r));
    await db.query("reset role");
    await db.query("delete from hm_private.resolution where attempt=$1", [
      attemptId,
    ]);
    for (const table of [
      "hm_private.attempt",
      "hm_attempt_receipt",
      "hm_message",
      "hm_gate",
      "hm_stream",
      "hc_control.trials",
    ])
      await db.query("delete from " + table + " where scope=$1", [scope]);
    await db.query(
      "delete from hc_control.changes where generation<=3; drop table hc_release.log; drop schema hc_release;reset hodeconnect.scope",
    );
    console.log(
      "T129 · database trial spend, race, cost, closure and return verified",
    );
  } finally {
    other.release(true);
  }
}
