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
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(4000)]);
  const z = app.zoho;
  const [ses, zoho] = await Promise.all([
    dial("email." + app.route.region + ".amazonaws.com", signal),
    z && Date.parse(z.approvedUntil) > Date.now()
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
