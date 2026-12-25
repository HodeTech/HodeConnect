import { SESv2Client, SESv2ServiceException } from "@aws-sdk/client-sesv2";
import { scopeHeader, previousScopeHeader } from "../src/shared/protocol.js";
import { allowedRecipient } from "../src/delivery/routing.js";
import { Problem } from "../src/messages/model.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import {
  scope,
  registry,
  randomToken,
  digest,
} from "../src/access/registry.js";
import { submission, validTemplateList } from "../src/api/openapi.js";
import { server } from "../src/api/http.js";
import { iso, type Message, type Event } from "../src/messages/model.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import { Store } from "../src/storage/store.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { intakeHeartbeat } from "../src/storage/gate.js";
import {
  productionMailbox,
  sessionPin,
  registryPin,
  releaseArtifacts,
} from "../src/delivery/canary.js";
import { sesProfile, verifySesStartup } from "../src/delivery/ses/profile.js";
import { lab } from "./ses-fixture.js";
import {
  gate,
  services,
  legacy,
  vault,
  intake,
  scoped,
  worker,
} from "./private-fixture.js";
import {
  DefinitiveRejection,
  Pilot,
  type Client,
} from "../scripts/rollout/product.js";
import { assess, qualifyIdentity } from "../scripts/rollout/decision.js";

