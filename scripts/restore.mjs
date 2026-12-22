// Invoked only by the disposable loopback harness. No API or worker process.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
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
import { control, credentialId, policy } from "../dist/src/access/control.js";
import { Vault } from "../dist/src/access/vault.js";
import { submission } from "../dist/src/api/openapi.js";
import { iso } from "../dist/src/messages/model.js";
import { safetyTags } from "../dist/src/storage/accounting.js";
import { Store } from "../dist/src/storage/store.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const grants = `
grant select(scope,sequence,floor,key_check,catalog_generation,catalog_digest,payload_version) on hm_stream to hm_restore_reader;
grant select(version,verifier) on hm_key to hm_restore_reader;
grant select(id,state,revision,payload_version) on hm_message to hm_restore_reader;
grant select(sequence) on hm_event to hm_restore_reader;
grant select(scope,revision,action,actor,recorded,ticket,credential_id) on hm_control to hm_restore_reader;
grant select(reason) on hm_suppression to hm_restore_reader;
grant execute on function hm_check to hm_restore_reader;
grant select(attempt,route,receipt_hash) on hm_attempt_receipt to hm_restore_reader;
grant select(kind) on hm_evidence to hm_restore_reader;
grant select(kind,revision,digest) on hm_catalog_revision to hm_restore_reader;
grant select on hm_ledger to hm_restore_reader;`;

// Take one consistent projection. Never copy message variables, addresses,
// raw event bodies, tokens, derived credential IDs or provider receipt IDs.
async function observe(pool, s, vault, id, tags = []) {
  const db = await pool.connect();
  try {
    await db.query("begin isolation level repeatable read read only");
    await db.query("select set_config('hodemail.scope',$1,true)", [s]);
    const {
      rows: [stream],
    } = await db.query(
      `select sequence::int, floor::int,
       catalog_generation, catalog_digest, key_check, payload_version from hm_stream where scope=$1`,
      [s],
    );
    assert(stream && stream.key_check === vault.tag(s, "key-check", "v1"));
    const { rows: keys } = await db.query(
      `select needed.version,k.verifier from
        (select $1::int version union select payload_version from hm_message
         where state in ('scheduled','queued','retry_wait','dispatching')) needed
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
      'select id,revision,state from hm_message order by id collate "C"',
    );
    const { rows: ledger } = await db.query(
      'select attempt,message_id,outcome,micros from hm_ledger order by attempt collate "C"',
    );
    const { rows: editions } = await db.query(
      "select kind,revision,digest from hm_catalog_revision order by kind,revision",
    );
    const { rows: decisions } = await db.query(
      "select revision,action,actor,recorded,ticket from hm_control order by revision",
    );
    const { rows: bindings } = await db.query(
      "select attempt,route,receipt_hash from hm_attempt_receipt order by attempt",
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
      payloadVersion: stream.payload_version,
      generation: stream.catalog_generation,
      catalogDigest: stream.catalog_digest,
      editionDigest: digest(canonicalize(editions)),
      messageDigest: digest(canonicalize(entries)),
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
  write(
    join(dir, "observer.pub"),
    publicKey.export({ type: "spki", format: "pem" }),
  );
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
    load() {
      const stored = readFileSync(file);
      assert(
        verify(null, stored, publicKey, readFileSync(join(dir, "record.sig"))),
      );
      return JSON.parse(stored);
    },
  };
}

