import assert from "node:assert/strict";
import { test, after } from "node:test";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import {
  registry,
  scope,
  randomToken,
  digest,
  type App,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { syntheticCapacity, capacitySchema } from "../src/access/capacity.js";
import { iso } from "../src/messages/model.js";
import { submission } from "../src/api/openapi.js";
import { estimate, encodedBytes } from "../src/storage/accounting.js";
import { Store } from "../src/storage/store.js";
import type { RenderedMail, FeedbackKind } from "../contracts/provider.js";
const pool = new Pool({
  connectionString: process.env.HC_DB!,
  statement_timeout: 5000,
});
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const day = 86400000;
function setup(org: string) {
  const clock = { now: Date.parse("2027-01-31T23:59:50Z") };
  const policy = structuredClone(syntheticCapacity);
  policy.tariff.kibMicros = 0;
  const app = (
    name: string,
    project = "project",
    from = "alerts@example.org",
  ) =>
    registry([
      {
        organization: org,
        project,
        app: name,
        environment: "development",
        enabled: true,
        sharedSafety: true,
        capacity: policy,
        route: { type: "sink" },
        limitPerMinute: 200,
        recipientLimitPerHour: 50,
        from: { accounts: "accounts@example.org", alerts: from },
        credentials: [
          {
            sha256: digest(randomToken()),
            scopes: ["messages.write", "messages.read"],
            expiresAt: iso(clock.now + day * 60),
          },
        ],
      },
    ])[0]!;
  const create = () => new Store(pool, vault, () => clock.now);
  const store = create();
  const caller = (a: App) => ({ app: a, key: a.credentials[0]! });
  function send(a: App, login = false, address?: string) {
    const b = submission(
      JSON.parse(
        readFileSync(
          "contracts/examples/" + (login ? "sign-in" : "incident") + ".json",
          "utf8",
        ),
      ),
    );
    if (address) b.to.address = address;
    b.expiresAt = iso(clock.now + 240000);
    return store.submit(caller(a), b, randomToken());
  }
  return { app, policy, clock, store, send, caller, create };
}
function evidence(job: RenderedMail, kind: FeedbackKind) {
  return {
    kind,
    destination: job.to.address,
    attemptId: job.attemptId,
    receiptId: "r" + job.attemptId,
    occurredAt: null,
    eventKey: kind + job.attemptId,
  };
}
async function ledger(a: App) {
  const db = await pool.connect();
  try {
    await db.query("begin read only");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(a),
    ]);
    return (
      await db.query<{
        outcome: string | null;
        micros: string;
        bytes: number;
        reviews: string;
      }>(
        "select outcome,micros,bytes,(select count(*) from hm_review r where r.attempt=l.attempt) reviews from hm_ledger l order by created",
      )
    ).rows;
  } finally {
    await db.query("rollback");
    db.release();
  }
}
test("M2-03 | two apps race for the last USD reservation, ambiguity crosses UTC months", async () => {
  const { app, policy, clock, create, store, send } = setup("last-slot");
  policy.provider.monthlyMicros = 100;
  const apps = [app("a"), app("b")];
  await Promise.all(
    apps.map((a, i) => send(a, false, "member" + i + "@example.org")),
  );
  const claims = await Promise.all(apps.map((a) => create().claim(a)));
  assert.equal(claims.filter(Boolean).length, 1);
  const i = claims[0] ? 0 : 1;
  const winner = apps[i]!,
    other = apps[1 - i]!,
    job = claims[i]!;
  await store.settle(winner, job, { outcome: "unknown", reason: "timeout" });
  clock.now += 20000;
  assert.equal(await create().claim(other), undefined);
  const entries = await ledger(winner);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.outcome, null);
  assert.equal(entries[0]!.micros, "100");
  assert(entries[0]!.bytes > 8192);
  assert.deepEqual(await ledger(other), []);
  const proof = evidence(job, "delivered");
  await Promise.all([
    store.feedback(winner, proof),
    store.feedback(winner, proof),
    store.settle(winner, job, {
      outcome: "accepted",
      receiptId: proof.receiptId,
    }),
  ]);
  assert.deepEqual(
    (await ledger(winner)).map((r) => r.outcome),
    ["debit"],
  );
  assert(await create().claim(other));
  await send(winner, false, "next@example.org");
  assert.equal(
    await create().claim(winner),
    undefined,
    "the new month still has only one reservation",
  );
});
test("M2-03 M2-08 | committed proof beats late refusal and terminal conflicts remain reviewable", async () => {
  const { app, store, send, caller } = setup("first-proof");
  const a = app("a");
  const m = await send(a);
  const job = (await store.claim(a))!;
  await store.feedback(a, evidence(job, "delivered"));
  for (let i = 0; i < 2; i++) {
    await store.settle(a, job, {
      outcome: "not_accepted",
      reason: "throttled",
    });
    await store.feedback(a, evidence(job, "hard_bounce"));
  }
  assert.equal((await store.get(caller(a), m.id)).state, "delivered");
  assert.equal((await send(a)).state, "suppressed");
  const [row] = await ledger(a);
  assert.equal(row!.reviews, "2");
  assert.equal(row!.outcome, "debit");
});
test("M2-03 | throttle releases once, next attempt has its own settlement, stale policy closes", async () => {
  const { app, policy, store, clock, send } = setup("retry");
  policy.organization.monthlyMicros = 100;
  const a = app("a");
  await send(a);
  const one = (await store.claim(a))!;
  for (let n = 0; n < 2; n++)
    await store.settle(a, one, {
      outcome: "not_accepted",
      reason: "throttled",
    });
  clock.now += 2000;
  const two = (await store.claim(a))!;
  assert.notEqual(two.attemptId, one.attemptId);
  await store.settle(a, two, { outcome: "accepted", receiptId: "done" });
  assert.deepEqual(
    (await ledger(a)).map((r) => r.outcome),
    ["release", "debit"],
  );
  await send(a);
  assert(!(await store.claim(a)));
  policy.organization.monthlyMicros = 200;
  await assert.rejects(store.claim(app("a")), /Inconsistent capacity/);
  assert.throws(() =>
    capacitySchema.parse({
      ...policy,
      tariff: {
        ...policy.tariff,
        recipientMicros: Number.MAX_SAFE_INTEGER + 1,
      },
    }),
  );
});
test("M2-03 | per-second priority allowance and rolling day, refusal consumes pacing", async () => {
  const { app, policy, store, clock, send } = setup("rate");
  policy.provider = {
    second: 2,
    concurrent: 2,
    authSlots: 1,
    day: 3,
    monthlyMicros: 500,
  };
  const a = app("a"),
    b = app("b");
  await send(a);
  await send(a);
  await send(b, true);
  const job = (await store.claim(a))!;
  await store.settle(a, job, { outcome: "not_accepted", reason: "policy" });
  assert(!(await store.claim(a)));
  const auth = (await store.claim(b))!;
  assert(auth);
  await store.settle(b, auth, { outcome: "accepted", receiptId: "accepted" });
  clock.now += 1000;
  assert(!(await store.claim(a)));
  clock.now += day - 1001;
  await store.sweep(a);
  await send(a);
  assert(!(await store.claim(a)));
  clock.now += 1;
  assert(await store.claim(a));
});
test("M2-03 | over-limit encoded mail fails before reservation", async () => {
  const { app, store, send, caller } = setup("size");
  const a = app("a");
  const id = await send(a);
  assert(!(await store.claim(a, 1024)));
  assert.deepEqual(await ledger(a), []);
  assert.equal((await store.get(caller(a), id.id)).state, "failed");
});
test("M2-04 | old route complaint blocks waiting project and same sender across projects", async () => {
  const { app, store, send, caller } = setup("holds");
  const a = app("a"),
    b = app("b", "project", "other@example.org"),
    c = app("c", "sibling"),
    d = app("d", "other", "other@example.org");
  await send(a);
  const job = (await store.claim(a))!;
  const original = await send(b);
  const alternate = {
    ...a,
    route: {
      type: "ses-simulator" as const,
      region: "eu-central-1",
      account: "123456789012",
      configurationSet: "test",
      queue: "q",
      topic: "t",
    },
  };
  const proof = evidence(job, "complaint");
  assert(!(await store.feedback(alternate, proof)));
  assert(await store.feedback(a, proof));
  assert(!(await store.claim(b)));
  assert.equal((await store.get(caller(b), original.id)).state, "suppressed");
  assert.equal((await send(c)).state, "suppressed");
  assert.equal((await send(d)).state, "queued");
  await assert.rejects(
    store.ready({ ...b, sharedSafety: false }),
    /Safety domain/,
  );
});

