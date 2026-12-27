import assert from "node:assert/strict";
import { v1Namespace } from "../dist/src/shared/protocol.js";
const previousScope = v1Namespace + ".scope";

// The harness supplies a fresh nonce both to postgres at startup and to
// its children. A loopback address alone could be a forwarded connection.
export async function verifyLab(db, nonce, login) {
  assert(
    typeof nonce === "string" && /^[a-f0-9]{64}$/.test(nonce),
    "Missing disposable lab",
  );
  const { rows } = await db.query(
    "select current_database()='postgres' and current_user=$1 and current_setting('hodeconnect.lab_nonce',true)=$2 as disposable",
    [login, nonce],
  );
  assert(rows[0]?.disposable, "Unexpected lab instance");
}

export function labURL(value, login, port) {
  assert(
    typeof value === "string" &&
      /^postgres:\/\/[a-z_]+:[0-9a-f]{64}@127\.0\.0\.1:\d+\/postgres$/.test(
        value,
      ),
    "Expected a disposable lab connection",
  );
  const url = new URL(value);
  assert(
    url.username === login && (!port || url.port === port),
    "Unexpected lab connection",
  );
  return url;
}

// Only the synthetic test harness calls this, before any application exists.
export async function verifyUpgrade(admin, migration, isolation, nonce) {
  const db = await admin.connect();
  try {
    await assert.rejects(
      verifyLab(db, "0".repeat(64), "postgres"),
      /Unexpected lab/,
    );
    await verifyLab(db, nonce, "postgres");
    await db.query(`    insert into hm_stream(scope,key_check) values('upgrade','check');
    insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
     values ('upgrade','id','i','f','r','local','alerts',2,'unknown',2,now(),now(),now(),now());
    set role hm_migrator`);
    for (const state of ["unknown", "dispatching", "submitted", "delayed"]) {
      await db.query("reset role");
      await db.query("update hm_message set state=$1 where scope='upgrade'", [
        state,
      ]);
      await db.query("set role hm_migrator");
      await assert.rejects(db.query(migration), /Reconcile outstanding/);
      await db.query("rollback");
      assert(
        (
          await db.query(`select row_security_active('public.hm_message')
        and to_regnamespace('hm_private') is null
        and not exists(select 1 from pg_attribute where attrelid='hm_stream'::regclass and attname='safety') as intact`)
        ).rows[0].intact,
      );
    }
    await db.query(`reset role; delete from hm_message where scope='upgrade';
      insert into hm_stream(scope,key_check,sequence) values('legacy','check',1);
      insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,payload)
        values ('legacy','id','i','f','r','local','alerts',2,'queued',1,now(),now(),now(),now()+interval '5 minutes',decode('abcd','hex'));
      insert into hm_event values('legacy',1,now(),'{}');
      set role hm_migrator`);
    await db.query(migration);
    // Exercise the owner step with FORCE RLS still in effect. A disabled
    // profile without sharedSafety keeps the legacy false value.
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope','upgrade',true)");
    assert.equal(
      (
        await db.query(
          "update public.hm_stream set safety=true where scope='upgrade'",
        )
      ).rowCount,
      0,
    );
    await db.query("rollback; begin");
    for (const [scope, safety] of [
      ["upgrade", true],
      ["legacy", false],
    ]) {
      await db.query("select set_config($1,$2,true)", [previousScope, scope]);
      const result = await db.query(
        "update public.hm_stream set safety=$2 where scope=$1 returning scope,safety",
        [scope, safety],
      );
      assert.deepEqual(result.rows, [{ scope, safety }]);
    }
    await db.query("commit");
    await db.query(`reset role;
    delete from hm_stream where scope='upgrade';
    set role hm_migrator`);
    // Backfill more than the former monitoring cutoff before the upgrade.
    await db.query(`insert into hm_private.pool(bucket,policy) values('application/history','{"tariff":{"currency":"USD"}}');
      insert into hm_private.attempt
      select 'history','att'||n,'msg'||n,'alerts',now()-interval '45 days',
        array['application/history'],'{"currency":"USD"}',1,110
      from generate_series(1,50001) n;
      insert into hm_private.resolution select attempt,'release',created
      from hm_private.attempt where scope='history';
      insert into hm_private.attempt values ('history','paid','paid','alerts',now(),array['application/history'],'{"currency":"USD"}',1,110);
      insert into hm_private.resolution values ('paid','debit',now());
      insert into hm_private.monthly values ('application/history',date_trunc('month',now() at time zone 'UTC')::date,110);
      create table hm_private.totals (id int)`);
    await assert.rejects(db.query(isolation), { code: "42P07" });
    await db.query("rollback");
    assert(
      (
        await db.query(
          "select to_regclass('public.hm_gate') is null and to_regclass('public.hm_key') is null as intact",
        )
      ).rows[0].intact,
    );
    await db.query("drop table hm_private.totals");
    await db.query(isolation);
    await db.query(
      "insert into hm_private.opening values ('application/history',date_trunc('month',now() at time zone 'UTC')::date,500)",
    );
    await db.query("select set_config($1,'history',false)", [previousScope]);
    assert.equal(
      (
        await db.query(
          "select attempts::int n from hm_private.totals where scope='history' and outcome='release'",
        )
      ).rows[0].n,
      50001,
    );
    assert.deepEqual(
      (
        await db.query(
          "select ledger->'release' released,ledger->'debit' debited,daily,opening from hm_window()",
        )
      ).rows[0],
      {
        released: { micros: 0, attempts: 0 },
        debited: { micros: 110, attempts: 1 },
        opening: "500",
        daily: 0,
      },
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
    await db.query("select set_config($1,'legacy',false)", [previousScope]);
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
    await verifyOpening(db);
  } finally {
    db.release(true);
  }
}

// Imported costs reduce remaining headroom without fabricating attempts.
async function verifyOpening(db) {
  const { capacity } = await import("../dist/src/storage/accounting.js");
  const app = {
    organization: "lab",
    project: "upgrade",
    app: "api",
    environment: "development",
    route: { type: "sink" },
  };
  const scope = "lab/upgrade/api/development";
  const { limits, tariff } = capacity(app, "alerts@example.org");
  const key = "application/" + scope;
  limits[key].monthlyMicros = 600;
  await db.query("begin");
  await db.query("select set_config($1,$2,true)", [previousScope, scope]);
  await db.query(
    "insert into hm_stream(scope,key_check) values ($1,'fixture')",
    [scope],
  );
  await db.query(
    `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,payload)
    values ($1,'msg','i','f','r','local','alerts',2,'queued',1,now(),now(),now(),now()+interval '5 minutes',decode('abcd','hex'))`,
    [scope],
  );
  await db.query(
    "insert into hm_private.opening values ($1,date_trunc('month',now() at time zone 'UTC')::date,500)",
    [key],
  );
  await db.query("select hm_publish($1)", [{ alerts: limits }]);
  const reserve = async () =>
    (
      await db.query(
        "select hm_reserve($1,'test','msg','alerts',now(),$2,$3,1024,101) reserved",
        [scope, limits, tariff],
      )
    ).rows[0].reserved;
  assert.equal(await reserve(), false);
  await db.query("update hm_private.opening set spent=499 where bucket=$1", [
    key,
  ]);
  assert.equal(await reserve(), true);
  await db.query("rollback");
}

// 009 must preserve the accounting, access and settlement definitions
// installed by 006/007, changing only the transaction scope setting.
async function definitions(db) {
  const { rows } = await db.query(`select pg_get_functiondef(oid) as source
    from pg_proc where pronamespace in ('public'::regnamespace,'hm_private'::regnamespace)
    union all select pg_get_viewdef('public.hm_ledger'::regclass)
    order by source`);
  return rows.map(({ source }) => source);
}

async function verifyMigrationOwner(admin, upgrade) {
  const owner = await admin.connect();
  try {
    await owner.query("set role hm_migrator");
    const original = await definitions(owner);
    const expected = original.map((sql) =>
      sql.replaceAll(previousScope, "hodeconnect.scope"),
    );
    assert.notDeepEqual(original, expected);
    assert(upgrade.includes("commit;"));
    await assert.rejects(
      owner.query(upgrade.replace("commit;", "select 1/0; commit;")),
      { code: "22012" },
    );
    await owner.query("rollback");
    assert.deepEqual(await definitions(owner), original);
    await owner.query("select set_config($1,'legacy',false)", [previousScope]);
    assert.equal((await owner.query("select 1 from hm_message")).rowCount, 1);
    await owner.query(upgrade);
    assert.deepEqual(await definitions(owner), expected);
    await owner.query(upgrade);
    assert.deepEqual(await definitions(owner), expected);
    assert.equal(
      (
        await owner.query(`select relname from pg_class where relnamespace in ('public'::regnamespace,'hm_private'::regnamespace)
          and relkind in ('r','v') and relowner<>current_user::regrole
          union all select proname from pg_proc where pronamespace in ('public'::regnamespace,'hm_private'::regnamespace)
          and proowner<>current_user::regrole`)
      ).rowCount,
      0,
    );
  } finally {
    owner.release(true);
  }
}
export async function verifyScopeUpgrade(admin, upgrade) {
  await verifyMigrationOwner(admin, upgrade);
  const db = await admin.connect();
  try {
    await db.query("begin; set local role hm_migrator");
    await db.query("select set_config($1,'legacy',true)", [previousScope]);
    assert.equal((await db.query("select id from hm_message")).rowCount, 0);
    await db.query("select set_config('hodeconnect.scope','legacy',true)");
    assert.equal(
      (
        await db.query(
          "select id from hm_message where payload=decode('abcd','hex') and payload_version=0",
        )
      ).rowCount,
      1,
    );
    await db.query("select set_config('hodeconnect.scope','history',true)");
    assert.equal(
      (await db.query("select 1 from hm_ledger where outcome='debit'"))
        .rowCount,
      1,
    );
    assert.equal(
      (await db.query("select opening::int from hm_window()")).rows[0].opening,
      500,
    );
    await db.query("rollback");
  } finally {
    db.release(true);
  }
}
export async function verifyGrants(admin) {
  const { verifyRuntime, verifyPrivileges } =
    await import("../dist/src/access/database.js");
  const db = await admin.connect();
  try {
    await db.query("begin; set local role hodeconnect");
    await verifyRuntime(db);
    await db.query(
      "reset role; revoke execute on function hm_reserve from hodeconnect; set local role hodeconnect",
    );
    await assert.rejects(verifyRuntime(db));
    for (const [login, role, grant] of [
      ["hm_api", "api", "select(fingerprint)"],
      ["hm_api", "api", "select(scope)"],
      ["hm_api", "api", "update(cancel_requested)"],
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
      "reset role; revoke update(epoch) on hm_intake from hm_inbox; set local role hm_inbox",
    );
    await assert.rejects(verifyRuntime(db, "intake"));
    await db.query("rollback;begin;set local role hm_inbox");
    await assert.rejects(
      db.query("insert into hm_evidence(received_at) values(now())"),
      { code: "42501" },
    );
    for (const ddl of [
      "alter table hm_evidence alter column received_at drop default",
      "drop index hm_evidence_received",
      "alter table hm_binding disable trigger order_binding",
      "alter table hm_binding disable trigger verify_publication",
      "alter table hm_message disable trigger guard_message",
      "alter table hm_gate disable trigger order_gate",
      "alter table hm_control disable trigger order_control",
      "alter table hm_intake disable trigger intake_time",
      "grant usage on schema staff to hm_reports",
      "grant select on staff.sessions to hm_reports",
      "alter view hm_ledger reset (security_barrier)",
      "grant select(payload) on hm_message to hm_reports",
      "grant select(payload) on hm_asset to hm_reports",
      "grant select(receipt) on hm_submission to hm_reports",
      "grant select(definition) on hm_design to hm_reports",
      "grant select(request_hash) on hm_webhook to hm_reports",
      "revoke execute on function public.hm_trace from hm_reports",
      "grant select(v2) on hm_message to hm_reports",
      "revoke select on hm_usage_message from hm_reports",
      "grant select(scope) on hm_message to hm_reports with grant option",
      "grant create on database postgres to hm_reports",
    ]) {
      await db.query("rollback;begin;set local role hm_reports");
      await verifyRuntime(db, "reports");
      await db.query("reset role;" + ddl + ";set local role hm_reports");
      await assert.rejects(
        verifyRuntime(db, "reports"),
        /migration 010|runtime grants/,
      );
    }
    for (const grant of [
      "insert on hm_control",
      "update(completed) on hm_probe",
      "update(mode) on hm_binding",
    ]) {
      await db.query("rollback;begin;set local role hm_platform");
      assert(await verifyPrivileges(db, "platform"));
      await db.query(
        "reset role;grant " +
          grant +
          " to hm_platform;set local role hm_platform",
      );
      assert.equal(await verifyPrivileges(db, "platform"), false);
    }
    await db.query(
      "rollback;begin;alter table hm_probe disable trigger order_probe;set local role hm_api",
    );
    assert.equal(await verifyPrivileges(db, "api"), false);
    const platform = async () => {
      const { rows } =
        await db.query(`select has_function_privilege('public.hm_lease(integer,text,timestamptz,boolean)','EXECUTE')
        and has_table_privilege('hm_gate','SELECT')
        and not has_any_column_privilege('hm_gate','UPDATE,INSERT')
        and not has_any_column_privilege('hm_message','SELECT') as authorized`);
      return rows[0].authorized;
    };
    for (const grant of ["execute on function hm_lease", "select on hm_gate"]) {
      await db.query("rollback; begin; set local role hm_platform");
      assert(await platform());
      await db.query(
        `reset role; revoke ${grant} from hm_platform; set local role hm_platform`,
      );
      assert.equal(await platform(), false);
    }
    for (const table of [
      "hm_design",
      "hm_asset",
      "hm_submission",
      "hm_template_version",
      "hm_template_change",
      "hm_ledger",
      "hm_event",
      "hm_key",
      "hm_suppression",
      "hm_evidence",
    ]) {
      await db.query("rollback; begin; set local role hm_operator");
      assert(await verifyPrivileges(db, "operator"));
      await db.query(
        `reset role; grant select on ` +
          table +
          ` to hm_operator; set local role hm_operator`,
      );
      assert.equal(await verifyPrivileges(db, "operator"), false);
    }
    await db.query(
      "rollback; begin; grant update(state) on hm_asset to hm_operator; set local role hm_operator",
    );
    assert.equal(await verifyPrivileges(db, "operator"), false);
    for (const [login, role, drift] of [
      ["hm_inbox", "intake", "grant delete on hm_webhook to hm_inbox"],
      [
        "hm_worker",
        "worker",
        "grant execute on function public.hm_trace to hm_worker",
      ],
      [
        "hm_worker",
        "worker",
        "revoke execute on function public.hm_record_tls from hm_worker",
      ],
    ]) {
      await db.query("rollback;begin;set local role " + login);
      await verifyRuntime(db, role);
      await db.query("reset role;" + drift + ";set local role " + login);
      await assert.rejects(verifyRuntime(db, role), undefined, drift);
    }
    for (const drift of [
      "grant truncate on hm_message to hm_api",
      "grant trigger on hm_event to hm_api",
      "grant references(route) on hm_intake to hm_api",
      "grant update(safety) on hm_stream to hm_api",
      "grant update(state) on hm_asset to hm_api",
      "grant insert(state) on hm_asset to hm_api",
      "alter table hm_asset alter column state set default 'ready'",
      "alter table hm_message drop column v2 cascade",
      "alter table hm_message disable trigger guard_delivery",
      "alter table hm_message disable trigger guard_cancel",
      "alter table hm_message alter column cancel_requested set default true",
      "alter view hm_delivery set (security_barrier=false)",
      "alter table hm_stream drop column last_feed_at",
      "alter view hm_delivery set (security_invoker=true)",
      "revoke select(accepted) on hm_delivery from hm_api",
      "grant select(receipt) on hm_message to hm_api",
      "alter table hm_submission disable trigger guard_cleanup",
      "drop index hm_message_v2",
      "alter table hm_asset drop constraint hm_asset_key",
      "grant insert on hm_route to hm_api",
      "alter table hm_webhook no force row level security",
      "alter table hm_route drop constraint hm_route_kind",
      "drop index hm_recent_probes",
      "drop index hm_zoho_wait",
      "drop index hm_webhook_received",
      "drop table hm_private.provider_tls cascade",
      "grant select on hm_webhook to hm_api",
      "grant insert on hm_rules to hm_api",
      "grant delete on hm_submission to hm_api",
      "alter table hm_design no force row level security",
      "create function public.unexpected() returns int language sql security definer as 'select 1'",
      "grant update(definition) on hm_template_version to hm_api",
      "grant delete on hm_template_change to hm_api",
      "revoke insert on hm_template_version from hm_api",
      "alter role hm_api inherit",
      "grant pg_monitor to hm_api",
      "grant update(safety_tags) on hm_message to hm_api",
      "grant execute on function hm_lease to public",
      "create policy broad on hm_message using(true)",
      "drop policy isolate on hm_message; create policy isolate on hm_message using(scope=current_setting('hodeconnect.scope',true))",
    ]) {
      await db.query("rollback; begin; set local role hm_api");
      await verifyRuntime(db, "api");
      await db.query(`reset role; ${drift}; set local role hm_api`);
      await assert.rejects(verifyRuntime(db, "api"), undefined, drift);
    }
  } finally {
    db.release(true);
  }
}
