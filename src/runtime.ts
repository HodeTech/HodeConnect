import { experiment } from "./platform/trial.js";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  installBinding,
  followRenewals,
  followsRenewals,
} from "./access/binding.js";
import { mountedVault, privateDatabase } from "./access/keys.js";
import { intakeHeartbeat } from "./storage/gate.js";
import { normalize } from "./delivery/ses/events.js";
import { verifyRuntime, observeConnectionLoss } from "./access/database.js";
import { startDiagnostics } from "./observability/diagnostics.js";
import type { Loop } from "./observability/metrics.js";
import type { App } from "./access/registry.js";
import { protectedFile } from "./access/tls.js";
import { readFileSync } from "node:fs";
import { inspect } from "./messaging/scan.js";
import { runtimePoolSize } from "./platform/resources.js";
import { setTimeout as pause } from "node:timers/promises";
import { once } from "node:events";
import { Pool } from "pg";
import { registry } from "./access/registry.js";
import { checkConnections } from "./delivery/connectivity.js";
import { zohoWorker, listenForZoho } from "./delivery/zoho/connection.js";
import { messagingPin, sealCatalogProfile } from "./storage/catalog.js";
import { Store } from "./storage/store.js";
import { Vault } from "./access/vault.js";
import type { server as apiServer } from "./api/http.js";
import { SesTransport } from "./delivery/ses/send.js";
import { Sink } from "./delivery/sink.js";
import { dispatch, type DispatchPort } from "./delivery/worker.js";
import { verifySesStartup } from "./delivery/ses/profile.js";
import { guardedPoll, poller, queue } from "./delivery/ses/poller.js";
import { decode } from "./shared/json.js";
import { SessionRenewalError } from "./delivery/ses/production.js";

function operationError(task: Loop, error: unknown) {
  if (error instanceof SessionRenewalError)
    return "Production session renewal unavailable";
  const safeFeedbackError =
    task === "feedback" &&
    error instanceof Error &&
    (error.message === "Intake needs review" ||
      /^Incomplete feedback batch during (normalize|acknowledge|persist)(, (normalize|acknowledge|persist))*$/.test(
        error.message,
      ));
  return safeFeedbackError ? error.message : "Worker operation failed";
}
type Mode = "api" | "worker" | "intake" | "all";
type Monitoring = Awaited<ReturnType<typeof startDiagnostics>>;

export function checkAssetMode(app: App, isolated: boolean, mode: Mode) {
  if (app.messaging?.portability && (isolated || mode !== "all"))
    throw new Error("Provider rehearsal requires combined local sink mode");
  if (app.messaging?.assets && (isolated || mode !== "all"))
    throw new Error("Asset scanning requires combined local sink mode");
}
function settings() {
  const {
    HC_MASTER,
    HC_REGISTRY,
    HC_MODE = "all",
    HC_PORT = "3100",
  } = process.env;
  const isolated = process.env.HC_PRIVATE === "yes";
  const secrets = process.env.HC_SECRETS_DIR;
  const tlsDir = process.env.HC_API_TLS_DIR;
  if (
    (!isolated && !process.env.HC_DB) ||
    !HC_REGISTRY ||
    !/^(0|[1-9]\d{0,4})$/.test(HC_PORT) ||
    Number(HC_PORT) > 65535 ||
    (process.env.HC_PRIVATE !== undefined && !isolated) ||
    (HC_MODE !== "api" &&
      HC_MODE !== "worker" &&
      HC_MODE !== "intake" &&
      HC_MODE !== "all")
  )
    throw new Error("Invalid service configuration");
  const apps = registry(
    decode(
      isolated
        ? protectedFile(HC_REGISTRY, 1048576)
        : readFileSync(HC_REGISTRY),
    ),
  );
  for (const app of apps) {
    checkAssetMode(app, isolated, HC_MODE);
    sealCatalogProfile(app);
  }
  const epoch = Number(process.env.HC_EPOCH);
  if (isolated) {
    if (
      !secrets ||
      HC_MASTER ||
      process.env.HC_DB ||
      HC_MODE === "all" ||
      !Number.isSafeInteger(epoch) ||
      epoch <= 0 ||
      epoch > 2147483647 ||
      (HC_MODE === "api" && (!tlsDir || apps.some((a) => !a.workload)))
    )
      throw new Error("Invalid isolated service configuration");
  } else if (tlsDir || HC_MODE === "intake" || secrets)
    throw new Error("Private settings require isolated mode");
  const HC_DB = secrets ? privateDatabase(secrets) : process.env.HC_DB!;
  return {
    apps,
    HC_MODE: HC_MODE as Mode,
    HC_PORT,
    isolated,
    secrets,
    tlsDir,
    HC_MASTER,
    HC_DB,
    epoch,
  };
}

