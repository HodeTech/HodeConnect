import { startDiagnostics } from "./observability/diagnostics.js";
import type { Loop } from "./observability/metrics.js";
import type { App } from "./access/registry.js";
import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { once } from "node:events";
import { Pool } from "pg";
import { registry } from "./access/registry.js";
import { sealCatalogProfile } from "./storage/catalog.js";
import { Store } from "./storage/store.js";
import { Vault } from "./access/vault.js";
import { server } from "./api/http.js";
import { Simulator } from "./delivery/ses/send.js";
import { Sink } from "./delivery/sink.js";
import { dispatch } from "./delivery/worker.js";
import { poller } from "./delivery/ses/poller.js";
import { decode } from "./shared/json.js";

async function main() {
  const {
    HM_DB,
    HM_MASTER,
    HM_REGISTRY,
    HM_MODE = "all",
    HM_PORT = "3100",
  } = process.env;
  if (
    !HM_DB ||
    !HM_MASTER ||
    !HM_REGISTRY ||
    (HM_MODE !== "api" && HM_MODE !== "worker" && HM_MODE !== "all")
  )
    throw Error();
  const apps = registry(decode(readFileSync(HM_REGISTRY)));
  for (const app of apps) sealCatalogProfile(app);
  if (
    apps.some((a) => a.route.type === "ses-simulator") &&
    (process.env.HM_ALLOW_SIMULATOR !== "yes" || HM_MODE === "all")
  )
    throw Error();
  const pool = new Pool({
    connectionString: HM_DB,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  });
  pool.on("error", () => console.error("Database connection interrupted"));
  const vault = new Vault(Buffer.from(HM_MASTER, "base64url"));
  let monitoring: Awaited<ReturnType<typeof startDiagnostics>>;
  const stop = new AbortController();
  const { signal } = stop;
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  const tasks: Promise<void>[] = [];
  let api: ReturnType<typeof server> | undefined;
  function run(app: App, task: Loop, work: () => Promise<unknown>, ms: number) {
    monitoring?.obs.expect(app, task);
    tasks.push(
      (async () => {
        let delay = ms;
        while (!signal.aborted) {
          try {
            const busy = await work();
            // A local sink has no shared supplier budget. Keep simulator pacing fixed.
            if (task === "dispatch" && app.route.type === "sink")
              delay = busy ? 0 : Math.min(500, Math.max(ms, delay * 2));
            monitoring?.obs.cycle(app, task, true);
          } catch {
            delay = ms;
            if (!signal.aborted) {
              monitoring?.obs.cycle(app, task, false);
              console.error("Worker operation failed");
            }
          }
          if (!signal.aborted)
            await pause(delay, undefined, { signal }).catch(() => {});
        }
      })(),
    );
  }
  try {
    const result = await pool.query<{
      safe: boolean;
    }>(`select not (rolsuper or rolbypassrls) and
   (select bool_and(row_security_active(oid)) and count(*)=7 from pg_class
   where relnamespace='public'::regnamespace and relname in ('hm_message','hm_stream','hm_event','hm_evidence','hm_suppression','hm_control','hm_catalog_revision'))
   and has_table_privilege('public.hm_catalog_revision','SELECT')
   and has_table_privilege('public.hm_catalog_revision','INSERT')
   and not has_any_column_privilege('public.hm_catalog_revision','UPDATE')
   and not has_table_privilege('public.hm_catalog_revision','DELETE,TRUNCATE')
   and has_table_privilege('public.hm_control','SELECT')
   and not has_any_column_privilege('public.hm_control','INSERT,UPDATE')
   and not has_table_privilege('public.hm_control','DELETE,TRUNCATE') safe
   from pg_roles where rolname=current_user`);
    if (!result.rows[0]?.safe) throw Error();
    await pool.query(
      "select trace_parent,evidence_route,content_pin from public.hm_message limit 0",
    );
    monitoring = await startDiagnostics(HM_MODE, apps, HM_DB, pool);
    const store = new Store(pool, vault, Date.now, monitoring?.obs);
    for (const app of apps) await store.ready(app);
    if (HM_MODE !== "worker") {
      api = server(apps, store, monitoring?.obs);
      api.listen(Number(HM_PORT), "127.0.0.1");
      await once(api, "listening");
      console.log("HodeMail listening on http://127.0.0.1:" + HM_PORT);
    }
    if (HM_MODE !== "api")
      for (const app of apps) {
        run(app, "sweep", () => store.sweep(app), 5000);
        const r = app.route;
        const adapter = r.type === "sink" ? new Sink() : new Simulator(r);
        if (r.type === "ses-simulator" && adapter instanceof Simulator) {
          const poll = poller(store, app, r, adapter, monitoring?.obs);
          run(app, "feedback", () => poll(signal), 1000);
        }
        if (app.enabled)
          run(
            app,
            "dispatch",
            () => dispatch(store, app, adapter, monitoring?.obs),
            r.type === "sink" ? 100 : 1100,
          );
      }
    monitoring?.obs.startedServing();
    if (!signal.aborted) await once(signal, "abort");
  } finally {
    shutdown();
    monitoring?.obs.drain();
    if (api?.listening)
      await new Promise<void>((done) => api?.close(() => done()));
    await Promise.all(tasks);
    await monitoring?.stop();
    await pool.end();
  }
}
main().catch(() => {
  console.error(
    "HodeMail startup failed. Check registry, environment, port and database permissions.",
  );
  process.exitCode = 1;
});