test("M2-04 | retained evidence route suppresses a different account after cutover", async () => {
  const { app, store, send, caller } = setup("cutover");
  const profile = app("a");
  const route = {
    type: "ses-simulator" as const,
    region: "eu-central-1",
    account: "900000000002",
    configurationSet: "test",
    queue: "q",
    topic: "t",
  };
  const old = registry([{ ...profile, environment: "staging", route }])[0]!;
  const next = registry([
    { ...old, route: { ...route, account: "900000000003" } },
  ])[0]!;
  const to = "success@simulator.amazonses.com";
  await send(old, false, to);
  const job = (await store.claim(old))!;
  const queued = await send(next, false, to);
  assert.equal(queued.state, "queued");
  const complaint = evidence(job, "complaint");
  assert(!(await store.feedback(next, complaint)));
  assert(await store.feedback(old, complaint));
  assert(!(await store.claim(next)));
  assert.equal((await store.get(caller(next), queued.id)).state, "suppressed");
});

test("M2-03 | contradictory proof after a refusal fences a pending retry and preserves the original disposition", async () => {
  for (const mode of ["sdk", "complaint", "inflight"]) {
    const { app, store, clock, send, caller } = setup("dispute-" + mode);
    const a = app("a");
    const m = await send(a);
    const first = (await store.claim(a))!;
    await store.settle(a, first, {
      outcome: "not_accepted",
      reason: "throttled",
    });
    clock.now += 3000;
    const second = mode === "inflight" ? await store.claim(a) : undefined;
    if (mode === "sdk")
      await store.settle(a, first, { outcome: "accepted", receiptId: "proof" });
    else {
      const complaint = evidence(first, "complaint");
      assert(await store.feedback(a, complaint));
      assert(await store.feedback(a, complaint));
      assert.equal((await send(a)).state, "suppressed");
    }
    const rows = await ledger(a);
    assert.equal(rows[0]!.outcome, "release");
    assert.equal(rows[0]!.reviews, "1");
    assert.equal(
      (await store.get(caller(a), m.id)).state,
      second ? "dispatching" : "unknown",
    );
    if (second) {
      assert.equal(rows[1]!.outcome, null);
      await store.settle(a, second, {
        outcome: "accepted",
        receiptId: "current",
      });
    }
    assert(!(await store.claim(a)));
  }
});

