import { fingerprint } from "../src/platform/plan.js";
import { after } from "node:test";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { Vault } from "../src/access/vault.js";
import { scope, randomToken, type App } from "../src/access/registry.js";
import { iso } from "../src/messages/model.js";
import { leaseRoute } from "../src/messages/render.js";
import { submission } from "../src/api/openapi.js";
import { Store } from "../src/storage/store.js";
function connect(name: string) {
  const connectionString = process.env[name];
  if (!connectionString) throw new Error("Use the isolated test harness");
  const db = new Pool({ connectionString, statement_timeout: 4000 });
  after(() => db.end());
  return db;
}
export const legacy = connect("HC_DB");
export const api = connect("HC_API_DB"),
  worker = connect("HC_WORKER_DB"),
  intake = connect("HC_INBOX_DB"),
  platform = connect("HC_PLATFORM_DB");
export const root = randomBytes(32),
  material = randomBytes(32);
export const vault = new Vault(root, 1, new Map([[1, material]]));
export function services(app: App, key = vault, epoch = 1) {
  const caller = { app, key: app.credentials[0]! };
  const write = new Store(api, key, Date.now, undefined, {
    role: "api",
    epoch,
  });
  const send = new Store(worker, key, Date.now, undefined, {
    role: "worker",
    epoch,
  });
  const inbox = new Store(
    intake,
    Vault.forIntake({ [scope(app)]: key.intakeMaterial(scope(app)) }),
    Date.now,
    undefined,
    {
      role: "intake",
      epoch,
    },
  );
  const body = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  body.expiresAt = iso(Date.now() + 300000);
  if (app.route.type === "ses-simulator")
    body.to.address = "success@simulator.amazonses.com";
  const post = (id = randomToken()) => write.submit(caller, body, id);
  return { caller, write, send, inbox, body, post };
}
export async function scoped(
  db: Pool,
  app: App,
  sql: string,
  params: unknown[] = [],
) {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await c.query("select set_config('hc.anchor',$1,true)", [scope(app)]);
    const result = await c.query(sql, params);
    await c.query("commit");
    return result.rows;
  } catch (err) {
    await c.query("rollback");
    throw err;
  } finally {
    c.release();
  }
}
export async function gate(app: App, epoch = 1, seconds = 120, enabled = true) {
  await scoped(
    platform,
    app,
    `select * from hm_lease($1,$2,clock_timestamp()+make_interval(secs=>$3),$4)`,
    [epoch, leaseRoute(app), seconds, enabled],
  );
}

// One independent database per signed publication rehearsal.
export async function stageRequest(
  app: App,
  request: { generation: string; operation: string; spec: unknown },
  panel: Pool,
  sync: Pool,
  combined: Pool,
) {
  const name = scope(app);
  const actor = (
    await sync.query(
      "insert into staff.person(issuer,subject,label,factor) values ('lab','admin','Admin',1) returning id",
    )
  ).rows[0].id;
  await sync.query(
    "insert into staff.install(issuer,generation,synced,sequence) values ('lab',$1,clock_timestamp(),1)",
    [request.generation],
  );
  await combined.query("update staff.install set readonly=false");
  await scoped(
    panel,
    app,
    "insert into staff.application(scope,anchor,creator,revision,phase) values($1,$1,$2,1,'requested')",
    [name, actor],
  );
  await scoped(
    panel,
    app,
    "insert into staff.operation(id,actor,scope,fingerprint,state) values($1,$2,$3,'lab','applied')",
    [request.operation, actor, name],
  );
  await scoped(
    panel,
    app,
    "insert into staff.proposal(scope,revision,generation,operation,spec,phase,digest) values($1,1,$2,$3,$4,'requested',$5)",
    [
      name,
      request.generation,
      request.operation,
      request.spec,
      fingerprint({ scope: name, phase: "requested", revision: 1, ...request }),
    ],
  );
  const [event] = await scoped(
    panel,
    app,
    "insert into staff.event(role,scope,action,target,reason,operation,outcome) values('admin',$1,'applicationSave','app','lab',$2,'applied') returning seq",
    [name, request.operation],
  );
  return { actor, event };
}
