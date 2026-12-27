import { type Feedback } from "../contracts/provider.js";
import { poller } from "../src/delivery/ses/poller.js";
import { render, legacyBinding } from "../src/messages/render.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import {
  randomToken,
  digest,
  registry,
  scope,
} from "../src/access/registry.js";
import { iso } from "../src/messages/model.js";
import { submission } from "../src/api/openapi.js";
import { decode } from "../src/shared/json.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";

const pool = new Pool({
  connectionString: process.env.HC_DB!,
  statement_timeout: 4000,
});
after(async () => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const start = Date.parse("2027-02-01T10:00:00Z");
const day = 86400000;
const example = (name: string) =>
  submission(decode(readFileSync("contracts/examples/" + name + ".json")));
const code = example("sign-in");
function fixture(name: string) {
  const app = registry([
    {
      organization: "sample",
      project: "review",
      app: name,
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      from: {
        accounts: "accounts@example.org",
        billing: "billing@example.org",
        alerts: "alerts@example.org",
      },
      support: "help@example.org",
      accountOrigin: "https://app.example.org",
      limitPerMinute: 500,
      recipientLimitPerHour: 500,
      credentials: [
        {
          sha256: digest(randomToken()),
          scopes: ["messages.read", "messages.write", "events.read"],
          expiresAt: iso(start + 90 * day),
        },
      ],
    },
  ])[0]!;
  const clock = { now: start };
  const caller = { app, key: app.credentials[0]! };
  const store = new Store(pool, vault, () => clock.now);
  const send = () => store.submit(caller, code, randomToken());
  return { app, clock, caller, store, send };
}

for (const count of [99, 100, 101, 201]) {
  test(
    "M2-11 | expiry is unique and complete at the retention boundary for " +
      count,
    async () => {
      const { app, clock, caller, store, send } = fixture("batch-" + count);
      const ids = new Set<string>();
      for (let n = 0; n < count; n++) ids.add((await send()).id);
      const first = await store.events(caller, undefined, 1);
      clock.now += day * (count === 100 || count === 201 ? 30 : 31);
      const swept = await store.sweep(app);
      assert.deepEqual(swept, {
        resolved: Math.min(count, 100),
        events: Math.min(count, 100),
        messages: 0,
      });
      await assert.rejects(store.events(caller, first.nextCursor, 1), {
        status: 410,
      });
      for (let n = 0; n < Math.ceil(count / 100) + 1; n++)
        await store.sweep(app);
      let cursor: string | undefined;
      const found = new Set<string>();
      for (;;) {
        const page = await store.events(caller, cursor, 50);
        for (const item of page.items) {
          assert.equal(item.kind, "expiry");
          assert.equal(item.message.state, "expired");
          assert(!found.has(item.message.id));
          found.add(item.message.id);
        }
        cursor = page.nextCursor;
        if (!page.items.length) break;
      }
      assert.deepEqual(found, ids);
      clock.now += 32 * day;
      for (let i = 0; i < Math.ceil(count / 100); i++) await store.sweep(app);
      await store.sweep(app);
      assert.equal((await store.events(caller, cursor, 50)).items.length, 0);
      await assert.rejects(store.get(caller, first.items[0]!.message.id), {
        status: 404,
      });
    },
  );
}

test("M2-11 | purge advances only through the actually deleted prefix", async () => {
  const { app, clock, caller, store, send } = fixture("prefix");
  const ids = [];
  for (let n = 0; n < 101; n++) ids.push((await send()).id);
  const cursor = (await store.events(caller, undefined, 100)).nextCursor;
  clock.now += 31 * day;
  await store.sweep(app);
  const page = await store.events(caller, cursor, 1);
  assert.equal(page.items[0]?.message.id, ids[100]);
  assert.equal(page.items[0]?.kind, "admission");
  assert.equal((await store.events(caller, cursor, 100)).items.length, 100);
  await store.sweep(app);
  await assert.rejects(store.events(caller, cursor, 1), { status: 410 });
});

test("M2-12 | status and discovery proceed during a stream write lock", async () => {
  const { app, caller, store, send } = fixture("readers");
  const m = await send();
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await db.query("select 1 from hm_stream where scope=$1 for update", [
      scope(app),
    ]);
    assert.equal((await store.get(caller, m.id)).id, m.id);
    assert.equal((await store.describe(caller)).application, app.app);
  } finally {
    await db.query("rollback");
    db.release();
  }
});
test("M2-13 | definitive late refusal closes only its own attempt, never reschedules it", async () => {
  for (const reason of ["policy", "throttled"] as const) {
    const { store, app, caller, send, clock } = fixture("late-" + reason);
    const m = await send();
    const job = await store.claim(app);
    assert(job);
    clock.now += 61000;
    await store.sweep(app);
    assert.equal((await store.get(caller, m.id)).state, "unknown");
    await store.settle(
      app,
      { ...job, attemptId: "unrelated" },
      { outcome: "not_accepted", reason },
    );
    assert.equal((await store.get(caller, m.id)).state, "unknown");
    const refusal = { outcome: "not_accepted", reason } as const;
    await store.settle(app, job, refusal);
    await store.settle(app, job, refusal);
    const result = await store.get(caller, m.id);
    assert.equal(result.state, "failed");
    assert.equal(result.revision, 4);
    assert.equal(await store.claim(app), undefined);
  }
});

