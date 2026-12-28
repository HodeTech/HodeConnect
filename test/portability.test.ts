import assert from "node:assert/strict";
import { test, after, type TestContext } from "node:test";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import {
  registry,
  randomToken,
  scope,
  digest,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import { control } from "../src/access/control.js";
import { checkAssetMode } from "../src/runtime.js";
import { applyRules } from "../src/staff/usage.js";
import { snapshot } from "../src/observability/diagnostics.js";
import { Work, command } from "../src/staff/work.js";
import { ExpiredProbe } from "../src/staff/common.js";
import { staffRole } from "../src/platform/plan.js";
import { Store } from "../src/storage/store.js";
import { permitted } from "../src/platform/plan.js";
import { changeRoute, compareRoutes } from "../src/staff/routes.js";
import {
  candidate,
  agentName,
  type Target,
} from "../src/delivery/portability.js";
import { Sink } from "../src/delivery/sink.js";
import { dispatch } from "../src/delivery/worker.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { probeRoute } from "../src/delivery/zoho/rehearsal.js";
import { ZohoTransport } from "../src/delivery/zoho/send.js";
import { verifyBatch } from "../src/delivery/zoho/events.js";
import { signed, envelope } from "./zoho-fixture.js";

const combined = new Pool({ connectionString: process.env.HC_DB! });
const reports = new Pool({ connectionString: process.env.HC_REPORTS_DB! });
const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
after(async () => {
  await Promise.all([combined, reports, operator].map((p) => p.end()));
});
const from = "service@example.org",
  second = "other@example.org";
const content = { subject: "Fatura", text: "İstanbul · 試験" };
const request = { to: [{ address: "reader@example.org" }], content };
async function setup(
  t: TestContext,
  id = "a",
  copies = false,
  sharedSafety = false,
) {
  const trial = randomToken();
  const writer = digest(trial);
  const app = registry([
    {
      deliveryTest: { recipient: "probe@example.org", credential: writer },
      organization: "p-" + digest(t.name).slice(0, 12),
      project: "lab",
      app: id,
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      sharedSafety,
      from: { billing: from, alerts: second },
      messaging: {
        portability: true,
        revision: 1,
        managed: true,
        copies,
        schedule: true,
        validitySeconds: 3600,
        defaultProfile: "receipts",
        senders: ["receipts", "other"].map((profile) => ({
          profile,
          address: profile === "other" ? second : from,
          transport: profile === "other" ? "alerts" : "billing",
          class: "transactional",
        })),
      },
      credentials: [
        ["messages.write", "messages.read", "messages.cancel", "events.read"],
        ["templates.manage"],
        ["messages.write"],
      ].map((scopes, i) => ({
        sha256: i === 2 ? writer : digest(randomToken()),
        apiVersion: 2,
        scopes,
        expiresAt: "2090-01-01T00:00:00Z",
      })),
    },
  ])[0]!;
  let now = Date.now();
  const store = new Store(
    combined,
    new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
    () => now,
  );
  await store.ready(app);
  const c = { app, key: app.credentials[0]! };
  const check = (profile = "receipts") =>
    compareRoutes(reports, app, profile, operator);
  const actor = randomUUID();
  async function change(
    target: Target,
    prior?: Awaited<ReturnType<typeof check>>,
    operation = randomUUID(),
    active = app,
  ) {
    const { profile, revision, candidate } = prior ?? (await check());
    return changeRoute(
      operator,
      active,
      {
        action: "routeChange",
        confirm: scope(app),
        reason: "OPS-1",
        target,
        profile,
        candidate,
        revision,
      },
      actor,
      operation,
    );
  }
  const submit = async (body: unknown = request, key = randomToken()) =>
    (await store.submitV2(c, body, key)).recipients[0]!.messageId;
  const claim = async (id: string) => {
    const job = await store.claim(app, undefined, id);
    assert.ok(job);
    return job;
  };
  async function deliver(id: string) {
    assert.equal(await dispatch(store, app, new Sink(), undefined, id), true);
    assert.equal((await store.get(c, id)).state, "delivered");
  }
  const agent = agentName(app);
  const key = randomBytes(32);
  const receive = (input: unknown) => {
    const batch = verifyBatch(
      signed(input, key, now),
      { agent, senders: [from, second] },
      { current: key },
      now,
    );
    assert.ok(batch);
    return store.zohoFeedback(app, batch);
  };
  return {
    app,
    c,
    store,
    trial,
    claim,
    deliver,
    check,
    change,
    submit,
    receive,
    agent,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test("M5-03 | one profile changes in both directions, old, unrelated and replayed work stays pinned", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  const key = randomToken(),
    old = await a.submit(request, key);
  const other = await a.submit({ ...request, sender: { profile: "other" } });
  const before = await a.check(),
    op = randomUUID();
  assert.equal(before.active, "sink");
  assert.ok(before.sample && before.sample.zoho >= before.sample.sink);
  assert.deepEqual(
    before.totals.map((row) => [
      row.provider,
      row.messages,
      row.pending,
      row.attempts,
    ]),
    [["sink", 1, 1, 0]],
  );
  assert.equal(permitted("operations", "routeChange", scope(a.app)), false);
  assert.equal(
    permitted(
      "admin",
      "routeCheck",
      scope(a.app).replace("development", "production"),
    ),
    false,
  );
  assert.equal(permitted("admin", "routeChange", scope(a.app)), true);
  assert.deepEqual(await a.change("zoho-test", before, op), { revision: 1 });
  assert.deepEqual(await a.change("zoho-test", before, op), { revision: 1 });
  await assert.rejects(a.change("hold", before), { status: 409 });
  await assert.rejects(b.change("zoho-test", before), { status: 409 });
  assert.equal(await a.submit(request, key), old);
  const newer = await a.submit();
  await a.deliver(old);
  await a.deliver(other);
  assert.equal((await a.check("other")).totals[0]!.provider, "sink");
  assert.equal((await b.check()).active, "sink");
  await b.deliver(await b.submit());
  await a.change("sink");
  await a.deliver(newer);
  await a.deliver(await a.submit());
  const x = await a.check();
  assert.deepEqual(
    x.totals.map((v) => [
      v.provider,
      v.messages,
      v.attempts,
      v.accepted,
      v.delivered,
      v.held,
    ]),
    [
      ["sink", 2, 2, 2, 2, "0"],
      ["zoho-test", 1, 1, 1, 1, "0"],
    ],
  );
  assert.ok(+x.totals[1]!.debit > 0);
  assert.equal(+x.totals[0]!.debit, 2 * +x.totals[1]!.debit);
  assert.equal((await b.check()).totals.length, 1);
});
test("M5-03 | concurrent changes, hold before handoff, no silent fallback or loss", async (t) => {
  const a = await setup(t);
  const before = await a.check();
  const race = await Promise.allSettled([
    a.change("zoho-test", before),
    a.change("zoho-test", before),
  ]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(race.find((x) => x.status === "rejected")?.reason.status, 409);
  const id = await a.submit(),
    m = await a.claim(id);
  await a.change("hold");
  await assert.rejects(a.store.fence(a.app, m.attemptId), { status: 503 });
  await a.store.releaseUnsent(a.app, m.attemptId);
  await assert.rejects(a.submit(), { status: 503 });
  assert.equal(await a.store.claim(a.app, undefined, id), undefined);
  await a.deliver(await a.submit({ ...request, sender: { profile: "other" } }));
  await a.change("sink");
  a.advance(2000);
  await a.deliver(id);
  const row = (await a.check()).totals[0]!;
  assert.deepEqual(
    [row.provider, row.attempts, row.accepted, row.held],
    ["zoho-test", 2, 1, "0"],
  );
});
test("M5-02 | early signed evidence, mixed requests, replay and late complaints have one durable effect", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  await a.change("zoho-test");
  const id = await a.submit(),
    m = await a.claim(id);
  const good = envelope(m, "delivered", "first", a.agent);
  const wrong = envelope(
    { ...m, to: { address: "other@example.org" } },
    "delivered",
    "first",
    a.agent,
  );
  const mixed = {
    ...good,
    event_message: [{}, ...wrong.event_message, ...good.event_message],
  };
  assert.deepEqual(await b.receive({ ...good, mailagent_key: b.agent }), [
    "unmatched",
  ]);
  const deliveries = await Promise.all([a.receive(mixed), a.receive(mixed)]);
  assert.deepEqual(
    deliveries.sort((x, y) => x.length - y.length),
    [["duplicate"], ["invalid", "unmatched", "fresh"]],
  );
  assert.deepEqual(await a.receive(mixed), ["duplicate"]);
  assert.deepEqual(await a.receive(good), ["conflict"]);
  assert.deepEqual(await a.receive(good), ["conflict"]);
  await a.store.settle(a.app, m, { outcome: "accepted", receiptId: "first" });
  assert.equal((await a.store.get(a.c, id)).state, "delivered");
  const before = await a.check();
  assert.equal(before.quarantine, 2);
  await a.change("sink");
  const pending = await a.submit();
  for (const outcome of ["fresh", "duplicate"])
    assert.deepEqual(
      await a.receive(envelope(m, "fbl_complaint", "first", a.agent)),
      [outcome],
    );
  assert.equal((await a.store.get(a.c, id)).state, "complained");
  assert.equal(await a.store.claim(a.app, undefined, pending), undefined);
  assert.equal((await a.store.get(a.c, pending)).state, "suppressed");
  assert.equal(
    (await a.check()).totals.find((row) => row.provider === "sink")!.suppressed,
    1,
  );
  const row = (await a.check()).totals.find((r) => r.provider === "zoho-test")!;
  assert.deepEqual(
    [row.debit, row.accepted, row.delivered, row.complaints],
    [before.totals[0]!.debit, 1, 1, 1],
  );
  await b.deliver(await b.submit());
});
test("M5-02 | missing evidence preserves an unknown hold, pauses the Agent and reconciles after return", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  const key = randomToken(),
    id = await a.submit(request, key),
    next = await a.submit();
  const m = await a.claim(id);
  await a.store.settle(a.app, m, { outcome: "unknown", reason: "timeout" });
  const open = (await a.check()).totals[0]!;
  assert.equal(open.unknown, 1);
  assert.ok(+open.held > 0);
  a.advance(121000);
  await assert.rejects(a.submit(), { status: 503 });
  assert.equal(await a.submit(request, key), id);
  assert.equal(await a.store.claim(a.app, undefined, next), undefined);
  await a.change("sink");
  await a.deliver(await a.submit());
  assert.deepEqual(
    await a.receive(envelope(m, "hardbounce", "late", a.agent)),
    ["fresh"],
  );
  assert.equal((await a.store.get(a.c, id)).state, "bounced");
  const closed = (await a.check()).totals.find(
    (r) => r.provider === "zoho-test",
  )!;
  assert.deepEqual(
    [closed.unknown, closed.held, closed.debit, closed.bounces],
    [0, "0", open.held, 1],
  );
});

test("M5-01 | a capability gap or oversized JSON blocks before dispatch", async (t) => {
  const b = await setup(t, "b", true);
  assert.deepEqual((await b.check()).gaps, ["copies"]);
  assert.equal((await b.check()).sample, null);
  await assert.rejects(b.change("zoho-test"), { status: 422 });
  const a = await setup(t);
  const large = {
    ...request,
    content: { ...content, text: '"'.repeat(70000) },
  };
  await a.store.submitV2(a.c, large);
  await a.change("zoho-test");
  await assert.rejects(a.submit(large), { status: 413 });
  assert.deepEqual((await a.check()).totals, []);
});
test("M5-01 | same v2 direct and published envelopes survive SES MIME and Zoho JSON mapping", async (t) => {
  const a = await setup(t);
  const ref = { key: "report", contractVersion: 1 };
  const editor = { app: a.app, key: a.app.credentials[1]! };
  await a.store.editV2(editor, {
    action: "draft",
    revision: 0,
    definition: {
      ...ref,
      name: "Test",
      class: "transactional",
      variables: {
        type: "object",
        additionalProperties: false,
        required: ["title"],
        properties: { title: { type: "string" } },
      },
      defaultLocale: "de",
      translations: { de: { subject: content.subject, text: "{{title}}" } },
    },
  });
  await a.store.editV2(editor, {
    action: "publish",
    ...ref,
    revision: 1,
    contentVersion: 1,
  });
  await a.change("zoho-test");
  const destination =
    "synthetic@notify." + digest(randomToken()).slice(0, 24) + ".com";
  for (const body of [
    { content },
    { template: { ...ref, variables: { title: content.text } } },
  ]) {
    const id = await a.submit({ to: [{ address: destination }], ...body });
    const m = await a.claim(id);
    let mime = "",
      wire = "";
    const ses = new SesTransport(
      {
        type: "ses-production",
        region: "eu-north-1",
        account: "100000000000",
        configurationSet: "synthetic",
        topic: "lab",
        queue: "lab",
        version: 1,
        from: { billing: from },
      },
      async (cmd) => {
        assert.deepEqual(cmd.input.Destination, { ToAddresses: [destination] });
        mime = Buffer.from(cmd.input.Content!.Raw!.Data!).toString("ascii");
        return { MessageId: "accepted" };
      },
    );
    const zoho = new ZohoTransport(
      candidate(a.app, "receipts", 1).route,
      async (input) => {
        wire = input;
        return Response.json(
          {
            request_id: randomToken(),
            message: "OK",
            data: [
              {
                code: "EM_104",
                message: "OK",
                additional_info: [{ to: JSON.parse(input).to[0] }],
              },
            ],
          },
          { status: 201 },
        );
      },
    );
    const signal = AbortSignal.timeout(5000);
    assert.equal((await ses.sendOnce(m, signal)).outcome, "accepted");
    const result = await zoho.sendOnce(m, signal);
    assert.equal(result.outcome, "accepted");
    const json = JSON.parse(wire);
    assert.equal(json.subject, content.subject);
    assert.equal(json.textbody, content.text);
    assert.equal(json.to[0].email_address.address, destination);
    assert.ok(mime.includes(Buffer.from(json.textbody).toString("base64")));
    assert.ok(mime.includes(Buffer.from(json.subject).toString("base64")));
    await a.store.settle(a.app, m, result);
  }
});

test("M5-02 | overdue delivery reaches the alert inputs and prevents both new work and reactivation", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  a.advance(-310000);
  const id = await a.submit(),
    next = await a.submit();
  const m = await a.claim(id);
  await a.store.settle(a.app, m, { outcome: "accepted", receiptId: "ack" });
  a.advance(310000);
  const status = await snapshot(combined, a.app);
  assert.ok(status.awaiting > 300);
  assert.ok(status.oldest > 300);
  const report = await a.check();
  assert.ok(report.delayed && report.totals[0]!.oldest >= 300);
  await assert.rejects(a.submit(), { status: 503 });
  assert.equal(await a.store.claim(a.app, undefined, next), undefined);
  await a.change("sink");
  await assert.rejects(a.change("zoho-test"), { status: 423 });
  await a.receive(envelope(m, "delivered", "ack", a.agent));
  assert.equal((await a.check()).delayed, false);
  await a.deliver(next);
  await a.change("zoho-test");
});

