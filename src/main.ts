import { mountedVault, privateDatabase } from "./access/keys.js";
import { intakeHeartbeat } from "./storage/gate.js";
import { normalize } from "./delivery/ses/events.js";
import { verifyRuntime, observeConnectionLoss } from "./access/database.js";
import { startDiagnostics } from "./observability/diagnostics.js";
import type { Loop } from "./observability/metrics.js";
import type { App } from "./access/registry.js";
import { protectedFile } from "./access/tls.js";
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
    HM_MASTER,
    HM_REGISTRY,
    HM_MODE = "all",
    HM_PORT = "3100",
  } = process.env;
  const isolated = process.env.HM_PRIVATE === "yes";
  const secrets = process.env.HM_SECRETS_DIR;
  const tlsDir = process.env.HM_API_TLS_DIR;
  if (
    (!isolated && !process.env.HM_DB) ||
    !HM_REGISTRY ||
    !/^(0|[1-9][0-9]{0,4})$/.test(HM_PORT) ||
    Number(HM_PORT) > 65535 ||
    (process.env.HM_PRIVATE !== undefined && !isolated) ||
    (HM_MODE !== "api" &&
      HM_MODE !== "worker" &&
      HM_MODE !== "intake" &&
      HM_MODE !== "all")
  )
    throw Error();
  const apps = registry(
    decode(
      isolated
        ? protectedFile(HM_REGISTRY, 1048576)
        : readFileSync(HM_REGISTRY),
    ),
  );
  for (const app of apps) sealCatalogProfile(app);
  const epoch = Number(process.env.HM_EPOCH);
  if (isolated) {
    if (
      !secrets ||
      HM_MASTER ||
      process.env.HM_DB ||
      HM_MODE === "all" ||
      !Number.isSafeInteger(epoch) ||
      epoch <= 0 ||
      epoch > 2147483647 ||
      (HM_MODE === "api" && (!tlsDir || apps.some((a) => !a.workload)))
    )
      throw Error();
  } else if (tlsDir || HM_MODE === "intake" || secrets) throw Error();
  const HM_DB = secrets ? privateDatabase(secrets) : process.env.HM_DB!;
  const simulator = apps.some((a) => a.route.type === "ses-simulator");
  if (simulator && (!isolated || process.env.HM_ALLOW_SIMULATOR !== "yes"))
    throw Error();
  if (HM_MODE === "intake" && !simulator) throw Error();
  const deployment =
    isolated && HM_MODE !== "all"
      ? ({ role: HM_MODE, epoch } as const)
      : undefined;
  const vault = secrets
    ? mountedVault(secrets, HM_MODE === "intake")
    : new Vault(Buffer.from(HM_MASTER ?? "", "base64url"));
  const pool = new Pool({
    connectionString: HM_DB,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  });
  observeConnectionLoss(pool, () =>
    console.error("Database connection interrupted"),
  );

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
            // Idle backoff is separate from the shared reservation controls.
            if (task === "dispatch" && app.route.type === "sink")
              delay = busy ? 0 : Math.min(500, Math.max(ms, delay * 2));
            monitoring?.obs.cycle(app, task, true);
          } catch (error) {
            delay = ms;
            if (!signal.aborted) {
              monitoring?.obs.cycle(app, task, false);
              const batch =
                task === "feedback" &&
                error instanceof Error &&
                /^Incomplete feedback batch during (normalize|acknowledge|persist)(, (normalize|acknowledge|persist))*$/.test(
                  error.message,
                );
              console.error(
                batch ? error.message : "Worker operation failed",
                task,
              );
            }
          }
          if (!signal.aborted)
            await pause(delay, undefined, { signal }).catch(() => {});
        }
      })(),
    );
  }
  try {
    await verifyRuntime(pool, deployment?.role);
    monitoring = await startDiagnostics(HM_MODE, apps, HM_DB, pool);
    const store = new Store(pool, vault, Date.now, monitoring?.obs, deployment);
    if (HM_MODE === "api" || HM_MODE === "all")
      api = server(apps, store, monitoring?.obs, tlsDir);
    for (const app of apps) await store.ready(app);
    if (api) {
      api.listen(Number(HM_PORT), "127.0.0.1");
      await once(api, "listening");
      console.log(
        "HodeMail listening on " +
          (tlsDir ? "https" : "http") +
          "://127.0.0.1:" +
          (api.address() as import("node:net").AddressInfo).port,
      );
    }
    if (HM_MODE !== "api")
      for (const app of apps) {
        const r = app.route;
        if (HM_MODE === "intake") {
          if (r.type !== "ses-simulator") continue;
          const poll = poller(
            store,
            app,
            r,
            {
              async verifyAndNormalize(input) {
                return normalize(r, input);
              },
            },
            monitoring?.obs,
          );
          run(
            app,
            "feedback",
            async () => {
              try {
                const healthy = await poll(signal);
                if (!healthy || signal.aborted)
                  throw Error("Intake needs review");
                await intakeHeartbeat(pool, app, epoch, true);
              } catch (error) {
                await intakeHeartbeat(pool, app, epoch, false);
                throw error;
              }
            },
            1000,
          );
          continue;
        }
        run(
          app,
          "sweep",
          async () => {
            await store.sweep(app);
            if (app === apps[0])
              await pool.query("select public.hm_prune_usage()");
          },
          5000,
        );
        const adapter = r.type === "sink" ? new Sink() : new Simulator(r);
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
main().catch((error: unknown) => {
  const code =
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    /^(?:[0-9A-Z]{5}|ENOENT|EACCES|ELOOP|ECONNREFUSED|EADDRINUSE|ETIMEDOUT)$/.test(
      error.code,
    )
      ? error.code
      : "CONFIG";
  console.error(
    "HodeMail startup failed. Check registry, environment, port and database permissions.",
    code,
  );
  process.exitCode = 1;
});