type Settings = ReturnType<typeof settings>;

function binding({ apps, HC_MODE, isolated, tlsDir, epoch }: Settings) {
  const records = process.env.HC_BINDING_DIR;
  const bootstrap = process.env.HC_INITIALIZE_ONLY;
  if (
    bootstrap !== undefined &&
    (bootstrap !== "yes" ||
      !isolated ||
      HC_MODE !== "api" ||
      apps.length !== 1 ||
      records !== undefined)
  )
    throw new Error("Invalid closed initialization");
  if (
    !bootstrap &&
    HC_MODE !== "intake" &&
    apps.some((a) => a.environment === "production") &&
    records === undefined
  )
    throw new Error("Production requires application binding");
  if (records !== undefined) {
    if (
      !isolated ||
      apps.length !== 1 ||
      !records.startsWith("/") ||
      HC_MODE === "intake"
    )
      throw new Error("Unexpected access proof");
    const read = (file: string) => protectedFile(join(records, file));
    const trust = createHash("sha256")
      .update(
        HC_MODE === "api"
          ? protectedFile(join(tlsDir!, "ca.pem"), 65536, true)
          : protectedFile(join(records, "ca.pem"), 65536, true),
      )
      .digest("hex");
    const root = read("root.pem").toString(),
      issuer = read("issuer.pem").toString();
    const record = () => decode(read("binding.json"));
    installBinding(apps[0]!, record(), root, issuer, epoch, trust, {
      expectedRoot: process.env.HC_BINDING_ROOT,
    });
    followRenewals(apps[0]!, record, root, issuer);
  }
  return bootstrap;
}

function delivery({
  apps,
  HC_MODE,
  isolated,
  epoch,
  secrets,
  HC_MASTER,
}: Settings) {
  const session = verifySesStartup(apps, HC_MODE, process.env);
  const consoleDispatch = process.env.HC_CONSOLE_DISPATCH;
  if (
    consoleDispatch !== undefined &&
    (consoleDispatch !== "on-demand" ||
      HC_MODE !== "worker" ||
      !process.send ||
      apps.length !== 1 ||
      apps[0]?.route.type !== "ses-sandbox")
  )
    throw new Error("Console dispatch requires a private mailbox worker");
  const rawTrial = process.env.HC_TRIAL;
  if (
    rawTrial !== undefined &&
    (!isolated ||
      HC_MODE !== "worker" ||
      apps.length !== 1 ||
      apps[0]?.route.type !== "ses-production" ||
      apps[0].route.commercial ||
      apps[0].messaging?.copies !== false ||
      apps[0].credentials.some((k) => k.apiVersion !== 2) ||
      apps[0]?.zoho)
  )
    throw new Error("Unexpected trial configuration");
  const deployment =
    isolated && HC_MODE !== "all"
      ? ({
          role: HC_MODE,
          epoch,
          ...(rawTrial !== undefined && {
            trial: experiment.parse(JSON.parse(rawTrial)),
          }),
        } as const)
      : undefined;
  const vault = secrets
    ? mountedVault(secrets, HC_MODE === "intake")
    : new Vault(Buffer.from(HC_MASTER ?? "", "base64url"));
  return {
    session,
    consoleDispatch,
    deployment,
    vault,
    transports: new Set<{ close(): void }>(),
  };
}

function termination(
  { apps, isolated }: Settings,
  session: ReturnType<typeof verifySesStartup>,
) {
  const stop = new AbortController();
  const { signal } = stop;
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  const expiry =
    session && typeof session !== "function"
      ? setTimeout(
          shutdown,
          Math.max(
            0,
            Math.min(2147483647, +session.expiration - Date.now() - 15000),
          ),
        )
      : undefined;
  if (
    process.send &&
    isolated &&
    (apps[0]?.route.type === "ses-sandbox" ||
      apps[0]?.route.type === "ses-canary")
  )
    process.once("disconnect", shutdown);
  return { shutdown, signal, expiry };
}

// Shared admission reservations gate continuous production dispatch.
export function nextDelay(
  task: Loop,
  app: App,
  busy: unknown,
  ms: number,
  previous: number,
) {
  if (task === "dispatch" && app.route.type === "ses-production")
    return busy ? 0 : Math.min(1100, Math.max(100, previous * 2));
  if (task !== "dispatch" || app.route.type !== "sink") return ms;
  return busy ? 0 : Math.min(500, Math.max(ms, previous * 2));
}

