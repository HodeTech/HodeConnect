// Invoked only by the disposable loopback harness. No API or worker process.
import assert from "node:assert/strict";
import { localDocker } from "./trusted-tool.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  verify,
} from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { canonicalize } from "json-canonicalize";
import {
  registry,
  scope,
  digest,
  randomToken,
} from "../dist/src/access/registry.js";
import {
  accessWitness,
  control,
  credentialId,
  policy,
} from "../dist/src/access/control.js";
import {
  verifyRuntime,
  verifyPrivileges,
} from "../dist/src/access/database.js";
import { streamVerifier } from "../dist/src/storage/transaction.js";
import { Vault } from "../dist/src/access/vault.js";
import { submission } from "../dist/src/api/openapi.js";
import { iso } from "../dist/src/messages/model.js";
import { safetyTags } from "../dist/src/storage/accounting.js";
import { changeRoute } from "../dist/src/staff/routes.js";
import { candidate } from "../dist/src/delivery/portability.js";
import { fingerprint } from "../dist/src/platform/plan.js";
import { applyRules } from "../dist/src/staff/usage.js";
import { Store } from "../dist/src/storage/store.js";
import { labURL, verifyLab } from "./upgrade-check.mjs";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const grants = `
grant select(scope,sequence,floor,key_check,catalog_generation,catalog_digest,payload_version,safety) on hm_stream to hm_restore_reader;
grant select(version,verifier) on hm_key to hm_restore_reader;
grant select(id,state,revision,payload_version,due,deadline) on hm_message to hm_restore_reader;
create view public.rehearsal_keys with (security_barrier=true) as
 select payload_version as version from hm_message where scope=current_setting('hodeconnect.scope',true) and payload is not null
 union select version from hm_asset where scope=current_setting('hodeconnect.scope',true);
grant select on public.rehearsal_keys to hm_restore_reader;
grant select(sequence) on hm_event to hm_restore_reader;
grant select(scope,generation,after_stop) on hm_binding to hm_restore_reader;
grant select(scope,revision,action,actor,recorded,ticket,credential_id) on hm_control to hm_restore_reader;
grant select(reason) on hm_suppression to hm_restore_reader;
grant execute on function hm_check to hm_restore_reader;
grant select(attempt,route,receipt_hash) on hm_attempt_receipt to hm_restore_reader;
grant select(kind) on hm_evidence to hm_restore_reader;
grant select(id,revision,latest,active,state,action) on hm_template_change to hm_restore_reader;
grant select(id,version,base) on hm_template_version to hm_restore_reader;
grant select(kind,revision,digest) on hm_catalog_revision to hm_restore_reader;
grant select on hm_ledger to hm_restore_reader;`;

// Take one consistent projection. Never copy message variables, addresses,
// raw event bodies, tokens, derived credential IDs or provider receipt IDs.
async function observe(pool, app, vault, id, tags = []) {
  const s = scope(app);
  const db = await pool.connect();
  try {
    await db.query("begin isolation level repeatable read read only");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const {
      rows: [stream],
    } = await db.query(
      `select sequence::int, floor::int,
       catalog_generation, catalog_digest, key_check, payload_version,safety from hm_stream where scope=$1`,
      [s],
    );
    assert(stream && stream.key_check === streamVerifier(vault, app));
    if (app.route.commercial)
      assert.equal(
        stream.key_check,
        vault.tag(s, "key-check", "v1-commercial"),
      );
    assert.equal(stream.safety, true);
    const isolated =
      (await db.query("select current_user as login")).rows[0].login ===
      "hm_restore_reader";
    const { rows: keys } = await db.query(
      `select needed.version,k.verifier from
        (select $1::int version union ${isolated ? "select version from public.rehearsal_keys" : "select payload_version from hm_message where payload is not null union select version from hm_asset"}) needed
        left join hm_key k using(version) where needed.version>0 order by needed.version`,
      [stream.payload_version],
    );
    assert(keys.some((k) => k.version === stream.payload_version));
    for (const key of keys)
      assert(key.verifier === vault.verifier(s, key.version));
    const {
      rows: [counts],
    } = await db.query(`select
      (select count(sequence) from hm_event)::int events,
      (select count(id) from hm_message)::int messages,
      (select count(id) from hm_message where state='queued')::int queued,
      (select count(id) from hm_message where state='unknown')::int unknown,
      (select count(reason) from hm_suppression)::int holds,
      (select count(kind) from hm_evidence)::int evidence,
      (select count(attempt) from hm_ledger)::int attempts,
      (select count(attempt) from hm_ledger where outcome='debit')::int debits,
      (select count(attempt) from hm_ledger where outcome is null)::int reserved`);
    assert.equal(counts.events, stream.sequence - stream.floor);
    const { rows: entries } = await db.query(
      'select id,revision,state,payload_version,extract(epoch from due) due,extract(epoch from deadline) deadline from hm_message order by id collate "C"',
    );
    const { rows: ledger } = await db.query(
      'select attempt,message_id,outcome,micros from hm_ledger order by attempt collate "C"',
    );
    const { rows: editions } = await db.query(
      "select kind,revision,digest from hm_catalog_revision order by kind,revision",
    );
    const { rows: versions } = await db.query(
      'select id,base,version from hm_template_version order by id collate "C",version',
    );
    const { rows: changes } = await db.query(
      'select id,revision,latest,active,state,action from hm_template_change order by id collate "C",revision',
    );
    const { rows: decisions } = await db.query(
      "select revision,action,actor,recorded,ticket from hm_control order by revision",
    );
    const { rows: bindings } = await db.query(
      'select attempt,route,receipt_hash from hm_attempt_receipt order by attempt collate "C"',
    );
    const {
      rows: [shared],
    } = await db.query(
      "select count(*)::int n from unnest($1::text[]) tag where hm_check(array[tag])",
      [tags],
    );
    const controls = await policy(db, s, id);
    await db.query("commit");
    return {
      scope: s,
      sharedHolds: shared.n,
      receipts: bindings.length,
      receiptDigest: digest(canonicalize(bindings)),
      sequence: stream.sequence,
      floor: stream.floor,
      safety: stream.safety,
      payloadVersion: stream.payload_version,
      generation: stream.catalog_generation,
      catalogDigest: stream.catalog_digest,
      editionDigest: digest(canonicalize({ editions, versions, changes })),
      templateChanges: changes.length,
      messageDigest: digest(
        canonicalize(
          entries.map(({ id, revision, state }) => ({ id, revision, state })),
        ),
      ),
      timingDigest: digest(canonicalize(entries)),
      ledgerDigest: digest(canonicalize(ledger)),
      controls,
      decisions: decisions.map((d) => ({
        ...d,
        recorded: d.recorded.toISOString(),
      })),
      ...counts,
    };
  } finally {
    db.release(true);
  }
}

