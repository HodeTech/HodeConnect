import assert from "node:assert/strict";
import { availableParallelism, totalmem } from "node:os";
import { Pool } from "pg";
import { verifyLab, labURL } from "./upgrade-check.mjs";
import {
  registry,
  scope,
  digest,
  randomToken,
} from "../dist/src/access/registry.js";
import { Store } from "../dist/src/storage/store.js";
import { Vault } from "../dist/src/access/vault.js";
import { usage } from "../dist/src/staff/usage.js";
const url = labURL(process.env.HC_DB, "hodeconnect"),
  readers = 20;
const db = new Pool({ connectionString: url.href, max: readers });
const reports = new Pool({
  connectionString: labURL(process.env.HC_REPORTS_DB, "hm_reports", url.port)
    .href,
  max: readers,
});
async function measure(name, goal, run) {
  await Promise.all(Array.from({ length: readers }, (_, i) => run(i)));
  const times = [];
  const started = performance.now();
  await Promise.all(
    Array.from({ length: readers }, async (_, reader) => {
      for (let i = 0; i < 50; i++) {
        const start = performance.now();
        await run(reader + i * readers);
        times.push(performance.now() - start);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const percentile = (p) => Math.ceil(times[Math.ceil(p * times.length) - 1]);
  console.log(
    JSON.stringify({
      name,
      readers,
      requests: times.length,
      totalMs: Math.round(performance.now() - started),
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
      target: goal,
      met: percentile(0.95) <= goal,
    }),
  );
  if (process.env.HC_BENCH_ENFORCE === "1")
    assert(percentile(0.95) <= goal, "Benchmark target missed");
}
try {
  for (const [pool, role] of [
    [db, "hodeconnect"],
    [reports, "hm_reports"],
  ])
    await verifyLab(pool, process.env.HC_LAB_NONCE, role);
  const address = "mail@example.org";
  const [app] = registry([
    {
      organization: "bench",
      project: "group",
      app: "catalog",
      environment: "development",
      enabled: true,
      from: { alerts: address },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        copies: false,
        schedule: false,
        managed: true,
        senders: [
          {
            address,
            profile: "alerts",
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [
        {
          apiVersion: 2,
          scopes: ["messages.write"],
          sha256: digest(randomToken()),
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
      ],
    },
  ]);
  const store = new Store(
    db,
    new Vault(Buffer.from(process.env.HC_MASTER, "base64url")),
  );
  await store.ready(app);
  const session = await db.connect();
  try {
    await session.query("begin");
    await session.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await session.query(
      `insert into hm_design(scope,name,contract,revision,content,action,actor,definition)
    select $1,'mail-'||n,1,r,1,case r when 1 then 'draft' else 'publish' end,'benchmark',
    jsonb_build_object('name','Report','key','mail-'||n,'contractVersion',1,'class','notification','defaultLocale','en','translations','{"en":{"subject":"Report","text":"Body"}}'::jsonb,'variables','{"type":"object","properties":{},"additionalProperties":false}'::jsonb)
    from generate_series(1,10000) n,generate_series(1,2) r`,
      [scope(app)],
    );
    const result = (
      await session.query(
        "select current_setting('server_version') as postgres,count(*)::int as published from hm_design where scope=$1 and action='publish'",
        [scope(app)],
      )
    ).rows[0];
    assert.equal(result.published, 10000);
    await session.query("commit");
    console.log(
      JSON.stringify({
        node: process.version,
        arch: process.arch,
        cpus: availableParallelism(),
        memory: totalmem(),
        ...result,
        usageScopes: 100,
        envelopesPerScope: 10000,
      }),
    );
  } finally {
    session.release(true);
  }

  await measure("first page of 10000 published designs", 400, async () => {
    const page = await store.templatesV2({ app, key: app.credentials[0] });
    assert.equal(page.templates.length, 50);
    assert.ok(page.nextCursor);
  });
  // Use the database clock for the same time base as the seeded rows.
  const end = +(await reports.query("select now() as at")).rows[0].at,
    q = {
      action: "usage",
      start: new Date(end - 30 * 86400000 + 60000).toISOString(),
      end: new Date(end).toISOString(),
      zone: "UTC",
      basis: "admitted",
      interval: "day",
    };
  await measure(
    "100 scopes with 10000 cancelled envelopes each, alternating direct and mixed",
    1000,
    async (n) => {
      const k = n % 100;
      const row = await usage(
        reports,
        "bench/group/app" + k + "/development",
        q,
        "admin",
      );
      assert.equal(row.partial, false);
      assert.equal(row.total.admitted, 10000);
      assert.equal(row.total.stopped, 10000);
      assert.equal(row.total.intents, 10000);
      // Mixed scopes include 10 families × 2 versions × 2 locales and direct.
      assert.equal(row.items.length, k % 2 ? 41 : 1);
      assert.equal(
        row.items.find((x) => x.mode === "direct")?.admitted,
        k % 2 ? 5000 : 10000,
      );
      assert.ok(row.items.every((x) => x.sender === "sender-" + k));
      for (const rows of [row.items, row.series])
        assert.equal(
          rows.reduce((n, r) => n + r.admitted, 0),
          row.total.admitted,
        );
    },
  );
} finally {
  await Promise.all([db.end(), reports.end()]);
}
