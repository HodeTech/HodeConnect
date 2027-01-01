import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { demonstration } from "./trial-fixture.mjs";
import { approved, preview } from "./qualification.mjs";
import { Vault } from "../../dist/src/access/vault.js";
import { capacityKey } from "../../dist/src/access/domains.js";
import { SesTransport } from "../../dist/src/delivery/ses/send.js";
import { dispatch } from "../../dist/src/delivery/worker.js";
import {
  prepare,
  request,
  routePin,
  verifiedMail,
} from "../../dist/src/messaging/submission.js";
import {
  spend,
  trialMail,
  trialConfig,
  trialTarget,
} from "../../dist/src/platform/trial.js";
import { releaseUnsent, settle } from "../../dist/src/storage/dispatch.js";

// Use the same v2 renderer, sealed payload and route decision as admission.
// No external service or SDK client is constructed.
async function renderJob(c, attemptId, db) {
  const { app, d } = approved(c.packet, c, c.now);
  const t = { db, s: d.scope, epoch: d.epoch, now: new Date(c.now) };
  const vault = new Vault(randomBytes(32));
  const { subject, text, expiresAt, to } = c.mail;
  const { base, choice, all, sender, maxCost } = await prepare(
    t,
    { app, key: app.credentials[0] },
    vault,
    request.parse({ to: [to], content: { subject, text }, expiresAt }),
  );
  assert.equal(maxCost, d.maximumMicros);
  const { pin } = choice;
  assert.equal(pin.provider, "ses");
  const payload = vault.seal(t.s, d.message, { ...base, to: all[0].to });
  const mail = await verifiedMail(
    t,
    app,
    vault,
    {
      profile: "alerts",
      route: routePin(app, vault),
      recipient: vault.recipient(t.s, to.address),
      v2: {
        ...pin,
        class: sender.class,
        capacity: capacityKey(sender, pin.provider),
      },
    },
    vault.open(t.s, d.message, payload, vault.version),
    attemptId,
  );
  assert.deepEqual(mail, { ...c.mail, attemptId });
  return { app, job: { ...mail, pin, secondary: false, traceParent: null } };
}

if (import.meta.main) {
  test("T129 only an isolated worker may start with the restricted registry", () => {
    const c = demonstration(),
      { app } = approved(c.packet, c, c.now);
    const { operation, inventory, until } = c.d;
    const raw = JSON.stringify({ operation, inventory, until });
    const check = (patch = {}, credentials = app.credentials) =>
      trialConfig(raw, true, "worker", [{ ...app, credentials, ...patch }]);
    assert.equal(check().operation, operation);
    for (const delta of [
      { enabled: false },
      { credentials: [] },
      { messaging: { ...app.messaging, copies: true } },
    ])
      assert.throws(() => check(delta), /TRIAL_CONFIG/);
    for (const delta of [
      { apiVersion: 1 },
      { scopes: ["templates.manage"] },
      { batch: true },
      { notifications: true },
      { expiresAt: undefined },
      { expiresAt: "invalid" },
      { expiresAt: new Date(until + 1000).toISOString() },
    ])
      assert.throws(
        () => check({}, [{ ...app.credentials[0], ...delta }]),
        /TRIAL_CONFIG/,
      );
    assert.throws(
      () => trialConfig(raw, false, "worker", [app]),
      /TRIAL_CONFIG/,
    );
    assert.throws(() => trialConfig(raw, true, "api", [app]), /TRIAL_CONFIG/);
    assert.throws(
      () => trialConfig("{", true, "worker", [app]),
      /TRIAL_CONFIG/,
    );
  });
  test("T129 the signed v2 mail reaches only the pinned primary SES adapter", async () => {
    const c = demonstration(),
      attemptId = "att_" + "a".repeat(24);
    const { app, job } = await renderJob(c, attemptId, {
      async query(sql) {
        assert.match(sql, /from hm_route /);
        return { rows: [] };
      },
    });
    const sent = [],
      released = [],
      settled = [];
    const adapter = new SesTransport(app.route, async (command) => {
      sent.push(command.input);
      throw new Error("Synthetic lost response");
    });
    const store = {
      deployment: { role: "worker", trial: c.d },
      clock: () => c.now,
      claim: async () => job,
      async fence(_, attempt, { attemptId: id, ...mail }) {
        assert.equal(id, attempt);
        assert.deepEqual(preview(c.packet, c, c.now, mail), c.mail);
        return { start: performance.now(), remaining: 10000, access: 5000 };
      },
      async settle(_, item, result) {
        settled.push({ item, result });
      },
      async releaseUnsent(_, item) {
        released.push(item);
      },
    };
    assert.equal(await dispatch(store, app, adapter), true);
    assert.deepEqual(settled, [
      {
        item: job,
        result: { outcome: "unknown", reason: "ambiguous_response" },
      },
    ]);
    assert.deepEqual(sent[0].Destination.ToAddresses, [c.mail.to.address]);
    assert.deepEqual(sent[0].EmailTags, [
      { Name: "hm_attempt", Value: attemptId },
    ]);
    assert.ok(
      sent[0].Content.Raw.Data.includes(
        Buffer.from(c.mail.text).toString("base64"),
      ),
    );
    for (const pin of [
      { secondary: true },
      { pin: undefined },
      { pin: { ...job.pin, provider: "zoho" } },
    ]) {
      const item = { ...job, ...pin };
      const before = released.length;
      store.claim = async () => item;
      await assert.rejects(
        dispatch(store, app, adapter),
        /Trial route mismatch/,
      );
      assert.equal(released.length, before + 1);
      assert.equal(released.at(-1), item);
    }
    assert.equal(sent.length, 1);
    store.clock = () => c.d.until;
    assert.equal(
      await dispatch(store, app, {
        prepare: () => assert.fail("Expired trial reopened transport"),
      }),
      false,
    );
  });
  test("T129 rejects envelopes that cannot match the approved v2 handoff", () => {
    const { mail } = demonstration();
    for (const delta of [
      { to: { address: "success@simulator.amazonses.com" } },
      { subject: "bad\nheader" },
      { expiresAt: mail.expiresAt.replace("Z", ".000Z") },
      { text: "" },
      { html: "unselected" },
      { version2: { ...mail.version2, parts: "both" } },
      { version2: { ...mail.version2, extraTo: [mail.to] } },
    ])
      assert.equal(trialMail.safeParse({ ...mail, ...delta }).success, false);
  });
}

