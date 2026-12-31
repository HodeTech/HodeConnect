import { existsSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { Pool } from "pg";
import { join } from "node:path";
import { request } from "node:https";
import { z } from "zod";
import { decode } from "../shared/json.js";
import { Vault } from "../access/vault.js";
import { privateDatabase } from "../access/keys.js";
import { registry, scope, digest } from "../access/registry.js";
import { protectedFile, tlsConfig } from "../access/tls.js";
import {
  observeConnectionLoss,
  verifyPrivileges,
  verifyRuntime,
} from "../access/database.js";
import { collectedStatus } from "../platform/status.js";
import { portfolio } from "../platform/portfolio.js";
import { bind } from "../platform/plan.js";
import { verifyStaff } from "./permissions.js";
import { archive, storeEvent } from "./archive.js";
import { synchronize, reconcile } from "./sync.js";
import { keycloakSnapshot } from "./keycloak.js";
import { Service } from "./service.js";
import { Identity, provider } from "./oidc.js";
import { assets } from "./assets.js";
import { StaffGateway } from "./proxy.js";
import { panel } from "./http.js";
import { Work, trialAllowed } from "./work.js";
import { ready } from "./session.js";

function library(
  dir: string,
  target: { hostname: string; servername: string; port: number },
) {
  const tls = tlsConfig(dir);
  const token = protectedFile(join(dir, "token")).toString().trim();
  return {
    workload: new X509Certificate(tls.cert as Buffer).fingerprint256
      .replaceAll(":", "")
      .toLowerCase(),
    token,
    call: (path: string, options: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const req = request(
          {
            ...tls,
            ...target,
            path,
            method: options.method ?? "GET",
            headers: {
              ...(options.headers as Record<string, string>),
              host: target.servername,
            },
            signal: options.signal ?? AbortSignal.timeout(5000),
          },
          (res) => {
            const data: Buffer[] = [];
            let n = 0;
            res.on("error", reject);
            res.on("data", (chunk) => {
              if ((n += chunk.length) > 1048576)
                req.destroy(new Error("Response too large"));
              else data.push(chunk);
            });
            res.on("end", () =>
              resolve(
                new Response(Buffer.concat(data), {
                  status: res.statusCode ?? 500,
                }),
              ),
            );
          },
        );
        req.on("error", reject);
        req.end(options.body ?? undefined);
      }),
  };
}
function optionalLookup(path: string, s: string) {
  if (!existsSync(path)) return undefined;
  try {
    return Vault.recipientLookup(s, protectedFile(path, 128).toString().trim());
  } catch {
    console.error("Recipient lookup disabled for scope", s);
    return undefined;
  }
}
async function main() {
  const dir = process.env.HC_STAFF_DIR ?? "";
  if (!dir.startsWith("/")) throw new Error("Invalid main state");
  const json = (name: string, max = 65536) =>
    decode(protectedFile(join(dir, name), max));
  const records = json("registry", 1048576);
  const root = bind(json("plan"), json("machine"), records);
  const installed = root.products
    ? portfolio(root, json("products", 8388608))
    : undefined;
  const plan = installed?.staff ?? root;
  const apps =
    installed?.apps ?? (plan.route === "management" ? [] : registry(records));
  const pools: Pool[] = [];
  async function pool(name: string) {
    const connectionString = privateDatabase(join(dir, name));
    const uri = new URL(connectionString);
    if (
      uri.pathname !== "/" + plan.database ||
      uri.username !== name ||
      uri.hostname !== "db." + plan.domain ||
      uri.searchParams.get("sslmode") !== "verify-full"
    )
      throw new Error("Invalid main state");
    const pool = new Pool({
      connectionString,
      max: 5,
      statement_timeout: 6000,
      connectionTimeoutMillis: 3000,
    });
    pools.push(pool);
    observeConnectionLoss(pool, () =>
      console.error("Staff connection interrupted"),
    );
    const row = (
      await pool.query(
        "select current_database() as db,current_user as login,not (rolsuper or rolreplication or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit) and not exists(select 1 from pg_auth_members where member=current_user::regrole) as isolated from pg_roles where rolname=current_user",
      )
    ).rows[0];
    if (row.login !== name || row.db !== plan.database || !row.isolated)
      throw new Error("Invalid main state");
    if (name.startsWith("hc_")) await verifyStaff(pool, name);
    return pool;
  }
  function editorBindings(app: (typeof apps)[number], s: string) {
    const host = "api." + plan.domain;
    const target = installed
      ? installed.targets.get(s)
      : { hostname: host, servername: host, port: 443 };
    if (!target) throw new Error("Missing staff API target");
    const editors = app.credentials.filter((c) =>
      c.scopes.includes("templates.manage"),
    );
    const lib = editors.length ? library(join(dir, "editor", s), target) : null;
    const trialDir = join(dir, "trial", s);
    const trial = existsSync(trialDir) ? library(trialDir, target) : undefined;
    if (trial && !trialAllowed(app, trial))
      throw new Error("Invalid trial binding");
    const editorDigest = lib && digest(lib.token);
    const editor = editors.find((c) => c.sha256 === editorDigest);
    if (
      lib &&
      (editor?.apiVersion !== 2 ||
        (lib.workload !== app.workload && lib.workload !== app.nextWorkload))
    )
      throw new Error("Invalid main state");
    return { editor, lib, trial };
  }
  function createWork(reports: Pool, operator: Pool) {
    const work = new Map<string, Work>();
    for (const app of apps) {
      const s = scope(app);
      const { editor, lib, trial } = editorBindings(app, s);
      const lookup = join(dir, "recipient-search", s);
      work.set(
        s,
        new Work(
          app,
          "",
          reports,
          operator,
          () => {
            try {
              return json("invoices");
            } catch {
              return null;
            }
          },
          lib?.call ??
            trial?.call ??
            (async () => {
              throw new Error("Invalid main state");
            }),
          () => {
            try {
              return json(join("providers", s));
            } catch {
              return null;
            }
          },
          (id) => {
            if (!/^[a-f0-9]{64}$/.test(id)) return;
            try {
              return protectedFile(
                join(dir, "certificates", s, id + ".pem"),
                65536,
                true,
              );
            } catch {
              return;
            }
          },
          {
            ...(editor?.apiVersion === 2 && lib ? { editor: lib.token } : {}),
            ...(trial ? { trial: trial.token, trialCall: trial.call } : {}),
          },
          optionalLookup(lookup, s),
        ),
      );
    }
    return work;
  }
  async function reconcileSnapshot() {
    const item = z
      .strictObject({
        id: z.uuid(),
        scope: z.string(),
        generation: z.uuid(),
        reason: z.string(),
        outcome: z.enum(["applied", "denied"]),
      })
      .parse(json("decision"));
    if (
      item.generation !== plan.generation ||
      !plan.scopes.includes(item.scope)
    )
      throw new Error("Invalid main state");
    await reconcile(
      await pool("hc_sync"),
      item,
      item.id,
      item.reason,
      item.outcome,
    );
  }
  async function staffAction(mode: string) {
    if (mode === "reconcile") return reconcileSnapshot();
    if (mode === "archive") {
      const result = await archive(
        await pool("hc_archive"),
        plan.generation,
        async (seq, bytes) =>
          storeEvent(join(dir, "archive"), plan.generation, seq, bytes),
      );
      console.log(JSON.stringify(result));
      if (result.oldest > 60) process.exitCode = 2;
      return;
    }
    if (mode !== "sync" && mode !== "keycloak")
      throw new Error("Invalid staff action");
    const data =
      mode === "keycloak"
        ? await keycloakSnapshot(
            plan,
            json("keycloak", 1048576),
            protectedFile(join(dir, "directory-secret")).toString().trim(),
          )
        : json("snapshot", 16777216);
    await synchronize(await pool("hc_sync"), plan, data);
  }
  const mode = process.argv[2];
  if (mode && mode !== "panel") {
    try {
      await staffAction(mode);
    } finally {
      await Promise.all(pools.map((p) => p.end()));
    }
    return;
  }
  if (mode !== "panel") throw new Error("Invalid main state");
  const db = await pool("hc_panel");
  async function productWork() {
    if (!apps.length) return new Map<string, Work>();
    const reports = await pool("hm_reports"),
      operator = await pool("hm_operator");
    await verifyRuntime(reports, "reports");
    if (!(await verifyPrivileges(operator, "operator")))
      throw new Error("Invalid main state");
    return createWork(reports, operator);
  }
  const client = await db.connect();
  try {
    await client.query("set search_path=pg_catalog,staff");
    await ready(client, plan);
  } finally {
    client.release();
  }
  const work = await productWork();
  const origin = "https://" + plan.domain;
  const config = provider(
    plan.issuer,
    plan.client,
    protectedFile(join(dir, "secret")).toString().trim(),
  );
  const tls = {
    cert: protectedFile(join(dir, "cert.pem"), 65536, true),
    key: protectedFile(join(dir, "key.pem")),
  };
  const gateway = plan.placement === "single" ? new StaffGateway() : undefined;
  const https = panel(
    tls,
    origin,
    new Identity(db, plan, config, origin + "/staff/v1/callback"),
    new Service(
      db,
      {
        ...plan,
        ...(installed && {
          endpoints: Object.fromEntries(
            [...installed.targets].map(([s, t]) => [
              s,
              "https://" + t.servername,
            ]),
          ),
        }),
      },
      work,
      () => {
        try {
          return collectedStatus(
            decode(protectedFile("/run/hc-health/platform.json", 65536, true)),
            decode(protectedFile(join(dir, "installed.json"), 1024, true)),
            root,
            work.size,
          );
        } catch {
          return null;
        }
      },
    ),
    assets(),
    gateway ? (req) => gateway.source(req.socket) : undefined,
  );
  listen(https, gateway, pools);
}
function listen(
  https: ReturnType<typeof panel>,
  gateway: StaffGateway | undefined,
  pools: Pool[],
) {
  const server = gateway?.listen(https) ?? https;
  server.listen(8443, gateway ? "127.0.0.1" : "0.0.0.0");
  process.once("SIGTERM", () => {
    server.close(() => void Promise.all(pools.map((p) => p.end())));
    https.closeIdleConnections();
    setTimeout(() => https.closeAllConnections(), 10000).unref();
  });
}
const directoryFailures = new Map([
  ["Invalid directory binding", "DIRECTORY_BINDING"],
  ["Directory unavailable", "DIRECTORY_HTTP"],
  ["Directory response too large", "DIRECTORY_SIZE"],
  ["Unexpected directory subject", "DIRECTORY_SUBJECT"],
  ["Stale directory", "DIRECTORY_STALE"],
  ["Stale factor", "FACTOR_STALE"],
]);
await main().catch((error: unknown) => {
  const reason =
    error instanceof Error ? directoryFailures.get(error.message) : undefined;
  console.error("Staff action unavailable", reason ?? "CONFIG_OR_STORAGE");
  process.exit(1);
});