function background(
  tasks: Promise<void>[],
  monitoring: Monitoring,
  signal: AbortSignal,
) {
  function run(app: App, task: Loop, work: () => Promise<unknown>, ms: number) {
    monitoring?.obs.expect(app, task);
    tasks.push(
      (async () => {
        let delay = ms;
        while (!signal.aborted) {
          try {
            const busy = await work();
            delay = nextDelay(task, app, busy, ms, delay);
            monitoring?.obs.cycle(app, task, true);
          } catch (error) {
            delay =
              error instanceof SessionRenewalError
                ? Math.min(30000, Math.max(ms, delay * 2))
                : ms;
            if (!signal.aborted) {
              monitoring?.obs.cycle(app, task, false);
              console.error(operationError(task, error), task);
            }
          }
          if (!signal.aborted)
            await pause(delay, undefined, { signal }).catch(() => {});
        }
      })(),
    );
  }
  return run;
}

function onDemand(
  app: App,
  store: Store,
  adapter: DispatchPort,
  monitoring: Monitoring,
  run: ReturnType<typeof background>,
) {
  // Nothing is eligible on process start. Each human confirmation names
  // exactly one admitted record. A failed or lost command is never replayed.
  let next: string | undefined;
  process.on("message", (id: unknown) => {
    if (typeof id === "string" && /^msg_[a-zA-Z0-9_-]{24}$/.test(id) && !next)
      next = id;
  });
  run(
    app,
    "dispatch",
    async () => {
      if (!next) return false;
      const id = next;
      next = undefined;
      try {
        return await dispatch(store, app, adapter, monitoring?.obs, id);
      } finally {
        if (process.connected) process.send?.({ event: "settled" });
      }
    },
    250,
  );
  process.send?.({ event: "ready" });
}

type Delivery = ReturnType<typeof delivery>;
function workerAdapter(route: App["route"], runtime: Delivery) {
  if (route.type === "sink") return new Sink();
  const adapter = SesTransport.deployed(route, runtime.session);
  runtime.transports.add(adapter);
  return adapter;
}
async function monitorConnections(
  pool: Pool,
  app: App,
  epoch: number,
  signal: AbortSignal,
) {
  while (!signal.aborted) {
    const start = performance.now();
    await checkConnections(pool, app, epoch, signal).catch(() =>
      console.error("Provider TLS status unavailable"),
    );
    await pause(
      Math.max(1000, 60000 - (performance.now() - start)),
      undefined,
      { signal },
    ).catch(() => {});
  }
}
async function startWorkers(
  { apps, HC_MODE, epoch, secrets }: Settings,
  runtime: Delivery,
  store: Store,
  pool: Pool,
  monitoring: Monitoring,
  signal: AbortSignal,
  tasks: Promise<void>[],
) {
  if (HC_MODE === "api") return;
  const run = background(tasks, monitoring, signal);
  async function sweep(app: App) {
    await store.sweep(app);
    if (app === apps[0]) await pool.query("select public.hm_prune_usage()");
    if (HC_MODE === "all" && app.messaging?.assets)
      for (let i = 0; i < 4; i++)
        if (!(await inspect(pool, app, runtime.vault))) break;
  }
  async function startIntake(app: App) {
    const r = app.route;
    if (r.type === "sink") return;
    const hook = app.zoho
      ? await listenForZoho(app, secrets!, store)
      : undefined;
    if (hook) runtime.transports.add(hook);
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
      queue(r, runtime.session),
    );
    run(
      app,
      "feedback",
      guardedPoll(poll, signal, async (healthy) => {
        const ok = await intakeHeartbeat(pool, app, epoch, healthy);
        if (hook)
          await intakeHeartbeat(
            pool,
            app,
            epoch,
            ok && hook.healthy(),
            "zoho/" + messagingPin(app),
          );
        return ok;
      }),
      1000,
    );
  }
  function startDispatch(app: App) {
    const r = app.route;
    const adapter = workerAdapter(r, runtime);
    const alternative = app.zoho ? zohoWorker(app, secrets!) : undefined;
    if (
      HC_MODE === "worker" &&
      r.type === "ses-production" &&
      app.deliveryTest &&
      app.enabled
    )
      tasks.push(monitorConnections(pool, app, epoch, signal));
    if (runtime.consoleDispatch) onDemand(app, store, adapter, monitoring, run);
    else if (app.enabled)
      run(
        app,
        "dispatch",
        () =>
          dispatch(
            store,
            app,
            adapter,
            monitoring?.obs,
            undefined,
            alternative,
          ),
        r.type === "sink" ? 100 : 1100,
      );
  }
  for (const app of apps) {
    if (HC_MODE === "intake") {
      await startIntake(app);
      continue;
    }
    run(app, "sweep", () => sweep(app), 5000);
    startDispatch(app);
  }
}