async function templateDigest(db, scope) {
  const { rows: versions } = await db.query(
    `select id,version,base,definition,actor from hm_template_version
  where scope=$1 order by id collate "C",version`,
    [scope],
  );
  const { rows: changes } = await db.query(
    `select id,revision,latest,active,state,action,actor from hm_template_change
  where scope=$1 order by id collate "C",revision`,
    [scope],
  );
  return digest(canonicalize({ scope, versions, changes }));
}

// Only the disposable administrator can inspect plaintext and private rows.
// The scoped reader never receives these grants, even during the exercise.
async function inspect(pool, s, vault, body, projection, seedMonth) {
  const db = await pool.connect();
  try {
    await db.query("begin isolation level repeatable read read only");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const { rows: queued } = await db.query(
      "select id,payload,payload_version from hm_message where scope=$1 and state='queued'",
      [s],
    );
    assert.equal(queued.length, projection.queued);
    for (const row of queued)
      assert.deepEqual(
        submission(vault.open(s, row.id, row.payload, row.payload_version)),
        body,
      );
    const events = await db.query(
      "select sequence,body from hm_event where scope=$1 order by sequence",
      [s],
    );
    assert.equal(events.rowCount, projection.events);
    projection.eventDigest = digest(canonicalize(events.rows));
    // Keep content and actor identities out of the signed report. Hash the
    // decision sequence independently of restore-time insertion timestamps.
    projection.templateDigest = await templateDigest(db, s);
    const {
      rows: [{ month, ...window }],
    } = await db.query(
      "select ledger,daily,to_char(statement_timestamp() at time zone 'UTC','YYYY-MM') as month from hm_window()",
    );
    if (month !== seedMonth) throw monthBoundary;
    const pairs = projection.queued ? 1 : 2;
    const expected = { attempts: pairs, micros: pairs * 113 };
    assert.equal(projection.attempts, 2 * pairs);
    assert.deepEqual(window, {
      daily: 2 * pairs,
      ledger: {
        held: expected,
        debit: expected,
        release: { attempts: 0, micros: 0 },
      },
    });
    const accounting = {};
    for (const table of [
      "pool",
      "dispatch_policy",
      "opening",
      "monthly",
      "usage",
      "hourly",
      "totals",
      "trust_group",
      "provider_tls",
      "restriction",
    ]) {
      const { rows } = await db.query(
        `select to_jsonb(t) as item from hm_private.${table} t order by to_jsonb(t)`,
      );
      accounting[table] = rows;
    }
    // The independent v2 scope holds one additional unresolved attempt. Its
    // buckets can have exactly the same price as those of the main fixture.
    const { rows: pending } = await db.query(
      "select a.scope,a.buckets,a.micros::int from hm_private.attempt a left join hm_private.resolution r using(attempt) where a.scope<>$1 and r.attempt is null",
      [s],
    );
    assert.equal(pending.length, 1);
    const [other] = pending;
    assert.equal(other.scope, "recovery/shared/notices/development");
    assert.equal(other.buckets.length, 5);
    for (const [buckets, micros, outstanding] of [
      [true, other.micros, 1],
      [false, expected.micros, pairs],
    ]) {
      assert.equal(
        accounting.pool.filter(
          ({ item }) =>
            other.buckets.includes(item.bucket) === buckets &&
            item.held === micros &&
            item.outstanding === outstanding,
        ).length,
        5,
      );
    }
    assert.equal(accounting.monthly.length, 5);
    assert(
      accounting.monthly.every(({ item }) => item.spent === expected.micros),
    );
    assert.equal(accounting.usage.length, 10 * pairs + 5);
    assert.equal(
      accounting.hourly.reduce((sum, { item }) => sum + item.total, 0),
      10 * pairs + 5,
    );
    projection.accountingDigest = digest(canonicalize({ accounting, window }));
  } finally {
    db.release(true);
  }
}

function checkAudit(dir, key) {
  const stored = readFileSync(join(dir, "record.json"));
  assert(verify(null, stored, key, readFileSync(join(dir, "record.sig"))));
  return JSON.parse(stored);
}

function retainAudit(record) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const bytes = Buffer.from(canonicalize(record));
  const signature = sign(null, bytes, privateKey);
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(".local/restore-audit-");
  const file = join(dir, "record.json");
  const write = (path, value) =>
    writeFileSync(path, value, { mode: 0o400, flag: "wx" });
  write(file, bytes);
  write(join(dir, "record.sig"), signature);
  const key = join(mkdtempSync(".local/restore-key-"), "observer.pub");
  write(key, publicKey.export({ type: "spki", format: "pem" }));
  assert(
    !verify(
      null,
      Buffer.concat([bytes, Buffer.from("x")]),
      publicKey,
      signature,
    ),
  );
  return {
    dir,
    key,
    load: () => checkAudit(dir, publicKey),
  };
}

const monthBoundary = new Error(
  "UTC month changed, rerun within a single UTC month",
);

function failure(phase, error) {
  // Assertion diffs and subprocess output may contain snapshot data.
  const code = error?.code;
  let detail = "unclassified";
  if (error === monthBoundary) detail = monthBoundary.message;
  else if (
    typeof code === "string" &&
    /^(?:ERR_ASSERTION|ERR_CHILD_PROCESS_STDIO_MAXBUFFER|EACCES|ENOENT|ETIMEDOUT|ECONNREFUSED|\d{2}[0-9A-Z]{3})$/.test(
      code,
    )
  )
    detail = code;
  return new Error(
    `Isolated restore rehearsal failed at ${phase} (${detail}). Keep dispatch frozen.`,
  );
}