async function acceptOnce(t, app, grant, job) {
  let calls = 0;
  const port = new SesTransport(app.route, async () => {
    calls++;
    return { MessageId: "receipt" };
  });
  const store = {
    clock: Date.now,
    deployment: { role: "worker", trial: grant },
    // Use the reservation already created inside this disposable database.
    claim: async () => ((await trialTarget(t, grant)) ? job : undefined),
    async fence(_, attempt, mail) {
      const start = performance.now();
      const until = await spend(t, app, grant, attempt, mail);
      return {
        start,
        remaining: Date.parse(mail.expiresAt) - Date.now(),
        access: until - Date.now(),
      };
    },
    async settle(_, item, result) {
      assert.deepEqual(result, { outcome: "accepted", receiptId: "receipt" });
      await settle(t, item.attemptId, result);
    },
    async releaseUnsent(_, item) {
      await releaseUnsent(t, item.attemptId);
    },
  };
  assert.equal(await dispatch(store, app, port), true);
  assert.equal(await dispatch(store, app, port), false);
  assert.equal(calls, 1);
}

// The PostgreSQL harness runs each transition against one disposable reservation.
// Roll back each scenario so the final two-session spend race starts unspent.
export async function checkOutcomes(db, scope, attemptId, c) {
  const { app, job } = await renderJob(c, attemptId, db);
  const { pin, secondary, traceParent, ...mail } = job;
  const { inventory, operation, until } = c.d;
  const grant = { inventory, operation, until };
  for (const [singleUse, result, expected] of [
    [true, null, "failed"],
    [true, { outcome: "accepted", receiptId: "receipt" }, "submitted"],
    [true, { outcome: "not_accepted", reason: "throttled" }, "failed"],
    [true, { outcome: "unknown", reason: "timeout" }, "unknown"],
    [false, { outcome: "not_accepted", reason: "throttled" }, "retry_wait"],
  ]) {
    await db.query("begin; set local hodeconnect.schema='13'");
    try {
      const t = {
        db,
        s: scope,
        epoch: 1,
        now: new Date(),
        committed: [],
        singleUse,
      };
      if (result?.outcome === "accepted") await acceptOnce(t, app, grant, job);
      else {
        if (singleUse && result) await spend(t, app, grant, attemptId, mail);
        if (result) await settle(t, attemptId, result);
        else await releaseUnsent(t, attemptId);
      }
      const { rows } = await db.query(
        "select m.state,l.outcome from hm_message m join hm_ledger l on l.scope=m.scope and l.message_id=m.id where m.scope=$1 and l.attempt=$2",
        [scope, attemptId],
      );
      assert.deepEqual(rows, [
        {
          state: expected,
          outcome:
            expected === "unknown"
              ? null
              : expected === "submitted"
                ? "debit"
                : "release",
        },
      ]);
      if (singleUse) assert.equal(await trialTarget(t, grant), null);
    } finally {
      await db.query("rollback");
    }
  }
}