export async function restoreDrill({ container, admin, env }) {
  const runtime = new Pool({ connectionString: env.HM_DB });
  const operator = new Pool({ connectionString: env.HM_CONTROL_DB });
  const readerURL = new URL(env.HM_DB);
  assert.equal(readerURL.hostname, "127.0.0.1");
  readerURL.username = "hm_restore_reader";
  readerURL.password = randomToken();
  readerURL.pathname = "/hm_restore";
  const reader = new Pool({ connectionString: readerURL.href });
  const pg = (program, args, input) =>
    execFileSync(
      "docker",
      ["exec", "-i", container, program, "-U", "postgres", ...args],
      { stdio: "pipe", input, timeout: 60000, maxBuffer: 16 * 1024 * 1024 },
    );
  let phase = "seed";
  try {
    const lookup = Buffer.from(env.HM_MASTER, "base64url");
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
        ],
      },
    ]);
    assert(app.environment === "development" && app.route.type === "sink");
    const caller = { app, key: app.credentials[0] };
    const s = scope(app),
      id = credentialId(caller.key.sha256);
    await store.ready(app);
    const body = submission({
      ...read("contracts/examples/incident.json"),
      expiresAt: iso(Date.now() + 600000),
    });
    const first = await store.submit(caller, body, randomToken());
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
    const before = await observe(runtime, s, vault, id, tags);
    assert(
      before.queued === 1 &&
        !before.controls.revoked &&
        !before.controls.paused,
    );
    phase = "dump";
    const snapshotAt = Date.now();
    const backup = pg("pg_dump", ["-Fc", "-d", "postgres"]);
    phase = "later evidence";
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
    await control(operator, [app], ["pause", s, "2", "DRILL-3"]);
    await control(operator, [app], ["revoke", s, "3", "DRILL-4", id]);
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
    const after = await observe(runtime, s, retired, id, tags);
    const ordered = (items, key) =>
      items.sort((a, b) => (a[key] < b[key] ? -1 : 1));
    assert.equal(
      after.messageDigest,
      digest(
        canonicalize(
          ordered(
            [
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
        after.debits === 1 &&
        after.reserved === 1 &&
        after.unknown === 1,
    );
    const checkSafety = (projection) => {
      assert.equal(projection.sharedHolds, 2);
      assert.equal(projection.receipts, 1);
      assert.equal(
        projection.receiptDigest,
        digest(
          canonicalize([
            {
              attempt: mail.attemptId,
              route: digest(canonicalize(app.route)),
              receipt_hash: digest("local-proof"),
            },
          ]),
        ),
      );
    };
    checkSafety(after);
    assert.throws(() => checkSafety({ ...after, sharedHolds: 1 }));
    assert.throws(() => checkSafety({ ...after, receipts: 0 }));
    const audit = retainAudit({
      snapshotAt,
      backupDigest: digest(backup),
      observedAt: Date.now(),
      before,
      after,
    });

    phase = "restore";
    const start = performance.now();
    assert.equal(digest(backup), audit.load().backupDigest);
    await admin.query("create database hm_restore template template0");
    await admin.query("revoke all on database hm_restore from public");
    await admin.query(`create role hm_restore_reader login password '${readerURL.password}'
      nosuperuser nobypassrls noinherit`);
    await admin.query(
      "grant connect on database hm_restore to hm_restore_reader",
    );
    pg(
      "pg_restore",
      [
        "--exit-on-error",
        "--single-transaction",
        "--no-acl",
        "-d",
        "hm_restore",
      ],
      backup,
    );
    pg(
      "psql",
      ["-X", "-v", "ON_ERROR_STOP=1", "-d", "hm_restore"],
      Buffer.from(`
      revoke execute on all functions in schema public from public;
      ${grants}
      alter database hm_restore set default_transaction_read_only=on;`),
    );
    phase = "target isolation";
    const {
      rows: [target],
    } = await reader.query(`select
      current_setting('transaction_read_only')='on' as frozen,
      row_security_active('hm_message') as scoped,
      not has_column_privilege('hm_message','payload','SELECT') as redacted,
      not has_table_privilege('hm_message','UPDATE') as no_update,
      not has_database_privilege('hodemail',current_database(),'CONNECT') as runtime_blocked,
      not has_database_privilege('hm_operator',current_database(),'CONNECT') as operator_blocked`);
    assert(Object.values(target).every((value) => value === true));
    await assert.rejects(
      reader.query("update hm_message set state='queued' where false"),
      { code: "25006" },
    );
    await assert.rejects(observe(reader, s, new Vault(randomBytes(32)), id), {
      code: "ERR_ASSERTION",
    });
    await assert.rejects(
      observe(
        reader,
        s,
        new Vault(lookup, 1, new Map([[1, randomBytes(32)]])),
        id,
      ),
      { code: "ERR_ASSERTION" },
    );
    await assert.rejects(
      observe(reader, s, retired, id, tags),
      /reader missing/,
    );
    const restored = await observe(reader, s, vault, id, tags);
    phase = "independent comparison";
    const reference = audit.load();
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
        gap.payloadVersion === 1,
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
        dispatch: "frozen",
        audit: audit.dir,
      }),
    );
  } catch (error) {
    // Messages, assertion diffs and child process output may contain snapshot data.
    const code = error?.code;
    const detail =
      typeof code === "string" &&
      /^(?:ERR_ASSERTION|EACCES|ENOENT|ETIMEDOUT|ECONNREFUSED|[0-9]{2}[0-9A-Z]{3})$/.test(
        code,
      )
        ? code
        : "unclassified";
    throw Error(
      `Isolated restore rehearsal failed at ${phase} (${detail}). Keep dispatch frozen.`,
    );
  } finally {
    await Promise.all([reader.end(), runtime.end(), operator.end()]);
  }
}