function checkDiagnostics() {
  for (const code of [
    "ERR_ASSERTION",
    "42501",
    "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
    "private-data",
  ]) {
    const error = failure("seed", { code, message: "private-data" });
    assert(!error.message.includes("private-data"));
    assert(
      error.message.includes(code === "private-data" ? "unclassified" : code),
    );
  }
}
async function seedCommercial(store, operator) {
  const address = "sender@news.example.org";
  const [app] = registry([
    {
      organization: "recovery",
      project: "isolated",
      app: "news",
      environment: "development",
      enabled: true,
      sharedSafety: true,
      from: { alerts: address },
      route: {
        type: "sink",
        commercial: true,
        oneClickOrigins: ["https://news.example.org"],
      },
      messaging: {
        revision: 1,
        managed: true,
        schedule: false,
        copies: false,
        validitySeconds: 3600,
        senders: [
          { profile: "news", address, transport: "alerts", class: "marketing" },
        ],
      },
      credentials: [
        "messages.write",
        "messages.read",
        "messages.cancel",
        "events.read",
      ].map((right) => ({
        sha256: digest(randomToken()),
        apiVersion: 2,
        expiresAt: iso(Date.now() + 3600000),
        scopes: [right],
        ...(right === "messages.write" && { profiles: ["news"] }),
      })),
    },
  ]);
  await store.ready(app);
  const key = app.credentials[0];
  await store.submitV2(
    { app, key },
    {
      to: [{ address: "reader@example.org" }],
      content: { subject: "Recovery", text: "Synthetic" },
      unsubscribe: {
        url: "https://news.example.org/remove/fixture",
        oneClick: true,
      },
    },
    randomToken(),
  );
  await control(operator, [app], ["pause", scope(app), "0", "DRILL-71"]);
  return { app, id: credentialId(key.sha256) };
}