test("M5-03 | replay survives registry refresh while stale staff cannot release a hold", async (t) => {
  const a = await setup(t);
  const before = await a.check(),
    op = randomUUID();
  await a.change("zoho-test", before, op);
  const next = registry([
    { ...a.app, messaging: { ...a.app.messaging, revision: 2 } },
  ])[0]!;
  await a.store.ready(next);
  assert.ok((await a.check()).outdated);
  const updated = await compareRoutes(reports, next, "receipts", operator);
  assert.ok(updated.stale && !updated.outdated);
  const upgrade = await readProviders(reports, operator, next, 7, true);
  assert.equal(upgrade.stale, true);
  assert.deepEqual(upgrade.config.overrides, [
    { profile: "receipts", use: "hold" },
  ]);
  assert.deepEqual(await a.change("zoho-test", before, op, next), {
    revision: 1,
  });
  await assert.rejects(a.change("sink"), { status: 409 });
  await a.change("hold", updated, randomUUID(), next);
  await assert.rejects(a.change("sink"), { status: 409 });
  await a.change(
    "zoho-test",
    await compareRoutes(reports, next, "receipts", operator),
    randomUUID(),
    next,
  );
  assert.ok(!(await compareRoutes(reports, next, "receipts", operator)).stale);
  for (const mode of ["api", "worker", "intake"] as const)
    assert.throws(() => checkAssetMode(a.app, false, mode), /combined/);
  assert.throws(() => checkAssetMode(a.app, true, "all"), /combined/);
});
test("M5-03 | untargeted dispatch skips an entire held profile", async (t) => {
  const a = await setup(t);
  for (let i = 0; i < 20; i++) await a.submit();
  await a.change("hold");
  a.advance(100);
  const id = await a.submit({ ...request, sender: { profile: "other" } });
  assert.equal(await dispatch(a.store, a.app, new Sink()), true);
  assert.equal((await a.store.get(a.c, id)).state, "delivered");
});
test("M5-01 | escaped JSON drives both the admission ceiling and settled amount", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  const body = { ...request, content: { ...content, text: '"'.repeat(12000) } };
  const rule = {
    id: "wire",
    mode: "enforce",
    measure: "micros",
    period: { seconds: 60 },
    direct: true,
  } as const;
  await applyRules(operator, scope(a.app), "lab", 0, [{ ...rule, limit: 123 }]);
  await assert.rejects(a.submit(body), {
    status: 422,
    code: "quota_request_too_large",
  });
  await applyRules(operator, scope(a.app), "lab", 1, [{ ...rule, limit: 124 }]);
  await a.deliver(await a.submit(body));
  assert.equal((await a.check()).totals[0]!.debit, "124");
});
test("M5-02 | receipt collision across senders cannot roll back valid siblings", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  await a.change("zoho-test", await a.check("other"));
  const first = await a.claim(await a.submit()),
    other = await a.claim(
      await a.submit({ ...request, sender: { profile: "other" } }),
    );
  const last = await a.claim(await a.submit());
  const group = envelope(first, "delivered", "collision", a.agent);
  group.event_message.push(
    ...envelope(other, "delivered", "collision", a.agent).event_message,
    ...envelope(last, "delivered", "ok", a.agent).event_message,
  );
  assert.deepEqual(await a.receive(group), ["fresh", "unmatched", "fresh"]);
  await a.store.settle(a.app, other, {
    outcome: "accepted",
    receiptId: "collision",
  });
  const row = (await a.check("other")).totals[0]!;
  assert.equal(row.accepted, 0);
  assert.equal(row.disputed, 1);
  assert.equal((await a.check()).totals[0]!.accepted, 2);
});
test("M5-02 | disputed delivery stays visible and shared suppression batches settle in either order", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  const mail = await a.claim(await a.submit());
  await a.store.settle(a.app, mail, {
    outcome: "not_accepted",
    reason: "policy",
  });
  await a.receive(envelope(mail, "delivered", "late", a.agent));
  assert.equal((await a.check()).totals[0]!.disputed, 1);
  const b = await setup(t, "b", false, true),
    c = await setup(t, "c", false, true);
  const batches = await Promise.all(
    [b, c].map(async (x) => {
      await x.change("zoho-test");
      const jobs = [];
      for (const address of ["one@example.org", "two@example.org"])
        jobs.push(
          await x.claim(await x.submit({ ...request, to: [{ address }] })),
        );
      if (x === c) jobs.reverse();
      const batch = envelope(jobs[0], "hardbounce", "first", x.agent);
      batch.event_message.push(
        ...envelope(jobs[1], "hardbounce", "second", x.agent).event_message,
      );
      return batch;
    }),
  );
  assert.deepEqual(
    await Promise.all([b.receive(batches[0]), c.receive(batches[1])]),
    [
      ["fresh", "fresh"],
      ["fresh", "fresh"],
    ],
  );
});

