import { responseFor } from "./staff-wire.js";
import { Pool } from "pg";
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { Secret, TOTP } from "otpauth";
import { Directory, roles } from "../scripts/staff/access.js";
import { Backend } from "../scripts/staff/backend.js";
import { read, reconcile } from "../scripts/staff/report.js";
import { staffServer } from "../scripts/staff/server.js";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { Store } from "../src/storage/store.js";
import { submission } from "../src/api/openapi.js";
import { iso } from "../src/messages/model.js";
import { legacy, vault } from "./private-fixture.js";
const reader = new Pool({ connectionString: process.env.HC_REPORTS_DB! });
after(() => reader.end());
function setup(organization = "staff-review") {
  const data = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  data.organization = organization;
  data.catalog.scope = organization + "/sample/backend/development";
  for (const product of data.catalog.products)
    product.owner = data.catalog.scope;
  const token = randomToken();
  return registry([
    {
      ...data,
      credentials: [
        {
          sha256: digest(token),
          scopes: ["messages.write"],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ])[0]!;
}
test("M4b-01 | MFA replay, role and tenant denial, rotation, expiry and revocation", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "staff-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let now = Date.now();
  const users = new Directory(() => now),
    app = setup(),
    s = scope(app);
  const backend = new Backend(
    app,
    "unusable",
    legacy,
    legacy,
    users,
    join(dir, "audit"),
  );
  for (const role of roles) {
    const { actor, password, secret } = await users.rotate(
      role,
      s,
      role,
      now + 5000,
    );
    const code = new TOTP({ secret: Secret.fromBase32(secret) }).generate({
      timestamp: now,
    });
    await assert.rejects(
      users.login({ actor, password: randomToken(), code }),
      { status: 401 },
    );
    const ticket = await users.login({ actor, password, code });
    await assert.rejects(users.login({ actor, password, code }), {
      status: 401,
    });
    assert.throws(() => users.current(ticket, "foreign"), { status: 403 });
    assert.equal(users.current(ticket, s).role, role);
    for (const action of ["list", "controls", "report", "find"]) {
      if (
        (action === "list" && role === "editor") ||
        (action === "controls" && role === "operations") ||
        (action === "report" && ["operations", "finance"].includes(role)) ||
        (action === "find" && ["operations", "support"].includes(role))
      )
        continue;
      await assert.rejects(
        backend.execute(ticket, {
          action,
          ...(action === "report"
            ? { days: 1 }
            : action === "find"
              ? { id: "msg_" + "a".repeat(24) }
              : {}),
        }),
        { status: 403 },
      );
    }
    await assert.rejects(
      backend.execute(ticket, {
        action: "pause",
        confirm: "wrong",
        reason: "TEST-1",
        revision: "0",
      }),
      { status: 403 },
    );
    if (role === "support") users.revoke(actor);
    else if (role === "editor") await users.rotate(actor, s, role, now + 60000);
    else now += 6000;
    assert.throws(() => users.current(ticket), { status: 401 });
  }
});
test("M4b-02 | one cohort, duplicate evidence, distinct clocks and later complaint", async () => {
  const app = setup(),
    store = new Store(legacy, vault);
  await store.ready(app);
  const b = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  b.expiresAt = iso(Date.now() + 300000);
  const before = await read(reader, app, { days: 7 });
  assert("rate" in before && before.rate === null);
  const m = await store.submit(
    { app, key: app.credentials[0]! },
    b,
    randomToken(),
  );
  const mail = await store.claim(app);
  assert(mail);
  await store.settleSink(app, mail, "sample-receipt");
  const event = {
    attemptId: mail.attemptId,
    receiptId: "sample-receipt",
    eventKey: "feedback",
    kind: "complaint" as const,
    destination: b.to.address,
    occurredAt: iso(Date.now() - 2000),
  };
  await store.feedback(app, event);
  await store.feedback(app, event);
  const data = await read(reader, app, { days: 7 });
  assert.ok(responseFor("report")(JSON.parse(JSON.stringify(data))));
  assert("summary" in data);
  assert.equal(data.summary.admitted, 1);
  assert.equal(data.summary.complaints, 1);
  assert.equal(data.summary.delivered, 1);
  assert.equal(data.rate, 1);
  assert.equal(data.summary.failed, 0);
  assert.equal(data.summary.cancelled, 0);
  assert.equal(data.complaintRate, 1);
  assert.equal(data.bounceRate, 0);
  for (const at of [undefined, Date.now() - 60000]) {
    const provider = {
      ...app,
      route: {
        type: "ses-simulator" as const,
        region: "eu-central-1",
        account: "111111111111",
        configurationSet: "sample",
        queue: "test",
        topic: "test",
      },
    };
    const report = await read(reader, provider, { days: 7 }, [], at);
    assert("rate" in report);
    assert.equal(report.rate, null);
    assert.equal(report.feed, at ? "stale" : "missing");
  }
  assert.equal(data.costs[0]!.attempts, 1);
  const timeline = await read(reader, app, { days: 1, id: m.id });
  assert.ok(responseFor("find")(JSON.parse(JSON.stringify(timeline))));
  assert("timeline" in timeline);
  assert.equal(timeline.timeline.length, 2);
  assert(
    timeline.timeline.find((x) => x.kind === "complaint").occurred_at <
      timeline.timeline.find((x) => x.kind === "complaint").received_at,
  );
  assert(!JSON.stringify(timeline).includes("example.org"));
  const finance = await read(reader, app, { days: 7, finance: true });
  assert.ok(responseFor("report")(JSON.parse(JSON.stringify(finance))));
  assert(!("summary" in finance));
  assert(!JSON.stringify(finance).includes(m.id));
  const foreign = { ...app, organization: "foreign" };
  await assert.rejects(read(reader, foreign, { days: 1, id: m.id }), {
    status: 404,
  });
});
test("M4b-02 | exact micro units, late invoice corrections, missing and zero", () => {
  const bill = {
    scope: "lab",
    start: "a",
    end: "b",
    currency: "USD",
    total: 112,
    adjustment: 2,
    revision: 2,
  };
  const inconsistent = [
    bill,
    { ...bill, revision: 1 },
    { ...bill, revision: 1, total: 90 },
  ];
  for (const list of [inconsistent, inconsistent.slice().reverse()])
    assert.throws(() => reconcile([], list, "lab", "a", "b"));
  const rows = [
    bill,
    { ...bill, revision: 1, total: 200 },
    bill,
    { ...bill, currency: "EUR", total: 3 },
  ];
  const data = reconcile(
    [{ currency: "USD", debit: "110", held: "10", attempts: 1 }],
    rows,
    "lab",
    "a",
    "b",
  );
  assert.equal(data[0]!.difference, "1");
  assert.equal(data[1]!.difference, "0");
  assert.throws(() =>
    reconcile([], [bill, { ...bill, total: 55 }], "lab", "a", "b"),
  );
  assert.equal(reconcile([], rows, "other", "a", "b").length, 0);
});
test("M4b-03 | origin, session and process isolation", async (t) => {
  const server = staffServer(new Directory(), {
    async execute() {
      throw Error();
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const target = server.address();
  assert(target && typeof target === "object");
  const host = "http://127.0.0.1:" + target.port;
  for (const origin of ["https://example.org", host]) {
    const result = await fetch(host + "/command", {
      method: "POST",
      headers: { origin, "content-type": "application/json", "x-staff": "1" },
      body: "{}",
    });
    assert.equal(result.status, origin === host ? 503 : 403);
  }
  const home = await fetch(host);
  assert.match(
    home.headers.get("content-security-policy")!,
    /frame-ancestors 'none'/,
  );
});

test("M4c-07 | report separates failed, cancelled and pending messages", async () => {
  const app = setup("staff-breakdown");
  const key = app.credentials[0]!;
  key.scopes.push("messages.cancel");
  const store = new Store(legacy, vault, Date.now);
  await store.ready(app);
  const b = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  b.expiresAt = iso(Date.now() + 300000);
  const submit = () => store.submit({ app, key }, b, randomToken());
  await store.cancel({ app, key }, (await submit()).id);
  await submit();
  const job = await store.claim(app);
  assert(job);
  await store.settle(app, job, {
    outcome: "not_accepted",
    reason: "permission",
  });
  await submit();
  const result = await read(reader, app, { days: 7 });
  assert("summary" in result);
  assert.equal(result.summary.failed, 1);
  assert.equal(result.summary.cancelled, 1);
  assert.equal(result.summary.pending, 1);
  assert.equal(result.summary.admitted, 3);
});

test("M4b-02 | retry backoff does not contaminate the accepted handoff", async () => {
  const app = setup("staff-retry");
  let now = Date.now() - 30000;
  const store = new Store(legacy, vault, () => now);
  await store.ready(app);
  const b = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  b.expiresAt = iso(now + 300000);
  await store.submit({ app, key: app.credentials[0]! }, b, randomToken());
  now += 200;
  const first = await store.claim(app);
  assert(first);
  await store.settle(app, first, {
    outcome: "not_accepted",
    reason: "throttled",
  });
  now += 10000;
  const second = await store.claim(app);
  assert(second);
  now += 125;
  await store.settleSink(app, second, "retry");
  const data = await read(reader, app, { days: 7 });
  assert("summary" in data);
  assert.equal(data.summary.queue[0], 200);
  assert.equal(data.summary.handoff[0], 125);
  assert.equal(data.costs[0]?.attempts, 1);
});

test("M4b-02 | conflicts block rates, pending acceptance has age, partial timeline includes latest", async () => {
  const app = setup("staff-dispute");
  const store = new Store(legacy, vault);
  await store.ready(app);
  const b = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  b.expiresAt = iso(Date.now() + 300000);
  const m = await store.submit(
    { app, key: app.credentials[0]! },
    b,
    randomToken(),
  );
  const job = await store.claim(app);
  assert(job);
  const receiptId = "review-test";
  await store.settle(app, job, { outcome: "accepted", receiptId });
  const waiting = await read(reader, app, { days: 7 }, null);
  assert("summary" in waiting);
  assert.equal(waiting.summary.submitted, 1);
  assert.equal(waiting.rate, null);
  assert.equal(waiting.summary.incomplete, 1);
  assert.equal(waiting.ages[0].state, "submitted");
  assert(!("invoiceError" in waiting));
  assert.deepEqual(Object.keys(waiting.costs[0]!).sort(), [
    "attempts",
    "currency",
    "debit",
    "held",
  ]);
  const finance = await read(reader, app, { days: 7, finance: true }, null);
  assert("invoiceError" in finance && finance.invoiceError);
  assert.equal(waiting.costs[0]?.attempts, 1);
  const event = {
    attemptId: job.attemptId,
    receiptId,
    destination: b.to.address,
    occurredAt: iso(Date.now() - 5000),
  };
  for (let i = 0; i < 50; i++)
    await store.feedback(app, {
      ...event,
      kind: "accepted",
      eventKey: "a" + i,
    });
  await store.feedback(app, {
    ...event,
    kind: "delivered",
    eventKey: "delivery",
  });
  await store.feedback(app, {
    ...event,
    kind: "hard_bounce",
    eventKey: "bounce",
  });
  const result = await read(reader, app, { days: 7 });
  assert("summary" in result);
  assert.equal(result.summary.disputed, 1);
  assert.equal(result.summary.submitted, 0);
  assert.equal(result.rate, null);
  assert.equal(result.bounceRate, null);
  assert.equal(result.costs[0]?.attempts, 1);
  const recent = await read(reader, app, { days: 1, id: m.id });
  assert("timeline" in recent);
  assert.equal(recent.truncated, true);
  assert.equal(recent.timeline.length, 50);
  assert.equal(recent.timeline[0]?.kind, "hard_bounce");
});
test("M4b-02 | late evidence settles cost without inventing direct acknowledgement time", async () => {
  const app = setup("staff-late");
  let now = Date.now() - 20000;
  const store = new Store(legacy, vault, () => now);
  await store.ready(app);
  const b = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  b.expiresAt = iso(now + 300000);
  await store.submit({ app, key: app.credentials[0]! }, b, randomToken());
  const job = await store.claim(app);
  assert(job);
  await store.settle(app, job, { outcome: "unknown", reason: "timeout" });
  now += 10000;
  await store.feedback(app, {
    attemptId: job.attemptId,
    receiptId: "late",
    eventKey: "delivered",
    kind: "delivered",
    destination: b.to.address,
    occurredAt: iso(now),
  });
  const data = await read(reader, app, { days: 7 });
  assert("summary" in data);
  assert.equal(data.summary.handoff, null);
  assert.equal(data.summary.missing_ack, 1);
  assert.equal(data.costs[0]?.attempts, 1);
  assert.equal(data.rate, 1);
  await store.settle(app, job, { outcome: "accepted", receiptId: "late" });
  const afterAck = await read(reader, app, { days: 7 });
  assert("summary" in afterAck);
  assert.equal(afterAck.summary.missing_ack, 0);
  assert.equal(afterAck.summary.delivered, 1);
  assert.equal(afterAck.costs[0]?.attempts, 1);
  assert.equal(afterAck.rate, 1);
});

test("M4b-02 | bucket soft bounces and provider suppressions separately, withhold delayed rates", async () => {
  for (const kind of ["soft_bounce", "suppressed", "delayed"] as const) {
    const app = setup("staff-" + kind.replace("_", "-"));
    const store = new Store(legacy, vault);
    await store.ready(app);
    const body = submission(
      JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
    );
    body.expiresAt = iso(Date.now() + 300000);
    await store.submit({ app, key: app.credentials[0]! }, body, randomToken());
    const job = await store.claim(app);
    assert(job);
    await store.feedback(app, {
      kind,
      eventKey: kind,
      attemptId: job.attemptId,
      receiptId: kind,
      destination: body.to.address,
      occurredAt: iso(Date.now()),
    });
    const report = await read(reader, app, { days: 30 });
    assert("summary" in report);
    assert.equal(report.summary.soft_bounces, Number(kind === "soft_bounce"));
    assert.equal(report.summary.suppressed, Number(kind === "suppressed"));
    assert.equal(report.summary.bounces, 0);
    assert.equal(report.rate, kind === "delayed" ? null : 0);
    assert.equal(
      Date.parse(report.end) - Date.parse(report.start),
      30 * 86400000,
    );
  }
});