test("M2-11 | unresolved handoffs and outstanding provider evidence survive day 31", async () => {
  const { store, app, caller, send, clock } = fixture("unresolved");
  const ids = [];
  for (const state of ["dispatching", "submitted", "delayed"]) {
    const m = await send();
    ids.push(m.id);
    const job = await store.claim(app);
    assert(job);
    if (state !== "dispatching")
      await store.settle(app, job, { outcome: "accepted", receiptId: state });
    if (state === "delayed")
      await store.feedback(app, {
        kind: "delayed",
        destination: job.to.address,
        eventKey: state,
        attemptId: job.attemptId,
        receiptId: state,
        occurredAt: null,
      });
  }
  clock.now += 31 * day;
  assert.deepEqual(await store.sweep(app), {
    resolved: 1,
    events: 9,
    messages: 0,
  });
  assert.deepEqual(
    await Promise.all(
      ids.map(async (id) => (await store.get(caller, id)).state),
    ),
    ["unknown", "submitted", "delayed"],
  );
});

test("M2-13 | billing edits spare login dispatch and past complaints, route checks remain mandatory", async () => {
  const { store, app, caller, send } = fixture("binding");
  const m = await send();
  const changed = { ...app, accountOrigin: "https://billing.example.org" };
  const job = await store.claim(changed);
  assert(job);
  await store.settle(changed, job, {
    outcome: "accepted",
    receiptId: "accepted",
  });
  const proof = {
    attemptId: job.attemptId,
    receiptId: "accepted",
    eventKey: "complaint",
    kind: "complaint",
    destination: job.to.address,
    occurredAt: null,
  } as const;
  const route = {
    type: "ses-simulator",
    account: "123456789012",
    topic: "test",
    region: "eu-central-1",
    queue: "test",
    configurationSet: "test",
  } as const;
  assert(!(await store.feedback({ ...changed, route }, proof)));
  assert(
    await store.feedback(
      { ...changed, from: { accounts: "new@example.org" } },
      proof,
    ),
  );
  assert(await store.feedback(app, proof));
  assert.equal((await store.get(caller, m.id)).state, "complained");
  assert.equal((await send()).state, "suppressed");
});

test("M2-13 | original pilot bindings stay readable, malformed templates do not starve following jobs", async () => {
  const { store, app, caller, send, clock } = fixture("legacy");
  const m = await send();
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await db.query(
      "update hm_message set route=$2, evidence_route=null where scope=$1",
      [scope(app), legacyBinding(app)],
    );
    await db.query("commit");
    assert(await store.claim(app));
    clock.now += 1000;
    const old = await send();
    clock.now += 1000;
    await send();
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await db.query(
      "update hm_message set payload=$3 where scope=$1 and id=$2",
      [
        scope(app),
        old.id,
        vault.seal(scope(app), old.id, { incompatible: true }),
      ],
    );
    await db.query("commit");
    assert(await store.claim(app));
    assert.equal((await store.get(caller, old.id)).state, "failed");
    assert(!(await store.claim(app)));
    assert.equal((await store.get(caller, m.id)).state, "dispatching");
  } finally {
    await db.query("rollback");
    db.release();
  }
});