test("M2-03 | exhausted sender does not block another independently eligible sender", async () => {
  const { app, policy, store, send } = setup("fair");
  policy.sender = { ...policy.sender, authSlots: 0, concurrent: 1 };
  const a = app("a");
  await send(a, true);
  const job = (await store.claim(a))!;
  await store.settle(a, job, { outcome: "unknown", reason: "timeout" });
  await send(a, true);
  await send(a);
  assert.equal((await store.claim(a))?.purpose, "alert");
});
test("M2-03 | enabled simulator needs explicit safety and capacity before admission", () => {
  const { app } = setup("unpriced");
  const config = {
    ...app("a"),
    route: {
      type: "ses-simulator",
      account: "123456789012",
      region: "eu-central-1",
      configurationSet: "set",
      topic: "events",
      queue: "mail",
    },
    environment: "staging",
  };
  assert.throws(
    () => registry([{ ...config, capacity: undefined }]),
    /capacity/,
  );
  assert.throws(
    () => registry([{ ...config, sharedSafety: false }]),
    /shared restrictions/,
  );
});
test("M2-04 | new intents recheck credentials and deadlines after the last safety lookup", async () => {
  const { app, clock, caller } = setup("post-lock");
  const a = app("a");
  for (const expired of ["key", "message"]) {
    let reads = 0;
    const store = new Store(
      pool,
      vault,
      () => clock.now + (++reads > 2 ? 300000 : 0),
    );
    const body = submission(
      JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
    );
    body.expiresAt = iso(clock.now + 240000);
    a.credentials[0]!.expiresAt = iso(
      clock.now + (expired === "key" ? 200000 : 600000),
    );
    await assert.rejects(store.submit(caller(a), body, randomToken()), {
      status: expired === "key" ? 401 : 422,
    });
  }
});

