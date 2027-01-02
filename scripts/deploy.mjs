// Preinstalled on the private controller independently of candidate images.
import { createHash, createPublicKey, verify } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { protectedFile } from "../dist/src/access/tls.js";
import { decode } from "../dist/src/shared/json.js";
import { fingerprint, validatePlan } from "../dist/src/platform/plan.js";
import { portfolio } from "../dist/src/platform/portfolio.js";
import { enrollOwner } from "./enroll.mjs";
import { files, migrationCount, migrations } from "./migrations.mjs";
const { sql, checksum, bundle } = migrations((name) =>
  readFileSync(name, "utf8"),
);
export { bundle };
// The combined installation has the same bound as the staff process.
// Each isolated product still has its own narrower registry limit.
export function readProducts(path) {
  const data = decode(protectedFile(path, 8 * 1024 * 1024));
  requireState(
    Array.isArray(data?.products) &&
      data.products.every(
        (p) =>
          Array.isArray(p?.registry) &&
          Buffer.byteLength(canonicalize(p.registry)) <= 1024 * 1024,
      ),
  );
  return data;
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const decision = z.strictObject({
  policy: z.enum(["hc-install-v1", "hc-owner-v1"]),
  operation: z.uuid(),
  sequence: z.int().positive(),
  kind: z.enum(["forward", "rollback"]),
  previous: hash.nullable(),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  image: hash,
  plan: hash,
  products: hash.optional(),
  sql: hash,
  run: z.int().positive(),
  verification: z.int().positive(),
  attempt: z.int().positive(),
  backup: hash,
  preflight: hash,
  stage: hash.nullable(),
  issued: z.iso.datetime(),
  expires: z.iso.datetime(),
});
function requireState(valid) {
  if (!valid) throw new Error("Installation held");
}
export function authorize(plan, input, trust) {
  const d = decision.parse(input);
  const production = plan.environment === "production";
  requireState(
    (d.policy === "hc-owner-v1") === !!plan.solo &&
      plan.environment !== "development" &&
      production === !!d.stage &&
      d.image === plan.image &&
      d.products === plan.products &&
      (!d.products || d.previous !== null) &&
      d.plan === fingerprint(plan) &&
      d.sql === bundle,
  );
  const payload = Buffer.from(canonicalize(d));
  const identities = new Set();
  const roles = plan.solo ? ["owner"] : ["operator", "reviewer"];
  for (const role of roles) {
    const key = createPublicKey(trust(role, "key"));
    requireState(
      key.asymmetricKeyType === "ed25519" &&
        verify(
          null,
          payload,
          key,
          Buffer.from(trust(role, "signature").toString().trim(), "base64url"),
        ),
    );
    const pin = createHash("sha256")
      .update(key.export({ type: "spki", format: "der" }))
      .digest("hex");
    if (plan.solo)
      requireState(
        pin === plan.solo.releaseKey && pin !== plan.solo.recoveryKey,
      );
    identities.add(pin);
  }
  const now = Date.now();
  requireState(
    identities.size === roles.length &&
      Date.parse(d.issued) <= now &&
      now < Date.parse(d.expires) &&
      Date.parse(d.expires) - Date.parse(d.issued) <= 3600000,
  );
  return d;
}
export async function transaction(db, body) {
  await db.query("begin");
  try {
    await db.query(
      "set local lock_timeout='5s'; set local search_path=public,pg_catalog",
    );
    await body();
    await db.query("commit");
  } catch (error) {
    await db
      .query("rollback")
      .catch(() => console.error("Rollback unconfirmed"));
    throw error;
  }
}
const init = `create schema if not exists hc_release;
 revoke all on schema hc_release from public;
 create table if not exists hc_release.migration(position integer primary key, name text unique not null, digest text not null);
 create table if not exists hc_release.log(
 sequence bigint primary key, operation uuid unique not null, decision jsonb not null,
 status text not null check(status in ('pending','observed','held','reconciled')),
 started timestamptz not null default clock_timestamp(), completed timestamptz, ticket text)`;
async function verifyLedger(db) {
  const { rows } = await db.query(
    "select * from hc_release.migration order by position",
  );
  requireState(
    rows.length <= migrationCount &&
      rows.every(
        (r, i) =>
          r.position === i + 1 &&
          r.name === files[i] &&
          r.digest === checksum[i],
      ),
  );
  if (!rows.length) {
    requireState(
      !(
        await db.query(
          `select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('hm_private','staff') or (n.nspname='public' and left(c.relname,3)='hm_') limit 1`,
        )
      ).rowCount,
    );
  } else if (rows.length < 10) {
    // Only a fresh, interrupted installation may resume the bootstrap scripts.
    await transaction(db, async () => {
      await db.query(
        "lock table public.hm_stream in access exclusive mode; alter table public.hm_stream no force row level security; set local row_security=off",
      );
      requireState(
        !(await db.query("select from public.hm_stream limit 1")).rowCount,
      );
      await db.query("alter table public.hm_stream force row level security");
    });
  }
  return rows.length;
}
async function install(db, check) {
  for (let i = await verifyLedger(db); i < sql.length; i++) {
    check();
    await transaction(db, async () => {
      // Keep each migration's SET LOCAL settings inside its own transaction.
      const text = sql[i];
      const wrapped = /^begin;$/m.test(text);
      requireState(
        wrapped === /commit;\s*$/.test(text) &&
          (wrapped || i >= migrationCount),
      );
      await db.query(
        wrapped
          ? text.replace(/^begin;$/m, "").replace(/commit;\s*$/, "")
          : text,
      );
      if (i < migrationCount)
        await db.query("insert into hc_release.migration values($1,$2,$3)", [
          i + 1,
          files[i],
          checksum[i],
        ]);
    });
  }
}
async function verifyPredecessor(db, d) {
  const {
    rows: [latest],
  } = await db.query(
    "select * from hc_release.log order by sequence desc limit 1",
  );
  const { rows: active } = await db.query(
    "select decision from hc_release.log where status='observed' order by sequence desc limit 2",
  );
  requireState(
    !latest ||
      (["observed", "reconciled"].includes(latest.status) &&
        d.sequence > Number(latest.sequence)),
  );
  requireState(d.previous === (active[0]?.decision.image ?? null));
  // A manual or hosted install may never supersede a dedicated release (or vice versa).
  const pair = d.type === "hc.platform.release.1";
  if (latest)
    requireState((latest.decision.type === "hc.platform.release.1") === pair);
  if (pair && d.previous === null && d.previousInventory !== null)
    requireState(
      (
        await db.query(
          "select from hc_release.log where status='reconciled' and decision->>'inventory'=$1 limit 1",
          [d.previousInventory],
        )
      ).rowCount === 1,
    );
  if (d.kind === "rollback")
    requireState(
      active[1]?.decision.image === d.image &&
        active[1].decision.revision === d.revision &&
        active[1].decision.plan === d.plan &&
        active[1].decision.sql === d.sql &&
        active[1].decision.products === d.products &&
        (!pair ||
          ["artifact", "archive", "contracts", "pair", "panel"].every(
            (k) => active[1].decision[k] === d[k],
          )),
    );
  else if (d.products && d.image === d.previous) {
    requireState(
      active[0]?.decision.revision === d.revision &&
        active[0].decision.sql === d.sql &&
        active[0].decision.products !== d.products &&
        !(
          await db.query(
            "select from hc_release.log where status='observed' and decision->>'plan'=$1 limit 1",
            [d.plan],
          )
        ).rowCount,
    );
  } else
    requireState(
      (
        await db.query(
          "select 1 from hc_release.log where status='observed' and decision->>'image'=$1 limit 1",
          [d.image],
        )
      ).rowCount === 0,
    );
}
export async function verifyOwner(db, plan) {
  const {
    rows: [identity],
  } = await db.query(`select current_database() as name,current_user as login,
 not(rolsuper or rolreplication or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit)
 and not exists(select from pg_auth_members where member=current_user::regrole) as isolated
 from pg_roles where rolname=current_user`);
  requireState(
    identity.login === "hm_migrator" &&
      identity.name === plan.database &&
      identity.isolated,
  );
}
async function verifyFrozenDirectory(db, plan) {
  if ((await db.query("select to_regclass('staff.install') as id")).rows[0].id)
    requireState(
      (
        await db.query(
          `select not exists(select from staff.install where not readonly or locked or generation<>$1 or issuer<>$2) and not exists(select from staff.operation where state='pending') as safe`,
          [plan.generation, plan.issuer],
        )
      ).rows[0].safe,
    );
}
export async function deploy(db, value, input, trust, supervise, products) {
  return installRelease(
    db,
    value,
    () => authorize(validatePlan(value), input, trust),
    supervise,
    products,
  );
}
// A separate signature and host controller are required for the dedicated pair.
export async function deployPair(db, packet, config, supervise) {
  const { authorizePair, recordInventory, inventoryPredecessor } =
    await import("./platform/release-policy.mjs");
  const check = () => authorizePair(packet, config, Date.now());
  check();
  requireState(
    (await db.query("select pg_try_advisory_lock(42107,1) ok")).rows[0].ok,
  );
  try {
    await inventoryPredecessor(db, check());
    return await installRelease(
      db,
      config.trust.root,
      check,
      supervise,
      undefined,
      () => recordInventory(db, config, check()),
      config.next.decision.applications.map((a) => a.scope),
    );
  } finally {
    await db.query("select pg_advisory_unlock(42107,1)");
  }
}
function serviceChecks(record, plan, group) {
  if (record) return ["inventory", "api", "worker", "feedback"];
  const phases = [];
  if (plan.route !== "management" || group) phases.push("api");
  if (group || plan.route.startsWith("ses-")) phases.push("feedback");
  return phases;
}
async function installRelease(
  db,
  value,
  authorizeHere,
  supervise,
  products,
  record,
  installedScopes,
) {
  const plan = validatePlan(value);
  const group = plan.products ? portfolio(plan, products) : undefined;
  requireState(!!group === (products !== undefined));
  const d = authorizeHere();
  const windowAvailable = () =>
    requireState(
      (record ? d.until : Date.parse(d.expires)) - Date.now() > 900000,
    );
  windowAvailable();
  const check = () =>
    requireState(fingerprint(authorizeHere()) === fingerprint(d));
  await verifyOwner(db, plan);
  requireState(
    (await db.query("select pg_try_advisory_lock(78001,3) as ok")).rows[0].ok,
  );
  let pending = false,
    failed = false;
  try {
    await transaction(db, () => db.query(init));
    await verifyPredecessor(db, d);
    const pendingLock = async () => {
      const { rowCount } = await db.query(
        `select from hc_release.log where operation=$1 and status='pending'
        and exists(select from pg_locks where pid=pg_backend_pid() and locktype='advisory' and classid=78001 and objid=3 and objsubid=2 and granted)
        and (not $2::boolean or exists(select from pg_locks where pid=pg_backend_pid() and locktype='advisory' and classid=42107 and objid=1 and objsubid=2 and granted))`,
        [d.operation, !!record],
      );
      requireState(rowCount === 1);
    };
    const directory = async () => {
      const { rowCount } = await db.query(
        `select from staff.install where readonly and not locked and generation=$1 and issuer=$2
        and synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()
        and not exists(select from staff.operation where state='pending')
        and not exists(select from staff.event e where e.at < statement_timestamp()-interval '60 seconds' and not exists(select from staff.archived a where a.seq=e.seq))`,
        [plan.generation, plan.issuer],
      );
      requireState(rowCount === 1);
    };
    const run = async (phase) => {
      check();
      if (pending) await pendingLock();
      if (phase !== "freeze") windowAvailable();
      if (phase === "panel") {
        await directory();
        if (group || record)
          await transaction(db, async () => {
            await pendingLock();
            check();
            await enrollOwner(
              db,
              plan,
              group ? group.plan.entries.map((e) => e.scope) : installedScopes,
              group ? d.operation : undefined,
            );
          });
      }
      if (phase === "inventory") await record();
      await supervise(phase, d, plan, group?.plan);
      if (pending) await pendingLock();
      check();
    };
    await verifyLedger(db);
    if (!record) await run("preflight");
    windowAvailable();
    await db.query(
      "insert into hc_release.log(sequence,operation,decision,status) values($1,$2,$3,'pending')",
      [d.sequence, d.operation, d],
    );
    pending = true;
    if (record) await run("preflight");
    await run("freeze");
    await verifyFrozenDirectory(db, plan);
    await install(db, () => {
      check();
      windowAvailable();
    });
    for (const phase of [
      "verify",
      ...serviceChecks(record, plan, group),
      "paused",
      "directory",
      "panel",
      plan.environment === "staging" ? "synthetic" : "readonly",
      "observe",
    ])
      await run(phase);
    await transaction(db, async () => {
      await pendingLock();
      // A successful probe before observation does not establish that the
      // directory still permits the owner to manage every installed scope.
      if (group || record)
        await enrollOwner(
          db,
          plan,
          group ? group.plan.entries.map((e) => e.scope) : installedScopes,
        );
      await directory();
      if (record) {
        const {
          rows: [head],
        } = await db.query(
          "select digest,phase from hc_control.changes order by generation desc limit 1",
        );
        requireState(
          head?.digest === d.inventory && head.phase === "committed",
        );
      }
      check();
      requireState(
        (
          await db.query(
            "update hc_release.log set status='observed',completed=clock_timestamp() where operation=$1 and status='pending' and ($2::timestamptz is null or clock_timestamp() < $2)",
            [d.operation, record ? new Date(d.until) : null],
          )
        ).rowCount === 1,
      );
    });
    pending = false;
    return d.operation;
  } catch (error) {
    failed = true;
    if (pending) {
      try {
        await supervise("freeze", d, plan);
      } catch {
        console.error("Freeze unconfirmed. Isolate the host.");
      }
      try {
        await db.query(
          "update hc_release.log set status='held' where operation=$1 and status='pending'",
          [d.operation],
        );
      } catch {
        console.error("Release ledger unconfirmed. Reconcile before restart.");
      }
    }
    throw error;
  } finally {
    await db.query("select pg_advisory_unlock(78001,3)").catch((error) => {
      if (!failed) throw error;
      console.error("Controller lock release unconfirmed");
    });
  }
}