test("M2-13 | one bad SQS record or deletion cannot block a later one, re-delivery is idempotent", async () => {
  const { app, caller, send, store } = fixture("inbox");
  const m = await send();
  const job = await store.claim(app);
  assert(job);
  const route = {
    type: "ses-simulator",
    account: "123456789012",
    topic: "test",
    region: "eu-central-1",
    queue: "test",
    configurationSet: "test",
  } as const;
  const proof: Feedback = {
    attemptId: job.attemptId,
    receiptId: "receipt",
    eventKey: "event",
    kind: "delivered",
    destination: job.to.address,
    occurredAt: null,
  };
  const deleted: string[] = [];
  let first = true;
  const poll = poller(
    {
      async feedback(a, e) {
        if (e.eventKey === "db") throw Error();
        return store.feedback(a, e);
      },
    },
    app,
    route,
    {
      async verifyAndNormalize(input) {
        const key = Buffer.from(input.raw).toString();
        if (key === "invalid") return { outcome: "invalid" };
        if (key === "multi")
          return { outcome: "verified", events: [proof, proof] };
        return {
          outcome: "verified",
          events: [key === "db" ? { ...proof, eventKey: "db" } : proof],
        };
      },
    },
    undefined,
    {
      async receive() {
        return (
          first ? ["db", "invalid", "multi", "first", "last"] : ["first"]
        ).map((Body) => ({ Body, ReceiptHandle: Body }));
      },
      async remove(handle) {
        assert.equal((await store.get(caller, m.id)).state, "delivered");
        if (first && handle === "first") throw Error();
        deleted.push(handle);
      },
    },
  );
  const signal = new AbortController().signal;
  await assert.rejects(poll(signal), /Incomplete feedback batch/);
  assert.deepEqual(deleted, ["last"]);
  first = false;
  await poll(signal);
  assert.deepEqual(deleted, ["last", "first"]);
  assert.equal((await store.get(caller, m.id)).revision, 3);
});

test("M2-13 | both locales and alternatives match every authorized sender", () => {
  const { app } = fixture("locales");
  for (const [name, tr, en] of [
    ["sign-in", "Giriş kodunuz", "Your sign-in code"],
    ["incident", "Hizmet durumu değişti", "Service status changed"],
    ["renewal", "Abonelik hatırlatması", "Subscription reminder"],
  ] as const) {
    for (const locale of ["tr-TR", "en-US"] as const) {
      const b = example(name);
      b.template.locale = locale;
      const mail = render(app, b, "attempt");
      assert.equal(mail.subject, locale === "tr-TR" ? tr : en);
      assert.equal(mail.from.address, app.from[b.sender]);
      assert.equal(mail.replyTo?.address, b.replyTo ? app.support : undefined);
      assert.equal(mail.html, "<p>" + mail.text + "</p>");
      assert(
        mail.text.includes(
          name === "renewal"
            ? "https://app.example.org/billing"
            : name === "incident"
              ? "inc_01ABC"
              : "000000",
        ),
      );
    }
  }
});

test("M2-11 | backwards clock cannot prune a hole in the event cursor", async () => {
  const { store, app, caller, send, clock } = fixture("time-drift");
  await send();
  clock.now += 6 * day;
  await store.submit(
    caller,
    { ...code, expiresAt: iso(clock.now + 240000) },
    randomToken(),
  );
  clock.now = start;
  await send();
  clock.now += 8 * day;
  assert.equal((await store.sweep(app)).events, 1);
  const events = (await store.events(caller, undefined, 10)).items;
  assert.equal(events.filter((e) => e.kind === "admission").length, 2);
  assert.equal(events.filter((e) => e.kind === "expiry").length, 3);
});

test("M2-12 | missing stream and key drift fail closed on the unlocked read path", async () => {
  const { store, caller, send } = fixture("missing");
  await assert.rejects(store.describe(caller), /Master key mismatch/);
  const m = await send();
  const wrong = new Store(
    pool,
    new Vault(Buffer.from(randomToken(), "base64url")),
    () => start,
  );
  await assert.rejects(wrong.describe(caller), /Master key mismatch/);
  await assert.rejects(wrong.get(caller, m.id), /Master key mismatch/);
});