// A separate synthetic product keeps the v1 loss ledger and its expected gap unchanged.
async function seedMessaging(store, operator) {
  const address = "notices@example.org",
    expiresAt = iso(Date.now() + 3600000);
  const [app] = registry([
    {
      organization: "recovery",
      project: "shared",
      app: "notices",
      environment: "development",
      enabled: true,
      from: { alerts: address },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        managed: true,
        assets: true,
        portability: true,
        schedule: true,
        copies: false,
        validitySeconds: 3600,
        classifications: [{ key: "report", version: "2" }],
        senders: [
          {
            profile: "service",
            address,
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [
        ["messages.write"],
        ["templates.manage"],
        ["messages.cancel"],
      ].map((scopes) => ({
        sha256: digest(randomToken()),
        apiVersion: 2,
        expiresAt,
        scopes,
      })),
    },
  ]);
  const s = scope(app);
  await store.ready(app);
  const rules = [
    {
      id: "daily",
      mode: "warn",
      measure: "accepted",
      limit: 10,
      period: { calendar: "day", zone: "UTC" },
    },
  ];
  await applyRules(operator, s, "restore-drill", 0, rules);
  const definition = {
    key: "report",
    name: "Recovery",
    class: "notification",
    contractVersion: 1,
    variables: { type: "object", properties: {}, additionalProperties: false },
    defaultLocale: "fr",
    translations: { fr: { subject: "Rapport", text: "Terminé" } },
  };
  await store.editV2(
    { app, key: app.credentials[1] },
    { action: "draft", revision: 0, definition },
  );
  const body = {
    to: [{ address: "reader@example.org" }],
    classification: { key: "report", version: "2" },
    content: { subject: "Studio", text: "{{literal}} · تقرير" },
  };
  const key = randomToken(),
    caller = { app, key: app.credentials[0] };
  const upload = {
    name: "recovery.pdf",
    type: "application/pdf",
    data: Buffer.from("%PDF-1.4\n% Synthetic recovery fixture\n%%EOF").toString(
      "base64",
    ),
    expiresAt,
  };
  const asset = await store.uploadV2(caller, upload);
  assert.equal(asset.state, "quarantine");
  const stopped = randomToken();
  assert.deepEqual(
    await store.lookupV2({ app, key: app.credentials[2] }, stopped, true),
    { cancelled: true },
  );
  // An intent arriving after dispatch started is distinct from a pre-admission
  // barrier. Preserve that uncertainty without sending or settling the attempt.
  const inFlight = randomToken();
  const started = await store.submitV2(caller, body, inFlight);
  assert.ok(await store.claim(app));
  await store.lookupV2({ app, key: app.credentials[2] }, inFlight, true);
  const receipt = await store.submitV2(caller, body, key);
  assert.deepEqual(await store.submitV2(caller, body, key), receipt);
  const plan = candidate(app, "service", 1).plan;
  await changeRoute(
    operator,
    app,
    {
      action: "routeChange",
      reason: "LAB-1",
      confirm: s,
      profile: "service",
      target: "hold",
      revision: 0,
      candidate: fingerprint(plan),
    },
    randomUUID(),
    randomUUID(),
  );
  const hook = {
    requestHash: digest(randomToken()),
    payloadHash: digest(randomToken()),
    items: [null],
  };
  assert.deepEqual(await store.zohoFeedback(app, hook), ["invalid"]);
  return async (pool, vault) => {
    const db = await pool.connect();
    try {
      await db.query("begin read only;set local role hm_api");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      const one = async (sql, ...params) => {
        const result = await db.query(sql, [s, ...params]);
        assert.equal(result.rowCount, 1);
        return result.rows[0];
      };
      const barrier = await one(
        "select intent from hm_submission where scope=$1 and receipt is null and fingerprint is null",
      );
      assert.equal(barrier.intent, vault.tag(s, "intent", stopped));
      const dispatch = await one(
        "select id,state,cancel_requested,accepted,delivered from hm_delivery where scope=$1 and state='dispatching'",
      );
      assert.deepEqual(dispatch, {
        id: started.recipients[0].messageId,
        state: "dispatching",
        cancel_requested: true,
        accepted: null,
        delivered: null,
      });
      const stored = await one(
        "select intent,receipt,fingerprint from hm_submission where scope=$1 and intent=$2",
        vault.tag(s, "intent", key),
      );
      assert.equal(stored.intent, vault.tag(s, "intent", key));
      assert.equal(stored.fingerprint, vault.tag(s, "v2-request", body));
      assert.deepEqual(stored.receipt, receipt);
      const policy = await one(
        "select revision,rules from hm_rules where scope=$1",
      );
      assert.deepEqual(policy, { revision: 1, rules });
      const draft = await one(
        "select name,contract,revision,content,action,actor,definition from hm_design where scope=$1",
      );
      assert.deepEqual(draft, {
        name: definition.key,
        contract: definition.contractVersion,
        revision: 1,
        content: 1,
        action: "draft",
        actor: credentialId(app.credentials[1].sha256),
        definition,
      });
      const file = await one(
        "select id,state,version,payload,expires from hm_asset where scope=$1",
      );
      assert.equal(file.id, asset.assetId);
      assert.equal(file.state, "quarantine");
      assert.equal(+file.expires, Date.parse(expiresAt));
      assert.equal(
        canonicalize(vault.open(s, file.id, file.payload, file.version)),
        canonicalize(upload),
      );
      await db.query("reset role;set local role hm_worker");
      assert.equal(
        (
          await db.query(
            "select has_column_privilege('hm_asset','payload','select') permitted",
          )
        ).rows[0].permitted,
        false,
      );
      const job = await one(
        "select id,state,v2,payload,payload_version from hm_message where scope=$1 and state='queued'",
      );
      assert.equal(job.state, "queued");
      assert.equal(job.id, receipt.recipients[0].messageId);
      assert.equal(job.v2.submission, receipt.id);
      assert.deepEqual(job.v2.classification, body.classification);
      const opened = vault.open(s, job.id, job.payload, job.payload_version);
      assert.equal(opened.text, body.content.text);
      assert.equal(opened.subject, body.content.subject);
      assert.equal(opened.to.address, body.to[0].address);
      await db.query("rollback");
      await db.query("begin read only;set local role hm_reports");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      assert.equal(
        (
          await db.query(
            "select has_function_privilege('public.hm_trace(text,text[],integer,text)','EXECUTE') allowed",
          )
        ).rows[0].allowed,
        true,
      );
      assert.equal(
        (
          await db.query(
            "select count(*)::int n from hm_route where scope=$1",
            [s],
          )
        ).rows[0].n,
        1,
      );
      const route = await one(
        "select profile,revision,target,plan from hm_route where scope=$1",
      );
      assert.deepEqual(route, {
        profile: "service",
        revision: 1,
        target: "hold",
        plan,
      });
      await db.query("set local role hm_inbox");
      const webhook = await one(
        "select request_hash,payload_hash,results from hm_webhook where scope=$1",
      );
      assert.deepEqual(webhook, {
        request_hash: hook.requestHash,
        payload_hash: hook.payloadHash,
        results: ["invalid"],
      });
      await db.query("rollback");
      // Only a digest of the scoped projection enters the independent record.
      return digest(
        canonicalize({
          stored,
          route,
          webhook,
          barrier,
          dispatch,
          policy,
          draft,
          asset: {
            id: file.id,
            state: file.state,
            version: file.version,
            expires: file.expires.toISOString(),
            payload: digest(file.payload),
          },
          id: job.id,
          state: job.state,
          version: job.payload_version,
          v2: job.v2,
          payload: digest(job.payload),
        }),
      );
    } finally {
      db.release(true);
    }
  };
}
async function checkRestoredRoles(restoredAdmin) {
  // Exercise the restored ACLs without enabling service connections.
  const acl = await restoredAdmin.connect();
  try {
    for (const [login, role] of [
      ["hm_api", "api"],
      ["hm_worker", "worker"],
      ["hm_inbox", "intake"],
      ["hm_operator", "operator"],
      ["hm_platform", "platform"],
      ["hm_reports", "reports"],
      ["hodeconnect", "combined"],
    ]) {
      await acl.query(`begin read only; set local role ${login}`);
      if (role === "operator" || role === "platform")
        assert(await verifyPrivileges(acl, role));
      else await verifyRuntime(acl, role);
      await acl.query("rollback");
    }
  } finally {
    acl.release(true);
  }
}
function checkReopeningHolds(reference, reconciledConsent, guarded, fresh) {
  // Later attempts and the independent product opt-out prevent reopening.
  const holds = [];
  assert(reference.consentAtReview.revision > reference.consentAtDump.revision);
  assert.deepEqual(reconciledConsent, reference.consentAtReview);
  if (!reconciledConsent.allowed) holds.push("opt-out");
  if (guarded.ledgerDigest !== fresh.ledgerDigest) holds.push("attempts");
  if (guarded.controls.paused) holds.push("paused");
  assert.deepEqual(holds, ["opt-out", "attempts", "paused"]);
}
export async function restoreDrill({ container, admin, env, signal }) {
  checkDiagnostics();
  const readerURL = labURL(env.HC_DB, "hodeconnect");
  labURL(env.HC_CONTROL_DB, "hm_operator", readerURL.port);
  const targetURL = labURL(
    admin.options.connectionString,
    "postgres",
    readerURL.port,
  );
  assert(/^[a-f0-9]{64}$/.test(container), "Expected lab container");
  const { file, env: dockerEnv } = localDocker();
  const run = promisify(execFile);
  const port = await run(file, ["port", container, "5432/tcp"], {
    signal,
    env: dockerEnv,
    argv0: "docker",
  });
  assert(
    port.stdout.trim() === "127.0.0.1:" + readerURL.port,
    "Unexpected lab container",
  );
  const runtime = new Pool({ connectionString: env.HC_DB });
  const operator = new Pool({ connectionString: env.HC_CONTROL_DB });
  readerURL.username = "hm_restore_reader";
  readerURL.password = randomBytes(32).toString("hex");
  readerURL.pathname = "/hm_restore";
  const reader = new Pool({ connectionString: readerURL.href });
  targetURL.pathname = "/hm_restore";
  const restoredAdmin = new Pool({ connectionString: targetURL.href });
  const pg = async (program, args, input) => {
    const result = run(
      file,
      ["exec", "-i", container, program, "-U", "postgres", ...args],
      {
        signal,
        encoding: "buffer",
        env: dockerEnv,
        argv0: "docker",
        timeout: 900000,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    result.child.stdin.on("error", () => result.child.kill()).end(input);
    return (await result).stdout;
  };
  let phase = "lab identity";
  let createdDB = false,
    createdRole = false,
    failed;
  try {
    for (const [pool, login] of [
      [admin, "postgres"],
      [runtime, "hodeconnect"],
      [operator, "hm_operator"],
    ])
      await verifyLab(pool, env.HC_LAB_NONCE, login);
    const ensureAbsent = async () =>
      assert(
        (
          await admin.query(`select not exists(select 1 from pg_database where datname='hm_restore')
      and not exists(select 1 from pg_roles where rolname='hm_restore_reader') as absent`)
        ).rows[0].absent,
        "Restore target already exists",
      );
    await ensureAbsent();
    phase = "seed";
    const lookup = Buffer.from(env.HC_MASTER, "base64url");
    const firstKey = randomBytes(32);
    const vault = new Vault(lookup, 1, new Map([[1, firstKey]]));
    const store = new Store(runtime, vault);
    const fixture = read("contracts/catalog/examples.json").find(
      (p) => p.project === "uptimefinch",
    );
    const [app] = registry([
      {
        ...fixture,
        sharedSafety: true,
        credentials: [
          {
            sha256: digest(randomToken()),
            expiresAt: iso(Date.now() + 3600000),
            scopes: ["messages.write", "messages.read"],
          },
          {
            sha256: digest(randomToken()),
            expiresAt: iso(Date.now() + 3600000),
            scopes: ["templates.manage"],
          },
        ],
      },
    ]);
    assert(app.environment === "development" && app.route.type === "sink");
    const caller = { app, key: app.credentials[0] };
    const s = scope(app),
      id = credentialId(caller.key.sha256);
    const {
      rows: [{ month: seedMonth }],
    } = await admin.query(
      "insert into hm_private.opening(bucket,period,spent) values($1,date_trunc('month',now() at time zone 'UTC')::date,500) returning to_char(period,'YYYY-MM') as month",
      ["application/" + s],
    );
    await store.ready(app);
    // A cancellation barrier has no corresponding message. It must survive
    // a restore even when the product uses only the legacy delivery format.
    const barrier = vault.tag(s, "intent", randomToken());
    await admin.query(
      "insert into hm_submission(scope,intent,created) values ($1,$2,clock_timestamp())",
      [s, barrier],
    );
    const editor = { app, key: app.credentials[1] };
    const template = "custom.recovery";
    const source = app.catalog.products.find(
      (p) =>
        p.revision ===
        app.catalog.grants.find((g) => g.state === "active").template,
    );
    await store.library(editor, {
      action: "create",
      id: template,
      base: source.revision,
      copy: source.copy,
    });
    await store.library(editor, {
      action: "publish",
      id: template,
      version: 1,
      expected: 1,
    });
    const body = submission({
      ...read("contracts/examples/incident.json"),
      expiresAt: iso(Date.now() + 600000),
    });
    // The snapshot must carry real usage, a debit and an unresolved hold
    // as well as the still-queued job whose later evidence will be missing.
    const paid = await store.submit(caller, body, randomToken());
    const accepted = await store.claim(app);
    assert(accepted);
    await store.settleSink(app, accepted, "snapshot-proof");
    const open = await store.submit(caller, body, randomToken());
    const pending = await store.claim(app);
    assert(pending);
    await store.settle(app, pending, { outcome: "unknown", reason: "timeout" });
    const pinned = {
      ...body,
      expectedScope: s,
      template: { ...body.template, content: { id: template, version: 1 } },
    };
    const first = await store.submit(caller, pinned, randomToken());
    assert.equal(first.state, "queued");
    const tags = safetyTags(app, app.from.alerts, body.to.address, vault).slice(
      0,
      2,
    );
    assert.equal(tags.length, 2);
    await control(operator, [app], ["pause", s, "0", "DRILL-1"]);
    assert.equal(await store.claim(app), undefined);
    assert.equal((await store.get(caller, first.id)).state, "queued");
    await control(operator, [app], ["resume", s, "1", "DRILL-2"]);
    phase = "v2 snapshot preflight";
    const news = await seedCommercial(store, operator);
    const newsBefore = await observe(runtime, news.app, vault, news.id);
    assert.equal(newsBefore.queued, 1);
    assert(newsBefore.controls.paused);
    const verifyMessaging = await seedMessaging(store, operator);
    const messagingDigest = await verifyMessaging(admin, vault);
    await admin.query(
      "insert into hm_private.provider_tls values($1,1,'lab',now(),true,false)",
      [s],
    );
    phase = "snapshot accounting";
    const before = await observe(runtime, app, vault, id, tags);
    await inspect(admin, s, vault, pinned, before, seedMonth);
    assert(
      before.debits === 1 &&
        before.unknown === 1 &&
        before.reserved === 1 &&
        before.receipts === 1 &&
        before.queued === 1 &&
        !before.controls.revoked &&
        !before.controls.paused,
    );
    phase = "dump";
    const snapshotAt = Date.now();
    // Product consent belongs to an independent producer. Use a disposable
    // table outside the service schema to model its earlier snapshot.
    await admin.query(
      "create table rehearsal_consent(scope text primary key,revision integer not null,allowed boolean not null)",
    );
    await admin.query("insert into rehearsal_consent values($1,1,true)", [s]);
    const consent = async (db) =>
      (
        await db.query(
          "select revision,allowed from rehearsal_consent where scope=$1",
          [s],
        )
      ).rows[0];
    const consentAtDump = await consent(admin);
    await admin.query(
      "insert into hm_intake(scope,route,epoch,healthy) values ($1,$2,1,true)",
      [s, digest("lab")],
    );
    await admin.query(
      "insert into hm_gate values ($1,1,$2,clock_timestamp()+interval '2 minutes',true)",
      [s, digest("lab")],
    );
    // A second, isolated scope models a signed installation with a check
    // in progress at the recovery point. Its traffic must never resume.
    const retained = "lab/restore/agent/development";
    const identity = [
      { key: digest("synthetic-key"), certificate: digest("synthetic-cert") },
    ];
    await admin.query(
      "insert into hm_stream(scope,key_check,safety) values($1,'fixture',false)",
      [retained],
    );
    const stage = async (pool, epoch) =>
      pool.query(
        `insert into hm_binding
      (scope,generation,epoch,revision,mode,digest,authority,proposal,pair,registry,identity_context,route,identities,expires,after_stop,monthly)
      values($1,$2,$2,1,'check',$3,$4,$4,$4,$4,$4,'sink',$5,clock_timestamp()+interval '10 minutes',$6,1000)`,
        [
          retained,
          epoch,
          digest("stage" + epoch),
          digest("fixture"),
          JSON.stringify(identity),
          epoch === 1 ? 0 : stop.revision,
        ],
      );
    await stage(admin, 1);
    await admin.query(
      "insert into hm_probe(scope,generation,credential,certificate,opened) values($1,1,$2,$3,clock_timestamp())",
      [retained, identity[0].key, identity[0].certificate],
    );
    const rawDump = await pg("pg_dump", ["-Fc", "-d", "postgres"]);
    const backupVault = new Vault(randomBytes(32));
    let backup;
    try {
      backup = backupVault.seal(
        s,
        "offline-backup",
        rawDump.toString("base64"),
      );
    } finally {
      rawDump.fill(0);
    }
    const unseal = (key, data) =>
      Buffer.from(key.open(s, "offline-backup", data), "base64");
    assert.throws(() => unseal(new Vault(randomBytes(32)), backup));
    assert.throws(() => unseal(backupVault, backup.subarray(0, -1)));
    assert.throws(() =>
      backupVault.open(s + "-other", "offline-backup", backup),
    );
    const altered = Buffer.from(backup);
    altered[altered.length - 1] ^= 1;
    assert.throws(() => unseal(backupVault, altered));
    phase = "later evidence";
    await admin.query(
      "update hm_private.provider_tls set pin='later' where scope=$1",
      [s],
    );
    await admin.query(`insert into hm_route(scope,profile,revision,target,plan,operation,actor)
      select scope,profile,revision+1,'sink',plan,gen_random_uuid(),actor from hm_route
      where scope='recovery/shared/notices/development'`);

    await admin.query(
      "update rehearsal_consent set allowed=false,revision=revision+1 where scope=$1",
      [s],
    );
    const mail = await store.claim(app);
    assert(mail);
    await store.settle(app, mail, { outcome: "unknown", reason: "timeout" });
    assert(
      await store.feedback(app, {
        attemptId: mail.attemptId,
        receiptId: "local-proof",
        kind: "complaint",
        eventKey: "local-event",
        destination: body.to.address,
        occurredAt: null,
      }),
    );
    const next = submission({ ...body, to: { address: "second@example.org" } });
    const second = await store.submit(caller, next, randomToken());
    const other = await store.claim(app);
    assert(other);
    await store.settle(app, other, { outcome: "unknown", reason: "timeout" });
    await store.library(editor, {
      action: "disable",
      id: template,
      expected: 2,
    });
    await store.library(editor, {
      action: "delete",
      id: template,
      expected: 3,
    });
    await control(operator, [app], ["pause", s, "2", "DRILL-3"]);
    await control(operator, [app], ["revoke", s, "3", "DRILL-4", id]);
    const retainedApp = {
      ...app,
      organization: "lab",
      project: "restore",
      app: "agent",
      environment: "development",
    };
    const stop = await control(
      operator,
      [retainedApp],
      ["stop", retained, "0", "DRILL-12"],
    );
    assert(stop.stopped && stop.peers.every((p) => p.revoked));
    const archived = await admin.query(
      "select revision,action,ticket,credential_id from hm_control where scope=$1 order by revision",
      [retained],
    );
    await assert.rejects(store.get(caller, first.id), { status: 401 });
    const closed = structuredClone(app);
    closed.catalog.generation++;
    closed.catalog.grants = [];
    const secondKey = randomBytes(32);
    const rotated = new Vault(
      lookup,
      2,
      new Map([
        [1, firstKey],
        [2, secondKey],
      ]),
    );
    const newer = new Store(runtime, rotated);
    await newer.ready(closed);
    assert.equal(await newer.claim(closed), undefined);
    const retired = new Vault(lookup, 2, new Map([[2, secondKey]]));
    const after = await observe(runtime, app, retired, id, tags);
    await inspect(admin, s, retired, body, after, seedMonth);
    const ordered = (items, key) =>
      items.sort((a, b) => (a[key] < b[key] ? -1 : 1));
    assert.equal(
      after.messageDigest,
      digest(
        canonicalize(
          ordered(
            [
              { id: paid.id, revision: 4, state: "delivered" },
              { id: open.id, revision: 3, state: "unknown" },
              { id: first.id, revision: 4, state: "complained" },
              { id: second.id, revision: 3, state: "unknown" },
            ],
            "id",
          ),
        ),
      ),
    );
    assert.equal(
      after.ledgerDigest,
      digest(
        canonicalize(
          ordered(
            [
              {
                attempt: accepted.attemptId,
                message_id: paid.id,
                outcome: "debit",
                micros: "113",
              },
              {
                attempt: pending.attemptId,
                message_id: open.id,
                outcome: null,
                micros: "113",
              },
              {
                attempt: mail.attemptId,
                message_id: first.id,
                outcome: "debit",
                micros: "113",
              },
              {
                attempt: other.attemptId,
                message_id: second.id,
                outcome: null,
                micros: "113",
              },
            ],
            "attempt",
          ),
        ),
      ),
    );
    assert(
      after.controls.paused &&
        after.controls.revoked &&
        after.controls.revision === "4",
    );
    assert(
      after.holds === 1 &&
        after.debits === 2 &&
        after.reserved === 2 &&
        after.unknown === 2,
    );
    const checkSafety = (projection) => {
      assert.equal(projection.sharedHolds, 2);
      assert.equal(projection.receipts, 2);
      assert.equal(
        projection.receiptDigest,
        digest(
          canonicalize(
            ordered(
              [
                {
                  attempt: accepted.attemptId,
                  route: digest(canonicalize(app.route)),
                  receipt_hash: digest("snapshot-proof"),
                },
                {
                  attempt: mail.attemptId,
                  route: digest(canonicalize(app.route)),
                  receipt_hash: digest("local-proof"),
                },
              ],
              "attempt",
            ),
          ),
        ),
      );
    };
    checkSafety(after);
    assert.throws(() => checkSafety({ ...after, sharedHolds: 1 }));
    assert.throws(() => checkSafety({ ...after, receipts: 0 }));
    const audit = retainAudit({
      snapshotAt,
      consentAtDump,
      consentAtReview: await consent(admin),
      backupDigest: digest(backup),
      messagingDigest,
      newsBefore,
      observedAt: Date.now(),
      before,
      after,
    });

    assert.throws(() =>
      checkAudit(audit.dir, generateKeyPairSync("ed25519").publicKey),
    );
    phase = "restore";
    const start = performance.now();
    assert.equal(digest(backup), audit.load().backupDigest);
    await admin.query("create database hm_restore template template0");
    createdDB = true;
    await admin.query("revoke all on database hm_restore from public");
    await assert.rejects(ensureAbsent(), /already exists/);
    await admin.query(`create role hm_restore_reader login password '${readerURL.password}'
      nosuperuser nobypassrls noinherit`);
    createdRole = true;
    await admin.query(
      "grant connect on database hm_restore to hm_restore_reader",
    );
    const load = (bytes) =>
      pg(
        "pg_restore",
        ["--exit-on-error", "--single-transaction", "-d", "hm_restore"],
        bytes,
      );
    await assert.rejects(load(Buffer.from("invalid dump")), { code: 1 });
    const plain = unseal(backupVault, backup);
    try {
      await load(plain);
    } finally {
      plain.fill(0);
    }
    // Restored grants must never become current while reconciling.
    assert.equal(
      (
        await restoredAdmin.query(
          "update hm_gate set enabled=false,valid_until=clock_timestamp() where enabled",
        )
      ).rowCount,
      1,
    );
    assert.equal(
      (await restoredAdmin.query("delete from hm_intake")).rowCount,
      1,
    );
    assert.equal(
      (await restoredAdmin.query("select 1 from hm_intake")).rowCount,
      0,
    );
    await assert.rejects(
      restoredAdmin.query("update hm_gate set enabled=true"),
      /Advance the dispatch epoch/,
    );
    await pg(
      "psql",
      ["-X", "-v", "ON_ERROR_STOP=1", "-d", "hm_restore"],
      Buffer.from(`
      revoke execute on all functions in schema public,hm_private from public;
      ${grants}
      alter database hm_restore set default_transaction_read_only=on;`),
    );
    phase = "target isolation";
    assert.equal(
      (
        await restoredAdmin.query(
          "select from hm_probe where scope=$1 and opened is not null and completed is null",
          [retained],
        )
      ).rowCount,
      1,
    );
    const frozen = await restoredAdmin.connect();
    try {
      await frozen.query("begin read write");
      await frozen.query("select set_config('hodeconnect.scope',$1,true)", [
        retained,
      ]);
      await assert.rejects(
        accessWitness(frozen, retained, stop.witness),
        /Access witness mismatch/,
      );
      for (const row of archived.rows)
        await frozen.query(
          "insert into hm_control(scope,revision,action,ticket,credential_id) values($1,$2,$3,$4,$5)",
          [retained, row.revision, row.action, row.ticket, row.credential_id],
        );
      assert.equal(await accessWitness(frozen, retained), stop.witness);
      assert((await policy(frozen, retained)).stopped);
      await frozen.query("savepoint stale");
      await assert.rejects(stage(frozen, 2), /Stopped identity/);
      await frozen.query("rollback to stale");
      await frozen.query("commit");
    } finally {
      frozen.release(true);
    }
    assert.deepEqual(await consent(restoredAdmin), consentAtDump);
    assert.equal(
      (
        await restoredAdmin.query(
          "select count(*)::int n from hm_message where scope=$1 and initial_due is not null",
          [s],
        )
      ).rows[0].n > 0,
      true,
    );
    assert.equal(
      (
        await restoredAdmin.query(
          "select count(*)::int n from hm_message where scope=$1 and acknowledged_at is not null",
          [s],
        )
      ).rows[0].n,
      1,
    );
    const {
      rows: [target],
    } = await reader.query(`select
      current_setting('transaction_read_only')='on' as frozen,
      (select count(*)=22 and bool_and(row_security_active(oid) and relforcerowsecurity)
          from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'hm_%') as scoped,
      not has_column_privilege('hm_message','payload','SELECT')
      and not has_any_column_privilege('hm_route','SELECT')
      and not has_any_column_privilege('hm_webhook','SELECT')
      and not has_function_privilege('public.hm_trace(text,text[],integer,text)','EXECUTE')
      and (select count(*)=2 from pg_policy where polrelid in ('hm_route'::regclass,'hm_webhook'::regclass)
         and polname='isolate' and polcmd='*' and polroles='{0}' and polpermissive
         and pg_get_expr(polqual,polrelid)=$expr$(scope = current_setting('hodeconnect.scope'::text, true))$expr$
         and pg_get_expr(polwithcheck,polrelid)=pg_get_expr(polqual,polrelid))
      and not has_any_column_privilege('hm_design','SELECT')
      and not has_any_column_privilege('hm_rules','SELECT')
      and not has_any_column_privilege('hm_submission','SELECT')
      and not has_any_column_privilege('hm_asset','SELECT')
      and not has_column_privilege('hm_message','v2','SELECT')
      and not has_column_privilege('hm_template_version','definition','SELECT')
      and not has_column_privilege('hm_template_version','actor','SELECT')
      and not has_column_privilege('hm_template_change','actor','SELECT') as redacted,
      not exists(select 1 from pg_class where relnamespace='public'::regnamespace and relkind='r' and
        (has_any_column_privilege(oid,'INSERT,UPDATE,REFERENCES') or has_table_privilege(oid,'DELETE,TRUNCATE,TRIGGER'))) as no_writes,
      not has_any_column_privilege('hm_message','UPDATE,INSERT') and not has_table_privilege('hm_message','DELETE,TRUNCATE') as read_only,
      (select bool_and(not has_database_privilege(login,current_database(),'CONNECT'))
        from unnest(array['hodeconnect','hm_operator','hm_api','hm_worker','hm_inbox','hm_platform','hm_reports','hm_migrator']) login) as services_blocked`);
    assert(Object.values(target).every((value) => value === true));
    await checkRestoredRoles(restoredAdmin);
    phase = "v2 receipt and encrypted queue";
    const recoveredMessaging = await verifyMessaging(restoredAdmin, vault);
    phase = "restored scope";
    assert.equal(
      (
        await restoredAdmin.query(
          "select 1 from hm_submission where scope=$1 and intent=$2 and fingerprint is null and receipt is null",
          [s, barrier],
        )
      ).rowCount,
      1,
    );
    await assert.rejects(
      reader.query("update hm_message set state='queued' where false"),
      { code: "25006" },
    );
    await assert.rejects(observe(reader, app, new Vault(randomBytes(32)), id), {
      code: "ERR_ASSERTION",
    });
    await assert.rejects(
      observe(
        reader,
        app,
        new Vault(lookup, 1, new Map([[1, randomBytes(32)]])),
        id,
      ),
      { code: "ERR_ASSERTION" },
    );
    await assert.rejects(
      observe(reader, app, retired, id, tags),
      /reader missing/,
    );
    phase = "commercial stream and paused queue";
    assert.deepEqual(
      await observe(reader, news.app, vault, news.id),
      audit.load().newsBefore,
    );
    // The same stream must reject an ordinary sink verifier.
    await assert.rejects(
      observe(reader, { ...news.app, route: { type: "sink" } }, vault, news.id),
      { code: "ERR_ASSERTION" },
    );
    phase = "restored scope";
    const restored = await observe(reader, app, vault, id, tags);
    await inspect(restoredAdmin, s, vault, pinned, restored, seedMonth);
    phase = "signed comparison";
    const reference = audit.load();
    assert.equal(recoveredMessaging, reference.messagingDigest);
    assert.deepEqual(restored, reference.before);
    const fresh = reference.after;
    const gap = Object.fromEntries(
      [
        "messages",
        "events",
        "attempts",
        "debits",
        "reserved",
        "holds",
        "sharedHolds",
        "receipts",
        "evidence",
        "generation",
        "payloadVersion",
        "templateChanges",
      ].map((key) => [key, fresh[key] - restored[key]]),
    );
    assert(
      gap.messages === 1 &&
        gap.events === 6 &&
        gap.debits === 1 &&
        gap.reserved === 1 &&
        restored.queued === 1 &&
        fresh.decisions.length - restored.decisions.length === 2 &&
        gap.attempts === 2 &&
        gap.holds === 1 &&
        gap.sharedHolds === 2 &&
        gap.receipts === 1 &&
        gap.evidence === 1 &&
        gap.generation === 1 &&
        gap.payloadVersion === 1 &&
        gap.templateChanges === 2 &&
        fresh.editionDigest !== restored.editionDigest,
    );
    assert(
      fresh.controls.revoked &&
        !restored.controls.revoked &&
        fresh.controls.paused &&
        !restored.controls.paused,
    );
    assert(
      fresh.ledgerDigest !== restored.ledgerDigest &&
        fresh.messageDigest !== restored.messageDigest,
    );
    phase = "template reconciliation";
    assert.notEqual(fresh.templateDigest, restored.templateDigest);
    // Disposable recovery connection only. Service logins stay blocked and
    // every other connection (including the audit reader) stays read-only.
    const recoveryPool = new Pool({
      connectionString: targetURL.href,
      options: "-c default_transaction_read_only=off -c role=hodeconnect",
      max: 1,
    });
    try {
      const recovered = new Store(recoveryPool, vault);
      const { snapshot } =
        await import("../dist/src/observability/diagnostics.js");
      const held = await snapshot(recoveryPool, news.app);
      assert.equal(held.paused, true);
      assert.equal(held.commercialExpected, true);
      assert.equal(held.commercialReady, false);
      assert.equal(await recovered.claim(news.app), undefined);
      assert.deepEqual(
        await observe(reader, news.app, vault, news.id),
        reference.newsBefore,
      );
      assert.equal((await recovered.get(caller, first.id)).state, "queued");
      for (const [action, expected] of [
        ["disable", 2],
        ["delete", 3],
      ])
        await recovered.library(editor, { action, id: template, expected });
      assert.equal(
        await templateDigest(restoredAdmin, s),
        fresh.templateDigest,
      );
      assert.equal(await recovered.claim(app), undefined);
      assert.equal((await recovered.get(caller, first.id)).state, "failed");
      assert.equal(
        (
          await restoredAdmin.query(
            "select 1 from hm_message where scope=$1 and id=$2 and content_revoked and payload is null",
            [s, first.id],
          )
        ).rowCount,
        1,
      );
      await assert.rejects(
        recovered.library(editor, { id: template, action: "get" }),
        { status: 404 },
      );
    } finally {
      await recoveryPool.end();
    }
    phase = "reapply later restrictions";
    const fix = await restoredAdmin.connect();
    try {
      await fix.query("begin read write");
      const latest = reference.consentAtReview;
      assert.equal(
        (
          await fix.query(
            "update rehearsal_consent set allowed=$2,revision=$3 where scope=$1 and revision<$3",
            [s, latest.allowed, latest.revision],
          )
        ).rowCount,
        1,
      );
      await fix.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      await fix.query(
        "insert into hm_control(scope,revision,action,ticket,credential_id) values ($1,3,'pause','DRILL-3',null),($1,4,'revoke','DRILL-4',$2)",
        [s, id],
      );
      await fix.query(
        "insert into hm_suppression(scope,recipient,reason) values($1,$2,'complaint')",
        [s, vault.recipient(s, body.to.address)],
      );
      await fix.query("select public.hm_safety($1,true)", [tags]);
      assert((await policy(fix, s, id)).revoked);
      assert((await policy(fix, s, id)).paused);
      assert.equal(
        (await fix.query("select 1 from hm_gate where enabled")).rowCount,
        0,
      );
      await fix.query("commit");
    } finally {
      fix.release(true);
    }
    const guarded = await observe(reader, app, vault, id, tags);
    assert.equal(guarded.holds, fresh.holds);
    assert.equal(guarded.sharedHolds, fresh.sharedHolds);
    assert.notEqual(guarded.ledgerDigest, fresh.ledgerDigest);
    checkReopeningHolds(
      reference,
      await consent(restoredAdmin),
      guarded,
      fresh,
    );
    const readMs = Math.ceil(performance.now() - start);
    assert(readMs <= 900000);
    console.log(
      JSON.stringify({
        environment: "disposable",
        safeReadMs: readMs,
        observedWindowMs: reference.observedAt - reference.snapshotAt,
        gap,
        missingControls: fresh.decisions.length - restored.decisions.length,
        staleQueued: restored.queued,
        v2SnapshotVerified: true,
        dispatch:
          target.frozen && target.services_blocked ? "frozen" : "unsafe",
        audit: audit.dir,
        observer: audit.key,
      }),
    );
  } catch (error) {
    failed = failure(phase, error);
  } finally {
    await cleanupLab();
  }
  if (failed) throw failed;

  async function cleanupLab() {
    const cleanup = async (action) => {
      try {
        await action();
      } catch (error) {
        failed ??= failure("cleanup", error);
      }
    };
    for (const pool of [reader, restoredAdmin, runtime, operator])
      await cleanup(() => pool.end());
    if (createdDB) await cleanup(() => admin.query("drop database hm_restore"));
    if (createdRole)
      await cleanup(() => admin.query("drop role hm_restore_reader"));
  }
}

if (import.meta.main) {
  try {
    const [action, dir, key] = process.argv.slice(2);
    assert(action === "verify" && process.argv.length === 5);
    checkAudit(dir, readFileSync(key));
    console.log("Local restore audit signature verified");
  } catch {
    console.error("Local restore audit verification failed");
    process.exitCode = 1;
  }
}
