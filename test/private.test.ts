import { fingerprint } from "../src/platform/plan.js";
import { control } from "../src/access/control.js";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { capacity, estimate } from "../src/storage/accounting.js";
import { protectedFile } from "../src/access/tls.js";
import { databaseBinding, privateDatabase } from "../src/access/keys.js";
import { test } from "node:test";
import { join } from "node:path";
import {
  symlinkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes, X509Certificate } from "node:crypto";
import { get } from "node:https";
import { once } from "node:events";
import { Pool } from "pg";
import assert from "node:assert/strict";
import { Vault } from "../src/access/vault.js";
import { mountedVault } from "../src/access/keys.js";
import {
  verifyRuntime,
  observeConnectionLoss,
} from "../src/access/database.js";
import {
  digest,
  registry,
  scope,
  randomToken,
  type App,
} from "../src/access/registry.js";
import { iso } from "../src/messages/model.js";
import { server } from "./retired/http.js";
import { Traffic } from "../src/api/traffic.js";
import { Store } from "../src/storage/store.js";
import { intakeHeartbeat } from "../src/storage/gate.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import { certificates } from "./tls-fixture.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import {
  legacy,
  api,
  worker,
  intake,
  platform,
  root,
  material,
  vault,
  services,
  scoped,
  gate,
} from "./private-fixture.js";
const tokens = new Map<App, string>();
function fixture(name: string, ses = false) {
  const token = randomToken();
  const app = registry([
    {
      organization: "private-" + name,
      project: "notifier",
      app: "alerts",
      environment: ses ? "staging" : "development",
      enabled: true,
      limitPerMinute: 500,
      recipientLimitPerHour: 500,
      sharedSafety: true,
      capacity: syntheticCapacity,
      from: { alerts: "status@example.org" },
      route: ses
        ? {
            type: "ses-simulator",
            account: "990000000001",
            region: "eu-central-1",
            topic: "events",
            configurationSet: "test",
            queue: "feedback",
          }
        : { type: "sink" },
      credentials: [
        {
          sha256: digest(token),
          scopes: [
            "messages.read",
            "messages.write",
            "messages.cancel",
            "events.read",
          ],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ])[0]!;
  tokens.set(app, token);
  return app;
}
test("M2-05 | split role startup, independent claim, cancellation, lease revocation and epoch fence", async () => {
  await verifyRuntime(api, "api");
  await verifyRuntime(worker, "worker");
  await verifyRuntime(intake, "intake");
  await assert.rejects(verifyRuntime(api, "worker"));
  for (const [db, sql] of [
    [api, "select payload from hm_message"],
    [intake, "select payload from hm_message"],
    [intake, "select * from hm_key"],
    [intake, "select revision from hm_control"],
    [worker, "select * from hm_catalog_revision"],
    [worker, "select hm_publish('{}')"],
    [api, "select * from hm_gate"],
    [worker, "delete from hm_control where false"],
    [worker, "update hm_message set route='test' where false"],
    [intake, "update hm_message set tries=2 where false"],
    [platform, "select * from hm_event"],
    [intake, "select hm_lock_limits('{}')"],
    [api, "select hm_safety('{}',true)"],
  ] as const)
    await assert.rejects(db.query(sql), { code: "42501" });
  const app = fixture("roles");
  const { caller, write, send, post } = services(app);
  await write.ready(app);
  await send.ready(app);
  const cancelled = await post();
  for (const [db, state] of [
    [api, "cancelled"],
    [intake, "delivered"],
  ] as const)
    await assert.rejects(
      scoped(db, app, "update hm_message set state=$1 where id=$2", [
        state,
        cancelled.id,
      ]),
      /Invalid payload transition/,
    );
  assert.equal((await write.cancel(caller, cancelled.id)).state, "cancelled");
  const id = await post();
  await assert.rejects(send.claim(app), { status: 503 });
  await assert.rejects(gate(app, 1, 400), /stale/);
  await gate(app, 1, 0);
  await assert.rejects(send.claim(app), { status: 503 });
  await assert.rejects(gate(app, 1), /Advance/);
  await gate(app, 2);
  await assert.rejects(send.claim(app), { status: 503 });
  const fresh = services(app, vault, 2).send;
  const job = await fresh.claim(app);
  assert(job);
  await fresh.fence(app, job.attemptId);
  await gate(app, 2, 20, false);
  await assert.rejects(fresh.fence(app, job.attemptId), { status: 503 });
  await fresh.settle(app, job, { outcome: "not_accepted", reason: "policy" });
  assert.equal((await write.get(caller, id.id)).state, "failed");
  await gate(app, 3);
  const live = services(app, vault, 3).send;
  const ok = await post();
  assert(await dispatch(live, app, new Sink()));
  assert.equal((await write.get(caller, ok.id)).state, "delivered");
  assert.equal((await write.events(caller, undefined, 100)).items.length, 9);
});
test("M2-05 | a failed pre-send lease check releases only the unsent claim", async (t) => {
  const app = fixture("unsent");
  const { write, send, caller, post } = services(app);
  await write.ready(app);
  await gate(app);
  const message = await post();
  const sink = new Sink();
  const calls = t.mock.method(sink, "sendOnce");
  const check = send.fence.bind(send);
  const fence = t.mock.method(
    send,
    "fence",
    async (a: App, attempt: string) => {
      await gate(a, 1, 20, false);
      return check(a, attempt);
    },
  );
  await assert.rejects(dispatch(send, app, sink), { status: 503 });
  assert.equal(calls.mock.callCount(), 0);
  const attempt = fence.mock.calls[0]!.arguments[1];
  assert.equal((await write.get(caller, message.id)).state, "retry_wait");
  assert.deepEqual(
    await scoped(
      worker,
      app,
      "select tries, attempt is null cleared, payload is not null retained from hm_message where id=$1",
      [message.id],
    ),
    [{ tries: 0, cleared: true, retained: true }],
  );
  const ledger = () =>
    scoped(
      worker,
      app,
      "select attempt,outcome from hm_ledger where message_id=$1 order by created",
      [message.id],
    );
  assert.deepEqual(await ledger(), [{ attempt, outcome: "release" }]);
  await gate(app, 2);
  const resumed = services(app, vault, 2).send;
  assert(await dispatch(resumed, app, sink));
  assert.equal(calls.mock.callCount(), 1);
  assert.equal((await write.get(caller, message.id)).state, "delivered");
  const history = await ledger();
  assert.deepEqual(
    history.map((r) => r.outcome),
    ["release", "debit"],
  );
  assert.notEqual(history[1].attempt, attempt);

  const pending = await post();
  const rejection = Error("fence refused");
  t.mock.method(resumed, "fence", async () => {
    throw rejection;
  });
  await assert.rejects(
    dispatch(resumed, app, sink),
    (err) => err === rejection,
  );
  assert.equal((await write.cancel(caller, pending.id)).state, "cancelled");
  assert.equal(calls.mock.callCount(), 1);
});

test("M2-05 | a sweep before fence rejection releases the hold without replay", async (t) => {
  const app = fixture("swept");
  const { write, send, caller, post } = services(app);
  await write.ready(app);
  await gate(app);
  const m = await post();
  const check = send.fence.bind(send);
  t.mock.method(send, "fence", async (a: App, attempt: string) => {
    await scoped(
      worker,
      a,
      "update hm_message set changed=clock_timestamp()-interval '61 seconds' where attempt=$1",
      [attempt],
    );
    await send.sweep(a);
    assert.equal((await write.get(caller, m.id)).state, "unknown");
    return check(a, attempt);
  });
  await assert.rejects(dispatch(send, app, new Sink()), /Stale dispatch/);
  assert.equal((await write.get(caller, m.id)).state, "failed");
  assert.deepEqual(
    await scoped(
      worker,
      app,
      "select outcome from hm_ledger where message_id=$1",
      [m.id],
    ),
    [{ outcome: "release" }],
  );
  assert.equal(await send.claim(app), undefined);
});

test("M2-05 | intake health expires separately from dispatch and only correlated proof settles", async () => {
  const app = fixture("inbox", true);
  const { caller, write, send, post, inbox } = services(app);
  await write.ready(app);
  await send.ready(app);
  await inbox.ready(app);
  await gate(app);
  const m = await post();
  await assert.rejects(send.claim(app), { status: 503 });
  await intakeHeartbeat(intake, app, 1, true);
  const job = (await send.claim(app))!;
  await intakeHeartbeat(intake, app, 1, false);
  await assert.rejects(send.fence(app, job.attemptId), { status: 503 });
  const e = {
    attemptId: job.attemptId,
    receiptId: "test",
    destination: job.to.address,
    eventKey: "delivery",
    occurredAt: null,
    kind: "delivered" as const,
  };
  assert(await inbox.feedback(app, e));
  assert.equal((await write.get(caller, m.id)).state, "delivered");
  assert(
    await inbox.feedback(app, {
      ...e,
      kind: "complaint",
      eventKey: "complaint",
    }),
  );
  assert.equal((await post()).state, "suppressed");
});
test("M2-06 | stale writers and wrong readers are denied, rotation preserves idempotency and live payload erasure", async () => {
  const app = fixture("rotation");
  const original = services(app);
  await original.write.ready(app);
  const key = randomToken();
  const { id } = await original.post(key);
  const query = "select payload,payload_version from hm_message where id=$1";
  const [before] = await scoped(worker, app, query, [id]);
  assert.equal(before.payload_version, 1);
  const replacement = randomBytes(32);
  const current = new Vault(
    root,
    2,
    new Map([
      [1, material],
      [2, replacement],
    ]),
  );
  const next = services(app, current);
  await assert.rejects(
    services(app, new Vault(root, 2, new Map([[2, replacement]]))).write.ready(
      app,
    ),
    /reader missing/,
  );
  await next.write.ready(app);
  await assert.rejects(original.post(), { status: 503 });
  await assert.rejects(original.send.claim(app), /Stale worker/);
  await assert.rejects(
    services(
      app,
      new Vault(
        root,
        2,
        new Map([
          [1, material],
          [2, randomBytes(32)],
        ]),
      ),
    ).send.ready(app),
    /mismatch/,
  );
  await next.send.sweep(app);
  const [afterRow] = await scoped(worker, app, query, [id]);
  assert.equal(afterRow.payload_version, 2);
  assert.notDeepEqual(afterRow.payload, before.payload);
  const retired = services(
    app,
    new Vault(root, 2, new Map([[2, replacement]])),
  );
  await retired.send.ready(app);
  await retired.write.ready(app);
  assert.equal(
    (await retired.write.submit(retired.caller, original.body, key)).id,
    id,
  );
  await gate(app);
  assert(await dispatch(retired.send, app, new Sink()));
  assert.equal((await scoped(worker, app, query, [id]))[0].payload, null);
  const sibling = { ...app, app: "sibling" };
  await assert.rejects(
    services(
      sibling,
      new Vault(randomBytes(32), 1, new Map([[1, material]])),
    ).write.ready(sibling),
    /Shared safety key/,
  );
});
test("M2-05 M2-06 | private HTTPS binds the workload to its own scope, mounted versions and request ceilings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-mtls-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const file = (name: string) => readFileSync(join(dir, name));
  const path = join(dir, "payload.json");
  writeFileSync(join(dir, "lookup"), root.toString("base64url"), {
    mode: 0o600,
  });
  writeFileSync(
    path,
    JSON.stringify({
      current: 1,
      keys: { "1": material.toString("base64url") },
    }),
    { mode: 0o600 },
  );
  const keys = mountedVault(dir);
  const saved = file("payload.json");
  for (const keys of [
    {},
    { "1": root.toString("base64url") },
    { "1": "short" },
    {
      "1": material.toString("base64url"),
      "2": material.toString("base64url"),
    },
  ]) {
    writeFileSync(path, JSON.stringify({ current: 1, keys }));

    assert.throws(() => mountedVault(dir));
  }
  writeFileSync(path, saved);
  chmodSync(path, 0o644);
  assert.throws(() => mountedVault(dir), /restricted/);
  chmodSync(path, 0o600);
  const app = fixture("tls"),
    other = fixture("foreign");
  app.workload = new X509Certificate(file("client.pem")).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  other.workload = "0".repeat(64);
  const { write } = services(app, keys);
  await write.ready(app);
  await write.ready(other);
  const listener = server([app, other], write, undefined, dir);
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  t.after(() => {
    listener.close();
    listener.closeAllConnections();
  });
  const address = listener.address();
  assert(address && typeof address !== "string");
  let tlsState = {};
  listener.on("secureConnection", (socket) => {
    tlsState = {
      authorized: socket.authorized,
      reused: socket.isSessionReused(),
    };
  });
  const request = (a: App, proof: boolean, oldTls = false) =>
    new Promise<number | undefined>((resolve, reject) => {
      get(
        {
          hostname: "127.0.0.1",
          agent: false,
          port: address.port,
          ...(oldTls ? { maxVersion: "TLSv1.2" as const } : {}),
          path: "/v1/capabilities",
          ca: file("ca.pem"),
          headers: { authorization: "Bearer " + tokens.get(a) },
          ...(proof
            ? { cert: file("client.pem"), key: file("client-key.pem") }
            : {}),
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      ).on("error", reject);
    });
  await assert.rejects(request(app, false));
  await assert.rejects(request(app, true, true));
  const client = new X509Certificate(file("client.pem"));
  const validity = {
    issued: client.validFrom,
    expires: client.validTo,
    duration: Date.parse(client.validTo) - Date.parse(client.validFrom),
  };
  for (const name of ["client.pem", "cert.pem", "ca.pem"]) {
    const cert = new X509Certificate(file(name));
    const now = Date.now();
    assert.ok(
      Date.parse(cert.validFrom) <= now && now < Date.parse(cert.validTo),
      JSON.stringify({ name, from: cert.validFrom, to: cert.validTo, now }),
    );
  }
  assert.ok(validity.duration <= 86400000, JSON.stringify(validity));
  assert.equal(
    await request(other, true),
    403,
    JSON.stringify({
      ...validity,
      ...tlsState,
      checkedAt: new Date().toISOString(),
    }),
  );
  assert.equal(await request(app, true), 200);
  const budget = new Traffic(1, 2, 1);
  const release = budget.acquire("a", 0);
  assert.throws(() => budget.acquire("a", 2), { status: 429 });
  release();
  budget.acquire("a", 2)();
  assert.throws(() => budget.acquire("a", 3), { status: 429 });
  assert.throws(() => budget.acquire("b", 999), { status: 429 });
  budget.acquire("b", 1000)();
});

test("M2-05 | a new epoch needs fresh intake and the inbox can quarantine a retry on late proof", async () => {
  const app = fixture("dispute", true);
  const { caller, write, send, post, inbox } = services(app, vault, 2);
  await write.ready(app);
  await intakeHeartbeat(intake, app, 1, true);
  await gate(app, 2);
  const message = await post();
  await assert.rejects(send.claim(app), { status: 503 });
  await intakeHeartbeat(intake, app, 2, true);
  await assert.rejects(intakeHeartbeat(intake, app, 1, true), /Stale intake/);
  const job = (await send.claim(app))!;
  await send.settle(app, job, { outcome: "not_accepted", reason: "throttled" });
  assert.equal((await write.get(caller, message.id)).state, "retry_wait");
  assert(
    await inbox.feedback(app, {
      attemptId: job.attemptId,
      receiptId: "retry-proof",
      destination: job.to.address,
      eventKey: "retry-proof",
      kind: "delivered",
      occurredAt: null,
    }),
  );
  assert.equal((await write.get(caller, message.id)).state, "unknown");
  assert.equal(await send.claim(app), undefined);
});
test("M2-06 | private sweep rejects clock drift, expires live data and rotates only one page", async () => {
  const app = fixture("page");
  const { write, post } = services(app);
  await write.ready(app);
  const first = await post();
  for (let i = 0; i < 51; i++) await post();
  const next = new Vault(
    root,
    2,
    new Map([
      [1, material],
      [2, randomBytes(32)],
    ]),
  );
  const { write: publisher, send } = services(app, next);
  await publisher.ready(app);
  const oldClock = new Store(
    worker,
    next,
    () => Date.now() + 3600000,
    undefined,
    { role: "worker", epoch: 1 },
  );
  await assert.rejects(oldClock.sweep(app), /Clock drift/);
  await scoped(
    legacy,
    app,
    "update hm_message set deadline=clock_timestamp()-interval '1 ms' where id=$1",
    [first.id],
  );
  const counts = () =>
    scoped(
      worker,
      app,
      `select count(*) filter(where state='expired' and payload is null)::int expired,
  count(*) filter(where payload_version=1 and payload is not null)::int remaining,
  count(*) filter(where payload_version=2)::int rotated from hm_message`,
    );
  await send.sweep(app);
  assert.deepEqual((await counts())[0], {
    expired: 1,
    remaining: 1,
    rotated: 50,
  });
  await send.sweep(app);
  assert.deepEqual((await counts())[0], {
    expired: 1,
    remaining: 0,
    rotated: 51,
  });
});

test(
  "M2-05 | separate mounted API and worker processes serve only their leased sink",
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "hc-offline-"));
    const app = fixture("process");
    const { post, write, caller } = services(app);
    const file = (name: string) => readFileSync(join(dir, name));
    const save = (name: string, data: string) =>
      writeFileSync(join(dir, name), data, { mode: 0o600 });
    const stops: (() => Promise<void>)[] = [];
    t.after(async () => {
      try {
        await Promise.all(stops.map((stop) => stop()));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
    certificates(dir);
    app.workload = new X509Certificate(file("client.pem")).fingerprint256
      .replaceAll(":", "")
      .toLowerCase();
    save("registry", JSON.stringify([app]));
    save("database", "postgres://db@example.org/mail");
    assert.throws(() => privateDatabase(dir));
    save("database", "postgres://db@example.org/mail?sslmode=verify-full");
    assert(privateDatabase(dir).endsWith("verify-full"));
    for (const mode of ["api", "worker"] as const) {
      mkdirSync(join(dir, mode));
      save(mode + "/lookup", root.toString("base64url"));
      save(
        mode + "/payload.json",
        JSON.stringify({
          current: 1,
          keys: { "1": material.toString("base64url") },
        }),
      );
      save(
        mode + "/database",
        process.env["HC_" + mode.toUpperCase() + "_DB"]!,
      );
    }
    for (const override of [
      { HC_PORT: "65536" },
      { HC_EPOCH: "0" },
      { HC_MODE: "all" },
      { HC_MODE: "intake" },
      { HC_MASTER: "unexpected" },
    ]) {
      const failed = spawnSync(
        process.execPath,
        ["dist/test/retired/main.js"],
        {
          env: {
            HC_PRIVATE: "yes",
            HC_REGISTRY: join(dir, "registry"),
            HC_MODE: "api",
            HC_SECRETS_DIR: join(dir, "api"),
            HC_API_TLS_DIR: dir,
            HC_PORT: "0",
            HC_EPOCH: "1",
            ...override,
          },
          encoding: "utf8",
          timeout: 10000,
        },
      );
      assert.equal(failed.status, 1);
      assert.match(failed.stderr, /startup failed/);
      assert(!failed.stderr.includes("unexpected"));
    }
    assert.deepEqual(await scoped(api, app, "select scope from hm_stream"), []);
    const run = (role: "api" | "worker") => {
      const proc = spawn(process.execPath, ["dist/test/retired/main.js"], {
        env: {
          HC_PRIVATE: "yes",
          HC_REGISTRY: join(dir, "registry"),
          HC_MODE: role,
          HC_PORT: "0",
          HC_EPOCH: "1",
          HC_SECRETS_DIR: join(dir, role),
          ...(role === "api" ? { HC_API_TLS_DIR: dir } : {}),
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const done = once(proc, "exit");
      let error = false;
      proc.stderr.on("data", () => {
        error = true;
      });
      stops.push(async () => {
        proc.kill("SIGTERM");
        const [code] = await done;
        assert.equal(code, 0);
        assert(!error);
      });
      return proc;
    };
    const service = run("api");
    const [line] = await once(service.stdout, "data", {
      signal: AbortSignal.timeout(20000),
    });
    const port = Number(String(line).match(/127\.0\.0\.1:(\d+)/)?.[1]);
    assert(port > 0);
    const status = await new Promise<number | undefined>((resolve, reject) => {
      get(
        {
          hostname: "127.0.0.1",
          port,
          path: "/v1/capabilities",
          agent: false,
          ca: file("ca.pem"),
          cert: file("client.pem"),
          key: file("client-key.pem"),
          headers: { authorization: "Bearer " + tokens.get(app) },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      ).on("error", reject);
    });
    assert.equal(status, 200);
    const m = await post();
    await gate(app);
    run("worker");
    for (let i = 0; i < 100; i++) {
      const result = await write.get(caller, m.id);
      if (result.state === "delivered") return;
      await pause(75);
    }
    assert.fail("No sink confirmation");
  },
);

test("M2-05 | stale route cannot consume newer work, pause and claim age fence the last call", async () => {
  const app = fixture("oldroute");
  const { write, send, post, caller } = services(app, vault, 2);
  await write.ready(app);
  const m = await post();
  await gate(app, 2);
  const prior = { ...app, route: fixture("oldses", true).route };
  const stale = services(prior).send;
  await stale.ready(prior);
  await assert.rejects(stale.claim(prior), { status: 503 });
  assert.deepEqual(await write.get(caller, m.id), m);
  assert.equal(
    (await scoped(worker, app, "select count(*)::int n from hm_ledger"))[0].n,
    0,
  );
  assert(await dispatch(send, app, new Sink()));
  const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  try {
    await post();
    const next = (await send.claim(app))!;
    await control(operator, [app], ["pause", scope(app), "0", "TEST-1"]);
    await assert.rejects(send.fence(app, next.attemptId), { status: 503 });
    await control(operator, [app], ["resume", scope(app), "1", "TEST-2"]);
    await send.fence(app, next.attemptId);
    await scoped(
      worker,
      app,
      "update hm_message set changed=clock_timestamp()-interval '11 seconds' where attempt=$1",
      [next.attemptId],
    );
    await assert.rejects(send.fence(app, next.attemptId), /Stale dispatch/);
  } finally {
    await operator.end();
  }
});

for (const phase of ["before", "after"])
  test(
    "M2-05 | proof on a released attempt " +
      phase +
      " the single transport fence",
    async (t) => {
      const app = fixture("late-" + phase, true);
      const { write, send, post, inbox } = services(app);
      await write.ready(app);
      await gate(app);
      await intakeHeartbeat(intake, app, 1, true);
      const m = await post();
      const first = (await send.claim(app))!;
      await send.settle(app, first, {
        outcome: "not_accepted",
        reason: "throttled",
      });
      await scoped(
        worker,
        app,
        "update hm_message set due=clock_timestamp() where id=$1",
        [m.id],
      );
      const proof = async () =>
        assert(
          await inbox.feedback(app, {
            attemptId: first.attemptId,
            receiptId: "proven",
            destination: first.to.address,
            eventKey: "prior",
            kind: "delivered",
            occurredAt: null,
          }),
        );
      const check = send.fence.bind(send);
      const fence = t.mock.method(
        send,
        "fence",
        async (a: App, attempt: string) => {
          if (phase === "before") await proof();
          const result = await check(a, attempt);
          if (phase === "after") await proof();
          return result;
        },
      );
      const sink = new Sink();
      const calls = t.mock.method(
        sink,
        "sendOnce",
        async () => ({ outcome: "not_accepted", reason: "throttled" }) as const,
      );
      if (phase === "before")
        await assert.rejects(dispatch(send, app, sink), /Stale dispatch/);
      else assert(await dispatch(send, app, sink));
      assert.equal(fence.mock.callCount(), 1);
      assert.equal(calls.mock.callCount(), phase === "before" ? 0 : 1);
      assert.equal(
        (await write.get(services(app).caller, m.id)).state,
        "unknown",
      );
      assert.equal(await send.claim(app), undefined);
      assert.deepEqual(
        await scoped(
          worker,
          app,
          "select reason from hm_review where attempt=$1",
          [first.attemptId],
        ),
        [{ reason: "settlement" }],
      );
    },
  );

test("M2-06 | private readers migrate legacy version zero without changing identity", async () => {
  const app = fixture("zero");
  const old = new Store(legacy, new Vault(root));
  const { write, send, caller, body } = services(app);
  await old.ready(app);
  const key = randomToken();
  const m = await old.submit(caller, body, key);
  await write.ready(app);
  await send.ready(app);
  await send.sweep(app);
  assert.equal((await write.submit(caller, body, key)).id, m.id);
  assert.equal(
    (
      await scoped(
        worker,
        app,
        "select payload_version from hm_message where id=$1",
        [m.id],
      )
    )[0].payload_version,
    1,
  );
  await gate(app);
  assert(await dispatch(send, app, new Sink()));
});

test("M2-05 | all six operations advertise process backpressure with Retry-After", async (t) => {
  const app = fixture("traffic");
  const { write } = services(app);
  await write.ready(app);
  const http = server([app], write, undefined, undefined, new Traffic(1, 0, 1));
  t.after(() => {
    http.close();
    http.closeAllConnections();
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = http.address();
  assert(address && typeof address !== "string");
  for (const [verb, path] of [
    ["GET", "capabilities"],
    ["GET", "templates"],
    ["GET", "events"],
    ["GET", "messages/msg_0123456789abcdef"],
    ["POST", "messages"],
    ["POST", "messages/msg_0123456789abcdef/cancel"],
  ] as const) {
    const response: Response = await fetch(
      "http://127.0.0.1:" + address.port + "/v1/" + path,
      { method: verb, headers: { authorization: "Bearer " + tokens.get(app) } },
    );
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), "1");
    assert.equal(
      ((await response.json()) as { code: string }).code,
      "throttled",
    );
  }
});

test("M2-05 | renewal cannot reopen a concurrent revoke, previous intake still correlates after cutover", async () => {
  const app = fixture("cutover", true);
  const { write, post, send, inbox, caller } = services(app);
  await write.ready(app);
  await gate(app);
  await intakeHeartbeat(intake, app, 1, true);
  const m = await post();
  const first = (await send.claim(app))!;
  await send.settle(app, first, { outcome: "unknown", reason: "timeout" });
  const [, stop] = await Promise.allSettled([
    gate(app),
    gate(app, 1, 1, false),
  ]);
  assert.equal(stop.status, "fulfilled");
  assert.equal(
    (await scoped(platform, app, "select enabled from hm_gate"))[0].enabled,
    false,
  );
  const moved = structuredClone(app);
  if (moved.route.type !== "ses-simulator") assert.fail();
  moved.route.queue = "another";
  await gate(moved, 2);
  await intakeHeartbeat(intake, moved, 2, true);
  await intakeHeartbeat(intake, app, 1, true);
  const fresh = services(moved, vault, 2);
  assert.equal(await fresh.send.claim(moved), undefined);
  assert(
    await inbox.feedback(app, {
      attemptId: first.attemptId,
      receiptId: "old-route",
      destination: first.to.address,
      eventKey: "old-route",
      kind: "delivered",
      occurredAt: null,
    }),
  );
  assert.equal((await write.get(caller, m.id)).state, "delivered");
});

test("M2-06 | primary time owns expiry inside the allowed skew", async () => {
  const app = fixture("skew");
  const { write, post, caller } = services(app);
  await write.ready(app);
  const m = await post();
  await gate(app);
  const fast = new Store(worker, vault, () => Date.now() + 1900, undefined, {
    role: "worker",
    epoch: 1,
  });
  await scoped(
    legacy,
    app,
    "update hm_message set deadline=clock_timestamp()+interval '1500 milliseconds' where id=$1",
    [m.id],
  );
  await fast.sweep(app);
  assert.equal((await write.get(caller, m.id)).state, "queued");
  assert(await dispatch(fast, app, new Sink()));
  assert.equal((await write.get(caller, m.id)).state, "delivered");
});

test("M2c-08 | only private API publishes a catalog and a withdrawn generation fences old workers", async () => {
  const entry = (
    JSON.parse(readFileSync("contracts/catalog/examples.json", "utf8")) as App[]
  ).find((a) => a.project === "uptimefinch")!;
  const profile = fixture("editions");
  const app = registry([
    {
      ...entry,
      organization: profile.organization,
      catalog: {
        ...entry.catalog!,
        scope: scope({ ...entry, organization: profile.organization }),
        products: entry.catalog!.products.map((p) => ({
          ...p,
          owner: scope({ ...entry, organization: profile.organization }),
        })),
      },
      credentials: profile.credentials,
      workload: "a".repeat(64),
    },
  ])[0]!;
  const { write, post, send, caller } = services(app);
  await write.ready(app);
  await send.ready(app);
  await gate(app);
  const m = await post();
  const closed = structuredClone(app);
  closed.catalog!.generation++;
  closed.catalog!.grants = [];
  await assert.rejects(send.ready(closed), { status: 503 });
  await write.ready(closed);
  await assert.rejects(send.claim(app), { status: 503 });
  await send.ready(closed);
  assert.equal(await send.claim(closed), undefined);
  assert.equal((await write.get(caller, m.id)).state, "failed");
});

test("M2-05 M2b-09 | connection loss between queries is observed, discarded and recoverable", async () => {
  const pool = new Pool({ connectionString: process.env.HC_DB!, max: 1 });
  let errors = 0;
  observeConnectionLoss(pool, () => {
    errors++;
  });
  const c = await pool.connect();
  try {
    await c.query("begin");
    const {
      rows: [{ pid }],
    } = await c.query("select pg_backend_pid() pid");
    const ended = once(c, "end", { signal: AbortSignal.timeout(5000) }).catch(
      () => {},
    );
    await legacy.query("select pg_terminate_backend($1)", [pid]);
    await ended;
    assert(errors > 0);
    await assert.rejects(c.query("select 1"));
  } finally {
    c.release(true);
  }
  try {
    assert.equal((await pool.query("select 1")).rowCount, 1);
  } finally {
    await pool.end();
  }
});

test("M2-03 | database validates published route, price, time, message and settlement authority", async () => {
  const app = fixture("reserve");
  const { post, write, send } = services(app);
  await write.ready(app);
  await gate(app);
  const m = await post();
  const { limits, tariff } = capacity(app, app.from.alerts!)!;
  const price = estimate(tariff, 1025);
  const reserve = (
    options: {
      bytes?: number;
      charge?: number;
      category?: string;
      time?: Date;
      msg?: string;
      policy?: unknown;
      rate?: unknown;
    } = {},
  ) =>
    scoped(worker, app, "select hm_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      scope(app),
      randomToken(),
      options.msg ?? m.id,
      options.category ?? "alerts",
      options.time ?? new Date(),
      options.policy ?? limits,
      options.rate ?? tariff,
      options.bytes ?? 1025,
      options.charge ?? price,
    ]);
  await assert.rejects(
    scoped(
      intake,
      app,
      "update hm_message set payload=decode('ff','hex') where id=$1",
      [m.id],
    ),
    /payload/,
  );
  await assert.rejects(
    scoped(worker, app, "delete from hm_message where id=$1", [m.id]),
    /retention/,
  );
  await assert.rejects(reserve({ bytes: 1024 }), /dispatch cost/);
  await assert.rejects(reserve({ charge: price - 1 }), /dispatch cost/);
  await assert.rejects(
    reserve({ rate: { ...tariff, revision: "other" } }),
    /dispatch cost/,
  );
  await assert.rejects(reserve({ category: "accounts" }), /capacity binding/);
  await assert.rejects(reserve({ msg: "missing" }), /dispatch attempt/);
  await assert.rejects(
    reserve({ time: new Date(Date.now() - 60000) }),
    /dispatch time/,
  );
  await assert.rejects(reserve({ policy: {} }), /capacity binding/);
  const job = (await send.claim(app))!;
  await assert.rejects(reserve(), /dispatch attempt/);
  await assert.rejects(
    scoped(intake, app, "select hm_resolve($1,$2,'release',now())", [
      scope(app),
      job.attemptId,
    ]),
    /Only dispatch/,
  );
  await assert.rejects(
    scoped(worker, app, "select hm_resolve($1,'missing','release',now())", [
      scope(app),
    ]),
    { code: "P0002" },
  );
  await send.releaseUnsent(app, job.attemptId);
});

test("M2-06 | restricted mounts, per-scope intake material and database bindings", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-secret-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const path = join(dir, "intake.json");
  const s = scope(fixture("mount"));
  writeFileSync(path, JSON.stringify({ [s]: vault.intakeMaterial(s) }), {
    mode: 0o600,
  });
  const broken = vault.intakeMaterial(s);
  broken.recipient = vault.intakeMaterial("other").recipient;
  assert.throws(() => Vault.forIntake({ [s]: broken }), /Intake key mismatch/);
  const keys = mountedVault(dir, true);
  assert.equal(
    keys.recipient(s, "a@example.org"),
    vault.recipient(s, "a@example.org"),
  );
  assert.throws(() => keys.cursor(s, "0"));
  assert.throws(() => keys.verifier(s, 0));
  assert.throws(() => keys.recipient("other", "a@example.org"));
  symlinkSync(path, join(dir, "lookup"));
  assert.throws(() => protectedFile(join(dir, "lookup")), { code: "ELOOP" });
  assert.throws(() => mountedVault(dir));
  assert.throws(() => protectedFile(path, 10));
  chmodSync(dir, 0o777);
  assert.throws(() => protectedFile(path), /restricted/);
  chmodSync(dir, 0o700);
  chmodSync(path, 0o644);
  assert.throws(() => mountedVault(dir, true), /restricted/);
  for (const value of [
    "postgres://db@example.org/mail",
    "postgres://db@example.org/mail?sslmode=require",
    "postgres://db@example.org/mail?sslmode=verify-full&sslmode=disable",
    "postgres://db@127.0.0.1/mail?host=remote",
  ])
    assert.throws(() => databaseBinding(value));
});

test("M2-05 | original fence failure survives failed cleanup and retains the hold", async (t) => {
  const app = fixture("abort-cleanup");
  const { write, send, post } = services(app);
  await write.ready(app);
  await gate(app);
  const m = await post();
  const reason = Error("fence refused");
  t.mock.method(send, "fence", async () => {
    throw reason;
  });
  t.mock.method(send, "releaseUnsent", async () => {
    throw Error("database unavailable");
  });
  const sink = new Sink();
  const calls = t.mock.method(sink, "sendOnce");
  await assert.rejects(dispatch(send, app, sink), (err) => err === reason);
  assert.equal(calls.mock.callCount(), 0);
  assert.deepEqual(
    await scoped(
      worker,
      app,
      "select outcome from hm_ledger where message_id=$1",
      [m.id],
    ),
    [{ outcome: null }],
  );
});

test("M2-04 | a verified late complaint survives a pre-ledger delivery", async () => {
  const app = fixture("legacy-proof");
  const { write, caller, post, inbox, body } = services(app);
  await write.ready(app);
  const m = await post();
  await scoped(
    legacy,
    app,
    "update hm_message set state='delivered',attempt='prior',receipt='legacy',payload=null where id=$1",
    [m.id],
  );
  assert(
    await inbox.feedback(app, {
      attemptId: "prior",
      receiptId: "legacy",
      destination: body.to.address,
      kind: "complaint",
      occurredAt: null,
      eventKey: "historical",
    }),
  );
  assert.equal((await write.get(caller, m.id)).state, "complained");
  assert.equal((await post()).state, "suppressed");
  assert.deepEqual(await scoped(worker, app, "select reason from hm_review"), [
    { reason: "settlement" },
  ]);
  assert.deepEqual(
    await scoped(worker, app, "select attempt from hm_ledger"),
    [],
  );
});

test("M2-06 | corrupt ciphertext does not undo rotation of healthy rows", async () => {
  const app = fixture("corrupt-rotation");
  const { post, write } = services(app);
  await write.ready(app);
  const bad = await post();
  const good = await post();
  await scoped(
    worker,
    app,
    "update hm_message set payload=decode('01','hex') where id=$1",
    [bad.id],
  );
  const newer = services(
    app,
    new Vault(
      root,
      2,
      new Map([
        [1, material],
        [2, randomBytes(32)],
      ]),
    ),
  );
  await newer.write.ready(app);
  await assert.rejects(newer.send.sweep(app), /Incomplete payload rotation/);
  assert.deepEqual(
    await scoped(
      worker,
      app,
      "select id,payload_version from hm_message order by payload_version",
    ),
    [
      { id: bad.id, payload_version: 1 },
      { id: good.id, payload_version: 2 },
    ],
  );
});

test("M2-05 | profile withdrawal fences the previous grant without losing its hold history", async () => {
  const app = fixture("removed");
  const { post, send, write } = services(app);
  await write.ready(app);
  await gate(app);
  await post();
  const job = (await send.claim(app))!;
  const changed = { ...app, from: { accounts: "accounts@example.org" } };
  await write.ready(changed);
  await assert.rejects(send.fence(app, job.attemptId), /Stale dispatch/);
  await send.releaseUnsent(app, job.attemptId);
  await assert.rejects(send.claim(app), /capacity binding/);
  assert.deepEqual(await scoped(worker, app, "select outcome from hm_ledger"), [
    { outcome: "release" },
  ]);
  await write.ready(app);
  assert(await dispatch(send, app, new Sink()));
});

test("M1-05 | mixed legacy environment stops before loading credentials in every process", async () => {
  const { spawnSync } = await import("node:child_process");
  for (const entry of ["main", "operator"])
    for (const mode of ["all", "worker", "api", "intake"]) {
      const result = spawnSync(
        process.execPath,
        ["dist/src/" + entry + ".js"],
        {
          env: { HC_MODE: mode, HM_OBSERVABILITY: "must-never-appear" },
          timeout: 10000,
          encoding: "utf8",
        },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Legacy environment rejected/);
      assert.doesNotMatch(result.stderr, /must-never-appear/);
      if (entry === "operator") break;
    }
});

test("M4d-06 | signed binding excludes mismatched, retired and stale credentials", async () => {
  const { installBinding, publishBinding, matchPeer, notificationApproval } =
    await import("../src/access/binding.js");
  const { fingerprint } = await import("../src/platform/plan.js");
  const { sign, generateKeyPairSync } = await import("node:crypto");
  const { canonicalize } = await import("json-canonicalize");
  const key = () => generateKeyPairSync("ed25519");
  const root = key(),
    issuer = key();
  const publicKey = (k: typeof root) =>
    k.publicKey.export({ format: "pem", type: "spki" }).toString();
  const signed = (k: typeof root, x: unknown) =>
    sign(null, Buffer.from(canonicalize(x)), k.privateKey).toString(
      "base64url",
    );
  const app = fixture("pair");
  const current = app.credentials[0]!;
  current.scopes = ["messages.write"];
  const prior = { ...current, sha256: digest(randomToken()) };
  const read = {
    ...current,
    sha256: digest(randomToken()),
    scopes: ["messages.read" as const],
  };
  app.credentials.push(prior, read);
  const trust = digest("test-root"),
    peer = digest("peer");
  app.workload = peer;
  const { write, caller, body } = services(app);
  await write.ready(app);
  const now = Date.now();
  const policy = {
    registry: fingerprint(app),
    scope: scope(app),
    epoch: 1,
    revision: 1,
    proposal: digest("proposal"),
    trust,
    mode: "check",
    validUntil: iso(now + 3600000),
    issuer: fingerprint(
      issuer.publicKey
        .export({ type: "spki", format: "der" })
        .toString("base64"),
    ),
  };
  const earlier = { credential: prior.sha256, certificate: digest("old") };
  const latest: {
    credential: string;
    certificate: string;
    extra?: { credential: string; certificate: string }[];
  } = {
    credential: current.sha256,
    certificate: peer,
    extra: [{ credential: read.sha256, certificate: digest("reader") }],
  };
  const overlap = { ...earlier, until: iso(now + 300000) };
  function proof(generation: number, pair = latest, previous?: typeof overlap) {
    const leaf = {
      policy: fingerprint(policy),
      generation,
      notBefore: iso(now - 1000),
      expires: iso(now + (generation === 1 ? 400000 : 1200000)),
      ...pair,
      ...(previous ? { previous } : {}),
    };
    return {
      policy,
      approval: signed(root, policy),
      leaf,
      signature: signed(issuer, leaf),
    };
  }
  const load = (record: ReturnType<typeof proof>) =>
    installBinding(app, record, publicKey(root), publicKey(issuer), 1, trust);
  // M6-04 reserves capacity for an independent relay without displacing
  // any of the five product rights, including the product's pull reader.
  const { batchEnabled } = await import("../src/api/batch.js");
  const exercise = (
    relay: boolean,
    reader: boolean,
    secondRelay = false,
    previous = false,
  ) => {
    const keys = (
      [
        "messages.write",
        "messages.read",
        "messages.cancel",
        secondRelay ? "events.read" : "templates.manage",
        reader ? "events.read" : "messages.write",
        "events.read",
      ] as const
    ).map((right, i) => ({
      ...current,
      sha256: digest(randomToken()),
      apiVersion: 2 as const,
      scopes: [right],
      ...(i === 0 ? { batch: true as const } : {}),
      ...(secondRelay && i === 3 ? { notifications: digest("second") } : {}),
      ...(relay && i === 5 ? { notifications: digest("target") } : {}),
    }));
    const full = { ...app, credentials: previous ? [...keys, prior] : keys };
    const previousPin = policy.registry;
    policy.registry = fingerprint(full);
    const pairs = keys.map((k) => ({
      credential: k.sha256,
      certificate: peer,
    }));
    try {
      const group = { ...pairs[0]!, extra: pairs.slice(1) };
      installBinding(
        full,
        previous
          ? proof(2, earlier, { ...group, until: overlap.until })
          : proof(1, group),
        publicKey(root),
        publicKey(issuer),
        1,
        trust,
      );
      const relayCaller = { app: full, key: keys[5]! };
      assert.ok(matchPeer(relayCaller, peer, now));
      assert.equal(notificationApproval(relayCaller), null);
      assert.equal(batchEnabled({ app: full, key: keys[0]! }), false);
    } finally {
      policy.registry = previousPin;
    }
  };
  exercise(true, true, false, true);
  assert.throws(() => exercise(false, true, false, true), /five product slots/);
  assert.throws(
    () => exercise(true, false, false, true),
    /independent product reader/,
  );
  exercise(true, true, true);
  exercise(true, true);
  assert.throws(() => exercise(false, true), /five product slots/);
  assert.throws(() => exercise(true, false), /independent product reader/);
  const first = proof(1, earlier);
  const pinned = fingerprint(
    root.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  );
  const check = (pin: string, at: number) =>
    installBinding(app, first, publicKey(root), publicKey(issuer), 1, trust, {
      expectedRoot: pin,
      now: at,
    });
  assert.throws(() => check(digest("wrong"), now), /Binding mismatch/);
  assert.throws(
    () => check(pinned, Date.parse(first.leaf.expires)),
    /Binding mismatch/,
  );
  assert.throws(() => check(pinned, now - 2000), /Binding mismatch/);
  current.batch = true;
  assert.throws(() => check(pinned, now), /Binding mismatch/);
  delete current.batch;
  assert.equal(check(pinned, now).root, pinned);

  assert.throws(() => load(proof(1, latest, overlap)), /Invalid overlap/);
  for (const extra of [
    { credential: prior.sha256, certificate: peer },
    { credential: read.sha256, certificate: earlier.certificate },
  ])
    assert.throws(
      () => load(proof(2, { ...latest, extra: [extra] }, overlap)),
      /Invalid overlap/,
    );
  assert.throws(
    () => load({ ...first, approval: "invalid" }),
    /Invalid authority/,
  );
  assert.throws(
    () => load({ ...first, signature: "invalid" }),
    /Invalid authority/,
  );
  load(first);
  const oldClient = { app, key: prior, peer: earlier.certificate };
  await assert.rejects(write.describe(oldClient));
  await assert.rejects(publishBinding(api, app));
  await publishBinding(platform, app);
  await publishBinding(platform, app);
  await write.describe(oldClient);
  await assert.rejects(write.ready(structuredClone(app)));
  load(proof(2, latest, { ...overlap, until: iso(now + 500000) }));
  await assert.rejects(publishBinding(platform, app), /Unapproved overlap/);
  load(proof(2, latest, { ...overlap, certificate: digest("other") }));
  await assert.rejects(publishBinding(platform, app), /Unapproved overlap/);
  policy.revision = 2;
  load(proof(2, latest, overlap));
  await assert.rejects(publishBinding(platform, app), /Unapproved overlap/);
  policy.revision = 1;
  load(proof(2, latest, overlap));
  const client = { ...caller, peer };
  assert.equal(matchPeer(client, digest("old"), now), false);
  assert.equal(matchPeer(oldClient, peer, now), false);
  assert.equal(matchPeer(oldClient, digest("old"), now), true);
  assert.equal(matchPeer(oldClient, digest("old"), now + 300000), false);
  await assert.rejects(write.describe(client));
  await publishBinding(platform, app);
  await write.describe(oldClient);
  const reader = { ...client, key: read, peer: digest("reader") };
  await write.describe(reader);
  const opPool = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  const { credentialId } = await import("../src/access/control.js");
  try {
    const req = ["probe", scope(app), "0", "LAB-5", credentialId(read.sha256)];
    await assert.rejects(
      control(
        opPool,
        [{ ...app, limitPerMinute: app.limitPerMinute! - 1 }],
        req,
      ),
    );
    await control(opPool, [app], req);
  } finally {
    await opPool.end();
  }
  const opened = await write.probe(reader, "pending", false);
  await assert.rejects(write.describe({ ...client, key: read }));
  await write.describe(client);
  assert.deepEqual((await write.templates(client)).templates, []);
  await assert.rejects(write.submit(client, body, randomToken()), {
    status: 403,
  });
  await assert.rejects(write.get(client, "unknown"), { status: 403 });
  await assert.rejects(write.events(client, undefined, 1), { status: 403 });
  await assert.rejects(
    write.describe({ ...client, app: structuredClone(app) }),
  );
  load(proof(3, latest, overlap));
  await assert.rejects(publishBinding(platform, app), /Unapproved overlap/);
  load(proof(3, earlier));
  await assert.rejects(
    publishBinding(platform, app),
    /Stale access generation/,
  );
  policy.revision = 2;
  load(proof(3, latest));
  await publishBinding(platform, app);
  await assert.rejects(write.probe(reader, opened.id, false), { status: 409 });
  await write.describe(client);
  await assert.rejects(write.describe(oldClient));
  policy.revision = 1;
  load(proof(4, latest));
  await assert.rejects(
    publishBinding(platform, app),
    /Stale access generation/,
  );
  load(first);
  await assert.rejects(publishBinding(platform, app));
  await assert.rejects(write.describe(oldClient));
});

test("M4d-11 | stop fences a healthy pending handoff and survives new service instances", async (t) => {
  const app = fixture("stop-test");
  app.workload = digest(randomToken());
  const { write, send, post, caller } = services(app);
  const db = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(() => db.end());
  await write.ready(app);
  await send.ready(app);
  await gate(app);
  const m = await post();
  await write.get(caller, m.id);
  const job = await send.claim(app);
  assert(job);
  await send.fence(app, job.attemptId);
  const stopped = await control(db, [app], ["stop", scope(app), "0", "LAB-1"]);
  assert.equal(stopped.stopped, true);
  await assert.rejects(send.fence(app, job.attemptId), { status: 503 });
  await send.releaseUnsent(app, job.attemptId);
  const fresh = services(app);
  await assert.rejects(fresh.write.get(caller, m.id), { status: 401 });
  assert.equal(await fresh.send.claim(app), undefined);
  const [row] = await scoped(
    worker,
    app,
    "select m.state,m.payload is not null retained,l.outcome from hm_message m join hm_ledger l on l.scope=m.scope and l.message_id=m.id where m.scope=$1 and m.id=$2",
    [scope(app), m.id],
  );
  assert(row.retained);
  assert.equal(row.outcome, "release");
  assert(["queued", "retry_wait"].includes(row.state));
});

// Exercise the production witness guard on a disposable DB without a provider.
test("M4d-12 | access checks persist across pool replacement until reconciliation", async (t) => {
  const app = { ...fixture("witness"), environment: "production" as const };
  const db = new Pool({ connectionString: process.env.HC_API_DB!, maxUses: 1 });
  const before = process.env.HC_ACCESS_WITNESS;
  t.after(async () => {
    if (before === undefined) delete process.env.HC_ACCESS_WITNESS;
    else process.env.HC_ACCESS_WITNESS = before;
    await db.end();
  });
  const create = () =>
    new Store(db, vault, Date.now, undefined, { role: "api", epoch: 1 });
  const store = create();
  const empty = fingerprint({
    scope: scope(app),
    head: null,
    revision: null,
    stopped: null,
  });
  process.env.HC_ACCESS_WITNESS = empty;
  await store.ready(app, true);
  await assert.rejects(store.ready(app, true), /already initialized/);
  process.env.HC_ACCESS_WITNESS = fingerprint("stale");
  await assert.rejects(store.ready(app), /reconcile/i);
  process.env.HC_ACCESS_WITNESS = empty;
  await assert.rejects(store.ready(app), /reconcile/i);
  await create().ready(app);
});

test("M4f-06 | first provider activation probes every promoted slot, never a retiring slot", async (t) => {
  const { requireActivation } = await import("../src/access/binding.js");
  const { certificateId, credentialId } =
    await import("../src/access/control.js");
  const app = fixture("activation");
  await services(app).write.ready(app);
  const name = scope(app);
  const db = await platform.connect();
  t.after(async () => {
    await db.query("rollback");
    db.release();
  });
  await db.query("begin");
  await db.query("select set_config('hodeconnect.scope',$1,true)", [name]);
  const primary = { credential: digest("first"), certificate: digest("next") };
  const extra = {
    credential: digest("reader"),
    certificate: primary.certificate,
  };
  const policy = {
    scope: name,
    epoch: 1,
    registry: fingerprint(app),
    trust: digest("authority"),
    issuer: digest("issuer"),
    proposal: digest("proposal"),
    validUntil: iso(Date.now() + 60000),
    revision: 1,
    mode: "active" as const,
  };
  const role = digest("owner");
  const candidate = {
    policy,
    leaf: {
      ...primary,
      extra: [extra],
      generation: 2,
      policy: fingerprint(policy),
      notBefore: iso(Date.now() - 1000),
      expires: policy.validUntil,
    },
    root: role,
    digest: digest("candidate"),
    approval: "",
    signature: "",
  };
  const expectChecks = () =>
    assert.rejects(requireActivation(db, candidate), /Fresh per-identity/);
  await expectChecks();
  const slots = [primary, extra].map((x) => ({
    key: credentialId(x.credential),
    certificate: certificateId(x.certificate),
  }));
  const insert = async (gen: number, mode: string) =>
    scoped(
      platform,
      app,
      `insert into hm_binding(scope,generation,digest,pair,epoch,revision,proposal,expires,mode,authority,route,identities,identity_context,registry,flexible,provider_observed,continuity)
    values($1,$2,$3,$4,1,1,$5,clock_timestamp()+interval '1 minute',$6,$7,'ses-production',$8,$9,$10,true,statement_timestamp(),$7)`,
      [
        name,
        gen,
        digest("record" + gen),
        fingerprint({ ...primary, extras: [extra] }),
        policy.proposal,
        mode,
        fingerprint(policy),
        JSON.stringify(
          mode === "check"
            ? [
                ...slots,
                {
                  key: digest("retired"),
                  certificate: digest("prior"),
                  until: policy.validUntil,
                },
              ]
            : slots,
        ),
        fingerprint({
          registry: policy.registry,
          trust: policy.trust,
          issuer: policy.issuer,
          root: role,
        }),
        policy.registry,
      ],
    );
  await insert(1, "check");
  await assert.rejects(insert(2, "active"), /Fresh per-identity/);
  const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(() => operator.end());
  for (const item of slots) {
    await expectChecks();
    await scoped(
      operator,
      app,
      "insert into hm_probe(scope,generation,credential,certificate) values ($1,1,$2,$3)",
      [name, item.key, item.certificate],
    );
    for (const field of ["opened", "completed"]) {
      await expectChecks();
      await scoped(
        api,
        app,
        `update hm_probe set ${field}=clock_timestamp() where scope=$1 and credential=$2`,
        [name, item.key],
      );
    }
  }
  await requireActivation(db, candidate);
  await assert.rejects(
    requireActivation(db, { ...candidate, root: digest("other-owner") }),
    /Fresh per-identity/,
  );
  await insert(2, "active");
  candidate.leaf.generation = 3;
  await expectChecks(); // Missing provider observations cannot renew.
  candidate.leaf.certificate = digest("replacement");
  await expectChecks();
});

async function verifyAgentMounts(
  app: App,
  reader: Store,
  send: string,
  signature: string,
) {
  const { listenForZoho, zohoWorker } =
    await import("../src/delivery/zoho/connection.js");
  const dir = mkdtempSync(join(tmpdir(), "hc-agent-"));
  const write = (name: string, value: string | Buffer) =>
    writeFileSync(join(dir, "zoho-" + name), value, { mode: 0o600 });
  const source = structuredClone(app);
  const link = source.zoho!;
  link.webhookPort = 0; // assign an isolated ephemeral loopback port
  try {
    write("send", randomToken());
    assert.throws(() => zohoWorker(source, dir), /Unapproved/);
    write("send", send + "\n");
    assert.ok(zohoWorker(source, dir)(1));
    certificates(dir);
    for (const name of ["cert.pem", "key.pem"])
      write(name, readFileSync(join(dir, name)));
    write("signature", signature);
    const previous = randomToken();
    link.previousSignature = {
      rotatedAt: new Date().toISOString(),
      digest: digest(previous),
    };
    write("signature-previous", randomToken());
    await assert.rejects(listenForZoho(source, dir, reader), /Unapproved/);
    write("signature-previous", previous);
    const hook = await listenForZoho(source, dir, reader);
    try {
      assert.ok(hook.healthy());
      const address = hook.address();
      assert.ok(address && typeof address !== "string");
      link.webhookPort = address.port;
      await assert.rejects(listenForZoho(source, dir, reader), {
        code: "EADDRINUSE",
      });
      hook.emit("error", new Error("offline"));
      assert.equal(hook.healthy(), false);
    } finally {
      if (hook.listening) hook.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test("M4f-06/07 | independent API and worker follow only contiguous signed approvals on the same primary", async (t) => {
  const {
    installBinding,
    followRenewals,
    binding,
    expectedWitness,
    publishBinding,
    continuity,
  } = await import("../src/access/binding.js");
  const { credentialId, certificateId } =
    await import("../src/access/control.js");
  const { leaseRoute } = await import("../src/messages/render.js");
  const { randomUUID, sign, generateKeyPairSync } = await import("node:crypto");
  const { Observability } = await import("../src/observability/metrics.js");
  const { canonicalize } = await import("json-canonicalize");
  const key = () => generateKeyPairSync("ed25519");
  const root = key(),
    issuer = key();
  const publicKey = (k: typeof root) =>
    k.publicKey.export({ format: "pem", type: "spki" }).toString();
  const signed = (k: typeof root, x: unknown) =>
    sign(null, Buffer.from(canonicalize(x)), k.privateKey).toString(
      "base64url",
    );

  const pin = (k: typeof root) =>
    fingerprint(
      k.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    );
  const app: App = {
    ...fixture("lease"),
    environment: "production",
    workload: digest("peer"),
  };
  app.credentials[0]!.scopes = ["messages.write"];
  app.credentials[0]!.apiVersion = 2;
  app.messaging = {
    revision: 1,
    managed: false,
    copies: false,
    schedule: true,
    validitySeconds: 3600,
    senders: [
      {
        profile: "status",
        address: "status@notify.hc-fixture.org",
        transport: "alerts",
        class: "notification",
      },
    ],
  };
  app.capacity = {
    ...syntheticCapacity,
    application: { ...syntheticCapacity.application, day: 100, second: 10 },
  };
  const name = scope(app);
  const before = process.env.HC_ACCESS_WITNESS;
  t.after(() => {
    if (before === undefined) delete process.env.HC_ACCESS_WITNESS;
    else process.env.HC_ACCESS_WITNESS = before;
  });
  const witness = (head: unknown) =>
    fingerprint({ scope: name, head, revision: null, stopped: null });
  process.env.HC_ACCESS_WITNESS = witness(null);
  const labURL = (name: string) => {
    const url = new URL(process.env["HC_" + name + "_DB"]!);
    assert.equal(url.hostname, "127.0.0.1");
    url.pathname = "/lease_lab";
    return url.toString();
  };
  const lab = (name: string) => {
    const pool = new Pool({ connectionString: labURL(name) });
    t.after(() => pool.end());
    return pool;
  };
  const api = lab("API"),
    platform = lab("PLATFORM"),
    operator = lab("CONTROL");
  const write = new Store(api, vault, Date.now, undefined, {
    role: "api",
    epoch: 1,
  });
  app.from = { alerts: "status@notify.hc-fixture.org" };
  app.route = {
    type: "ses-production",
    account: "100000000000",
    region: "eu-north-1",
    configurationSet: "test",
    version: 1,
    topic: "events",
    queue: "feedback",
    from: app.from,
  };
  const webhookKey = randomToken(),
    sendKey = randomToken();
  app.messaging.defaultProfile = "status";
  app.messaging.senders.push({
    ...app.messaging.senders[0]!,
    class: "transactional",
    profile: "receipts",
  });
  app.zoho = {
    agent: "synthetic-lease",
    region: "eu",
    senders: [app.from.alerts!],
    accountPool: digest("test-pool"),
    provider: syntheticCapacity.provider,
    tariff: { ...syntheticCapacity.tariff, recipientMicros: 51, kibMicros: 0 },
    webhookPort: 19677,
    sendDigest: digest(sendKey),
    signatureDigest: digest(webhookKey),
    retentionDays: 0,
    approvedUntil: iso(Date.now() + 3600000),
    approved: {
      processing: true,
      dns: true,
      feedback: true,
      trackingDisabled: true,
      savedContentDisabled: true,
      delivery: true,
    },
  };
  const probeToken = randomToken(),
    probeCredential = digest(probeToken);
  app.credentials.push({ ...app.credentials[0]!, sha256: probeCredential });
  app.deliveryTest = {
    recipient: "probe@hc-fixture.org",
    credential: probeCredential,
  };
  assert.ok(registry([app]));
  await write.ready(app, true);
  const peer = structuredClone(app);
  const request = {
    operation: randomUUID(),
    generation: randomUUID(),
    spec: {
      route: app.route.type,
      keys: ["messages.write"],
      name: "Alerts",
      team: "Platform",
      backup: "Ops",
      purpose: "Testing",
      grants: [],
      copies: false,
      apiVersion: 2,
    },
  };
  const panel = lab("PANEL"),
    sync = lab("SYNC"),
    archive = lab("ARCHIVE");
  const actor = (
    await sync.query(
      "insert into staff.person(issuer,subject,label,factor) values ('lab','admin','Admin',1) returning id",
    )
  ).rows[0].id;
  await sync.query(
    "insert into staff.install(issuer,generation,synced,sequence) values ('lab',$1,clock_timestamp(),1)",
    [request.generation],
  );
  const combined = new Pool({
    connectionString: process.env.HC_DB!.replace(/postgres$/, "lease_lab"),
  });
  t.after(() => combined.end());
  await combined.query("update staff.install set readonly=false");
  await scoped(
    panel,
    app,
    "insert into staff.application(scope,anchor,creator,revision,phase) values($1,$1,$2,1,'requested')",
    [name, actor],
  );
  await scoped(
    panel,
    app,
    "insert into staff.operation(id,actor,scope,fingerprint,state) values($1,$2,$3,'lab','applied')",
    [request.operation, actor, name],
  );
  await scoped(
    panel,
    app,
    "insert into staff.proposal(scope,revision,generation,operation,spec,phase,digest) values($1,1,$2,$3,$4,'requested',$5)",
    [
      name,
      request.generation,
      request.operation,
      request.spec,
      fingerprint({ scope: name, phase: "requested", revision: 1, ...request }),
    ],
  );
  const [event] = await scoped(
    panel,
    app,
    "insert into staff.event(role,scope,action,target,reason,operation,outcome) values('admin',$1,'applicationSave','app','lab',$2,'applied') returning seq",
    [name, request.operation],
  );
  const base = Date.now() - 15000,
    trust = digest("ca");
  const pair = {
    credential: app.credentials[0]!.sha256,
    certificate: app.workload!,
  };
  function issue(
    generation: number,
    observation = generation,
    approved = false,
  ) {
    const now = base + observation * 1000;
    const provider = {
      account: "100000000000",
      region: "eu-north-1",
      observed: new Date(now).toISOString(),
      route: leaseRoute(app),
      productionAccessEnabled: true,
      sendingEnabled: true,
      verified: true,
      feedback: true,
      replyTested: true,
      health: "healthy",
      signedDKIM: true,
      rejectOnMxFailure: true,
      events: [
        "SEND",
        "DELIVERY",
        "BOUNCE",
        "COMPLAINT",
        "REJECT",
        "DELIVERY_DELAY",
      ],
      day: 50000,
      second: 14,
      used: 12,
      reserveDay: 100,
      reserveSecond: 1,
      allocations: [{ scope: scope(app), day: 100, second: 10 }],
      identities: [
        {
          domain: "notify.hc-fixture.org",
          mailFrom: "bounce.notify.hc-fixture.org",
          ttl: 60,
          mx: ["10 mail.example.org"],
          dmarc: ["v=DMARC1; p=reject"],
          bounceMx: ["10 feedback-smtp.eu-north-1.amazonses.com"],
          bounceTxt: ["v=spf1 include:amazonses.com ~all"],
          conflicts: [],
          selectors: ["a", "b", "c"].map((v) => ({
            token: v.repeat(32),
            answers: [v.repeat(32) + ".dkim.amazonses.com"],
          })),
        },
      ],
      ...(approved ? { oneClickVerified: true } : {}),
    };
    const policy = {
      scope: name,
      request,
      registry: fingerprint(app),
      trust,
      issuer: pin(issuer),
      epoch: 1,
      revision: 1,
      proposal: fingerprint({
        scope: name,
        phase: "requested",
        revision: 1,
        ...request,
      }),
      validUntil: iso(base + 3600000),
      mode: "active",
      provider,
    };
    const leaf = {
      generation,
      ...pair,
      policy: fingerprint(policy),
      notBefore: iso(now),
      expires: iso(now + 60000),
    };
    return {
      policy,
      leaf,
      approval: signed(root, policy),
      signature: signed(issuer, leaf),
    };
  }
  // Proof and discovery must agree for the same signed application in both modes.
  const { batchEnabled } = await import("../src/api/batch.js");
  const { notificationApproval } = await import("../src/access/binding.js");
  for (const mode of ["check", "active"]) {
    const target = structuredClone(app);
    const writer = target.credentials[0]!;
    writer.batch = true;
    const reader = {
      ...writer,
      sha256: digest(randomToken()),
      scopes: ["events.read" as const],
    };
    delete reader.batch;
    const relay = {
      ...reader,
      sha256: digest(randomToken()),
      notifications: digest("plan"),
    };
    target.credentials.push(reader, relay);
    const { matchesProvision } = await import("../src/access/proposal.js");
    const desired = {
      senders: target.messaging!.senders,
      rights: ["events.read" as const],
    };
    assert.ok(matchesProvision(target, desired));
    assert.ok(
      !matchesProvision({ ...target, credentials: [writer, relay] }, desired),
    );
    const value = issue(1);
    const req = {
      ...request,
      spec: { ...request.spec, keys: ["messages.write", "events.read"] },
    };
    const policy = {
      ...value.policy,
      mode,
      request: req,
      registry: fingerprint(target),
      proposal: fingerprint({
        scope: name,
        phase: "requested",
        revision: 1,
        ...req,
      }),
    };
    const leaf = {
      ...value.leaf,
      policy: fingerprint(policy),
      extra: [reader, relay].map((k) => ({
        credential: k.sha256,
        certificate: pair.certificate,
      })),
    };
    installBinding(
      target,
      {
        leaf,
        policy,
        signature: signed(issuer, leaf),
        approval: signed(root, policy),
      },
      publicKey(root),
      publicKey(issuer),
      1,
      trust,
      { expectedRoot: pin(root) },
    );
    assert.equal(batchEnabled({ app: target, key: writer }), mode === "active");
    assert.equal(
      notificationApproval({ app: target, key: relay }),
      mode === "active" ? relay.notifications : null,
    );
    assert.equal(notificationApproval({ app: target, key: reader }), null);
    assert.equal(
      batchEnabled({
        app: target,
        key: { ...target.credentials[1]!, batch: true },
      }),
      false,
    );
  }
  let current = witness(null);
  async function publish(
    value: ReturnType<typeof issue>,
    check = false,
    raw = false,
  ) {
    const { policy, leaf } = value;
    const digest = fingerprint({ policy, leaf });
    const target = structuredClone(app);
    const validated = installBinding(
      target,
      value,
      publicKey(root),
      publicKey(issuer),
      1,
      trust,
      { expectedRoot: pin(root) },
    );
    if (!check && !raw) {
      const prior = process.env.HC_ACCESS_WITNESS!;
      try {
        process.env.HC_ACCESS_WITNESS = current;
        await publishBinding(platform, target);
      } finally {
        process.env.HC_ACCESS_WITNESS = prior;
      }
    } else {
      await scoped(
        platform,
        app,
        `insert into hm_binding(scope,generation,digest,pair,epoch,revision,proposal,expires,mode,authority,route,identities,identity_context,registry,flexible,provider_observed,continuity)
 values($1,$2,$3,$4,1,1,$5,$6,$11,$7,'ses-production',$8,$9,$10,true,$12,$13)`,
        [
          name,
          leaf.generation,
          digest,
          fingerprint({ ...pair, extras: [] }),
          policy.proposal,
          leaf.expires,
          fingerprint(policy),
          JSON.stringify([
            {
              key: credentialId(pair.credential),
              certificate: certificateId(pair.certificate),
            },
          ]),
          fingerprint({
            registry: policy.registry,
            trust,
            issuer: policy.issuer,
            root: pin(root),
          }),
          policy.registry,
          check ? "check" : "active",
          policy.provider.observed,
          continuity(validated),
        ],
      );
    }
    current = witness([leaf.generation, digest, "0"]);
    return current;
  }
  await assert.rejects(
    publish(issue(1), true),
    /Missing current archived request/,
  );
  await archive.query("insert into staff.archived(seq) values($1)", [
    event.seq,
  ]);
  await publish(issue(1), true);
  await assert.rejects(publish(issue(2)), /Fresh per-identity/);
  await scoped(
    operator,
    app,
    "insert into hm_probe(scope,generation,credential,certificate) values($1,1,$2,$3)",
    [name, credentialId(pair.credential), certificateId(pair.certificate)],
  );
  for (const column of ["opened", "completed"])
    await scoped(
      api,
      app,
      `update hm_probe set ${column}=clock_timestamp() where scope=$1`,
      [name],
    );
  let file = issue(2);
  process.env.HC_ACCESS_WITNESS = await publish(file);
  async function start(a: App, role: "api" | "worker") {
    const db = new Pool({
      connectionString: labURL(role.toUpperCase()),
      // Verify both paths. API connections are replaced on every call.
      // An already verified worker must independently check each new head.
      ...(role === "api" ? { maxUses: 1 } : { max: 1 }),
    });
    t.after(() => db.end());
    installBinding(a, file, publicKey(root), publicKey(issuer), 1, trust, {
      expectedRoot: pin(root),
    });
    followRenewals(a, () => file, publicKey(root), publicKey(issuer));
    const store = new Store(db, vault, Date.now, undefined, { role, epoch: 1 });
    const refresh = () => store.refreshBinding(a);
    await refresh();
    return refresh;
  }
  const refresh = await start(app, "api"),
    poll = await start(peer, "worker");
  // Exercise the signed, quota-free v2 path without starting a transport.
  const sender = { app, key: app.credentials[0]!, peer: app.workload! };
  const body = {
    to: [{ address: "local@hc-fixture.org" }],
    content: { subject: "Status", text: "Synthetic" },
  };
  const keyId = randomToken();
  await assert.rejects(
    write.submitV2({ ...sender, peer: digest("another") }, body, keyId),
    { status: 403 },
  );
  const receipt = await write.submitV2(sender, body, keyId);
  assert.deepEqual(await write.submitV2(sender, body, keyId), receipt);
  // Exercise signed production gates with role-separated PostgreSQL and an
  // in-memory transport. No secret, public DNS lookup or live call.
  const { saveProviders, readProviders } =
    await import("../src/staff/providers.js");
  const { senderSlot, primaryPlan } =
    await import("../src/delivery/directory.js");
  const { messagingPin } = await import("../src/storage/catalog.js");
  const { verifyBatch } = await import("../src/delivery/zoho/events.js");
  const { signed: signEvent, envelope } = await import("./zoho-fixture.js");
  const inbox = lab("INBOX"),
    report = lab("REPORTS"),
    jobs = lab("WORKER");
  const reader = new Store(inbox, vault, Date.now, undefined, {
    role: "intake",
    epoch: 1,
  });
  const processing = new Store(jobs, vault, Date.now, undefined, {
    role: "worker",
    epoch: 1,
  });
  await processing.ready(peer);
  await reader.ready(app);
  const { trialAllowed } = await import("../src/staff/work.js");
  assert.ok(trialAllowed(app, { workload: app.workload!, token: probeToken }));
  assert.equal(
    trialAllowed(app, { workload: digest("other"), token: probeToken }),
    false,
  );
  await verifyAgentMounts(app, reader, sendKey, webhookKey);
  const view = () => readProviders(report, operator, app, 7, false);
  const save = async (config: ReturnType<typeof primaryPlan>) => {
    const { revision, baseline } = await view();
    return saveProviders(
      operator,
      app,
      {
        action: "providerSave",
        config,
        confirm: name,
        reason: "LAB-5",
        revision,
        baseline,
      },
      actor,
      randomUUID(),
    );
  };
  const slot = senderSlot(app.messaging.senders[1]!);
  const config: ReturnType<typeof primaryPlan> = {
    primary: "primary",
    zoho: { name: "EU", senders: [slot] },
    overrides: [{ profile: "receipts", use: "zoho" }],
  };
  const { validateProviders } = await import("../src/staff/providers.js");
  const limited = structuredClone(app);
  limited.zoho!.approved.delivery = "test-only";
  assert.ok(registry([limited]));
  assert.throws(() => validateProviders(limited, config), { status: 422 });
  assert.equal(validateProviders(limited, { ...config, overrides: [] }), false);
  delete limited.deliveryTest;
  assert.throws(() => registry([limited]), /fixed test/);
  const { assertAllocations } = await import("../src/access/domains.js");
  const other = structuredClone(app);
  other.app = "second";
  for (const x of [other, limited]) {
    x.capacity!.application.monthlyMicros = 1000;
    x.capacity!.application.concurrent = 10;
    x.zoho!.provider = { ...x.zoho!.provider, second: 12 };
  }
  assert.throws(() => assertAllocations([other, limited]), /provider\/second/);
  other.zoho!.tariff.recipientMicros++;
  assert.throws(
    () => assertAllocations([other, limited]),
    /Inconsistent Zoho pool/,
  );
  other.zoho!.accountPool = digest("another-account");
  assert.doesNotThrow(() => assertAllocations([other, limited]));
  await assert.rejects(save(config), { status: 423 });
  await scoped(
    platform,
    app,
    "select hm_lease(1,$1,clock_timestamp()+interval '60 seconds',true)",
    [leaseRoute(app)],
  );
  await intakeHeartbeat(inbox, app, 1, true);
  await intakeHeartbeat(inbox, app, 1, true, "zoho/" + messagingPin(app));
  const { checkConnections } = await import("../src/delivery/connectivity.js");
  const hosts: string[] = [];
  const signal = new AbortController().signal;
  const dial = async (host: string) => {
    hosts.push(host);
    return host.endsWith(".eu");
  };
  const noTest = structuredClone(peer);
  delete noTest.deliveryTest;
  await checkConnections(jobs, noTest, 1, signal, dial);
  assert.deepEqual(hosts, []);
  await checkConnections(jobs, peer, 2, signal, dial);
  assert.deepEqual(hosts, []);
  assert.equal((await view()).tlsAt, null);
  hosts.length = 0;
  await checkConnections(jobs, peer, 1, signal, dial);
  const sample = await view();
  assert.deepEqual(hosts, ["email.eu-north-1.amazonaws.com", "cpaas.zoho.eu"]);
  assert.equal(sample.sesTls, false);
  assert.equal(sample.zohoTls, true);
  assert.ok(sample.tlsAt);
  await processing.sweep(peer);
  await save(config);
  const probe = await write.submitV2(
    sender,
    { ...body, sender: { profile: "receipts" } },
    randomToken(),
  );
  await save(primaryPlan());
  const ack = "receipt_01";
  const signedKey = Buffer.from(webhookKey);
  const primary = {
    features: new Sink().features,
    async sendOnce() {
      throw new Error("Wrong provider");
    },
    async reconcile() {
      return { outcome: "unsupported" } as const;
    },
    async verifyAndNormalize() {
      return { outcome: "invalid" } as const;
    },
  };
  let calls = 0;
  let evidence: ReturnType<typeof verifyBatch>;
  const sent = await dispatch(
    processing,
    peer,
    primary,
    undefined,
    probe.recipients[0]!.messageId,
    (revision) => {
      assert.equal(revision, 1);
      return {
        ...primary,
        async sendOnce(mail) {
          calls++;
          const event = envelope(mail, "delivered", ack, app.zoho!.agent);
          evidence = verifyBatch(
            signEvent(event, signedKey, Date.now()),
            app.zoho!,
            {
              current: signedKey,
            },
          );
          return { outcome: "accepted", receiptId: ack };
        },
      };
    },
  );
  assert.ok(sent && evidence);
  assert.equal(calls, 1);
  assert.deepEqual(await reader.zohoFeedback(app, evidence), ["fresh"]);
  assert.deepEqual(await reader.zohoFeedback(app, evidence), ["duplicate"]);
  const final = await view();
  assert.equal(final.ready, true);
  assert.equal(final.totals.find((x) => x.provider === "zoho")?.debit, "51");
  assert.equal(final.totals.find((x) => x.provider === "zoho")?.delivered, 1);
  assert.equal(final.totals.find((x) => x.provider === "ses")?.pending, 1);
  await intakeHeartbeat(inbox, app, 1, false, "zoho/" + messagingPin(app));
  await assert.rejects(save(config), { status: 423 });
  const metrics = new Observability("api", undefined, false);
  metrics.register(app);
  t.after(() => metrics.close());
  const skipped = structuredClone(app),
    late = await start(skipped, "api");
  const next = issue(3);
  const expected = await publish(next);
  await assert.rejects(refresh);
  file = { ...next, signature: signed(root, next.leaf) };
  await assert.rejects(refresh);
  await assert.rejects(poll);
  assert.equal(binding(app)?.leaf.generation, 2);
  assert.equal(binding(peer)?.leaf.generation, 2);
  file = next;
  await Promise.all([refresh(), refresh(), poll()]);
  assert.equal(expectedWitness(app), expected);
  assert.equal(expectedWitness(peer), expected);
  metrics.ready();
  assert.match(
    await metrics.registry.metrics(),
    /hodeconnect_binding_generation\{[^}]*\} 3\n/,
  );
  file = issue(4);
  await refresh();
  assert.equal(binding(app)?.leaf.generation, 3);
  const last = await publish(file);
  await Promise.all([refresh(), poll()]);
  assert.equal(expectedWitness(app), last);
  assert.equal(expectedWitness(peer), last);
  metrics.ready();
  assert.match(
    await metrics.registry.metrics(),
    /hodeconnect_binding_generation\{[^}]*\} 4\n/,
  );
  const expiry = await metrics.registry
    .getSingleMetric("hodeconnect_binding_expiry_timestamp_seconds")
    ?.get();
  assert.equal(expiry?.values[0]?.value, Date.parse(file.leaf.expires) / 1000);
  metrics.database(true, 0);
  metrics.startedServing();
  assert(metrics.ready());
  metrics.bindingHealth(false);
  assert(!metrics.ready());
  metrics.bindingHealth(true);
  assert(metrics.ready());
  // Keep the DB probe fresh so only the process clock and signed leaf decide.
  for (const boundary of [file.leaf.notBefore, file.leaf.expires]) {
    const at = Date.parse(boundary);
    const clock = t.mock.method(Date, "now", () => at - 1);
    try {
      metrics.database(true, 0);
      assert.equal(metrics.ready(at - 1), boundary === file.leaf.expires);
      assert.equal(metrics.ready(at), boundary === file.leaf.notBefore);
    } finally {
      clock.mock.restore();
    }
  }
  await assert.rejects(late);
  assert.equal(binding(skipped)?.leaf.generation, 2);
  await assert.rejects(publish(issue(5, 5, true)), /Fresh per-identity/);
  await assert.rejects(
    publish(issue(5, 5, true), false, true),
    /Invalid provider renewal/,
  );
  await assert.rejects(publish(issue(5, 4)), /Fresh per-identity/);
  await assert.rejects(
    publish(issue(5, 4), false, true),
    /Invalid provider renewal/,
  );
  await refresh();
  assert.equal(binding(app)?.leaf.generation, 4);
  assert.equal(expectedWitness(app), last);
  process.env.HC_ACCESS_WITNESS = last;

  // A legitimate successor must not absorb a concurrent pause into the
  // trusted witness. A new connection must keep requiring reconciliation.
  const restarted = structuredClone(app);
  const afterRestart = await start(restarted, "api");
  file = issue(5);
  await publish(file);
  await control(operator, [app], ["pause", name, "0", "LAB-1"]);
  await assert.rejects(afterRestart, /reconcile/i);
  await assert.rejects(afterRestart, /reconcile/i);
  assert.equal(binding(restarted)?.leaf.generation, 4);
  assert.equal(expectedWitness(restarted), process.env.HC_ACCESS_WITNESS);
});

test("M6-03 | rejected extras never spend the other traffic bucket", () => {
  for (const keyFull of [true, false]) {
    const sources = new Traffic(2, keyFull ? 4 : 3, 2),
      keys = new Traffic(2, keyFull ? 3 : 4, 2);
    const release = sources.acquire("shared", 0),
      done = keys.acquire("writer", 0);
    (keyFull ? keys : sources).acquire(keyFull ? "writer" : "shared", 0)();
    assert.throws(() => sources.charge("shared", 2, keys, "writer", 0), {
      status: 429,
    });
    release();
    done();
    const source = keyFull ? "shared" : "other",
      key = keyFull ? "other" : "writer";
    sources.acquire(source, 0);
    keys.acquire(key, 0);
    sources.charge(source, 2, keys, key, 0);
    for (const [b, id] of [
      [sources, source],
      [keys, key],
    ] as const) {
      assert.throws(() => b.acquire(id, 999), { status: 429 });
    }
    sources.charge(source, 2, keys, key, 1000);
    sources.acquire(source, 1000)();
    keys.acquire(key, 1000)();
  }
});
