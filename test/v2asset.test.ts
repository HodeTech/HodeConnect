import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { Vault } from "../src/access/vault.js";
import { scope, type App } from "../src/access/registry.js";
import { checkAssetMode } from "../src/runtime.js";
import { upload, files } from "../src/messaging/library.js";
import type { Tx } from "../src/storage/transaction.js";

test("M4e-06 | asset key, type, availability and combined transport size", async () => {
  const vault = new Vault(Buffer.alloc(32));
  const app: App = {
    organization: "sample",
    project: "v2",
    app: "attachments",
    enabled: true,
    environment: "development",
    route: { type: "sink" },
    credentials: [
      {
        apiVersion: 2,
        sha256: "0".repeat(64),
        expiresAt: "2030-01-01T00:00:00Z",
        scopes: ["messages.write"],
      },
    ],
    from: { alerts: "mail@example.org" },
    messaging: {
      assets: true,
      revision: 1,
      schedule: false,
      copies: false,
      managed: false,
      senders: [
        {
          address: "mail@example.org",
          profile: "service",
          transport: "alerts",
          class: "notification",
        },
      ],
    },
  };
  const c = { app, key: app.credentials[0]! },
    s = scope(app);
  checkAssetMode(app, false, "all");
  for (const mode of ["api", "worker", "intake"] as const)
    assert.throws(() => checkAssetMode(app, false, mode), /combined/);
  assert.throws(() => checkAssetMode(app, true, "all"), /combined/);
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    await db.query(
      "insert into hm_stream(scope,key_check) values($1,'fixture')",
      [s],
    );
    const t: Tx = {
      s,
      db,
      catalog: {
        payload_version: 0,
        catalog_generation: 0,
        messaging_revision: "0",
        messaging_pin: null,
        history_from: null,
        catalog_digest: null,
      },
      now: new Date(),
      floor: "0",
      committed: [],
      replay: false,
    };
    const file = {
      name: "sample.pdf",
      type: "application/pdf",
      data: Buffer.from("%PDF-" + "a".repeat(18000) + "%%EOF").toString(
        "base64",
      ),
      expiresAt: new Date(+t.now + 3600000).toISOString(),
    };
    await assert.rejects(upload(t, c, vault, { ...file, name: "sample.txt" }), {
      status: 422,
    });
    await assert.rejects(
      upload(
        { ...t, catalog: { ...t.catalog, payload_version: 1 } },
        c,
        vault,
        file,
      ),
      { status: 503 },
    );
    for (const invalid of [
      { data: Buffer.from("wrong%%EOF").toString("base64") },
      { data: Buffer.from("%PDF-missing-end").toString("base64") },
      { type: "image/png", name: "sample.png" },
      { name: "../sample.pdf" },
      { expiresAt: t.now.toISOString() },
      { expiresAt: new Date(+t.now + 91 * 86400000).toISOString() },
    ])
      await assert.rejects(upload(t, c, vault, { ...file, ...invalid }), {
        status: 422,
      });
    app.messaging!.assetStorageBytes = 1;
    await assert.rejects(upload(t, c, vault, file), {
      status: 503,
      field: "/data",
    });
    delete app.messaging!.assetStorageBytes;
    const refs = [];
    for (let i = 0; i < 6; i++)
      refs.push({ assetId: (await upload(t, c, vault, file)).assetId });
    await assert.rejects(files(t, c, vault, refs, t.now), { status: 422 });
    await db.query("update hm_asset set state='ready' where scope=$1", [s]);
    assert.equal(
      (await files(t, c, vault, refs.slice(0, 1), t.now))[0]!.data,
      file.data,
    );
    await assert.rejects(files(t, c, vault, refs, t.now), { status: 413 });
  } finally {
    await db.query("rollback");
    db.release();
    await pool.end();
  }
});
