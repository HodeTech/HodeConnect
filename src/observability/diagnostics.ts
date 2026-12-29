import { commercial } from "../access/commercial.js";
import { binding, expectedWitness } from "../access/binding.js";
import { commercialDeadline } from "../messaging/commercial.js";
import { stoppedSql, accessWitness } from "../access/control.js";
import { observeConnectionLoss } from "../access/database.js";
import { profileLimits } from "../access/domains.js";
import { join } from "node:path";
import { X509Certificate, timingSafeEqual } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import { createServer as secureServer } from "node:https";
import { tlsConfig, workload, protectedFile } from "../access/tls.js";
import { once } from "node:events";
import { Pool } from "pg";
import { type App, digest, scope } from "../access/registry.js";
import { Observability, type Snapshot } from "./metrics.js";
import { Signals, type Role } from "./signals.js";

export async function snapshot(pool: Pool, app: App) {
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query(
      commercial(app.route)
        ? "begin isolation level repeatable read read only"
        : "begin read only",
    );
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    const { rows } = await db.query<Snapshot>(
      `with available as (
    select profile,extract(epoch from statement_timestamp()-due)::float8 as age from public.hm_message
    where scope=$1 and state in ('queued','scheduled','retry_wait') and not content_revoked and payload is not null and due<=statement_timestamp() and deadline>statement_timestamp()
   ), classes as (
     select p.profile,count(a.age)::int as ready,coalesce(max(a.age),0) as oldest
     from unnest(array['accounts','alerts','billing']) p(profile)
     left join available a on a.profile=p.profile group by p.profile
   ), outstanding as (
    select state, greatest(0,extract(epoch from statement_timestamp()-changed)::float8) as age from public.hm_message
    where scope=$1 and state in ('unknown','submitted','delayed')
   )
   select (select jsonb_object_agg(profile,jsonb_build_object('ready',ready,'oldest',oldest)) from classes) classes,
    extract(epoch from statement_timestamp())::float8 observed,
    case when public.hm_policies($2::jsonb) then w.ledger end ledger,w.daily,w.opening::float8 opening,
    exists(select 1 from public.hm_review where scope=$1) reviews,
    exists(select from public.hm_message where scope=$1 and state='failed' and v2->>'mode'='template'
      and changed>=statement_timestamp()-interval '15 minutes' and changed<=statement_timestamp()) template_failure,
    exists(select from public.hm_message where scope=$1 and state='failed' and v2->>'mode' is distinct from 'template'
      and changed>=statement_timestamp()-interval '15 minutes' and changed<=statement_timestamp()) delivery_failure,
    (select count(*)::int from public.hm_asset where scope=$1 and state='quarantine' and expires>statement_timestamp()) quarantined,
    (select greatest(0,extract(epoch from statement_timestamp()-min(created)))::int from public.hm_asset where scope=$1 and state='quarantine' and expires>statement_timestamp()) quarantine_age,
    exists(select 1 from public.hm_suppression where scope=$1) suppressed,
    (select count(*)::int from available) as ready,
    coalesce((select max(age) from available),0) as oldest,
    coalesce((select max(age) from available where profile='accounts'),0) as auth,
    coalesce((select max(age) from outstanding where state='unknown'),0) as unknown,
    (select count(*)::int from outstanding where state='unknown') as held,
    coalesce((select max(age) from outstanding where state in ('submitted','delayed')),0) as awaiting,
    ${stoppedSql} or coalesce((select action='pause' from public.hm_control where scope=$1 and action in ('pause','resume') order by revision desc limit 1),false) as paused from public.hm_window() w`,
      [scope(app), profileLimits(app)],
    );
    const data = rows[0]!;
    if (commercial(app.route)) {
      const s = scope(app);
      const until = await commercialDeadline({ db, s }, app);
      const current =
        app.environment !== "production" ||
        (await accessWitness(db, s)) === expectedWitness(app);
      const installed = binding(app);
      data.commercialExpected =
        app.enabled &&
        (installed
          ? installed.policy.mode === "active"
          : app.environment === "development" &&
            app.route.type === "sink" &&
            !app.workload);
      data.commercialReady = !!(
        data.commercialExpected &&
        !data.paused &&
        current &&
        until > data.observed * 1000
      );
    }
    await db.query("commit");
    return data;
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
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new Error("Invalid scrape token");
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

export function clockHealthy(primary: Date, now = Date.now()) {
  return Math.abs(+primary - now) <= 2000;
}
function checkTrust(tlsDir: string | undefined) {
  const apiDir = process.env.HC_API_TLS_DIR;
  if (tlsDir && apiDir) {
    if (tlsDir === apiDir) throw new Error("Separate TLS trust roots required");
    const roots = (dir: string) => {
      const pem = protectedFile(join(dir, "ca.pem"), 65536, true).toString(
        "utf8",
      );
      const certificate =
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;
      const blocks = pem.match(certificate);
      if (!blocks || pem.replace(certificate, "").trim())
        throw new Error("Invalid TLS trust roots");
      return blocks.map((block) => new X509Certificate(block).fingerprint256);
    };
    const apiRoots = new Set(roots(apiDir));
    if (roots(tlsDir).some((fp) => apiRoots.has(fp)))
      throw new Error("Separate TLS trust roots required");
  }
}
function checkMode(mode: string, role: Role, apps: App[]) {
  const container = mode === "demo-network";
  if (mode !== "local" && !container)
    throw new Error("Invalid monitoring mode");
  if (
    container &&
    apps.some((a) => a.environment !== "development" || a.route.type !== "sink")
  )
    throw new Error("Demo network is synthetic only");
  const tlsDir = process.env.HC_METRICS_TLS_DIR;
  const isolated = process.env.HC_PRIVATE === "yes";
  if (
    (isolated && (!tlsDir || role === "all")) ||
    (container && (tlsDir || role === "intake")) ||
    ((isolated || tlsDir) && process.env.HC_OTLP === "on")
  )
    throw new Error("Invalid private telemetry settings");
  checkTrust(tlsDir);
  return { tlsDir, container, isolated };
}
export async function startDiagnostics(
  role: Role,
  apps: App[],
  connectionString: string,
  runtime: Pool,
) {
  const mode = process.env.HC_OBSERVABILITY;
  if (!mode || mode === "off") {
    if (process.env.HC_OTLP === "on")
      throw new Error("OTLP requires monitoring");
    return;
  }
  const { tlsDir, container, isolated } = checkMode(mode, role, apps);
  if (apps.length > 16 || new Set(apps.map((a) => a.environment)).size !== 1)
    throw new Error("Separate telemetry environments or split registry");
  const tokenFile = process.env.HC_METRICS_TOKEN_FILE;
  if (!tokenFile) throw new Error("Missing metrics token file");
  const token = protectedFile(tokenFile).toString("utf8").trim();
  if (apps.some((a) => a.credentials.some((c) => c.sha256 === digest(token))))
    throw new Error("Separate product and scrape credentials");
  const port = Number(
    process.env.HC_METRICS_PORT ??
      { worker: 9465, intake: 9466, api: 9464, all: 9464 }[role] ??
      9464,
  );
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid metrics port");
  const signals =
    process.env.HC_OTLP === "on"
      ? Signals.local(
          role,
          container,
          Number(process.env.HC_TRACE_RATIO ?? 0.1),
        )
      : undefined;
  const obs = new Observability(role, signals);
  for (const app of apps) obs.register(app);
  const listener = diagnostics(obs, token, tlsDir);
  const monitor = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 1000,
    statement_timeout: 1500,
    query_timeout: 2500,
    idle_in_transaction_session_timeout: 3000,
  });
  observeConnectionLoss(monitor, () =>
    obs.database(false, runtime.waitingCount),
  );
  let checking = false,
    sampling = false;
  const check = async () => {
    if (checking) return;
    checking = true;
    try {
      const primary = (
        await monitor.query<{ instant: Date }>(
          "select clock_timestamp() instant",
        )
      ).rows[0]!.instant;
      obs.database(!isolated || clockHealthy(primary), runtime.waitingCount);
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