test("M5-03 | stale prices cannot undo holds and pause state is refreshed on comparison", async (t) => {
  const a = await setup(t);
  await a.change("hold");
  const next = registry([
    {
      ...a.app,
      capacity: {
        ...syntheticCapacity,
        tariff: { ...syntheticCapacity.tariff, recipientMicros: 500 },
      },
    },
  ])[0]!;
  const stale = await compareRoutes(reports, next, "receipts", operator);
  assert.equal(stale.outdated, true);
  await assert.rejects(a.change("sink", stale, randomUUID(), next), {
    status: 409,
  });
  assert.equal((await a.check()).active, "hold");
  assert.equal((await a.check()).locked, false);
  await control(operator, [a.app], ["pause", scope(a.app), "0", "OPS-23"]);
  assert.equal((await a.check()).locked, true);
  await assert.rejects(a.change("sink"), { status: 423 });
});
test("M5-03 | changing the registry waits for pinned work and rehearsal uses the same clock", async (t) => {
  const a = await setup(t);
  await a.change("zoho-test");
  a.advance(-7200000);
  const id = await a.submit();
  const next = registry([
    {
      ...a.app,
      messaging: {
        ...a.app.messaging,
        revision: 2,
        defaultProfile: "other",
        senders: a.app.messaging!.senders.filter((s) => s.profile === "other"),
      },
    },
  ])[0]!;
  await assert.rejects(a.store.ready(next), /Drain portable/);
  await a.deliver(id);
  await a.store.ready(next);
  const caller = { app: next, key: next.credentials[0]! };
  const receipt = await a.store.submitV2(caller, request, randomToken());
  assert.ok(await dispatch(a.store, next, new Sink()));
  assert.equal(
    (await a.store.get(caller, receipt.recipients[0]!.messageId)).state,
    "delivered",
  );
});

