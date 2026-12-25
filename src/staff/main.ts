import { X509Certificate } from "node:crypto";
import { Pool } from "pg";
import { join } from "node:path";
import { request } from "node:https";
import { openSync, closeSync, fsyncSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { decode } from "../shared/json.js";
import { privateDatabase } from "../access/keys.js";
import { registry, scope, digest } from "../access/registry.js";
import { protectedFile, tlsConfig } from "../access/tls.js";
import {
  observeConnectionLoss,
  verifyPrivileges,
  verifyRuntime,
} from "../access/database.js";
import { bind } from "../platform/plan.js";
import { archive } from "./archive.js";
import { synchronize, reconcile } from "./sync.js";
import { Service } from "./service.js";
import { Identity, provider } from "./oidc.js";
import { assets } from "./assets.js";
import { panel } from "./http.js";
import { Work } from "./work.js";
import { ready } from "./session.js";

function library(dir: string, app: string) {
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
          "https://api." + app + path,
          {
            ...tls,
            method: options.method ?? "GET",
            headers: options.headers as Record<string, string>,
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
async function main() {
  const dir = process.env.HC_STAFF_DIR ?? "";
  if (!dir.startsWith("/")) throw new Error("Invalid main state");
  const json = (name: string, max = 65536) =>
    decode(protectedFile(join(dir, name), max));
  const apps = registry(json("registry", 1048576));
  const plan = bind(json("plan"), json("machine"), apps);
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
      max: 10,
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
    return pool;
  }
  function createWork(reports: Pool, operator: Pool) {
    const work = new Map<string, Work>();
    for (const app of apps) {
      const s = scope(app);
      const editor = app.credentials.find((c) =>
        c.scopes.includes("templates.manage"),
      );
      const lib = editor ? library(join(dir, "editor", s), plan.domain) : null;
      if (
        editor &&
        (!lib ||
          lib.workload !== app.workload ||
          digest(lib.token) !== editor.sha256)
      )
        throw new Error("Invalid main state");
      work.set(
        s,
        new Work(
          app,
          lib?.token ?? "",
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
  const mode = process.argv[2];
  if (mode === "sync" || mode === "reconcile" || mode === "archive") {
    try {
      if (mode === "sync")
        await synchronize(
          await pool("hc_sync"),
          plan,
          json("snapshot", 16777216),
        );
      if (mode === "reconcile") await reconcileSnapshot();
      if (mode === "archive") {
        const result = await archive(
          await pool("hc_archive"),
          plan.generation,
          async (seq, bytes) => {
            const path = join(
              dir,
              "archive",
              plan.generation + "-" + seq + ".json",
            );
            let fd,
              created = false;
            try {
              fd = openSync(path, "wx", 0o400);
              created = true;
            } catch (e) {
              if (
                (e as NodeJS.ErrnoException).code !== "EEXIST" ||
                !protectedFile(path).equals(bytes)
              )
                throw e;
              fd = openSync(path, "r");
            }
            try {
              if (created) writeFileSync(fd, bytes);
              fsyncSync(fd);
            } finally {
              closeSync(fd);
            }
            const folder = openSync(join(dir, "archive"), "r");
            try {
              fsyncSync(folder);
            } finally {
              closeSync(folder);
            }
          },
        );
        console.log(JSON.stringify(result));
        if (result.oldest > 60) process.exitCode = 2;
      }
    } finally {
      await Promise.all(pools.map((p) => p.end()));
    }
    return;
  }
  if (mode !== "panel") throw new Error("Invalid main state");
  const db = await pool("hc_panel"),
    reports = await pool("hm_reports"),
    operator = await pool("hm_operator");
  await verifyRuntime(reports, "reports");
  if (!(await verifyPrivileges(operator, "operator")))
    throw new Error("Invalid main state");
  const client = await db.connect();
  try {
    await client.query("set search_path=pg_catalog,staff");
    await ready(client, plan);
  } finally {
    client.release();
  }
  const work = createWork(reports, operator);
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
  const server = panel(
    tls,
    origin,
    new Identity(db, plan, config, origin + "/staff/v1/callback"),
    new Service(db, plan, work),
    assets(),
  );
  server.listen(8443, plan.placement === "single" ? "127.0.0.1" : "0.0.0.0");
  process.once("SIGTERM", () =>
    server.close(() => void Promise.all(pools.map((p) => p.end()))),
  );
}
await main().catch(() => {
  console.error("Staff action unavailable");
  process.exit(1);
});