async function main(server: typeof apiServer) {
  if (Object.keys(process.env).some((key) => key.startsWith("HM_"))) {
    console.error(
      "Legacy environment rejected. Migrate all service settings to HC_*.",
    );
    process.exitCode = 1;
    return;
  }
  const config = settings();
  const { apps, HC_MODE, HC_PORT, tlsDir, HC_DB } = config;
  const bootstrap = binding(config);
  const runtime = delivery(config);
  const { vault, deployment, session } = runtime;
  if (typeof session === "function") await session();
  const pool = new Pool({
    connectionString: HC_DB,
    max: runtimePoolSize(HC_MODE),
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  });
  observeConnectionLoss(pool, () =>
    console.error("Database connection interrupted"),
  );

  let monitoring: Monitoring;
  const { shutdown, signal, expiry } = termination(config, session);
  const tasks: Promise<void>[] = [];
  let api: ReturnType<typeof server> | undefined;
  try {
    await verifyRuntime(pool, deployment?.role);
    if (bootstrap) {
      const store = new Store(pool, vault, Date.now, undefined, deployment);
      await store.ready(apps[0]!, true);
      return;
    }
    monitoring = await startDiagnostics(HC_MODE, apps, HC_DB, pool);
    const store = new Store(pool, vault, Date.now, monitoring?.obs, deployment);
    if (HC_MODE === "api" || HC_MODE === "all")
      api = server(apps, store, monitoring?.obs, tlsDir);
    for (const app of apps) await store.ready(app);
    if (api) {
      api.listen(Number(HC_PORT), "127.0.0.1");
      await once(api, "listening");
      const port = (api.address() as import("node:net").AddressInfo).port;
      process.send?.({ event: "listening", port });
      console.log(
        "HodeConnect listening on " +
          (tlsDir ? "https" : "http") +
          "://127.0.0.1:" +
          port,
      );
    }
    // Workers already read the head while polling. An idle API must advance
    // before its next caller is checked against the cached certificate lease.
    if (HC_MODE === "api" && followsRenewals(apps[0]!))
      tasks.push(watchBinding(store, apps[0]!, signal, monitoring));
    await startWorkers(config, runtime, store, pool, monitoring, signal, tasks);
    monitoring?.obs.startedServing();
    if (!signal.aborted) await once(signal, "abort");
  } finally {
    clearTimeout(expiry);
    shutdown();
    monitoring?.obs.drain();
    if (api?.listening)
      await new Promise<void>((done) => api?.close(() => done()));
    await Promise.all(tasks);
    for (const transport of runtime.transports) transport.close();
    await monitoring?.stop();
    await pool.end();
  }
}
async function watchBinding(
  store: Store,
  app: App,
  signal: AbortSignal,
  monitoring: Monitoring,
) {
  let held = false;
  while (!signal.aborted) {
    await pause(10000, undefined, { signal }).catch(() => {});
    if (signal.aborted) return;
    try {
      await store.refreshBinding(app);
      held = false;
    } catch {
      if (!held) console.error("Provider binding renewal held");
      held = true;
    }
    monitoring?.obs.bindingHealth(!held);
  }
}
function startupCode(error: unknown) {
  if (!(error instanceof Error)) return "CONFIG";
  if (error instanceof SessionRenewalError) return "SESSION_RENEWAL";
  if (
    [
      "Missing continuous production review",
      "Continuous production review mismatch",
    ].includes(error.message)
  )
    return "PRODUCTION_REVIEW";
  if (
    "code" in error &&
    typeof error.code === "string" &&
    /^(?:[0-9A-Z]{5}|ENOENT|EACCES|ELOOP|ECONNREFUSED|EADDRINUSE|ETIMEDOUT)$/.test(
      error.code,
    )
  )
    return error.code;
  return "CONFIG";
}

export async function start(server: typeof apiServer) {
  try {
    await main(server);
  } catch (error: unknown) {
    const code = startupCode(error);
    console.error(
      "HodeConnect startup failed. Check registry, environment, port and database permissions.",
      code,
    );
    process.exitCode = 1;
  }
}
