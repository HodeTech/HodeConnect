import { credentialId } from "../src/access/control.js";
import { Vault } from "../src/access/vault.js";
import { responseFor } from "./staff-wire.js";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import assert from "node:assert/strict";
import { snapshot } from "../src/observability/diagnostics.js";
import { Observability } from "../src/observability/metrics.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import { assertAllocations } from "../src/access/domains.js";
import type { App } from "../src/access/registry.js";
import {
  services,
  vault,
  gate,
  intake,
  scoped,
  worker,
  api,
} from "./private-fixture.js";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { Work, command } from "../src/staff/work.js";
import { permitted } from "../src/platform/plan.js";
const reader = new Pool({ connectionString: process.env.HC_REPORTS_DB! });
const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
after(async () => {
  await Promise.all([reader.end(), operator.end()]);
});
test("M4f-12 | an identity burst in one application preserves the ordinary share of the other", () => {
  const address = "notify@example.org";
  const apps: App[] = ["one", "two"].map((app) => ({
    organization: "org",
    project: "project",
    app,
    environment: "production",
    enabled: true,
    credentials: [],
    from: { alerts: address },
    route: {
      type: "ses-production",
      region: "eu-north-1",
      account: "100000000000",
      version: 1,
      from: { alerts: address },
      queue: app,
      topic: app,
      configurationSet: app,
    },
    messaging: {
      revision: 1,
      managed: false,
      copies: false,
      schedule: false,
      senders: [
        { profile: "access", class: "identity", transport: "alerts", address },
        {
          profile: "notice",
          class: "notification",
          transport: "alerts",
          address,
        },
      ],
    },
    capacity: {
      ...syntheticCapacity,
      application: {
        second: 500,
        authSlots: 3,
        day: 2000,
        concurrent: 10,
        monthlyMicros: 1000,
      },
    },
  }));
  // One application can use all 500 slots on identity, leaving only
  // 495 ordinary slots instead of the promised 497 for its neighbour.
  assert.throws(
    () => assertAllocations(apps),
    /Shared capacity allocation exceeded: organization\/second/,
  );
  apps[0]!.capacity!.application.second = 498;
  assert.doesNotThrow(() => assertAllocations(apps));
  // Without identity senders, both unspendable reserves really are free.
  apps[0]!.capacity!.application.second = 500;
  for (const app of apps) app.messaging!.senders.shift();
  assert.doesNotThrow(() => assertAllocations(apps));
});
test("M4e-12 | aggregate split-role reporting, calendar simulation and concurrent audited changes", async () => {
  const address = "service@example.org",
    trialToken = randomToken();
  const app = registry([
    {
      organization: "period",
      project: "flex",
      app: "accounts",
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      from: { alerts: address },
      messaging: {
        revision: 1,
        copies: true,
        managed: true,
        schedule: true,
        validitySeconds: 300,
        senders: [
          {
            address,
            profile: "status",
            transport: "alerts",
            class: "identity",
          },
        ],
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: digest(trialToken),
          batch: true,
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
        {
          apiVersion: 2,
          sha256: digest(randomToken()),
          scopes: ["templates.manage"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
        {
          apiVersion: 2,
          sha256: digest(randomToken()),
          scopes: ["events.read"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
        {
          apiVersion: 2,
          sha256: digest(randomToken()),
          scopes: ["events.read"],
          notifications: digest("relay"),
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    },
  ])[0]!;
  const { write, send, caller } = services(app);
  await write.ready(app);
  await gate(app);
  const work = new Work(
    app,
    "",
    reader,
    operator,
    () => [],
    async () => {
      throw new Error("unexpected");
    },
    undefined,
    undefined,
    { trial: trialToken },
    Vault.recipientLookup(
      scope(app),
      vault.intakeMaterial(scope(app)).recipient,
    ),
  );
  assert.equal((await work.studioAccess()).testing, true);
  const run = async (c: unknown, role = "admin") => {
    const cmd = command.parse(c);
    const result = await work.run(cmd, role, "operator-1");
    const validate = responseFor(cmd.action);
    assert.ok(
      validate(JSON.parse(JSON.stringify(result))),
      cmd.action + " " + validate.errors?.[0]?.instancePath,
    );
    return result;
  };
  const q = {
    action: "usage",
    interval: "day",
    basis: "admitted",
    zone: "Europe/Istanbul",
    start: new Date(Date.now() - 86400000).toISOString(),
    end: new Date(Date.now() + 60000).toISOString(),
  };
  assert.equal((await run(q)).total.admitted, 0);
  // A locked stream cannot make a feed read fail or fabricate an observation.
  const feed = { app, key: app.credentials[2]! };
  const lock = await api.connect();
  try {
    await lock.query("begin");
    await lock.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await lock.query("select scope from hm_stream where scope=$1 for update", [
      scope(app),
    ]);
    await write.events(feed, undefined, 10);
    assert.equal((await run(q)).health.feed, null);
  } finally {
    await lock.query("rollback");
    lock.release();
  }
  const observer = services(app);
  await observer.write.events(feed, undefined, 10);
  const activity = (await run(q, "operations")).health;
  assert.ok(activity.feed instanceof Date);
  assert.deepEqual(activity.api, activity.feed);
  assert.equal((await run(q, "finance")).health, undefined);
  assert.equal((await run({ ...q, export: true })).health, undefined);
  const rules = [
    {
      id: "status",
      mode: "warn",
      measure: "accepted",
      period: { calendar: "month", zone: "Europe/Istanbul" },
      limit: 1,
      direct: true,
      recipient: true,
    },
  ];
  const change = {
    action: "quota",
    rules,
    revision: 0,
    reason: "TEST-12",
    confirm: scope(app),
  };
  assert.equal(permitted("finance", "quota", scope(app)), false);
  await assert.rejects(run(change, "finance"), { status: 403 });
  const result = await Promise.allSettled([run(change), run(change)]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  const msg = {
    to: [{ address: "one@example.org" }, { address: "two@example.org" }],
    content: { subject: "Secret test", text: "Private" },
  };
  const key = randomToken();
  await write.submitV2(caller, msg, key);
  await write.submitV2(caller, msg, key);
  const byAddress = { action: "trace", days: 1, recipient: "ONE@EXAMPLE.ORG" };
  assert.equal(command.safeParse({ action: "trace", days: 1 }).success, false);
  for (const role of ["support", "operations", "editor", "finance", "approver"])
    await assert.rejects(run(byAddress, role), { status: 403 });
  await assert.rejects(run({ ...byAddress, recipient: "one" }), {
    status: 422,
  });
  // The matching slot can come after 128 other profiles for the same address.
  const expanded = structuredClone(app);
  const senders = expanded.messaging!.senders;
  senders.unshift(
    ...Array.from({ length: 128 }, (_, i) => ({
      ...senders[0]!,
      profile: "notice" + i,
    })),
  );
  const senderOnly = new Work(
    registry([expanded])[0]!,
    "",
    reader,
    operator,
    () => [],
    async () => {
      throw new Error("unexpected");
    },
  );
  await assert.rejects(
    senderOnly.run(command.parse(byAddress), "admin", "operator-1"),
    { status: 403 },
  );
  await assert.rejects(
    senderOnly.run(
      command.parse({ ...byAddress, sender: address }),
      "admin",
      "operator-1",
    ),
    { status: 403 },
  );
  const acrossProfiles = await senderOnly.run(
    command.parse({ action: "trace", days: 7, sender: address }),
    "admin",
    "operator-1",
  );
  assert.equal(acrossProfiles.items.length, 2);
  assert.ok(
    acrossProfiles.items.every(
      (item: { profile: string }) => item.profile === "status",
    ),
  );
  assert.throws(() => Vault.recipientLookup(scope(app), "invalid"));
  const hit = await run(byAddress);
  assert.equal(hit.items.length, 1);
  assert.equal(hit.items[0].profile, "status");
  assert.equal(
    (await run({ action: "find", id: hit.items[0].id })).message.profile,
    "status",
  );
  assert.equal(
    (await run({ action: "report", days: 7 })).ages[0].profile,
    "status",
  );
  assert.doesNotMatch(JSON.stringify(hit), /@|Private|Secret/);
  assert.deepEqual(await run({ ...byAddress, sender: address }), hit);
  assert.equal(
    (await run({ action: "trace", days: 7, sender: address })).items.length,
    2,
  );
  assert.deepEqual(
    (await run({ ...byAddress, sender: "other@example.org" })).items,
    [],
  );
  const start = new Date(Date.now() - 86400000),
    end = new Date(Date.now() + 1000);
  const dashboard = await work.overview(start, end);
  assert.equal(dashboard.daily[0].synthetic, true);
  assert.equal(
    dashboard.daily.reduce((n, r) => n + r.pending, 0),
    2,
  );
  assert.ok(
    responseFor("overview")(
      JSON.parse(JSON.stringify({ apps: [dashboard], start, end })),
    ),
  );
  await assert.rejects(reader.query("select recipient from hm_message"), {
    code: "42501",
  });
  // A v2 identity sender may use the alerts transport slot. It must still
  // participate in the authentication queue and age signal.
  const queue = await snapshot(worker, app);
  assert.equal(queue.classes.accounts.ready, 2);
  assert.equal(queue.classes.alerts.ready, 0);
  assert.equal(queue.auth, queue.classes.accounts.oldest);
  const metrics = new Observability("worker", undefined, false);
  metrics.register(app);
  metrics.snapshot(app, queue);
  const signals = await metrics.registry.metrics();
  assert.match(
    signals,
    /hodeconnect_transitions_total\{[^\n]*profile="accounts"[^\n]* 0\n/,
  );
  assert.match(
    signals,
    /hodeconnect_class_ready\{[^\n]*profile="accounts"[^\n]* 2\n/,
  );
  const job = (await send.claim(app))!;
  const reserved = (await run(q)).total;
  assert.ok(BigInt(reserved.held) > 0n);
  assert.equal(reserved.debit, "0");
  assert.equal(reserved.sent, 0);
  await send.settleSink(app, job, "ack");
  const report = await run(q);
  assert.equal(report.total.held, "0");
  assert.equal(report.total.debit, reserved.held);
  assert.equal(report.total.admitted, 2);
  assert.equal(report.total.intents, 1);
  assert.equal(report.total.sent, 1);
  assert.equal(report.total.delivered, 1);
  assert.equal(report.health.pending, 1);
  assert.equal(report.health.sent, 1);
  assert.equal(report.health.delivered, 1);
  assert.ok(report.health.last_sent instanceof Date);
  assert.ok(report.health.oldest instanceof Date);
  assert.equal((await run({ ...q, basis: "activity" })).total.delivered, 1);
  assert.equal(report.items[0].mode, "direct");
  assert.equal(report.series.length, 1);
  assert.equal(report.rules[0].used, "1");
  assert.equal(report.rules[0].reached, true);
  const comparison = command.parse({ ...q, compare: true });
  assert.ok(comparison.action === "usage");
  const card = await work.comparison(comparison, "admin");
  assert.equal(card.scope, scope(app));
  assert.equal(card.total.sent, report.total.sent);
  assert.equal(card.total.debit, report.total.debit);
  assert.equal(card.partial, false);
  assert.deepEqual(Object.keys(card).sort(), [
    "asOf",
    "partial",
    "scope",
    "total",
  ]);
  for (const role of ["finance", "operations", "editor", "support"]) {
    await assert.rejects(work.comparison(comparison, role), { status: 403 });
    await assert.rejects(run(comparison, role), { status: 403 });
  }
  assert.doesNotMatch(
    JSON.stringify(report),
    /example.org|Secret test|Private/,
  );
  assert.equal(
    (await run({ ...q, basis: "activity", interval: "hour" })).total.sent,
    1,
  );
  assert.equal((await run({ ...q, basis: "sent" })).total.admitted, 1);
  assert.equal((await run({ ...q, mode: "template" })).total.admitted, 0);
  assert.equal((await run(q, "operations")).total.debit, undefined);
  assert.ok(Number((await run(q, "finance")).total.debit) > 0);
  assert.equal(
    (
      await run({
        action: "simulate",
        rules: [{ ...rules[0], measure: "sent" }],
      })
    ).rules[0].used,
    "1",
  );
  const trial = await run({
    action: "simulate",
    rules: [
      { ...rules[0], id: "past", end: "2001-01-01T00:00:00Z" },
      { ...rules[0], id: "cost", measure: "micros", period: { seconds: 300 } },
      { ...rules[0], id: "other", senderProfile: "another" },
    ],
  });
  assert.deepEqual(
    trial.rules.map((r: { used: string; reached: boolean }) => [
      r.used,
      r.reached,
    ]),
    [
      ["1", false],
      [report.total.debit, true],
      ["0", false],
    ],
  );
  await assert.rejects(run({ action: "simulate", rules }, "operations"), {
    status: 403,
  });
  assert.deepEqual((await run(q, "finance")).history, []);
  await assert.rejects(
    scoped(reader, app, "select recipient from hm_message"),
    { code: "42501" },
  );

  const other = await scoped(
    reader,
    { ...app, project: "other" },
    "select public.hm_rule_usage('{}','accepted',true,300,null,null) used",
  );
  assert.equal(other[0].used, "0");

  // Repeat the local 01:00 hour, and retain feedback even when its
  // original timestamp is missing. Neither can multiply a debit.
  const [message] = await scoped(
    reader,
    app,
    "select id from hm_message where scope=$1 and attempt=$2",
    [scope(app), job.attemptId],
  );
  await scoped(
    intake,
    app,
    `insert into hm_evidence(scope,route,event_key,message_id,kind,occurred_at)
    values ($1,'route','one',$2,'delivered','2020-11-01 05:30+00'),
           ($1,'route','two',$2,'delivered','2020-11-01 05:35+00'),
           ($1,'route','three',$2,'complaint','2020-11-01 06:30+00'),
           ($1,'route','four',$2,'hard_bounce',null)`,
    [scope(app), message.id],
  );
  const cohort = await run(q);
  assert.equal(cohort.health.bounced, 1);
  assert.equal(cohort.health.complained, 1);
  assert.equal(cohort.health.delivered, 1);
  assert.equal(cohort.health.delivery_seconds, null);
  assert.equal(cohort.total.debit, report.total.debit);
  assert.equal(cohort.total.delivered, 1);
  assert.equal(cohort.total.bounced, 1);
  assert.equal(cohort.total.uncertain, 1);
  const repeated = await run({
    ...q,
    start: "2020-11-01T05:30:00Z",
    end: "2020-11-01T07:00:00Z",
    zone: "America/New_York",
    interval: "hour",
    basis: "activity",
  });
  assert.equal(repeated.partial, true);
  assert.equal(repeated.total.intents, 1);
  assert.equal(repeated.total.bounced, 0);
  assert.equal(repeated.total.delivered, 1);
  assert.deepEqual(
    repeated.series.map((x: { bucket: Date }) => x.bucket.toISOString()),
    ["2020-11-01T05:00:00.000Z", "2020-11-01T06:00:00.000Z"],
  );
  const editor = { app, key: app.credentials[1]! };
  const ref = { key: "report", contractVersion: 1 };
  await write.editV2(editor, {
    action: "draft",
    revision: 0,
    definition: {
      ...ref,
      name: "Report",
      class: "identity",
      defaultLocale: "en",
      variables: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      translations: { en: { subject: "Ready", text: "Secret report" } },
    },
  });
  await write.editV2(editor, { action: "publish", revision: 1, ...ref });
  await write.submitV2(
    caller,
    { to: [msg.to[0]], template: { ...ref, variables: {} } },
    randomToken(),
  );
  assert.ok(permitted("editor", "usage", scope(app)));
  const selected = await run(q, "editor");
  assert.equal(selected.total.admitted, 1);
  assert.equal(selected.items[0].family, "report");
  assert.equal(selected.items[0].sender, null);
  assert.deepEqual(selected.rules, []);
  assert.doesNotMatch(JSON.stringify(selected), /Secret|debit|held|operator-1/);
  for (const denied of [
    { mode: "direct" },
    { mode: "legacy" },
    { senderProfile: "status" },
    { export: true },
    { compare: true },
  ])
    await assert.rejects(run({ ...q, ...denied }, "editor"), { status: 403 });
  await run({ ...change, revision: 1, rules: [] });
  assert.equal((await run(q)).revision, 2);
  // The initial direct job is still pending. Neither its failure nor a
  // healthy managed admission should report a managed failure.
  for (const template of [false, true]) {
    const mail = await send.claim(app);
    assert.ok(mail);
    await send.settle(app, mail, {
      outcome: "not_accepted",
      reason: "invalid_content",
    });
    assert.equal((await snapshot(worker, app)).template_failure, template);
  }
  const failures = await run(q, "editor");
  metrics.snapshot(app, await snapshot(worker, app));
  const failedSignals = await metrics.registry.metrics();
  assert.match(
    failedSignals,
    /hodeconnect_template_failure_recent\{[^\n]* 1\n/,
  );
  assert.doesNotMatch(failedSignals, /example\.org|Secret report|key="report"/);
  assert.equal(failures.health, undefined);
  assert.equal(failures.total.failed, 1);
  assert.equal(failures.items[0].failed, 1);
  assert.equal((await run(q)).total.failed, 2);
  assert.equal((await run({ ...q, delivery: "synthetic" })).total.failed, 2);
  assert.equal((await run({ ...q, delivery: "provider" })).total.admitted, 0);
  const before = await run({ action: "controls" });
  assert.equal(
    before.keys.find(
      (k: { id: string }) => k.id === credentialId(app.credentials[0]!.sha256),
    ).batch,
    true,
  );
  const productReader = credentialId(
    app.credentials.find(
      (k) => k.scopes.includes("events.read") && !k.notifications,
    )!.sha256,
  );
  const relay = credentialId(
    app.credentials.find((k) => k.notifications)!.sha256,
  );
  assert.equal(
    before.keys.find((k: { id: string }) => k.id === relay).notificationRelay,
    true,
  );
  assert.ok(
    !before.keys.find((k: { id: string }) => k.id === productReader)
      .notificationRelay,
  );
  assert.deepEqual(
    (await work.entitlements()).rights.filter((r) => r === "events.read"),
    ["events.read"],
  );
  const live = await run({
    action: "revoke",
    key: productReader,
    confirm: scope(app),
    reason: "TEST-90",
    revision: before.revision,
  });
  assert.equal(
    live.keys.find((k: { id: string }) => k.id === productReader).revoked,
    true,
  );
  await assert.rejects(write.events(feed, undefined, 1), { status: 401 });
  await write.events({ app, key: app.credentials[3]! }, undefined, 1);
  assert.equal(
    live.keys.find((k: { id: string }) => k.id === relay).revoked,
    false,
  );
  assert.equal(
    (await work.entitlements()).rights.includes("events.read"),
    false,
  );
  await run({
    action: "pause",
    revision: live.revision,
    confirm: scope(app),
    reason: "TEST-91",
  });
  assert.equal((await work.studioAccess()).testing, false);
  assert.equal(
    (await snapshot(worker, { ...app, app: "isolated" })).template_failure,
    false,
  );
});

test("M4e-12 | legacy template filters match the displayed version in a mixed application", async () => {
  const data = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  data.organization = "usage-mixed";
  data.catalog.scope = data.organization + "/sample/backend/development";
  for (const product of data.catalog.products)
    product.owner = data.catalog.scope;
  const key = () => ({
    sha256: digest(randomToken()),
    scopes: ["messages.write", "messages.cancel"],
    expiresAt: "2090-01-01T00:00:00Z",
  });
  const app = registry([
    {
      ...data,
      messaging: {
        revision: 1,
        managed: false,
        copies: false,
        schedule: false,
        validitySeconds: 3600,
        senders: [
          {
            profile: "status",
            address: data.from.alerts,
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [key(), { ...key(), apiVersion: 2 }],
    },
  ])[0]!;
  const { write, post } = services(app);
  await write.ready(app);
  await gate(app);
  const legacy = await post();
  const secondSubmission = await write.submitV2(
    { app, key: app.credentials[1]! },
    {
      to: [{ address: "two@example.org" }],
      content: { subject: "Hi", text: "Ready" },
    },
    randomToken(),
  );
  const work = new Work(
    app,
    "",
    reader,
    operator,
    () => [],
    async () => {
      throw new Error("unexpected");
    },
    undefined,
    undefined,
    undefined,
    Vault.recipientLookup(
      scope(app),
      vault.intakeMaterial(scope(app)).recipient,
    ),
  );
  const trace = await work.run(
    command.parse({
      action: "trace",
      days: 1,
      recipient: services(app).body.to.address,
    }),
    "admin",
  );
  assert.ok(responseFor("trace")(JSON.parse(JSON.stringify(trace))));
  assert.equal(trace.items[0].id, legacy.id);
  const report = (filters: object = {}) =>
    work.run(
      command.parse({
        action: "usage",
        interval: "day",
        basis: "admitted",
        zone: "UTC",
        start: new Date(Date.now() - 86400000).toISOString(),
        end: new Date(Date.now() + 60000).toISOString(),
        ...filters,
      }),
      "admin",
    );
  const next = structuredClone(app);
  delete next.catalog;
  next.messaging!.revision++;
  await assert.rejects(write.ready(next), /Drain and reconcile/);
  const all = await report();
  assert.equal(all.total.admitted, 2);
  const old = all.items.find((x: { mode: string }) => x.mode === "legacy");
  assert.ok(old.family && old.content);
  const filters = {
    mode: "legacy",
    key: old.family,
    contentVersion: Number(old.content),
  };
  assert.equal((await report(filters)).total.admitted, 1);
  assert.equal(
    (await report({ contentVersion: Number(old.content) })).total.admitted,
    1,
  );
  assert.equal(
    (await report({ ...filters, contentVersion: Number(old.content) + 1 }))
      .total.admitted,
    0,
  );
  await write.cancel({ app, key: app.credentials[0]! }, legacy.id);
  await assert.rejects(write.ready(next), /Drain portable/);
  await write.cancel(
    { app, key: app.credentials[1]! },
    secondSubmission.recipients[0]!.messageId,
  );
  await write.ready(next);
  assert.equal((await report()).total.admitted, 2);
  await assert.rejects(write.ready(app), /Stale messaging/);
});
