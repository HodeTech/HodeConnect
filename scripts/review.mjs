import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { verifyLab, labURL } from "./upgrade-check.mjs";
import { Pool } from "pg";
import {
  randomToken,
  registry,
  scope,
  digest,
} from "../dist/src/access/registry.js";
import { Store } from "../dist/src/storage/store.js";
import { Vault } from "../dist/src/access/vault.js";
import { iso } from "../dist/src/messages/model.js";
import { submission } from "../dist/src/api/openapi.js";

const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
// Called only by local.mjs using a new disposable database. Never edit an existing database.
export async function measureCascade(admin, migration) {
  const s = "sample/bench/api/development";
  const db = await admin.connect();
  try {
    await db.query(
      "insert into hm_stream(scope,key_check) values ($1,'fixture')",
      [s],
    );
    await db.query(
      `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline)
 select $1,'m'||n,'i'||n,'f','r'||(n%1000),'route','alerts',2,'delivered',4,
 now()-case when n<=200 then interval '31 days' else interval '1 hour' end,now(),now(),now()
 from generate_series(1,60000) n`,
      [s],
    );
    await db.query(
      `insert into hm_evidence(scope,route,event_key,message_id,kind) select scope,route,id,id,'delivered' from hm_message where scope=$1`,
      [s],
    );
    await db.query("analyze hm_message; analyze hm_evidence");
    for (const index of [false, true]) {
      if (index) await db.query(migration);
      const times = [];
      for (let i = 0; i < 4; i++) {
        await db.query("begin");
        try {
          const plan = (
            await db.query(
              `explain (analyze,buffers,format json)
     delete from hm_message where scope=$1 and admitted<=now()-interval '30 days' and state='delivered'`,
              [s],
            )
          ).rows[0]["QUERY PLAN"][0];
          assert.equal(plan.Triggers[0].Calls, 200);
          if (i) times.push(plan["Execution Time"]);
        } finally {
          await db.query("rollback");
        }
      }
      console.log({ index, delete200MedianMs: median(times) });
    }
  } finally {
    db.release();
  }
}

async function exercise() {
  labURL(process.env.HC_DB, "hodeconnect");
  const pool = new Pool({
    connectionString: process.env.HC_DB,
    max: 10,
    statement_timeout: 5000,
  });
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HC_MASTER, "base64url")),
  );
  const code = JSON.parse(
    readFileSync("contracts/examples/sign-in.json", "utf8"),
  );
  const apps = registry(
    Array.from({ length: 5 }, (_, i) => ({
      organization: "sample",
      project: "review",
      app: "scope-" + i,
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      limitPerMinute: 1000,
      recipientLimitPerHour: 500,
      from: { accounts: "accounts@example.org" },
      credentials: [
        {
          sha256: digest(randomToken()),
          expiresAt: iso(Date.now() + 86400000),
          scopes: ["messages.write", "messages.read"],
        },
      ],
    })),
  );
  const callers = apps.map((app) => ({ app, key: app.credentials[0] }));
  const send = (caller) =>
    store.submit(
      caller,
      submission({ ...code, expiresAt: iso(Date.now() + 240000) }),
      randomToken(),
    );
  try {
    await verifyLab(pool, process.env.HC_LAB_NONCE, "hodeconnect");
    const jobs = await Promise.all(callers.slice(0, 4).map(send));
    const series = { 1: [], 4: [] };
    for (const count of [4, 1, 1, 4, 4, 1, 1, 4]) {
      const samples = [];
      const start = performance.now();
      await Promise.all(
        Array.from({ length: 8 }, async (_, i) => {
          for (let j = 0; j < 25; j++) {
            const begin = performance.now();
            const job = jobs[i % count];
            assert.equal(
              (await store.get(callers[i % count], job.id)).id,
              job.id,
            );
            samples.push(performance.now() - begin);
          }
        }),
      );
      series[count].push({
        reads: Math.round(200000 / (performance.now() - start)),
        p95: +samples.toSorted((a, b) => a - b)[189].toFixed(2),
      });
    }
    for (const count of [1, 4]) {
      const rows = series[count].slice(1);
      console.log({
        scopes: count,
        readsPerSec: median(rows.map((r) => r.reads)),
        p95ms: median(rows.map((r) => r.p95)),
      });
    }
    const app = apps[4];
    for (let n = 0; n < 24; n++) await send(callers[4]);
    writeFileSync(process.env.HC_REGISTRY, JSON.stringify([app]), {
      flag: "wx",
      mode: 0o600,
    });
    const worker = spawn(process.execPath, ["dist/src/main.js"], {
      env: { ...process.env, HC_MODE: "worker" },
      stdio: "inherit",
    });
    const done = once(worker, "exit");
    const db = await pool.connect();
    try {
      await db.query("select set_config('hodeconnect.scope',$1,false)", [
        scope(app),
      ]);
      for (let n = 0; n < 100; n++) {
        await wait(100);
        const { rows } = await db.query(
          `select e.recorded,extract(epoch from e.recorded-m.due)*1000 lag
     from hm_event e join hm_message m on m.scope=e.scope and m.id=e.body->'message'->>'id'
     where e.scope=$1 and e.body->'message'->>'state'='dispatching' and m.state='delivered' order by e.sequence`,
          [scope(app)],
        );
        if (rows.length === 24) {
          const span = rows.at(-1).recorded - rows[0].recorded;
          console.log({
            delivered: rows.length,
            firstToLastMs: span,
            dispatchesPerSecond: +(23000 / span).toFixed(2),
            p95FromDueMs: rows
              .map((r) => Number(r.lag))
              .sort((a, b) => a - b)[22],
          });
          return;
        }
        assert.equal(worker.exitCode, null);
      }
      throw new Error("Local drain timed out");
    } finally {
      db.release(true);
      worker.kill("SIGTERM");
      await done;
    }
  } finally {
    await pool.end();
  }
}
if (process.argv[1]?.endsWith("/scripts/review.mjs")) {
  if (process.argv.length === 3 && process.argv[2] === "--help") {
    console.log("Usage: node scripts/review.mjs");
    process.exit(0);
  }
  if (process.argv.length !== 2)
    throw new Error("Usage: node scripts/review.mjs");
  await exercise();
}
