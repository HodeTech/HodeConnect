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
import { rules, type Rule } from "../src/messaging/quota.js";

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
  async function save(...items: Rule[]) {
    const validated = rules.parse(items);
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
      await db.query(
        "insert into hm_rules(scope,revision,rules,actor) values($1,$2,$3,'test')",
        [s, ++rev, JSON.stringify(validated)],
      );
      await db.query("commit");
    } catch (error) {
      await db.query("rollback");
      throw error;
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
  await assert.rejects(submit("other", "FIRST"), {
    status: 429,
    retryAfter: 23 * 3600,
  });
  await submit("other");
  clock.now += 23 * 3600 * 1000;
  await submit("first");
});

test("the earlier of rule closing and slot release ends a daytime wait", async (t) => {
  const { clock, save, submit } = await fixture(t.name);
  clock.now = Date.parse("2027-03-15T09:15:00Z");
  const hours = { from: 9, until: 10, zone: "UTC" };
  await save({ ...initial, hours });
  await submit("a");
  await assert.rejects(submit("b"), { status: 429, retryAfter: 60 });
  await save({ ...initial, hours, period: { seconds: 86400 } });
  await assert.rejects(submit("b"), { status: 429, retryAfter: 2700 });
  clock.now += 2700000;
  await submit("b");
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
test("enforcement hours end before the count window, even across a repeated hour", async (t) => {
  const { clock, save, submit } = await fixture(t.name);
  clock.now = Date.parse("2027-11-07T05:30:00Z");
  await save({
    ...initial,
    period: { seconds: 86400 },
    hours: { from: 23, until: 2, zone: "America/New_York" },
  });
  await submit("first");
  await assert.rejects(submit("second"), { status: 429, retryAfter: 5400 });
  clock.now += 5400_000;
  await submit("second");
});
test("blocked recipients beyond one tick do not starve a later free recipient", async (t) => {
  const { clock, app, store, save, submit } = await fixture(t.name);
  await save({ ...initial, measure: "sent", recipient: true });
  const names = Array.from({ length: 18 }, (_, n) => "blocked" + n);
  await submit(...names);
  for (const _ of names) assert.ok(await store.claim(app));
  clock.now += 1000;
  await submit(...names);
  clock.now += 1000;
  await submit("free");
  assert.equal(await store.claim(app), undefined);
  assert.equal((await store.claim(app))?.to.address, "free@example.org");
});
test("a large charge cannot starve a smaller envelope when the remaining budget fits only the latter", async (t) => {
  const { clock, app, store, save, submit } = await fixture(t.name);

  await store.submitV2(
    { app, key: app.credentials[0]! },
    {
      to: [{ address: "large@example.org" }],
      content: { subject: "Daily", text: "X".repeat(12000) },
    },
    randomToken(),
  );
  clock.now += 1000;
  await save({ ...initial, measure: "micros", limit: 110 });
  await submit("small");
  const small = await store.claim(app);
  assert.equal(small?.to.address, "small@example.org");
  assert.equal(await store.claim(app), undefined);
  await save();
  assert.equal((await store.claim(app))?.to.address, "large@example.org");
});
test("a permanent budget too small for one message rejects before acceptance", async (t) => {
  const { submit, save } = await fixture(t.name);
  await save({ ...initial, measure: "micros", limit: 1 });
  await assert.rejects(submit("large"), {
    status: 422,
    code: "quota_request_too_large",
  });
  await save();
  await submit("large");
});

test("rules reject conflicting dimensions, invalid windows and duplicate IDs before persistence", () => {
  for (const patch of [
    { key: "test", direct: true },
    { classification: { key: "x" } },
    { contentVersion: 1 },
    { period: { calendar: "day", zone: "Invalid/Zone" } },
    { hours: { from: 3, until: 3, zone: "UTC" } },
  ]) {
    assert.equal(rules.safeParse([{ ...initial, ...patch }]).success, false);
  }
  assert.equal(rules.safeParse([initial, initial]).success, false);
});