import { fingerprint } from "../src/platform/plan.js";
async function readyCandidate(
  a: ReturnType<typeof candidate>["a"],
  s: ReturnType<typeof services>,
) {
  const priorWitness = process.env.HC_ACCESS_WITNESS;
  try {
    process.env.HC_ACCESS_WITNESS = fingerprint({
      scope: scope(a),
      head: null,
      revision: null,
      stopped: null,
    });
    for (const store of [s.write, s.send, s.inbox]) await store.ready(a);
  } finally {
    if (priorWitness === undefined) delete process.env.HC_ACCESS_WITNESS;
    else process.env.HC_ACCESS_WITNESS = priorWitness;
  }
}
function candidate(organization = "rollout") {
  const { app, r } = lab("matrix");
  const zone = "notify." + digest(randomToken()).slice(0, 24) + ".com";
  const to = "a@" + zone;
  const now = Date.now();
  app.organization = organization;
  app.environment = "production";
  app.workload = digest(randomToken());
  app.catalog!.scope = scope(app);
  for (const b of app.catalog!.brands) b.domain = zone;
  for (const p of app.catalog!.products) p.owner = scope(app);
  app.catalog!.grants = app.catalog!.grants.filter((g) => g.state === "active");
  app.from.alerts = "alerts@" + zone;
  app.capacity!.application = {
    authSlots: 0,
    concurrent: 1,
    day: 2,
    monthlyMicros: 1000,
    second: 2,
  };
  app.credentials = [
    "messages.write",
    "messages.read",
    "messages.cancel",
    "events.read",
  ].map((s) => ({
    ...app.credentials[0]!,
    scopes: [s as "messages.write"],
    sha256: digest(randomToken()),
  }));
  app.route = {
    ...r,
    type: "ses-canary",
    account: "999000000041",
    from: app.from.alerts,
    allowlist: [to, "b@" + zone],
    version: app.catalog!.generation,
    opens: iso(now),
    closes: new Date(
      Math.min(
        now + 600000,
        Date.UTC(
          new Date(now).getUTCFullYear(),
          new Date(now).getUTCMonth() + 1,
          1,
        ) - 1,
      ),
    ).toISOString(),
    observeMinutes: 30,
    maxAttempts: 2,
    budgetMicros: 1000,
  };
  const a = registry([app])[0]!;
  assert(a.route.type === "ses-canary");
  return { a, r: a.route, to };
}
test("M4-01 | private release pins, independent profiles and reserved destinations", (t) => {
  const { a, r, to } = candidate();
  assert(allowedRecipient(r, to));
  assert(!allowedRecipient(r, to.replace(/^a@/, "A@")));
  const tmp = mkdtempSync(join(tmpdir(), "hc-review-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const file = join(tmp, "review");
  const env = { HC_PRIVATE: "yes", HC_EPOCH: "1", HC_CANARY_REVIEW: file };
  const source = (environment: "staging" | "development", app = a.app) => {
    const x = structuredClone(a);
    x.environment = environment;
    x.app = app;
    x.catalog!.scope = scope(x);
    for (const p of x.catalog!.products) p.owner = scope(x);
    return releaseArtifacts(x);
  };
  assert.notEqual(source("staging", "foreign"), releaseArtifacts(a));
  const sessions = ["worker", "intake"].map(() => ({
    accessKeyId: "ASIA" + digest(randomToken()).slice(0, 16).toUpperCase(),
    secretAccessKey: randomToken(),
    sessionToken: randomToken(),
    expiresAt: iso(Date.now() + 3600000),
  }));
  const proof = {
    sessions: {
      worker: sessionPin(sessions[0]),
      intake: sessionPin(sessions[1]),
    },
    registry: registryPin(a),
    m2c: source("development"),
    m3: source("staging"),
    epoch: 1,
    nonProduction: {
      credentials: [digest("token")],
      workloads: [digest("workload")],
      accounts: ["111111111111"],
      testRecipients: ["tester@example.org"],
    },
    approved: {
      isolation: true,
      staging: true,
      restore: true,
      pager: true,
      optIn: true,
      previousSenderStopped: true,
    },
  };
  const write = (v: unknown) =>
    writeFileSync(file, JSON.stringify(v), { mode: 0o600 });
  write(proof);
  assert.throws(() => new SesTransport(r), /Dedicated session required/);
  for (const role of ["api", "worker", "intake"]) {
    const providerFile = join(tmp, "session");
    if (role !== "api") {
      assert.throws(() => verifySesStartup([a], role, env));
      writeFileSync(
        providerFile,
        JSON.stringify(sessions[role === "worker" ? 0 : 1]),
        { mode: 0o600 },
      );
      const scoped = { ...env, HC_CANARY_SESSION: providerFile };
      assert.throws(() =>
        verifySesStartup([a], role === "worker" ? "intake" : "worker", scoped),
      );
      assert(verifySesStartup([a], role, scoped));
    } else verifySesStartup([a], role, env);
    assert.throws(() => verifySesStartup([a], role, { ...env, HC_EPOCH: "2" }));
    assert.throws(() =>
      verifySesStartup([a], role, { ...env, HC_ALLOW_SIMULATOR: "yes" }),
    );
  }
  const workerEnv = { ...env, HC_CANARY_SESSION: join(tmp, "session") };
  writeFileSync(workerEnv.HC_CANARY_SESSION, JSON.stringify(sessions[0]), {
    mode: 0o600,
  });
  assert(verifySesStartup([a], "worker", workerEnv));
  for (const p of [
    { m3: digest("different") },
    { approved: { ...proof.approved, restore: false } },
    ...Object.entries({
      accounts: r.account,
      credentials: a.credentials[0]!.sha256,
      testRecipients: r.allowlist[0],
      workloads: a.workload,
    }).map(([k, v]) => ({
      nonProduction: { ...proof.nonProduction, [k]: [v] },
    })),
  ]) {
    write({ ...proof, ...p });
    assert.throws(
      () => verifySesStartup([a], "worker", workerEnv),
      "approved" in p ? /Missing canary review/ : /Canary review mismatch/,
    );
  }
  assert.throws(() => registry([a, lab("outage").app]));
  for (const addr of [
    "a@example.org",
    "a@test.org",
    "a@a.invalid",
    "a@sub.example.com",
    "success@SIMULATOR.amazonses.com",
  ]) {
    assert(!productionMailbox(addr));
    assert.throws(() =>
      registry([{ ...a, route: { ...r, allowlist: [addr] } }]),
    );
  }
  assert.throws(() => registry([{ ...a, route: { ...r, maxAttempts: 1 } }]));
  assert.throws(() => registry([{ ...a, route: { type: "sink" } }]));
  const impossible = structuredClone(a);
  impossible.capacity!.application.monthlyMicros = 1; // Below the cost of one full message.
  assert.throws(() => registry([impossible]));
});
test("M4-01, M4-04 | serialize handoff, hold on missing evidence and reconcile one service", async () => {
  const now = Date.now(),
    boundary = new Date(now);
  boundary.setUTCMonth(boundary.getUTCMonth() + 1, 1);
  boundary.setUTCHours(0, 0, 0, 0);
  if (+boundary - now < 12000)
    await new Promise((resolve) => setTimeout(resolve, +boundary - now + 50));
  const { a, r, to } = candidate();
  const s = services(a);
  await readyCandidate(a, s);
  await gate(a);
  await intakeHeartbeat(intake, a, 1, true);
  s.body.expiresAt = iso(Math.min(Date.parse(r.closes), Date.now() + 300000));
  s.body.to.address = to;
  await assert.rejects(s.post(), { status: 403 });
  s.body.expectedScope = scope(a);
  const tpl = (await s.write.templates(s.caller)).templates.find(
    (x) => x.locale === s.body.template.locale,
  )!;
  assert("content" in tpl && tpl.content);
  const selected = tpl.content as { id: string; version: number };
  assert.equal(selected.version, 1);
  s.body.template.content = { ...selected, version: 2 };
  await assert.rejects(s.post(), { status: 403 });
  s.body.template.content = selected;
  const first = await s.post();
  await assert.rejects(s.post(), { status: 403 });
  s.body.to.address = r.allowlist[1]!;
  const second = await s.post();
  const sent: string[] = [];
  const capture = new SesTransport(r, async (cmd) => {
    sent.push(cmd.input.EmailTags![0]!.Value!);
    return { MessageId: "receipt" + sent.length };
  });
  assert(await dispatch(s.send, a, capture));

  assert.equal(await dispatch(s.send, a, capture), false);
  assert.equal(sent.length, 1);
  const deliver = async (index: number, kind: "delivered" | "complaint") => {
    const [row] = await scoped(
      worker,
      a,
      "select recipient from hm_message where attempt=$1",
      [sent[index]],
    );
    const destination = r.allowlist.find(
      (x) => vault.recipient(scope(a), x) === row.recipient,
    )!;
    await s.inbox.feedback(a, {
      kind,
      receiptId: "receipt" + (index + 1),
      attemptId: sent[index]!,
      eventKey: kind + index,
      occurredAt: iso(Date.now()),
      destination,
    });
  };
  await deliver(0, "delivered");
  assert(await dispatch(s.send, a, capture));
  await deliver(1, "delivered");
  const entries = await scoped(
    worker,
    a,
    "select m.id,m.state,l.attempt,l.micros from hm_ledger l join hm_message m on m.id=l.message_id where l.outcome='debit'",
  );
  const observed = {
    registry: registryPin(a),
    from: Date.parse(r.opens),
    through: Date.now(),
    gaps: 0,
    disputes: 0,
    product: [first.id, second.id],
    ledger: entries.map((v) => ({
      ...v,
      micros: Number(v.micros),
      receipt: "receipt" + (sent.indexOf(v.attempt) + 1),
    })),
    provider: ["receipt1", "receipt2"],
    healthy: true,
    verified: true,
    pager: true,
  };
  assert.equal(assess(a, observed, Date.now()), "observe");
  const end = Date.parse(r.closes) + 1800000;
  assert.equal(assess(a, observed, end), "freeze");
  const fresh = { ...observed, through: end };
  assert.equal(assess(a, fresh, end), "review-one-service");
  for (const invalid of [
    { pager: "false" },
    { healthy: 1 },
    { verified: "true" },
    { ledger: null },
    { registry: "wrong" },
    { from: observed.from + 1 },
    { through: end + 1 },
    { through: end - 30001 },
    { through: Infinity },
    { disputes: 1 },
    { ledger: fresh.ledger.slice(1) },
    { ledger: fresh.ledger.map((m) => ({ ...m, micros: r.budgetMicros })) },
    { product: [first.id, first.id] },
    { provider: ["receipt1", "unrelated"] },
    { product: [null, null] },
  ]) {
    assert.equal(assess(a, { ...fresh, ...invalid }, end), "freeze");
  }
  assert.equal(assess(a, { ...fresh, gaps: 1 }, end), "freeze");
  assert.equal(
    assess(a, { ...fresh, provider: ["receipt1", "receipt1"] }, end),
    "freeze",
  );
  await deliver(0, "complaint");
  const [complaint] = await scoped(
    worker,
    a,
    "select id,state from hm_message where attempt=$1",
    [sent[0]],
  );
  assert.equal(
    assess(
      a,
      {
        ...fresh,
        ledger: fresh.ledger.map((m) =>
          m.id === complaint.id ? { ...m, state: complaint.state } : m,
        ),
      },
      end,
    ),
    "freeze",
  );
  await assert.rejects(s.send.claim(a), { status: 503 });
});

function sample(name: string) {
  return submission(
    JSON.parse(readFileSync("contracts/examples/" + name + ".json", "utf8")),
  );
}
function local(kind: string, token: string) {
  const [app] = registry([
    {
      organization: "pilot",
      project: kind,
      app: "sender",
      environment: "staging",
      route: { type: "sink" },
      enabled: true,
      limitPerMinute: 200,
      recipientLimitPerHour: 100,
      from: { alerts: "alerts@example.org", accounts: "login@example.org" },
      credentials: [
        {
          sha256: digest(token),
          scopes: [
            "messages.write",
            "messages.cancel",
            "messages.read",
            "events.read",
          ],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ]);
  return app!;
}
test("M4-02 | product restart after commit, duplicate owner, cancellation and subscriber restore", async (t) => {
  const token = randomToken(),
    app = local("outbox", token);
  const store = new Store(legacy, vault);
  await store.ready(app);
  const api = server([app], store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.close();
    api.closeAllConnections();
  });
  const address = api.address();
  assert(address && typeof address === "object");
  const port = address.port;
  async function call<T>(
    path: string,
    post = false,
    body?: unknown,
    key?: string,
  ) {
    const res = await fetch("http://127.0.0.1:" + port + "/v1/" + path, {
      method: post ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
      headers: {
        authorization: "Bearer " + token,
        "x-hodeconnect-expected-scope": scope(app),
        ...(key
          ? { "idempotency-key": key, "content-type": "application/json" }
          : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (
      res.status === 409 &&
      ((await res.clone().json()) as { code: string }).code === "too_late"
    )
      throw new Problem(409, "too_late");
    if ([400, 401, 403, 404, 409, 422].includes(res.status))
      throw new DefinitiveRejection(String(res.status));
    assert(res.ok, String(res.status));
    return (await res.json()) as T;
  }
  let lost = true;
  const client: Client = {
    submit: async (b, k) => {
      const m = await call<Message>("messages", true, b, k);
      if (lost) {
        lost = false;
        throw Error("lost response");
      }
      return m;
    },
    status: (id) => call("messages/" + id),
    cancel: (id) => call("messages/" + id + "/cancel", true),
    events: (after) => call("events" + (after ? "?after=" + after : "")),
  };
  const dir = mkdtempSync(join(tmpdir(), "hc-outbox-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = join(dir, "product.db");
  let p = new Pilot(db, scope(app), client);
  const b = sample("incident");
  b.expiresAt = iso(Date.now() + 300000);
  assert.throws(() => p.stage("one", b, false, true));
  assert.throws(() => p.stage("one", b, true, false));
  p.stage("one", b, true, true);
  await assert.rejects(p.send("one"), /lost/);
  p.close();
  p = new Pilot(db, scope(app), client);
  t.after(() => p.close());
  const id = await p.send("one");
  assert.equal(await p.send("one"), id);
  p.stage("two", b, true, true);
  await p.send("two");
  await p.withdraw("two");
  assert(await dispatch(store, app, new Sink()));
  assert(!(await dispatch(store, app, new Sink())));
  await p.page();
  assert.equal(p.snapshot().effects.length, 1);
  assert.equal(p.snapshot().messages[1]!.state, "cancelled");
  await assert.rejects(
    p.drain(async () => {
      throw new Error("crash");
    }),
    /crash/,
  );
  assert(await p.drain(async (key) => assert.equal(key, "one")));
  assert.equal(await p.drain(async () => assert.fail()), false);
  await p.reconcile(false);
  assert.equal(p.snapshot().feed.frozen, 0);
  assert.equal(p.snapshot().effects.length, 1);
  const m = await client.status(id);
  client.status = async (mid) =>
    mid === id
      ? { ...m, revision: 1, state: "queued" }
      : call("messages/" + mid);
  client.events = async () => ({ items: [] as Event[], nextCursor: "resume" });
  await p.reconcile(true);
  assert.equal(p.snapshot().messages[0]!.rev, 1);
  await p.reconcile(false);
  assert.equal(p.snapshot().effects.length, 1);
  assert.equal(p.snapshot().feed.frozen, 1);
});
test("M4-05 | both locales, peak and retry, expiry from issuance, independent escalation", async () => {
  const app = local("identity", randomToken()),
    store = new Store(legacy, vault);
  await store.ready(app);
  const caller = { app, key: app.credentials[0]! };
  const issued = Math.floor(Date.now() / 1000) * 1000,
    deadline = issued + 300000;
  const trials = await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const b = sample("sign-in");
      b.expiresAt = iso(deadline);
      b.template.locale = i % 2 ? "tr-TR" : "en-US";
      const key = randomToken();
      const m = await store.submit(caller, b, key);
      if (i === 0) await store.cancel(caller, m.id);
      const retry = await store.submit(caller, b, key);
      assert.equal(retry.id, m.id);
      return {
        id: m.id,
        locale: b.template.locale,
        issued,
        deadline,
        dispatch: null as number | null,
        retryId: retry.id,
        ready: issued,
      };
    }),
  );
  // Only the product can invalidate the old challenge or confirm paging.
  const invalidated = trials.shift()!;
  for (let i = 0; i < trials.length; i++)
    assert(await dispatch(store, app, new Sink()));
  const samples = await scoped(
    legacy,
    app,
    `select m.id,l.created,m.due from hm_ledger l join hm_message m on l.message_id=m.id where m.scope=$1 and l.outcome='debit'`,
    [scope(app)],
  );
  assert.equal(samples.length, 19);
  for (const x of trials) {
    const row = samples.find((row) => row.id === x.id)!;
    x.dispatch = Number(row.created);
    x.ready = Number(row.due);
  }
  assert(!(await dispatch(store, app, new Sink())));
  const measurement = qualifyIdentity(trials, 19, true, false);
  assert(!measurement.pass);
  assert(Number.isFinite(measurement.p95));
  const fixed = trials.map((t) => ({
    ...t,
    ready: issued + 300,
    dispatch: issued + 400,
  }));
  assert(qualifyIdentity(fixed, 19, true, true).pass);
  const slow = qualifyIdentity(
    fixed.map((row) => ({ ...row, dispatch: row.ready + 2000 })),
    19,
    true,
    true,
  );
  assert.deepEqual(
    { pass: slow.pass, p95: slow.p95 },
    { pass: false, p95: 2000 },
  );
  for (const change of [
    { locale: "fr-FR" },
    { dispatch: NaN },
    { ready: Infinity },
    { issued: 1.5 },
  ]) {
    assert(
      !qualifyIdentity(
        [{ ...fixed[0], ...change }, ...fixed.slice(1)],
        19,
        true,
        true,
      ).pass,
    );
  }
  assert(!qualifyIdentity(fixed, 19, false, true).pass);
  assert(!qualifyIdentity(fixed, 19, true, false).pass);
  assert(!qualifyIdentity([...fixed, invalidated], 19, true, true).pass);
  assert(
    !qualifyIdentity(
      fixed.map((t) => ({ ...t, dispatch: t.ready + 2000 })),
      19,
      true,
      true,
    ).pass,
  );
  assert(
    !qualifyIdentity(
      fixed.map((t) => ({ ...t, dispatch: deadline })),
      19,
      true,
      true,
    ).pass,
  );
});
test("M4-02 | lost response and opt-out freeze until a known receipt can be cancelled", async () => {
  const body = sample("incident");
  body.expiresAt = iso(Date.now() + 90000);
  const accepted: Message = {
    id: "fixture",
    state: "queued",
    revision: 1,
    expiresAt: body.expiresAt,
    acceptedAt: iso(Date.now()),
    updatedAt: iso(Date.now()),
  };
  let attempts = 0;
  const p = new Pilot(":memory:", "test/project/service/staging", {
    submit: async () => {
      attempts++;
      throw Error("lost");
    },
    cancel: async () => ({ ...accepted, revision: 2, state: "cancelled" }),
    status: async () => accepted,
    events: async () => ({ items: [], nextCursor: "empty" }),
  });
  try {
    p.stage("one", body, true, true);
    await assert.rejects(p.send("one"), /lost/);
    p.stage("two", body, true, true);
    await assert.rejects(p.send("two"), /Stopped/);
    assert.equal(p.snapshot().feed.frozen, 0);
    await assert.rejects(p.page(), /Pending/);
    await assert.rejects(p.withdraw("one"), /Unknown admission/);
    assert.equal(p.snapshot().feed.frozen, 1);
    await assert.rejects(p.send("one"), /Stopped/);
    await p.bind("one", accepted);
    assert.equal(p.snapshot().messages[0]!.state, "cancelled");
    assert.equal(attempts, 1);
    await p.reconcile(false);
    assert.equal(p.snapshot().feed.frozen, 0);
  } finally {
    p.close();
  }
});

test("M4-02 | first refusal permits progress, pending cancellation blocks new work", async () => {
  const b = sample("incident");
  b.expiresAt = iso(Date.now() + 90000);
  const accepted: Message = {
    id: "known",
    state: "queued",
    revision: 1,
    expiresAt: b.expiresAt,
    acceptedAt: iso(Date.now()),
    updatedAt: iso(Date.now()),
  };
  let refuse = true,
    timeout = true;
  const p = new Pilot(":memory:", "lab/p/service/staging", {
    submit: async () => {
      if (refuse) throw new DefinitiveRejection();
      return accepted;
    },
    cancel: async () => {
      if (timeout) throw Error("timeout");
      return { ...accepted, state: "cancelled", revision: 2 };
    },
    status: async () => accepted,
    events: async () => ({ items: [], nextCursor: "idle" }),
  });
  try {
    p.stage("one", b, true, true);
    await assert.rejects(p.send("one"), DefinitiveRejection);
    await p.page();
    refuse = false;
    await p.send("one");
    await assert.rejects(p.withdraw("one"), /timeout/);
    assert.equal(p.snapshot().messages[0]!.cancelling, 1);
    p.stage("two", b, true, true);
    await assert.rejects(p.send("two"), /Stopped/);
    timeout = false;
    await p.withdraw("one");
    assert.equal(p.snapshot().messages[0]!.cancelling, 0);
  } finally {
    p.close();
  }
});
test("M4-02 | effects wait for unresolved submissions and cancellations without freezing replay", async (t) => {
  const body = sample("incident");
  body.expiresAt = iso(Date.now() + 90000);
  const delivered: Message = {
    id: "first",
    state: "delivered",
    revision: 2,
    expiresAt: body.expiresAt,
    acceptedAt: iso(Date.now()),
    updatedAt: iso(Date.now()),
  };
  let calls = 0,
    cancelPending = true;
  const pilot = new Pilot(":memory:", "lab/p/service/staging", {
    submit: async () => {
      calls++;
      if (calls === 1) return delivered;
      if (calls === 2) throw new Error("lost");
      return { ...delivered, id: "second", state: "queued", revision: 1 };
    },
    cancel: async () => {
      if (cancelPending) throw new Error("timeout");
      return { ...delivered, id: "second", state: "cancelled" };
    },
    status: async () => delivered,
    events: async () => ({ items: [], nextCursor: "idle" }),
  });
  t.after(() => pilot.close());
  pilot.stage("first", body, true, true);
  pilot.stage("second", body, true, true);
  await pilot.send("first");
  await assert.rejects(pilot.send("second"), /lost/);
  const effects: string[] = [];
  const drain = () =>
    pilot.drain(async (key) => {
      effects.push(key);
    });
  assert.equal(await drain(), false);
  assert.equal(await pilot.send("second"), "second");
  await assert.rejects(pilot.withdraw("second"), /timeout/);
  assert.equal(pilot.snapshot().feed.frozen, 0);
  assert.equal(await drain(), false);
  assert.deepEqual(effects, []);
  cancelPending = false;
  await pilot.withdraw("second");
  assert.equal(await drain(), true);
  assert.equal(await drain(), false);
  assert.deepEqual(effects, ["first"]);
});
test("M4-05 | ambiguous outage pages once independently and never resends after expiry", async () => {
  let now = Date.now();
  const app = local("outage", randomToken()),
    store = new Store(legacy, vault, () => now);
  await store.ready(app);
  const caller = { app, key: app.credentials[0]! };
  const b = sample("sign-in");
  b.expiresAt = iso(now + 60000);
  const key = randomToken(),
    m = await store.submit(caller, b, key);
  let calls = 0;
  const port = new Sink();
  port.sendOnce = async () => {
    calls++;
    throw Error("offline");
  };
  await dispatch(store, app, port);
  const status = await store.get(caller, m.id);
  assert.equal(status.state, "unknown");
  assert.equal(status.id, m.id);
  assert.equal((await store.submit(caller, b, key)).id, m.id);
  assert(!(await dispatch(store, app, port)));
  now += 70000;
  await store.sweep(app);
  assert(!(await dispatch(store, app, port)));
  assert.equal(calls, 1);
});

test("M4-02 | parallel refusals, exact post-deadline replay, uncertainty and terminal opt-out", async (t) => {
  const b = sample("incident"),
    now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  b.expiresAt = iso(now + 60000);
  let mode = "reject",
    failStatus = true,
    failPage = true;
  const msg: Message = {
    id: "m",
    state: "delivered",
    revision: 4,
    expiresAt: b.expiresAt,
    acceptedAt: iso(now),
    updatedAt: iso(now),
  };
  const calls: string[] = [];
  const p = new Pilot(":memory:", "test/project/service/staging", {
    submit: async (body, key) => {
      calls.push(JSON.stringify([body, key]));
      if (mode === "reject") throw new DefinitiveRejection();
      if (mode === "lost") throw new Error("lost");
      return msg;
    },
    status: async () => {
      if (failStatus) throw new Error("offline");
      return msg;
    },
    events: async () => {
      if (failPage) throw new Error("gap");
      return { items: [], nextCursor: "empty" };
    },
    cancel: async () => {
      throw new Problem(409, "too_late");
    },
  });
  t.after(() => p.close());
  for (const invalid of [
    { expiresAt: "invalid" },
    { expiresAt: iso(now - 1000) },
    { to: { address: "*@example.org" } },
  ])
    assert.throws(() => p.stage("bad", { ...b, ...invalid }, true, true));
  p.stage("one", b, true, true);
  p.stage("never", b, true, true);
  await Promise.all(
    [1, 2].map(() => assert.rejects(p.send("one"), DefinitiveRejection)),
  );
  await assert.rejects(p.withdraw("absent"), /Unknown transition/);
  failPage = false;
  await p.page();
  mode = "lost";
  await assert.rejects(p.send("one"), /lost/);
  mode = "reject";
  await assert.rejects(p.send("one"), DefinitiveRejection);
  await assert.rejects(p.page(), /Pending admission/);
  t.mock.timers.tick(65000);
  await assert.rejects(p.send("never"), /Expired/);
  mode = "lookup";
  await p.send("one");
  assert.equal(new Set(calls).size, 1);
  await assert.rejects(p.reconcile(false), /offline/);
  failStatus = false;
  failPage = true;
  await assert.rejects(p.reconcile(false), /gap/);
  assert.equal(p.snapshot().feed.frozen, 1);
  failPage = false;
  await p.reconcile(false);
  assert.equal(p.snapshot().feed.frozen, 0);
  await p.withdraw("one");
  assert.equal(
    p.snapshot().messages.find((x) => x.business === "one")!.cancelling,
    0,
  );
  assert.equal(await p.drain(async () => assert.fail()), false);
});
test("M4-01 | production requires the single current scope header", async (t) => {
  const { a } = candidate(),
    token = randomToken();
  a.credentials[0]!.sha256 = digest(token);
  const api = server([a], services(a).write);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.close();
    api.closeAllConnections();
  });
  const address = api.address();
  assert(address && typeof address === "object");
  for (const [headers, status] of [
    [{}, 403],
    [{ [scopeHeader]: "wrong" }, 403],
    [{ [previousScopeHeader]: scope(a) }, 403],
    [{ [scopeHeader]: scope(a), [previousScopeHeader]: scope(a) }, 400],
    [{ [scopeHeader]: scope(a) }, 404],
  ] as const) {
    const res: Response = await fetch(
      "http://127.0.0.1:" + address.port + "/v1/nonexistent",
      {
        headers: { authorization: "Bearer " + token, ...headers } as Record<
          string,
          string
        >,
      },
    );
    assert.equal(res.status, status);
  }
});

test("M4-04 | throttle permits only the due retry, preserving attempt limits", async () => {
  const { a, r, to } = candidate("retry");
  const s = services(a);
  await readyCandidate(a, s);
  await gate(a);
  await intakeHeartbeat(intake, a, 1, true);
  s.body.expectedScope = scope(a);
  s.body.to.address = to;
  s.body.expiresAt = iso(Math.min(Date.parse(r.closes), Date.now() + 300000));
  const first = await s.post();
  s.body.to.address = r.allowlist[1]!;
  const second = await s.post();
  const sent: string[] = [];
  const capture = new SesTransport(r, async (cmd) => {
    sent.push(cmd.input.Destination!.ToAddresses![0]!);
    return { MessageId: "retry-only" };
  });
  let throttled = "";
  const throttle = new SesTransport(r, async (cmd) => {
    throttled = cmd.input.Destination!.ToAddresses![0]!;
    throw new SESv2ServiceException({
      name: "TooManyRequestsException",
      $fault: "client",
      $metadata: { httpStatusCode: 429, attempts: 1, requestId: "limited" },
    });
  });
  assert(await dispatch(s.send, a, throttle));
  const [waiting] = await scoped(
    worker,
    a,
    "select id,due from hm_message where state='retry_wait'",
  );
  assert(waiting);
  assert.equal(
    await dispatch(
      s.send,
      a,
      capture,
      undefined,
      waiting.id === first.id ? second.id : first.id,
    ),
    false,
  );
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(1, +waiting.due - Date.now() + 50)),
  );

  assert(await dispatch(s.send, a, capture));
  assert.deepEqual(sent, [throttled]);
});

test("M4-01 | continuous SES pins the scope and renewable worker and intake credentials without a recipient list", async (t) => {
  const { a, r, to } = candidate();
  const route = {
    type: "ses-production",
    account: r.account,
    version: r.version,
    topic: r.topic,
    queue: r.queue,
    configurationSet: r.configurationSet,
    region: "eu-north-1",
    from: a.from,
  } as const;
  const [app] = registry([{ ...a, route }]);
  assert(app);
  for (const change of [
    { environment: "staging" },
    { sharedSafety: false },
    { route: { ...route, version: r.version + 1 } },
    { route: { ...route, allowlist: [] } },
    { route: { ...route, from: { alerts: to } } },
    { route: { ...route, region: "us-west-2" } },
    { route: { ...route, aliases: { alerts: [r.from] } } },
    { route: { ...route, support: "help@staff.local" } },
    { route: { ...route, from: { alerts: "info@hc.internal" } } },
    { route: { ...route, aliases: { billing: [to] } } },
    { route: { ...route, aliases: { alerts: ["foreign@other.com"] } } },
  ])
    assert.throws(() => registry([{ ...app, ...change }]));
  assert.throws(() => registry([app, a]));
  assert.throws(() => new SesTransport(route), /Renewable session/);
  const dest = "unlisted" + to;
  assert(allowedRecipient(route, dest));
  for (const address of [
    "bad",
    "a@example.org",
    "a@mail.Local",
    "a@hc.internal",
    "a@home.arpa",
    "success@simulator.amazonses.com",
  ])
    assert(!allowedRecipient(route, address));
  const tmp = mkdtempSync(join(tmpdir(), "hc-continuous-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const file = join(tmp, "proof"),
    secret = join(tmp, "role");
  const save = (path: string, v: unknown) =>
    writeFileSync(path, JSON.stringify(v), { mode: 0o600 });
  const sts = () => ({
    accessKeyId: "ASIA" + digest(randomToken()).slice(0, 16).toUpperCase(),
    secretAccessKey: randomToken(),
    sessionToken: randomToken(),
    expiresAt: iso(Date.now() + 1800000),
  });
  const worker = sts(),
    intake = sts();
  const proof = {
    registry: registryPin(app),
    profile: sesProfile(app),
    epoch: 1,
    m2c: releaseArtifacts(app),
    m3: releaseArtifacts(app),
    sessions: { worker: sessionPin(worker), intake: sessionPin(intake) },
    approved: {
      isolation: true,
      staging: true,
      restore: true,
      pager: true,
      optIn: true,
      previousSenderStopped: true,
      continuous: true,
      legacyAccessRetired: true,
    },
    nonProduction: {
      accounts: [],
      workloads: [digest("lab")],
      credentials: [digest("other")],
      testRecipients: [],
    },
  };
  const env = { HC_PRIVATE: "yes", HC_EPOCH: "1", HC_PRODUCTION_REVIEW: file };
  const scoped = { ...env, HC_PRODUCTION_SESSION: secret };
  save(file, proof);
  save(secret, worker);
  assert.equal(verifySesStartup([app], "api", env), undefined);
  assert.throws(() => verifySesStartup([app], "api", scoped));
  assert.throws(() => verifySesStartup([app], "worker", env));
  const wrongRole = verifySesStartup([app], "intake", scoped);
  assert(typeof wrongRole === "function");
  await assert.rejects(wrongRole());
  assert.throws(() =>
    verifySesStartup([app], "worker", { ...scoped, HC_ALLOW_SES_TEST: "yes" }),
  );
  const oldEpoch = verifySesStartup([app], "worker", {
    ...scoped,
    HC_EPOCH: "2",
  });
  assert(typeof oldEpoch === "function");
  await assert.rejects(oldEpoch());
  const reload = verifySesStartup([app], "worker", scoped);
  assert(typeof reload === "function");
  assert.equal((await reload()).accessKeyId, worker.accessKeyId);
  const destroy = t.mock.method(SESv2Client.prototype, "destroy", () => {});
  const source = SesTransport.deployed(route, reload);
  assert("prepare" in source);
  const initial = await source.prepare();
  assert.equal(await source.prepare(), initial);
  assert.equal(destroy.mock.callCount(), 0);
  save(secret, intake);
  const disabled = { ...app, enabled: false };
  const intakeSession = verifySesStartup([disabled], "intake", scoped);
  assert(typeof intakeSession === "function");
  await assert.rejects(intakeSession());
  save(file, {
    ...proof,
    registry: registryPin(disabled),
    profile: sesProfile(disabled),
    m2c: releaseArtifacts(disabled),
    m3: releaseArtifacts(disabled),
  });
  assert.equal((await intakeSession()).accessKeyId, intake.accessKeyId);
  save(file, proof);
  await assert.rejects(reload());
  const next = sts();
  save(secret, next);
  await assert.rejects(reload());
  // First startup and subsequent reads share the same two-file retry.
  const first = verifySesStartup([app], "worker", scoped);
  assert(typeof first === "function");
  const startup = first();
  const rotating = reload();
  proof.sessions.worker = sessionPin(next);
  save(file, proof);
  assert.equal((await startup).accessKeyId, next.accessKeyId);
  assert.equal((await rotating).accessKeyId, next.accessKeyId);
  assert.notEqual(await source.prepare(), initial);
  assert.equal(destroy.mock.callCount(), 1);
  source.close();
  source.close();
  assert.equal(destroy.mock.callCount(), 2);
  assert.equal((await reload()).accessKeyId, next.accessKeyId);
  save(file, {
    ...proof,
    approved: { ...proof.approved, legacyAccessRetired: false },
  });
  await assert.rejects(reload());
  save(file, {
    ...proof,
    nonProduction: { ...proof.nonProduction, accounts: [r.account] },
  });
  assert.throws(() => verifySesStartup([app], "api", env));
  save(file, {
    ...proof,
    nonProduction: { ...proof.nonProduction, testRecipients: [to] },
  });
  assert.throws(() => verifySesStartup([app], "api", env));
  const expired = { ...next, expiresAt: iso(Date.now() - 1000) };
  save(secret, expired);
  save(file, {
    ...proof,
    sessions: { ...proof.sessions, worker: sessionPin(expired) },
  });
  await assert.rejects(reload());
});
test("M4-01 | continuous SES checks sender, purpose, recipient and expiry before the only handoff", async () => {
  const { a, r, to } = candidate();
  const route = {
    type: "ses-production",
    account: r.account,
    version: r.version,
    topic: r.topic,
    queue: r.queue,
    configurationSet: r.configurationSet,
    region: "eu-north-1",
    from: a.from,
  } as const;
  let calls = 0;
  const dest = "other" + to;
  const transport = new SesTransport(route, async (cmd) => {
    calls++;
    assert.deepEqual(cmd.input.Destination, { ToAddresses: [dest] });
    assert.equal(cmd.input.ConfigurationSetName, r.configurationSet);
    return { MessageId: "accepted" };
  });
  const send = transport.sendOnce.bind(transport);
  const mail = {
    from: { address: r.from },
    to: { address: dest },
    attemptId: "a",
    purpose: "alert",
    subject: "Test",
    text: "Test",
    html: "Test",
    tracking: "disabled",
    expiresAt: iso(Date.now() + 120000),
  } as const;
  const signal = new AbortController().signal;
  for (const change of [
    { purpose: "authentication" as const },
    { replyTo: { address: to } },
    { from: { address: to } },
    { to: { address: "a@example.org" } },
    { expiresAt: iso(0) },
    { expiresAt: "invalid" },
  ])
    assert.equal(
      (await send({ ...mail, ...change }, signal)).outcome,
      "not_accepted",
    );
  assert.equal((await send(mail, signal)).outcome, "accepted");
  assert.equal(calls, 1);
});

test("M4-01 | continuous production message survives encrypted queue and reaches one synthetic handoff", async () => {
  const { a, r, to } = candidate("sustained");
  const alias = "notify" + to;
  const [app] = registry([
    {
      ...a,
      route: {
        type: "ses-production",
        account: r.account,
        version: r.version,
        topic: r.topic,
        queue: r.queue,
        configurationSet: r.configurationSet,
        region: "eu-north-1",
        from: a.from,
        aliases: { alerts: [alias] },
      },
    },
  ]);
  assert(app && app.route.type === "ses-production");
  const s = services(app);
  await readyCandidate(app, s);
  await gate(app);
  await intakeHeartbeat(intake, app, 1, true);
  s.body.expiresAt = iso(Date.now() + 300000);
  const destination = "new" + to;
  s.body.to.address = destination;
  await assert.rejects(s.post(), { status: 403 });
  s.body.expectedScope = scope(app);
  await assert.rejects(s.post(), { status: 403 });
  const list = await s.write.templates(s.caller);
  assert(validTemplateList(list));
  const item = list.templates.find((t) => t.locale === s.body.template.locale)!;
  assert.deepEqual(item.senderAddresses, [r.from, alias]);
  const wire = JSON.parse(
    readFileSync("contracts/examples/incident.json", "utf8"),
  );
  wire.to.address = destination;
  wire.expiresAt = s.body.expiresAt;
  wire.sender = { ...item.sender, address: alias };
  const request = submission(wire);
  assert.equal(request.senderAddress, alias);
  for (const addr of [to, alias.toUpperCase(), "foreign@other.com"]) {
    await assert.rejects(
      s.write.submit(
        s.caller,
        { ...request, senderAddress: addr },
        randomToken(),
      ),
      { status: 403 },
    );
  }
  assert.throws(() => submission({ ...wire, senderAddress: alias }));
  assert.throws(() =>
    submission({ ...wire, sender: { ...wire.sender, address: "bad" } }),
  );
  const key = randomToken();
  const msg = await s.write.submit(s.caller, request, key);
  assert.equal((await s.write.submit(s.caller, request, key)).id, msg.id);
  await assert.rejects(
    s.write.submit(s.caller, { ...request, senderAddress: r.from }, key),
    { status: 409 },
  );
  const unavailable = SesTransport.deployed(app.route, async () => {
    throw new Error("Renewal unavailable");
  });
  const usage = async () =>
    (
      await scoped(
        worker,
        app,
        "select state,tries,revision,(select count(*) from hm_ledger where message_id=$1) as attempts from hm_message where id=$1",
        [msg.id],
      )
    )[0];
  const before = await usage();
  assert.equal(before.state, "queued");
  assert.equal(before.attempts, "0");
  for (let i = 0; i < 3; i++) {
    await assert.rejects(
      dispatch(s.send, app, unavailable),
      /Renewal unavailable/,
    );
    assert.deepEqual(await usage(), before);
  }
  const commands: string[] = [];
  const capture = new SesTransport(app.route, async (cmd) => {
    commands.push(...cmd.input.Destination!.ToAddresses!);
    assert.equal(cmd.input.FromEmailAddress, alias);
    return { MessageId: "continuous1" };
  });
  assert(await dispatch(s.send, app, capture));
  assert.deepEqual(commands, [destination]);
  assert.equal(await s.send.claim(app), undefined);
  assert.equal(
    (
      await scoped(worker, app, "select state from hm_message where id=$1", [
        msg.id,
      ])
    )[0].state,
    "submitted",
  );
});
