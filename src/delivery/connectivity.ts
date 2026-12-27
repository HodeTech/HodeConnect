import { policy } from "../access/control.js";
import { leaseRoute } from "../messages/render.js";
import { connect } from "node:tls";
import { once } from "node:events";
import type { Pool } from "pg";
import { type App, scope } from "../access/registry.js";
import { messagingPin } from "../storage/catalog.js";
import { live } from "./directory.js";
import { endpoints } from "./zoho/send.js";

// No HTTP request, credentials, envelope or staff-controlled destination.
// Only an isolated production worker with an approved test binding runs this.
async function handshake(host: string, signal: AbortSignal) {
  const socket = connect({
    host,
    servername: host,
    port: 443,
    minVersion: "TLSv1.2",
    rejectUnauthorized: true,
  });
  try {
    await once(socket, "secureConnect", { signal });
    return socket.authorized;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}
async function active(pool: Pool, app: App, epoch: number) {
  const s = scope(app);
  const db = await pool.connect();
  try {
    await db.query("begin read only");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const { paused } = await policy(db, s);
    const { rows } = await db.query(
      `select statement_timestamp() checked
      from hm_gate g join hm_stream st using(scope)
      where g.scope=$1 and g.enabled and g.epoch=$2 and g.route=$3
        and g.valid_until>statement_timestamp() and st.messaging_pin=$4`,
      [s, epoch, leaseRoute(app), messagingPin(app)],
    );
    await db.query("commit");
    return paused ? undefined : (rows[0]?.checked as Date | undefined);
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}
export async function checkConnections(
  pool: Pool,
  app: App,
  epoch: number,
  shutdown: AbortSignal,
  dial = handshake,
) {
  if (
    !live(app) ||
    !app.enabled ||
    !app.deliveryTest ||
    app.route.type !== "ses-production" ||
    shutdown.aborted
  )
    return;
  const checked = await active(pool, app, epoch);
  if (!checked || shutdown.aborted) return;
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(4000)]);
  const z = app.zoho;
  const [ses, zoho] = await Promise.all([
    dial("email." + app.route.region + ".amazonaws.com", signal),
    z && Date.parse(z.approvedUntil) > +checked
      ? dial(new URL(endpoints[z.region]).hostname, signal)
      : null,
  ]);
  if (shutdown.aborted) return;
  // Local setting expires with the statement. Never hold a DB client during DNS or TLS.
  await pool.query(
    "select public.hm_record_tls(set_config('hodeconnect.scope',$1,true),$2,$3,$4,$5)",
    [scope(app), epoch, messagingPin(app), ses, zoho],
  );
}
