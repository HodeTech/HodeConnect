import type { App } from "../access/registry.js";
import { scope } from "../access/registry.js";
import type { Pool } from "pg";
import type { Tx } from "./transaction.js";
import { leaseRoute } from "../messages/render.js";
import { Problem } from "../messages/model.js";

// hm_order_gate and hm_intake_time take the exclusive scope lock. During a
// claim the fresh read follows both stream and shared capacity lock waits.
export async function verifyGate(
  t: Tx,
  app: App,
  epoch: number,
  current?: string,
) {
  let ready = true;
  const route = app.route;
  if (route.type === "ses-canary") {
    // Require a clean delivery before another handoff, including across workers.
    const result = await t.db.query(
      `select clock_timestamp()>=$2 and clock_timestamp()<$3 and
      not exists(select 1 from hm_message where scope=$1 and
       (state in ('unknown','delayed','complained','bounced','failed','suppressed','expired'))) and
      not exists(select 1 from hm_review where scope=$1) as ok,not exists(select 1 from hm_message where scope=$1 and (state='submitted' or (state='dispatching' and attempt is distinct from $4))) as ready`,
      [t.s, route.opens, route.closes, current ?? null],
    );
    ready = result.rows[0]?.ready;
    if (!result.rows[0]?.ok || (!ready && current))
      throw new Problem(503, "unavailable");
  }
  const { rows } = await t.db.query<{ ok: boolean }>(
    `select enabled and epoch=$2 and route=$3 and valid_until>clock_timestamp()
   and ($4::boolean or exists(select 1 from hm_intake where scope=$1 and route=$3 and epoch=$2
     and healthy and checked between clock_timestamp()-interval '30 seconds' and clock_timestamp())) ok
   from hm_gate where scope=$1`,
    [t.s, epoch, leaseRoute(app), app.route.type === "sink"],
  );
  if (!rows[0]?.ok) throw new Problem(503, "unavailable");
  return ready;
}
export async function intakeHeartbeat(
  pool: Pool,
  app: App,
  epoch: number,
  healthy: boolean,
  route = leaseRoute(app),
) {
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    // A failure or expired heartbeat requires a higher epoch. Persist this
    // across restarts and concurrent intakes under the existing scope lock.
    const result = await db.query<{ healthy: boolean }>(
      `insert into hm_intake(scope,route,epoch,healthy) values($1,$2,$3,$4)
 on conflict(scope,route) do update set epoch=excluded.epoch,
 healthy=excluded.healthy and (excluded.epoch>hm_intake.epoch or
 (hm_intake.healthy and hm_intake.checked between excluded.checked-interval '30 seconds' and excluded.checked))
 returning healthy`,
      [scope(app), route, epoch, healthy],
    );
    await db.query("commit");
    return result.rows[0]!.healthy;
  } catch (err) {
    try {
      await db.query("rollback");
    } catch {
      discard = true;
    }
    throw err;
  } finally {
    db.release(discard);
  }
}
