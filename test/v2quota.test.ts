import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import type { Rule } from "../src/messaging/quota.js";

const pool = new Pool({ connectionString: process.env.HC_DB! });
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const initial: Rule = {
  id: "limit",
  mode: "enforce",
  measure: "accepted",
  limit: 1,
  period: { seconds: 60 },
};
async function fixture(name: string) {
  const address = "mail@example.org";
  const app = registry([
    {
      organization: "mq-" + digest(name).slice(0, 12),
      project: "work",
      app: "api",
      environment: "development",
      enabled: true,
      from: { alerts: address },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        managed: false,
        schedule: true,
        copies: true,
        validitySeconds: 3600,
        senders: [
          {
            profile: "service",
            address,
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [
        {
          sha256: digest(randomToken()),
          apiVersion: 2,
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    },
  ])[0]!;
  const clock = { now: Date.parse("2027-03-14T05:00:00Z") };
  const store = new Store(pool, vault, () => clock.now);
  await store.ready(app);
  const s = scope(app);
  let rev = 0;
  async function save(...rules: Rule[]) {
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      await db.query(
        "insert into hm_rules(scope,revision,rules,actor) values($1,$2,$3,'test')",
        [s, ++rev, JSON.stringify(rules)],
      );
      await db.query("commit");
    } finally {
      db.release();
    }
  }
  const submit = (...names: string[]) =>
    store.submitV2(
      { app, key: app.credentials[0]! },
      {
        to: names.map((n) => ({ address: n + "@example.org" })),
        content: { subject: "Daily", text: "Ready" },
      },
      randomToken(),
    );
  return { clock, store, app, save, submit };
}

test("calendar quotas include local midnight and end on the next local day across DST", async (t) => {
  const { clock, save, submit } = await fixture(t.name);
  await save({
    ...initial,
    recipient: true,
    period: { calendar: "day", zone: "America/New_York" },
  });
  await submit("first");
  await assert.rejects(submit("other", "first"), {
    status: 429,
    retryAfter: 23 * 3600,
  });
  await submit("other");
  clock.now += 23 * 3600 * 1000;
  await submit("first");
});

test("a rolling rule uses the last blocked slot for a batch after a limit reduction", async (t) => {
  const { clock, save, submit } = await fixture(t.name);
  await save({ ...initial, mode: "warn" });
  await submit("first");
  clock.now += 10000;
  await submit("second");
  clock.now += 10000;
  await submit("third");
  await save({ ...initial, limit: 3 });
  await assert.rejects(submit("x", "y"), { status: 429, retryAfter: 50 });
  clock.now += 50000;
  await submit("x", "y");
});

test("saturated recipient holds cannot starve other recipients sharing a transport", async (t) => {
  const { clock, store, app, save, submit } = await fixture(t.name);
  await save({ ...initial, measure: "sent", recipient: true });
  await submit("same");
  clock.now += 1000;
  await submit("same");
  const jobs = await Promise.all([store.claim(app), store.claim(app)]);
  const held = jobs.find(Boolean);
  assert(held);
  assert.equal(jobs.filter(Boolean).length, 1);
  clock.now += 60000;
  await submit("other");
  const free = await store.claim(app);
  assert.equal(free?.to.address, "other@example.org");
  assert.equal(await store.claim(app), undefined);
  await store.settle(app, held, {
    outcome: "accepted",
    receiptId: "r-" + held.attemptId,
  });
  assert.equal((await store.claim(app))?.to.address, "same@example.org");
});
