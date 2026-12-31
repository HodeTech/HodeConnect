// Synthetic fixtures only, inside the disposable local PostgreSQL test container.
import assert from "node:assert/strict";
import { demonstration } from "./trial-fixture.mjs";
import { record, close, reconcile } from "./trial.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
import { digest } from "../../dist/src/access/registry.js";
import { evidenceRoute } from "../../dist/src/messages/render.js";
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
  const change = async (p, at) =>
    db.query(
      "insert into hc_control.changes(generation,operation,digest,phase,updated) values($1,$2,$3,'committed',coalesce($4,clock_timestamp()))",
      [p.decision.generation, p.decision.operation, h(p.decision), at],
    );
  await db.query(
    "create schema hc_release;create table hc_release.log(sequence int,status text,decision jsonb,completed timestamptz);grant usage on schema hc_release to hm_migrator;grant select on hc_release.log to hm_migrator",
  );
  await db.query("insert into hc_release.log values(1,'observed',$1,$2)", [
    c.release,
    new Date(c.now - 4000),
  ]);
  await change(c.empty, new Date(c.now - 5000));
  await change(c.installed, new Date(c.now - 500));
  await db.query("insert into hm_stream(scope,key_check) values($1,'sample')", [
    scope,
  ]);
  await db.query(
    "insert into hm_gate(scope,route,epoch,valid_until,enabled) values($1,$2,1,now()+interval '180 seconds',true)",
    [scope, d.route],
  );
  const source = evidenceRoute(app);
  const submission = "sub_" + "x".repeat(24);
  await db.query(
    `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,v2,evidence_route)
 values($1,$2,'i','f','r','route','alerts',2,'queued',1,$3,$3,$3,$4,$5,$6)`,
    [
      scope,
      d.message,
      new Date(c.now - 100),
      mail.expiresAt,
      {
        mode: "direct",
        submission,
        provider: "ses",
        delivery: "provider",
        role: "to",
        index: 0,
        class: "notification",
      },
      source,
    ],
  );
  const other = await pool.connect();
  try {
    await setup(db, "hm_migrator");
    const install = (ctx) =>
      transaction(db, () => record(db, packet, ctx, Date.now()));
    await assert.rejects(install(c));
    await db.query("insert into hm_submission values($1,'i','f',$2,now())", [
      scope,
      {
        id: submission,
        recipients: [
          {
            role: "to",
            index: 0,
            messageId: d.message,
            state: "queued",
            revision: 1,
          },
        ],
      },
    ]);
    // The latest observed release must precede the empty target measurement.
    await db.query("reset role");
    await db.query("update hc_release.log set completed=$1", [
      new Date(c.now - 2500),
    ]);
    await setup(db, "hm_migrator");
    await assert.rejects(install(c));
    await db.query("reset role");
    await db.query("update hc_release.log set completed=$1", [
      new Date(c.now - 4000),
    ]);
    await setup(db, "hm_migrator");
    await assert.rejects(install({ ...c, head: c.headFor(c.empty) }));
    await assert.rejects(
      install({ ...c, head: c.headFor(c.installed, c.now - 750) }),
    );
    await assert.rejects(install({ ...c, head: c.signed(c.head.decision) }));
    await install(c);
    await assert.rejects(install(c), { code: "23505" });
    await db.query("reset role");
    await db.query(
      "update hm_message set state='dispatching',attempt=$1,tries=1 where scope=$2",
      [attemptId, scope],
    );
    await db.query(
      "insert into hm_private.attempt values($1,$2,$3,'alerts',now(),'{}','{}',1,$4)",
      [scope, attemptId, d.message, d.maximumMicros + 1],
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
    await db.query("update hm_private.attempt set micros=$2 where attempt=$1", [
      attemptId,
      d.maximumMicros,
    ]);
    await setup(db, "hm_worker");
    await assert.rejects(
      use(tx, { ...mail, to: { address: "other" + mail.to.address } }),
      { code: "P0002" },
    );
    await (
      await import("./worker-trial.test.mjs")
    ).checkOutcomes(db, scope, attemptId, c);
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
    const r = {
      approval: h(d),
      returned: h(c.returned.decision),
      attempt: attemptId,
      receipt: digest("receipt"),
      micros: d.maximumMicros,
      recipientConfirmation: h(1),
      delivery: h(2),
      revocation: h(3),
      archive: h(4),
      zeroTraffic: h(5),
    };
    await db.query(
      "insert into hm_private.resolution values($1,'debit',now())",
      [attemptId],
    );
    await db.query("insert into hm_attempt_receipt values($1,$2,$3,$4)", [
      scope,
      attemptId,
      source,
      r.receipt,
    ]);
    await db.query(
      "update hm_message set state='delivered',receipt='receipt' where scope=$1",
      [scope],
    );
    await setup(db, "hm_migrator");
    await db.query("update hm_gate set enabled=false where scope=$1", [scope]);
    await db.query(
      "insert into hm_control(scope,revision,action,ticket) values($1,1,'stop','TEST-1')",
      [scope],
    );
    await db.query(
      "insert into hm_evidence(scope,route,event_key,message_id,kind,attempt,occurred_at) values($1,$2,$3,$4,'delivered',$5,now())",
      [
        scope,
        source,
        digest(JSON.stringify([attemptId, "receipt", "delivered"])),
        d.message,
        attemptId,
      ],
    );
    await change(c.returned);
    const head = c.headFor(c.returned, Date.now());
    const finish = (delta = {}) =>
      reconcile(db, d, { ...c, head }, Date.now(), { ...r, ...delta });
    assert.equal(await finish(), h(r));
    // Start with a complete record and remove one piece of proof at a time.
    for (const sql of [
      "delete from hm_submission where scope=$1",
      "delete from hm_evidence where scope=$1",
      "update hm_evidence set attempt='wrong' where scope=$1",
      "update hm_evidence set route='other' where scope=$1",
      "update hm_evidence set received_at=clock_timestamp()+interval '1 second' where scope=$1",
      "update hm_message set receipt='other' where scope=$1",
      "update hm_message set tries=2 where scope=$1",
      "delete from hm_control where scope=$1",
      "update hm_gate set enabled=true,epoch=epoch+1 where scope=$1",
      "insert into hm_review(scope,attempt,reason) values($1,'unknown','receipt')",
      "update hc_control.trials set closed=null where scope=$1",
      "delete from hm_private.resolution where attempt in(select attempt from hc_control.trials where scope=$1)",
      `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
       values($1,'pending','second','f','r','route','alerts',2,'queued',1,now(),now(),now(),now()+interval '1 hour')`,
    ]) {
      await db.query("begin");
      try {
        assert.equal((await db.query(sql, [scope])).rowCount, 1);
        await assert.rejects(finish(), /Platform evidence mismatch/);
      } finally {
        await db.query("rollback");
      }
    }
    await assert.rejects(finish({ micros: r.micros - 1 }));
    await assert.rejects(finish({ receipt: h("receipt") }));
    await assert.rejects(finish({ revocation: r.archive }));
    await assert.rejects(finish({ recipientConfirmation: r.receipt }));
    assert.equal(await finish(), h(r));
    await db.query("reset role");
    await db.query("delete from hm_private.resolution where attempt=$1", [
      attemptId,
    ]);
    for (const table of [
      "hm_private.attempt",
      "hm_private.totals",
      "hm_attempt_receipt",
      "hm_control",
      "hm_submission",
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
