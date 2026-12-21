import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { Pool } from "pg";
import { type App, scope } from "../access/registry.js";
import { Observability, type Snapshot } from "./metrics.js";
import { Signals, type Role } from "./signals.js";

export async function snapshot(pool: Pool, app: App) {
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin read only");
    await db.query("select set_config('hodemail.scope',$1,true)", [scope(app)]);
    const { rows } = await db.query<Snapshot>(
      `with available as (
    select profile,extract(epoch from now()-due)::float8 as age from public.hm_message
    where scope=$1 and state in ('queued','scheduled','retry_wait') and due<=now() and deadline>now()
   ), outstanding as (
    select state, greatest(0,extract(epoch from now()-changed)::float8) as age from public.hm_message
    where scope=$1 and state in ('unknown','submitted','delayed')
   )
   select (select count(*)::int from available) as ready,
    coalesce((select max(age) from available),0) as oldest,
    coalesce((select max(age) from available where profile='accounts'),0) as auth,
    coalesce((select max(age) from outstanding where state='unknown'),0) as unknown,
    (select count(*)::int from outstanding where state='unknown') as held,
    coalesce((select max(age) from outstanding where state in ('submitted','delayed')),0) as awaiting,
    coalesce((select action='pause' from public.hm_control where scope=$1 and action in ('pause','resume') order by revision desc limit 1),false) as paused`,
      [scope(app)],
    );
    await db.query("commit");
    return rows[0]!;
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

export function diagnostics(obs: Observability, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error("Invalid scrape token");
  const secret = Buffer.from("Bearer " + token);
  return createServer(
    { requestTimeout: 5000, headersTimeout: 4000, maxHeaderSize: 4096 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (
        req.method !== "GET" ||
        !["/livez", "/readyz", "/metrics"].includes(req.url ?? "")
      ) {
        res.writeHead(404).end();
        return;
      }
      if (req.url !== "/metrics") {
        const ok = req.url === "/livez" || obs.ready();
        res
          .writeHead(ok ? 200 : 503, { "Content-Type": "application/json" })
          .end(JSON.stringify({ ok }));
        return;
      }
      const actual = Buffer.from(req.headers.authorization ?? "");
      if (
        req.headersDistinct.authorization?.length !== 1 ||
        actual.length !== secret.length ||
        !timingSafeEqual(secret, actual)
      ) {
        res.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
        return;
      }
      try {
        obs.ready();
        const data = await obs.registry.metrics();
        res
          .writeHead(200, { "Content-Type": obs.registry.contentType })
          .end(data);
      } catch {
        res.writeHead(503).end();
      }
    },
  );
}

export async function startDiagnostics(
  role: Role,
  apps: App[],
  connectionString: string,
  runtime: Pool,
) {
  const mode = process.env.HM_OBSERVABILITY;
  if (!mode || mode === "off") return;
  const container = mode === "demo-network";
  if (mode !== "local" && !container) throw Error("Invalid monitoring mode");
  if (
    container &&
    apps.some((a) => a.environment !== "development" || a.route.type !== "sink")
  )
    throw Error("Demo network is synthetic only");
  const tokenFile = process.env.HM_METRICS_TOKEN_FILE;
  if (!tokenFile) throw Error("Missing metrics token file");
  const token = readFileSync(tokenFile, "utf8").trim();
  const port = Number(
    process.env.HM_METRICS_PORT ?? (role === "worker" ? 9465 : 9464),
  );
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error("Invalid metrics port");
  const signals =
    process.env.HM_OTLP === "on"
      ? Signals.local(
          role,
          container,
          Number(process.env.HM_TRACE_RATIO ?? 0.1),
        )
      : undefined;
  const obs = new Observability(role, signals);
  const listener = diagnostics(obs, token);
  const monitor = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 1000,
    statement_timeout: 1500,
    query_timeout: 2500,
    idle_in_transaction_session_timeout: 3000,
  });
  monitor.on("error", () => obs.database(false, runtime.waitingCount));
  let checking = false,
    sampling = false;
  const check = async () => {
    if (checking) return;
    checking = true;
    try {
      await monitor.query("select 1");
      obs.database(true, runtime.waitingCount);
    } catch {
      obs.database(false, runtime.waitingCount);
    } finally {
      checking = false;
    }
  };
  const sample = async () => {
    if (sampling || role === "api") return;
    sampling = true;
    try {
      for (const a of apps) {
        try {
          obs.snapshot(a, await snapshot(monitor, a));
        } catch {
          obs.snapshot(a);
        }
      }
    } finally {
      sampling = false;
    }
  };
  listener.listen(port, container ? "0.0.0.0" : "127.0.0.1");
  try {
    await once(listener, "listening");
  } catch (err) {
    await obs.close();
    await monitor.end();
    throw err;
  }
  const probe = setInterval(check, 5000);
  const sampler = setInterval(sample, 5000);
  void check();
  void sample();
  return {
    obs,
    async stop() {
      obs.drain();
      clearInterval(probe);
      clearInterval(sampler);
      listener.close();
      listener.closeAllConnections();
      await Promise.allSettled([monitor.end(), obs.close()]);
    },
  };
}
