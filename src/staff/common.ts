import type { Pool, PoolClient } from "pg";
import { z } from "zod";
export class Denied extends Error {
  constructor(
    readonly status = 403,
    readonly field?: string,
  ) {
    super("Request refused");
  }
}
// Only a same-key submission that reached expiry validation after receipt lookup.
export class ExpiredProbe extends Denied {
  constructor() {
    super(422, "provider");
  }
}
export const reason = z.string().regex(/^[A-Z][A-Z0-9]{1,11}-[1-9]\d{0,11}$/);
export const uuid = z.uuid().toLowerCase();
export type DB = PoolClient;
export async function tx<T>(pool: Pool, fn: (db: DB) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query(
      "begin;set local search_path=pg_catalog,staff;set local lock_timeout='3s';set local statement_timeout='6s'",
    );
    const value = await fn(db);
    await db.query("commit");
    return value;
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
// Serialize directory refresh/recovery against protected requests, and writers within each scope.
export async function lock(db: DB, exclusive = false) {
  await db.query(
    exclusive
      ? "select pg_advisory_xact_lock(78001,1)"
      : "select pg_advisory_xact_lock_shared(78001,1)",
  );
}
export async function scopeLock(db: DB, scope: string) {
  await db.query("select pg_advisory_xact_lock(78002,hashtext($1))", [scope]);
}
export async function audit(
  db: DB,
  actor: { person: string | null; role: string; scope: string | null },
  {
    action,
    target,
    reason,
    operation,
    outcome,
    prior,
    revision,
    details,
    bootstrapGeneration,
  }: {
    action: string;
    target: string;
    reason: string;
    operation: string;
    outcome: string;
    prior?: number | string | undefined;
    revision?: number | string | undefined;
    details?: Record<string, unknown>;
    bootstrapGeneration?: string;
  },
) {
  await db.query(
    "insert into event(actor,role,scope,action,target,reason,operation,outcome,prior,revision,details) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::jsonb,'{}') || jsonb_build_object('generation',coalesce((select generation from install),$12::uuid)))",
    [
      actor.person,
      actor.role,
      actor.scope,
      action,
      target,
      reason,
      operation,
      outcome,
      prior,
      revision,
      details,
      bootstrapGeneration,
    ],
  );
}
export async function revoke(
  db: DB,
  id: string,
  scope: string | null,
  status: string,
) {
  await clearAccess(db, id, scope);
  await db.query(
    "update member set status=$3,revision=revision+1 where person=$1 and (scope=$2 or $2 is null) and status='active'",
    [id, scope, status],
  );
}
export async function clearAccess(db: DB, id: string, scope: string | null) {
  await db.query(
    "delete from sessions where person=$1 and (scope=$2 or $2 is null or scope is null)",
    [id, scope],
  );
  await db.query(
    "update invitation set status='cancelled',revision=revision+1 where $1 in(target,requester,approver) and (scope=$2 or $2 is null) and status in('requested','approved')",
    [id, scope],
  );
}
export async function ensureSettled(
  db: DB,
  scope: string | null,
  emergency = false,
) {
  if (
    scope &&
    (
      await db.query(
        "select 1 from operation where scope=$1 and state='pending' and (not $2 or emergency)",
        [scope, emergency],
      )
    ).rowCount
  )
    throw new Denied(423);
}