test("M2-03 | late delivery during another handoff prohibits a third attempt", async () => {
  const { app, store, send, caller, clock } = setup("inflight-proof");
  const a = app("a");
  const submitted = await send(a);
  const first = (await store.claim(a))!;
  const refusal = { outcome: "not_accepted", reason: "throttled" } as const;
  await store.settle(a, first, refusal);
  clock.now += 5000;
  const second = (await store.claim(a))!;
  assert(await store.feedback(a, evidence(first, "delivered")));
  await store.settle(a, second, refusal);
  clock.now += 5000;
  assert.equal((await store.get(caller(a), submitted.id)).state, "unknown");
  assert.equal(await store.claim(a), undefined);
  assert.deepEqual(
    (await ledger(a)).map((r) => r.outcome),
    ["release", "release"],
  );
});
test("M2-04 | distinct receipts on a released attempt cannot create new restrictions", async () => {
  const { app, store, clock, send } = setup("bad-receipt");
  const a = app("a");
  await send(a);
  const job = (await store.claim(a))!;
  await store.settle(a, job, { outcome: "not_accepted", reason: "throttled" });
  clock.now += 5000;
  const next = (await store.claim(a))!;
  assert(await store.feedback(a, evidence(job, "delivered")));
  assert(
    !(await store.feedback(a, {
      ...evidence(job, "complaint"),
      receiptId: "mismatch",
    })),
  );
  assert.equal((await send(a)).state, "queued");
  assert(await store.feedback(a, evidence(next, "delivered")));
  assert.deepEqual(
    (await ledger(a)).map((r) => r.outcome),
    ["release", "debit"],
  );
});
test("M2-03 | impossible price stops without consuming capacity", async () => {
  const { app, policy, send, store, caller } = setup("overpriced");
  policy.provider.monthlyMicros = 99;
  const a = app("a");
  const m = await send(a);
  assert(!(await store.claim(a)));
  assert.deepEqual(await ledger(a), []);
  assert.equal((await store.get(caller(a), m.id)).state, "failed");
});

test("M2-03 | unsent reservations retain history without consuming account retries", async () => {
  const { app, store, send, caller, clock } = setup("unsent-login");
  const a = app("a");
  const m = await send(a, true);
  const first = (await store.claim(a))!;
  await store.releaseUnsent(a, first.attemptId);
  await store.releaseUnsent(a, first.attemptId);
  clock.now++;
  const second = (await store.claim(a))!;
  await store.settle(a, second, {
    outcome: "not_accepted",
    reason: "throttled",
  });
  assert.equal((await store.get(caller(a), m.id)).state, "retry_wait");
  clock.now += 2000;
  const last = (await store.claim(a))!;
  await store.settle(a, last, { outcome: "accepted", receiptId: "received" });
  assert.deepEqual(
    (await ledger(a)).map((r) => r.outcome),
    ["release", "release", "debit"],
  );
  assert.equal(estimate(syntheticCapacity.tariff, 1024), 101);
  assert.equal(estimate(syntheticCapacity.tariff, 1025), 102);
  const { traceParent: _, ...mail } = last;
  const size = 3 * Buffer.byteLength(JSON.stringify(mail));
  assert.equal(encodedBytes(mail), 8192 + size + Math.ceil(size / 72) * 3);
});

test("M2-04 | receipt collision on a released attempt also stops its retry", async () => {
  const { app, store, send, caller, clock } = setup("released-collision");
  const a = app("a");
  await send(a);
  const original = (await store.claim(a))!;
  await store.settle(a, original, { outcome: "accepted", receiptId: "same" });
  clock.now++;
  const m = await send(a);
  const second = (await store.claim(a))!;
  await store.settle(a, second, {
    outcome: "not_accepted",
    reason: "throttled",
  });
  await store.settle(a, second, { outcome: "accepted", receiptId: "same" });
  assert.equal((await store.get(caller(a), m.id)).state, "unknown");
  clock.now += 5000;
  assert.equal(await store.claim(a), undefined);
  assert.equal((await ledger(a))[1]!.reviews, "2");
});

test("M2-04 | complaint and delivery can coexist in either order, a bounce conflicts", async () => {
  for (const order of [
    ["delivered", "complaint"],
    ["complaint", "delivered"],
  ] as const) {
    const { app, store, send } = setup("complaint-" + order[0]);
    const a = app("a");
    await send(a);
    const job = (await store.claim(a))!;
    for (const kind of order)
      assert(await store.feedback(a, evidence(job, kind)));
    assert.equal((await ledger(a))[0]!.reviews, "0");
    assert(await store.feedback(a, evidence(job, "hard_bounce")));
    assert.equal((await ledger(a))[0]!.reviews, "1");
  }
});

test("M4f-01 · mixed-case legacy jobs recheck canonical suppression at claim and fence", async () => {
  const { app, store, send, caller } = setup("mixed-dispatch");
  const a = app("a"),
    other = app("other");
  await send(a, false, "Mixed@example.org");
  const job = (await store.claim(a))!;
  await store.fence(a, job.attemptId);
  const waiting = await send(a, false, "Mixed@example.org");
  await send(other, false, "mixed@example.org");
  const proof = (await store.claim(other))!;
  await store.feedback(other, evidence(proof, "complaint"));
  await assert.rejects(store.fence(a, job.attemptId), { status: 503 });
  assert.equal(await store.claim(a), undefined);
  assert.equal((await store.get(caller(a), waiting.id)).state, "suppressed");
});
