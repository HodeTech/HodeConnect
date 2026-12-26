import { after, test } from "node:test";
import { Pool } from "pg";
import assert from "node:assert/strict";
import { services, gate } from "./private-fixture.js";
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
test("M4e-12 | aggregate split-role reporting, calendar simulation and concurrent audited changes", async () => {
  const address = "service@example.org";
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
        managed: false,
        schedule: true,
        validitySeconds: 300,
        senders: [
          {
            address,
            profile: "status",
            transport: "alerts",
            class: "notification",
          },
        ],
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: digest(randomToken()),
          scopes: ["messages.write"],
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
  );
  const run = (c: unknown, role = "admin") =>
    work.run(command.parse(c), role, "operator-1");
  const q = {
    action: "usage",
    interval: "day",
    basis: "admitted",
    zone: "Europe/Istanbul",
    start: new Date(Date.now() - 86400000).toISOString(),
    end: new Date(Date.now() + 60000).toISOString(),
  };
  assert.equal((await run(q)).total.admitted, 0);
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
  const job = (await send.claim(app))!;
  await send.settleSink(app, job, "ack");
  const report = await run(q);
  assert.equal(report.total.admitted, 2);
  assert.equal(report.total.intents, 1);
  assert.equal(report.total.sent, 1);
  assert.equal(report.total.delivered, 1);
  assert.equal(report.items[0].mode, "direct");
  assert.equal(report.series.length, 1);
  assert.equal(report.rules[0].used, "1");
  assert.equal(report.rules[0].reached, true);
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
  await run({ ...change, revision: 1, rules: [] });
  assert.equal((await run(q)).revision, 2);
});
