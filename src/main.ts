import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { once } from "node:events";
import { Pool } from "pg";
import { registry } from "./settings.js";
import { Store } from "./store.js";
import { Vault } from "./vault.js";
import { server } from "./http.js";
import { Simulator, Sink, dispatch, poller } from "./provider.js";
import { decode } from "./contract.js";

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
    !["api", "worker", "all"].includes(HM_MODE)
  )
    throw Error();
  const apps = registry(decode(readFileSync(HM_REGISTRY)));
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
  const store = new Store(pool, new Vault(Buffer.from(HM_MASTER, "base64url")));
  const stop = new AbortController();
  const { signal } = stop;
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  const tasks: Promise<void>[] = [];
  const api = server(apps, store);
  function run(work: () => Promise<unknown>, ms: number) {
    tasks.push(
      (async () => {
        while (!signal.aborted) {
          try {
            await work();
          } catch {
            if (!signal.aborted) console.error("Worker operation failed");
          }
          if (!signal.aborted)
            await pause(ms, undefined, { signal }).catch(() => {});
        }
      })(),
    );
  }
  try {
    const result = await pool.query<{
      safe: boolean;
    }>(`select not (rolsuper or rolbypassrls) and
   (select bool_and(row_security_active(oid)) and count(*)=6 from pg_class
   where relnamespace='public'::regnamespace and relname in ('hm_message','hm_stream','hm_event','hm_evidence','hm_suppression','hm_control'))
   and has_table_privilege('public.hm_control','SELECT')
   and not has_any_column_privilege('public.hm_control','INSERT,UPDATE')
   and not has_table_privilege('public.hm_control','DELETE,TRUNCATE') safe
   from pg_roles where rolname=current_user`);
    if (!result.rows[0]?.safe) throw Error();
    for (const app of apps) await store.ready(app);
    if (HM_MODE !== "worker") {
      api.listen(Number(HM_PORT), "127.0.0.1");
      await once(api, "listening");
      console.log("HodeMail listening on http://127.0.0.1:" + HM_PORT);
    }
    if (HM_MODE !== "api")
      for (const app of apps) {
        run(() => store.sweep(app), 5000);
        const r = app.route;
        const adapter = r.type === "sink" ? new Sink() : new Simulator(r);
        if (r.type === "ses-simulator" && adapter instanceof Simulator) {
          const poll = poller(store, app, r, adapter);
          run(() => poll(signal), 1000);
        }
        if (app.enabled)
          run(
            () => dispatch(store, app, adapter),
            r.type === "sink" ? 100 : 1100,
          );
      }
    if (!signal.aborted) await once(signal, "abort");
  } finally {
    shutdown();
    if (api.listening)
      await new Promise<void>((done) => api.close(() => done()));
    await Promise.all(tasks);
    await pool.end();
  }
}
main().catch(() => {
  console.error(
    "HodeMail startup failed. Check registry, environment, port and database permissions.",
  );
  process.exitCode = 1;
});