test("M5-01 | the sample also enforces the MIME limit before approving the route", async (t) => {
  const { app } = await setup(t);
  const oversized = registry([
    {
      ...app,
      messaging: {
        ...app.messaging,
        senders: app.messaging!.senders.map((s) => ({
          ...s,
          name: "X".repeat(45000),
        })),
      },
    },
  ])[0]!;
  assert.equal(await probeRoute(oversized, "receipts", 1), null);
});

import {
  readProviders,
  saveProviders,
  providerSave,
} from "../src/staff/providers.js";
import {
  primaryPlan,
  probeBody,
  senderSlot,
  type Configuration,
} from "../src/delivery/directory.js";
import { responseFor } from "./staff-wire.js";
function management(a: Awaited<ReturnType<typeof setup>>) {
  const actor = randomUUID();
  const read = () => readProviders(reports, operator, a.app, 7, true);
  const save = async (
    config: Configuration,
    prior?: Awaited<ReturnType<typeof read>>,
    id = randomUUID(),
  ) => {
    const { baseline, revision } = prior ?? (await read());
    const cmd = providerSave.parse({
      action: "providerSave",
      config,
      reason: "OPS-5",
      revision,
      baseline,
      confirm: scope(a.app),
    });
    return saveProviders(operator, a.app, cmd, actor, id);
  };
  const list = a.app.messaging!.senders.map(senderSlot);
  const plan: Configuration = {
    primary: "zoho",
    zoho: { name: "EU", senders: list },
    overrides: [],
  };
  return { read, save, plan, list };
}
test("M5-03 | app default, profile, address, inheritance, roll back and isolated costs", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  const { read, save, plan, list } = management(a);
  const old = await read(),
    id = randomUUID();
  assert.ok(responseFor("providers")(old));
  assert.equal(old.synthetic, true);
  assert.equal(permitted("operations", "providerSave", scope(a.app)), false);
  assert.equal(
    permitted("admin", "providerSave", "org/project/app/production"),
    true,
  );
  const key = randomToken(),
    first = await a.submit(request, key);
  assert.deepEqual(await save(plan, old, id), { revision: 1 });
  assert.deepEqual(await save(plan, old, id), { revision: 1 });
  await assert.rejects(save(primaryPlan(), old, id), { status: 409 });
  await assert.rejects(save(plan, old), { status: 409 });
  await assert.rejects(management(b).save(plan, old), { status: 409 });
  assert.equal(await a.submit(request, key), first);
  const secondJob = await a.submit();
  const changes: Configuration = {
    ...plan,
    overrides: [{ profile: "receipts", use: "primary" }],
  };
  await save(changes);
  const third = await a.submit();
  const exception: Configuration = {
    ...plan,
    overrides: [
      ...changes.overrides,
      { profile: "receipts", slot: list[0]!, use: "zoho" },
    ],
  };
  await save(exception);
  const fourth = await a.submit();
  const check = await read();
  assert.deepEqual(check.previous, changes);
  await save(check.previous!);
  await assert.rejects(a.change("hold"), { status: 409 });
  for (const job of [first, secondJob, third, fourth]) await a.deliver(job);
  const written = await read();
  assert.deepEqual(
    written.totals.map((x) => [x.provider, x.accepted, x.delivered]),
    [
      ["sink", 2, 2],
      ["zoho-test", 2, 2],
    ],
  );
  assert.ok(written.totals.every((x) => x.held === "0" && Number(x.debit) > 0));
  assert.equal((await management(b).read()).revision, 0);
  assert.ok(responseFor("providers")(written));
});
test("M5-03 | invalid account, unsafe overrides, missing sender, race and held jobs", async (t) => {
  const a = await setup(t);
  const { read, save, plan, list } = management(a);
  for (const bad of [
    { ...plan, zoho: null },
    { ...plan, zoho: { name: "Agent", senders: [list[1]!] } },
    {
      ...plan,
      overrides: [{ profile: "other", slot: list[0]!, use: "hold" as const }],
    },
    { ...plan, overrides: Array(2).fill({ profile: "other", use: "primary" }) },
  ])
    await assert.rejects(save(bad), { status: 422 });
  const start = await read();
  const race = await Promise.allSettled([save(plan, start), save(plan, start)]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const waiting = await a.submit(),
    active = await a.claim(await a.submit());
  await save({
    ...plan,
    overrides: [{ profile: "receipts", slot: list[0]!, use: "hold" }],
  });
  await assert.rejects(a.submit(), { status: 503 });
  await assert.rejects(a.store.fence(a.app, active.attemptId), { status: 503 });
  await a.store.releaseUnsent(a.app, active.attemptId);
  assert.equal(await a.store.claim(a.app, undefined, waiting), undefined);
  await a.deliver(await a.submit({ ...request, sender: { profile: "other" } }));
  await save(primaryPlan());
  await a.deliver(waiting);
  const locked = await setup(t, "locked", true);
  await assert.rejects(management(locked).save(management(locked).plan), {
    status: 422,
  });
});
test("M5-03 | pre-directory holds match only the recorded address within a profile", async (t) => {
  const a = await setup(t);
  const settings = a.app.messaging!;
  settings.senders[1]!.profile = "receipts";
  settings.defaultAddress = from;
  settings.revision++;
  await a.store.ready(a.app);
  const held = await a.submit();
  const free = await a.submit({
    ...request,
    sender: { profile: "receipts", address: second },
  });
  const { save, list } = management(a);
  await save({
    ...primaryPlan(),
    overrides: [{ profile: "receipts", slot: list[0]!, use: "hold" }],
  });
  assert.equal(await a.store.claim(a.app, undefined, held), undefined);
  await a.deliver(free);
  await save(primaryPlan());
  await a.deliver(held);
});
test("M5-03 | delivery test uses the selected revision and a fixed, idempotent envelope", async (t) => {
  const a = await setup(t);
  const { read, save, plan } = management(a);
  const writer = { app: a.app, key: a.app.credentials[2]! };
  a.app.deliveryTest!.recipient = "probe@EXAMPLE.ORG";
  a.app.messaging!.revision++;
  await a.store.ready(a.app);
  const submit = async (body: unknown, key = randomToken()) =>
    (await a.store.submitV2(writer, body, key)).recipients[0]!.messageId;
  const initial = probeBody(
    a.app,
    a.app.messaging!.senders[0]!,
    0,
    new Date(Date.now() + 300000).toISOString().slice(0, 19) + "Z",
  );
  await a.deliver(await submit(initial));
  await assert.rejects(
    submit({ ...initial, to: [{ address: "other@example.org" }] }),
    { status: 403 },
  );
  await assert.rejects(submit({ ...initial, content }), { status: 403 });
  await save(plan);
  const probe = probeBody(
    a.app,
    a.app.messaging!.senders[0]!,
    1,
    new Date(Date.now() + 300000).toISOString().slice(0, 19) + "Z",
  );
  const key = randomToken(),
    id = await submit(probe, key);
  await a.deliver(id);
  await save(primaryPlan());
  assert.equal(await submit(probe, key), id);
  await assert.rejects(submit(probe), { status: 403 });
  await a.submit(probe); // A product reference never grants probe status.
  await save({ ...plan, primary: "primary" });
  const alternate = probeBody(
    a.app,
    a.app.messaging!.senders[0]!,
    3,
    initial.expiresAt,
    true,
  );
  const id2 = await submit(alternate);
  const normal = await a.submit(alternate);
  await a.deliver(id2);
  await a.deliver(normal);
  await save({ ...plan, primary: "hold" });
  await assert.rejects(
    submit(
      probeBody(
        a.app,
        a.app.messaging!.senders[0]!,
        4,
        initial.expiresAt,
        true,
      ),
    ),
    { status: 503 },
  );
  const view = await read();
  assert.equal(view.tests.length, 3);
  assert.equal(view.tests.find((x) => x.id === id2)?.provider, "zoho-test");
  assert.equal(view.totals.find((x) => x.provider === "sink")?.delivered, 2);
  assert.ok(view.tests.some((x) => x.id === id));
  assert.equal(view.tests[0]?.state, "delivered");
  assert.equal(view.tests.find((x) => x.id === id)?.provider, "zoho-test");
  assert.ok(!JSON.stringify(view).includes("probe@example.org"));
});

test("M5-03 | late evidence on a managed account blocks new handoffs, not rollback", async (t) => {
  const a = await setup(t);
  const { save, plan } = management(a);
  await save(plan);
  const id = await a.submit(),
    waiting = await a.submit();
  const first = await a.claim(id);
  await a.store.settle(a.app, first, { outcome: "unknown", reason: "timeout" });
  a.advance(121000);
  await assert.rejects(a.submit(), { status: 503 });
  await save(primaryPlan());
  assert.equal(await a.store.claim(a.app, undefined, waiting), undefined);
  await a.deliver(await a.submit());
  await a.receive(envelope(first, "delivered", "after-switch", a.agent));
  await a.deliver(waiting);
});

test("M5-03 | staff probe separates authorization, validation and definitive expiry", async (t) => {
  const a = await setup(t);
  const sender = a.app.messaging!.senders[0]!;
  const actor = randomUUID(),
    op = randomUUID(),
    s = scope(a.app);
  const base = {
    revision: 0,
    slot: senderSlot(sender),
    expiresAt: new Date(Date.now() + 300000).toISOString().slice(0, 19) + "Z",
  };
  const check = command.parse({ action: "providerCheck", ...base });
  const send = command.parse({
    action: "providerTest",
    ...base,
    reason: "OPS-1",
    confirm: s,
  });
  const expiry = command.parse({ ...send, expiresAt: "2021-01-01T00:00:00Z" });
  let status = 200;
  const requests: string[] = [];
  const work = new Work(
    a.app,
    "",
    reports,
    operator,
    () => [],
    async (path, init) => {
      requests.push(path);
      assert.equal(
        new Headers(init.headers).get("idempotency-key"),
        path.endsWith("validate") ? null : op,
      );
      const body = JSON.parse(String(init.body));
      assert.deepEqual(body, probeBody(a.app, sender, 0, body.expiresAt));
      if (status !== 200)
        return Response.json(
          { code: "invalid_message", field: "/expiresAt" },
          { status },
        );
      const result = await a.store.submitV2(
        { app: a.app, key: a.app.credentials[2]! },
        body,
        path.endsWith("validate") ? undefined : op,
      );
      return Response.json(result);
    },
    undefined,
    undefined,
    { trial: a.trial },
  );
  for (const role of staffRole.options)
    for (const action of [
      "trace",
      "providers",
      "providerSave",
      "providerCheck",
      "providerTest",
      "routeChange",
      "routeCheck",
    ])
      assert.equal(permitted(role, action, s), role === "admin");
  await assert.rejects(work.run(send, "operations", actor, op), {
    status: 403,
  });
  await assert.rejects(work.run(send, "admin", actor), { status: 403 });
  assert.deepEqual(requests, []);
  assert.ok(responseFor("providerCheck")(await work.run(check, "admin")));
  const receipt = await work.run(send, "admin", actor, op);
  assert.ok(responseFor("providerTest")(receipt));
  assert.deepEqual(await work.run(send, "admin", actor, op), receipt);
  status = 401;
  await assert.rejects(work.run(check, "admin"), {
    status: 403,
    field: "provider",
  });
  status = 502;
  await assert.rejects(work.run(check, "admin"), { status: 503 });
  status = 422;
  await assert.rejects(work.run(expiry, "admin", actor, op), ExpiredProbe);
});
