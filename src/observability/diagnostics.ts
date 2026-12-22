import { timingSafeEqual } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import { createServer as secureServer } from "node:https";
import { tlsConfig, workload, protectedFile } from "../access/tls.js";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { Pool } from "pg";
import { type App, digest, scope } from "../access/registry.js";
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
   ), classes as (
     select p.profile,count(a.age)::int as ready,coalesce(max(a.age),0) as oldest
     from unnest(array['accounts','alerts','billing']) p(profile)
     left join available a on a.profile=p.profile group by p.profile
   ), sample as materialized (
     select created, micros, tariff->>'currency' currency, coalesce(outcome,'held') disposition
     from public.hm_ledger where scope=$1 limit 50001
   ), totals as (
     select d.disposition,count(s.micros)::int as attempts,coalesce(sum(s.micros),0) as micros
     from unnest(array['held','debit','release']) d(disposition)
     left join sample s on s.disposition=d.disposition
       and (s.disposition='held' or date_trunc('month',s.created,'UTC')=date_trunc('month',now(),'UTC'))
     group by d.disposition
   ), outstanding as (
    select state, greatest(0,extract(epoch from now()-changed)::float8) as age from public.hm_message
    where scope=$1 and state in ('unknown','submitted','delayed')
   )
   select (select jsonb_object_agg(profile,jsonb_build_object('ready',ready,'oldest',oldest)) from classes) classes,
    case when (select count(*) from sample)<=50000
      and not exists(select 1 from sample where currency is distinct from 'USD' or disposition not in ('held','debit','release') or created>now())
      and (select sum(micros) from totals)<=9007199254740991
      then (select jsonb_object_agg(disposition,jsonb_build_object('attempts',attempts,'micros',micros)) from totals) end ledger,
    (select count(*)::int from sample where created>now()-interval '24 hours') daily,
    exists(select 1 from public.hm_review where scope=$1) reviews,
    exists(select 1 from public.hm_suppression where scope=$1) suppressed,
    (select count(*)::int from available) as ready,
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

export function diagnostics(
  obs: Observability,
  token: string,
  tlsDir?: string,
) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error("Invalid scrape token");
  const secret = Buffer.from("Bearer " + token);
  const options = {
    requestTimeout: 5000,
    headersTimeout: 4000,
    maxHeaderSize: 4096,
  };
  const handler: RequestListener = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (tlsDir) {
      try {
        workload(req);
      } catch {
        res.writeHead(401).end();
        return;
      }
    }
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
  };
  const server = tlsDir
    ? secureServer({ ...options, ...tlsConfig(tlsDir) }, handler)
    : createServer(options, handler);
  server.maxConnections = 32;
  return server;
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
  const tlsDir = process.env.HM_METRICS_TLS_DIR;
  const isolated = process.env.HM_PRIVATE === "yes";
  if (
    (isolated && (!tlsDir || role === "all")) ||
    (container && (tlsDir || role === "intake")) ||
    ((isolated || tlsDir) && process.env.HM_OTLP === "on")
  )
    throw Error("Invalid private telemetry settings");
  if (apps.length > 16 || new Set(apps.map((a) => a.environment)).size !== 1)
    throw Error("Separate telemetry environments or split registry");
  const tokenFile = process.env.HM_METRICS_TOKEN_FILE;
  if (!tokenFile) throw Error("Missing metrics token file");
  const token = (tlsDir ? protectedFile(tokenFile) : readFileSync(tokenFile))
    .toString("utf8")
    .trim();
  if (apps.some((a) => a.credentials.some((c) => c.sha256 === digest(token))))
    throw Error("Separate product and scrape credentials");
  const port = Number(
    process.env.HM_METRICS_PORT ??
      (role === "worker" ? 9465 : role === "intake" ? 9466 : 9464),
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
  const listener = diagnostics(obs, token, tlsDir);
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
    if (sampling || role === "api" || role === "intake") return;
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
