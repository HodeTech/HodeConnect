import { fork } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { once } from "node:events";
import { Pool } from "pg";
import { verifyLab, labURL } from "./upgrade-check.mjs";
import { registry, digest, randomToken } from "../dist/src/access/registry.js";
import { Store } from "../dist/src/storage/store.js";
import { dispatch } from "../dist/src/delivery/worker.js";
import { Sink } from "../dist/src/delivery/sink.js";
import { Vault } from "../dist/src/access/vault.js";
import { runtimePoolSize } from "../dist/src/platform/resources.js";
import assert from "node:assert/strict";

const [mode, id] = process.argv.slice(2);
const child = !!process.send;
const db = new Pool({
  connectionString: labURL(process.env.HC_DB, "hodeconnect").href,
  max: child ? runtimePoolSize(mode) : 1,
  statement_timeout: 5000,
  connectionTimeoutMillis: 3000,
});
await verifyLab(db, process.env.HC_LAB_NONCE, "hodeconnect");
const addr = "sender@example.org";
function fixture(n) {
  return registry([
    {
      organization: "lab",
      project: "fleet",
      app: "app-" + n,
      environment: "development",
      enabled: true,
      from: { alerts: addr },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        managed: false,
        copies: false,
        schedule: false,
        validitySeconds: 600,
        senders: ["identity", "notification"].map((profile) => ({
          class: profile,
          profile,
          address: addr,
          transport: "alerts",
        })),
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: digest("lab-" + n),
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    },
  ])[0];
}
function sample() {
  const cpu = process.cpuUsage();
  return {
    rss: process.memoryUsage().rss,
    cpu: cpu.user + cpu.system,
    connections: db.totalCount,
  };
}
async function workload() {
  const app = fixture(id);
  const store = new Store(
    db,
    new Vault(Buffer.from(process.env.HC_MASTER, "base64url")),
  );
  class Probe extends Sink {
    async sendOnce(mail) {
      this.purpose = mail.purpose;
      return super.sendOnce();
    }
  }
  const sink = new Probe();
  await store.ready(app);
  process.send(sample());
  async function perform(action, count) {
    for (let i = 0; i < count; i++) {
      if (mode === "api")
        await store.submitV2(
          { app, key: app.credentials[0] },
          {
            sender: {
              profile:
                id === "0" && action !== "identity"
                  ? "notification"
                  : "identity",
            },
            to: [{ address: "test@example.org" }],
            content: { subject: "Ölçüm", text: "Test" },
          },
          randomToken(),
        );
      else {
        assert.equal(await dispatch(store, app, sink), true);
        assert.equal(
          sink.purpose,
          action === "identity" || id !== "0" ? "authentication" : "alert",
        );
      }
    }
  }
  process.on("message", async ({ action, count }) => {
    if (action === "stop") {
      await db.end();
      process.disconnect();
      return;
    }
    if (action === "poll" && mode === "worker")
      assert.equal(await dispatch(store, app, sink), false);
    if (action === "work" || action === "identity") {
      await perform(action, count);
    }
    process.send(sample());
  });
}
const children = [];
async function start(role, n) {
  const p = fork(new URL(import.meta.url), [role, String(n)], {
    silent: false,
  });
  children.push(p);
  await receive(p);
  return p;
}
function receive(p) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail(), 30000);
    function done() {
      p.off("exit", fail);
      p.off("message", ok);
      clearTimeout(timeout);
    }
    function fail() {
      done();
      reject(new Error("Synthetic process stopped or stalled"));
    }
    function ok(x) {
      done();
      resolve(x);
    }
    p.once("exit", fail);
    p.once("message", ok);
  });
}
async function send(p, action, count = 0) {
  const response = receive(p);
  p.send({ action, count });
  return response;
}
async function metrics() {
  const samples = await Promise.all(children.map((p) => send(p, "sample")));
  const disk = Number(
    (await db.query("select pg_database_size(current_database()) bytes"))
      .rows[0].bytes,
  );
  const sum = (k) => samples.reduce((s, x) => s + x[k], 0);
  return {
    rssMiB: Math.round(sum("rss") / 1048576),
    connections: sum("connections"),
    cpu: sum("cpu"),
    disk,
  };
}
const scopes = [];
async function run(n, rounds) {
  while (scopes.length < n) {
    const i = scopes.length;
    scopes.push([await start("api", i), await start("worker", i)]);
  }
  const startTime = performance.now();
  await send(scopes[1][0], "work", 1);
  await send(scopes[1][1], "work", 1);
  const unloadedMs = Math.ceil(performance.now() - startTime);
  const baseline = await metrics();
  await Promise.all(scopes.map(([, worker]) => send(worker, "poll")));
  await wait(1000);
  const idle = await metrics();
  let worst = 0;
  for (let r = 0; r < rounds; r++) {
    await send(scopes[0][0], "work", 8);
    await Promise.all(
      scopes.map(async ([api, worker], i) => {
        const begin = performance.now();
        await send(api, "identity", 1);
        await send(worker, "identity", 1);
        worst = Math.max(worst, performance.now() - begin);
        if (i === 0) await send(worker, "work", 8);
      }),
    );
  }
  const peak = await metrics();
  console.log(
    JSON.stringify({
      n,
      rounds,
      processes: children.length,
      idleMiB: idle.rssMiB,
      afterMiB: peak.rssMiB,
      idleCpuMs: Math.ceil((idle.cpu - baseline.cpu) / 1000),
      loadCpuMs: Math.ceil((peak.cpu - idle.cpu) / 1000),
      connections: peak.connections,
      diskGrowthBytes: peak.disk - idle.disk,
      unloadedMs,
      identityWorstMs: Math.ceil(worst),
    }),
  );
}
if (child) await workload();
else
  try {
    for (const n of [2, 5, 10]) await run(n, 5);
    if (mode === "--soak") {
      const end = performance.now() + 86400000;
      while (performance.now() < end) {
        await wait(60000);
        await run(10, 1);
      }
    }
  } finally {
    await Promise.all(
      children
        .filter((p) => p.connected)
        .map(async (p) => {
          const done = once(p, "exit");
          const timer = setTimeout(() => p.kill("SIGKILL"), 3000);
          try {
            p.send({ action: "stop" }, (error) => {
              if (error) p.kill();
            });
            await done;
          } finally {
            clearTimeout(timer);
          }
        }),
    );
    await db.end();
  }
