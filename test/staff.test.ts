import assert from "node:assert/strict";
import { test } from "node:test";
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
function setup() {
  const data = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  data.organization = "staff-review";
  data.catalog.scope = "staff-review/sample/backend/development";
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
  const before = await read(legacy, app, { days: 7 });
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
  const data = await read(legacy, app, { days: 7 });
  assert("summary" in data);
  assert.equal(data.summary.admitted, 1);
  assert.equal(data.summary.complaints, 1);
  assert.equal(data.summary.delivered, 1);
  assert.equal(data.rate, 1);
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
    const report = await read(legacy, provider, { days: 7 }, [], at);
    assert("rate" in report);
    assert.equal(report.rate, null);
    assert.equal(report.feed, at ? "stale" : "missing");
  }
  assert.equal(data.costs[0]!.attempts, 1);
  const timeline = await read(legacy, app, { days: 1, id: m.id });
  assert("timeline" in timeline);
  assert.equal(timeline.timeline.length, 2);
  assert(
    timeline.timeline.find((x) => x.kind === "complaint").occurred_at <
      timeline.timeline.find((x) => x.kind === "complaint").received_at,
  );
  assert(!JSON.stringify(timeline).includes("example.org"));
  const finance = await read(legacy, app, { days: 7, finance: true });
  assert(!("summary" in finance));
  assert(!JSON.stringify(finance).includes(m.id));
  const foreign = { ...app, organization: "foreign" };
  await assert.rejects(read(legacy, foreign, { days: 1, id: m.id }), {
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

test("M4b-02 | retry backoff does not contaminate the accepted handoff", async () => {
  const app = setup();
  app.organization = "staff-retry";
  app.catalog!.scope = scope(app);
  for (const product of app.catalog!.products) product.owner = scope(app);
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
  const data = await read(legacy, app, { days: 7 });
  assert("summary" in data);
  assert.equal(data.summary.queue[0], 200);
  assert.equal(data.summary.handoff[0], 125);
  assert.equal(data.costs[0]?.attempts, 1);
});
