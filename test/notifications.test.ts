import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { canonicalize } from "json-canonicalize";
import { installBinding } from "../src/access/binding.js";
import { fingerprint } from "../src/platform/plan.js";
import { certificateId, control, credentialId } from "../src/access/control.js";
import { execFile, spawn, execFileSync } from "node:child_process";
import { TLSSocket } from "node:tls";
import { createInterface } from "node:readline";
import { once } from "node:events";
import {
  sign,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  X509Certificate,
} from "node:crypto";
import {
  symlinkSync,
  renameSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:https";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import { DatabaseSync } from "node:sqlite";
import {
  type App,
  registry,
  digest,
  randomToken,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";
import { certificates } from "./tls-fixture.js";
import { tlsConfig } from "../src/access/tls.js";
import {
  signatureContext,
  manifest,
  bindingDigest,
  keyId,
  signed,
  verifyNotice,
  path,
  type Plan,
} from "../src/notifications/protocol.js";
import {
  Relay,
  Gap,
  Denied,
  Temporary,
  type Transport,
} from "../src/notifications/relay.js";
import { connect } from "../src/notifications/transport.js";

function folder(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "hc-notices-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const event = {
  eventId: "evt_" + "A".repeat(24),
  kind: "admission",
  recordedAt: "2027-01-01T00:00:00Z",
  message: {
    id: "msg_" + "B".repeat(24),
    revision: 1,
    state: "queued",
    reference: "private-marker",
  },
} as const;
const nextCursor = "a".repeat(32);
const signing = () => generateKeyPairSync("ed25519");
const first = signing(),
  second = signing();
const endpoint = {
  name: "fixture.internal",
  address: "127.0.0.1",
  serverKeys: ["1".repeat(64)],
};
const plan = manifest.parse({
  scope: "lab/mail/p-" + randomUUID() + "/development",
  generation: randomUUID(),
  subscription: "delivery",
  api: { ...endpoint, port: 24500 },
  target: { ...endpoint, port: 24600 },
  signers: [keyId(first.publicKey), keyId(second.publicKey)],
  validUntil: "2080-01-01T00:00:00Z",
});
function stub(override: Partial<Transport> = {}): Transport {
  return {
    read: async (after) => ({ items: after ? [] : [event], nextCursor }),
    approval: async () => ({
      scope: plan.scope,
      batch: null,
      notifications: bindingDigest(plan),
    }),
    post: async () => "ack",
    ...override,
  };
}

test("M6-04 | verify exact bytes, generation, scope and signer rotation before deduplication", () => {
  const now = Date.now(),
    keys = [first.publicKey, second.publicKey];
  const packet = signed(plan, event, first.privateKey, now);
  for (const body of [
    Buffer.from(packet.body.toString().replace("{", '{"version":1,')),
    Buffer.from(packet.body.toString().replace("{", '{"extra":true,')),
    Buffer.concat([packet.body, Buffer.from([255])]),
  ]) {
    const sig = sign(
      null,
      Buffer.concat([Buffer.from(signatureContext), body]),
      first.privateKey,
    ).toString("base64url");
    assert.equal(verifyNotice(body, sig, plan, keys, now), undefined);
  }
  assert.equal(
    verifyNotice(
      packet.body,
      packet.signature,
      plan,
      [...keys, first.publicKey],
      now,
    ),
    undefined,
  );
  assert.ok(!packet.body.toString().includes("private-marker"));
  for (const key of [first, second]) {
    const { body, signature } = signed(plan, event, key.privateKey, now);
    assert.equal(
      verifyNotice(body, signature, plan, keys, now)?.event.eventId,
      event.eventId,
    );
    assert.equal(
      verifyNotice(
        Buffer.concat([body, Buffer.from(" ")]),
        signature,
        plan,
        keys,
        now,
      ),
      undefined,
    );
    assert.equal(
      verifyNotice(body, signature, plan, keys, now + 301000),
      undefined,
    );
    for (const change of [
      { scope: "lab/mail/other/development" },
      { subscription: "other" },
      { signers: [] },
      { validUntil: "2020-01-01T00:00:00Z" },
      { generation: randomUUID() },
    ])
      assert.equal(
        verifyNotice(body, signature, { ...plan, ...change }, keys, now),
        undefined,
      );
  }
  assert.equal(
    verifyNotice(packet.body, packet.signature, plan, [second.publicKey], now),
    undefined,
  );
  assert.throws(() => signed(plan, event, signing().privateKey, now));
  assert.throws(() => signed(plan, event, first.publicKey, now));
  assert.equal(
    verifyNotice(packet.body, packet.signature, plan, keys, now - 302000),
    undefined,
  );
  assert.equal(
    verifyNotice(packet.body, packet.signature + "=", plan, keys, now),
    undefined,
  );
  const longBody = Buffer.concat([packet.body, Buffer.alloc(4097, 32)]);
  assert.equal(
    verifyNotice(
      longBody,
      sign(
        null,
        Buffer.concat([Buffer.from(signatureContext), longBody]),
        first.privateKey,
      ).toString("base64url"),
      plan,
      keys,
      now,
    ),
    undefined,
  );
  assert.throws(() =>
    manifest.parse({ ...plan, scope: "lab/mail/publisher/production" }),
  );
  manifest.parse({
    ...plan,
    api: { ...plan.api, name: "api.service.example.org" },
  });
  assert.throws(() =>
    manifest.parse({
      ...plan,
      target: { ...plan.target, name: "service.example.org" },
    }),
  );
  for (const address of [
    "169.254.169.254",
    "8.8.8.8",
    "127.0.0.2",
    "::1",
    "example.org",
  ])
    assert.throws(() =>
      manifest.parse({ ...plan, target: { ...plan.target, address } }),
    );
});

test("M6-04 | retries are bounded across restarts and preserve a separate reader position", async (t) => {
  const file = join(folder(t), "state");
  let now = Date.now(),
    calls = 0;
  const clock = () => now;
  const io = stub({
    post: async () => {
      calls++;
      throw new Error("lost acknowledgment");
    },
  });
  const open = (create = false) => new Relay(file, plan, io, clock, create);
  const init = open(true);
  init.close();
  assert.throws(() => open(true));
  for (const ms of [1000, 5000, 30000]) {
    const worker = open();
    assert.deepEqual(await worker.tick(), { status: "retry", delay: ms });
    now--;
    assert.equal((await worker.tick()).status, "waiting");
    now++;
    worker.close();
    now += ms;
  }
  for (let i = 0; i < 2; i++) {
    const restarted = open();
    assert.equal((await restarted.tick()).status, "exhausted");
    restarted.close();
  }
  assert.equal(calls, 4);
  const exhausted = open();
  exhausted.resumeVerified();
  assert.equal(exhausted.status().attempts, 0);
  assert.equal(exhausted.status().pending, true);
  exhausted.close();
  for (const field of ["api", "target"] as const) {
    assert.throws(
      () =>
        new Relay(
          file,
          { ...plan, [field]: { ...plan[field], name: "other.internal" } },
          io,
        ),
      /generation mismatch/,
    );
  }
  new Relay(
    file,
    {
      ...plan,
      signers: [keyId(second.publicKey)],
      target: { ...plan.target, serverKeys: ["0".repeat(64)] },
    },
    io,
  ).close();
  assert.throws(
    () => new Relay(file, { ...plan, generation: randomUUID() }, io),
  );
});

test("M6-04 | no egress after approval changes or event loss, slow target isolated from unrelated work", async (t) => {
  let sent = 0;
  for (const [reason, opts] of [
    [
      "gap",
      {
        read: async () => {
          throw new Gap();
        },
      },
    ],
    [
      "disabled",
      {
        approval: async () => ({
          scope: plan.scope,
          batch: null,
          notifications: "2".repeat(64),
        }),
      },
    ],
    [
      "disabled",
      {
        read: async () => {
          throw new Denied();
        },
      },
    ],
    [
      "source_error",
      {
        read: async () => {
          throw new Error();
        },
      },
    ],
  ] as const) {
    const r = new Relay(
      ":memory:",
      plan,
      stub({
        ...opts,
        post: async () => {
          sent++;
          return "ack";
        },
      }),
      Date.now,
      true,
    );
    assert.equal((await r.tick()).status, reason);
    if (reason === "gap") assert.throws(() => r.resumeVerified());
    r.close();
  }
  assert.equal(sent, 0);
  const { promise, resolve } = Promise.withResolvers<"ack">();
  const slow = new Relay(
    join(folder(t), "slow"),
    plan,
    stub({ post: () => promise }),
    Date.now,
    true,
  );
  const fastPlan = { ...plan, scope: "lab/mail/other/development" };
  const fast = new Relay(
    ":memory:",
    fastPlan,
    stub({
      approval: async () => ({
        scope: fastPlan.scope,
        batch: null,
        notifications: bindingDigest(fastPlan),
      }),
    }),
    Date.now,
    true,
  );
  const waiting = slow.tick();
  assert.equal((await fast.tick()).status, "delivered");
  assert.equal((await fast.tick()).status, "idle");
  resolve("ack");
  assert.equal((await waiting).status, "delivered");
  slow.close();
  fast.close();
});

test("M6-04 | authenticated HTTPS through a real feed, idempotent wakeup, rotation and refusal", async (t) => {
  const dir = folder(t);
  certificates(dir);
  const dest = folder(t);
  certificates(dest);
  const file = (name: string) => readFileSync(join(dir, name));
  const write = (name: string, value: string | Buffer) =>
    writeFileSync(join(dir, name), value, { mode: 0o600 });
  const token = randomToken();
  write("token", token);
  const signer = (key: ReturnType<typeof signing>) =>
    write(
      "signer.pem",
      key.privateKey.export({ format: "pem", type: "pkcs8" }),
    );
  signer(first);
  for (const side of ["source", "destination"]) {
    const source = (name: string) =>
      readFileSync(join(side === "source" ? dir : dest, name));
    write(side + "-ca.pem", source("ca.pem"));
    write(side + "-cert.pem", source("client.pem"));
    write(side + "-key.pem", source("client-key.pem"));
  }
  let config: Plan;
  const openInbox = () => new DatabaseSync(join(dir, "inbox.db"));
  let inbox = openInbox();
  t.after(() => inbox.close());
  inbox.exec(
    "CREATE TABLE wakeup(id TEXT PRIMARY KEY); CREATE TABLE effect(id TEXT PRIMARY KEY)",
  );
  const count = (table: "wakeup" | "effect") =>
    inbox.prepare("SELECT count(*) AS n FROM " + table).get()!.n;
  const received = Promise.withResolvers<void>();
  let slow = false;
  const packets: string[] = [];
  let refusal = false;
  let acknowledge = true,
    postStatus = 0;
  let targetError: unknown;
  t.after(() => assert.equal(targetError, undefined));
  const target = createServer(tlsConfig(dest), async (req, res) => {
    try {
      assert.equal(req.url, path);
      assert.ok(req.socket instanceof TLSSocket && req.socket.authorized);
      if (req.method === "HEAD") {
        if (acknowledge)
          res.setHeader(
            "X-HodeConnect-Client-SHA256",
            req.socket
              .getPeerCertificate()
              .fingerprint256.replaceAll(":", "")
              .toLowerCase(),
          );
        res.writeHead(204).end();
        return;
      }
      if (postStatus) {
        res.writeHead(postStatus).end();
        return;
      }
      assert.equal(req.method, "POST");
      assert.equal(req.url, path);
      assert.equal(req.headers.authorization, undefined);
      const parts: Buffer[] = [];
      for await (const part of req) parts.push(part);
      const body = Buffer.concat(parts);
      assert.ok(!body.toString().includes("private-marker"));
      const n = verifyNotice(
        body,
        String(req.headers["x-hodeconnect-signature"]),
        config,
        [first.publicKey, second.publicKey],
      );
      assert.ok(n);
      packets.push(n.keyId);
      const id = n.generation + "/" + n.event.eventId;
      inbox.prepare("INSERT OR IGNORE INTO wakeup VALUES (?)").run(id);
      if (slow) {
        received.resolve();
        return;
      }
      if (packets.length === 1) {
        res.destroy();
        return;
      }
      if (refusal) {
        res.writeHead(307, { Location: "https://invalid.example.org" });
        res.end("x".repeat(32768));
        return;
      }
      res.writeHead(204);
      res.end();
    } catch (error) {
      targetError = error;
      res.destroy();
    }
  });
  const serve = async (http: ReturnType<typeof createServer>) => {
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    t.after(() => {
      http.closeAllConnections();
      http.close();
    });
    const addr = http.address();
    assert.ok(addr && typeof addr !== "string");
    return {
      ...endpoint,
      port: addr.port,
      serverKeys: [
        keyId(
          new X509Certificate(
            readFileSync(join(http === target ? dest : dir, "cert.pem")),
          ).publicKey,
        ),
      ],
    };
  };
  const targetEndpoint = await serve(target);
  let status = 200;
  const large = createServer(tlsConfig(dir), (_req, res) => {
    res.writeHead(status, { "retry-after": "9" }).end("x".repeat(16385));
  });
  const largeEndpoint = await serve(large);
  const response = connect({ ...plan, api: largeEndpoint }, dir);
  await assert.rejects(response.read(undefined), Denied);
  assert.equal(response.reason(), "source_size");
  const held = new Relay(":memory:", plan, response, Date.now, true);
  assert.equal((await held.tick()).status, "disabled");
  assert.equal(held.status().attempts, 0);
  held.close();
  for (status of [408, 429, 503]) {
    await assert.rejects(response.read(undefined), { retryAfter: 9000 });
    assert.equal(response.reason(), "source_http_" + status);
  }
  status = 410;
  await assert.rejects(response.read(undefined), Denied);
  await assert.rejects(response.approval(), Denied);
  await assert.rejects(response.read(nextCursor), Gap);
  status = 400;
  await assert.rejects(response.read(nextCursor), Gap);
  await assert.rejects(response.read(undefined), Denied);
  const untrusted = connect(
    { ...plan, api: { ...plan.api, port: largeEndpoint.port } },
    dir,
  );
  await assert.rejects(untrusted.read(undefined), Denied);
  assert.equal(untrusted.reason(), "source_tls");
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  t.after(() => pool.end());
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
  );
  const credential = { apiVersion: 2, expiresAt: "2080-01-01T00:00:00Z" };
  const address = "mail@example.org";
  const base = {
    organization: "lab",
    project: "mail",
    app: plan.scope.split("/")[2]!,
    environment: "development",
    enabled: true,
    route: { type: "sink" },
    from: { alerts: address },
    workload: new X509Certificate(file("client.pem")).fingerprint256
      .replaceAll(":", "")
      .toLowerCase(),
    messaging: {
      revision: 1,
      managed: false,
      copies: false,
      schedule: false,
      validitySeconds: 300,
      senders: [
        {
          profile: "service",
          class: "notification",
          address,
          transport: "alerts",
        },
      ],
    },
    credentials: [
      {
        ...credential,
        sha256: digest(randomToken()),
        scopes: ["messages.write"],
      },
      { ...credential, sha256: digest(token), scopes: ["events.read"] },
    ],
  };
  const apps = registry([base]);
  // A separate store avoids suppressing API samples from the submitter's recent write.
  const api = server(
    apps,
    new Store(
      pool,
      new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
    ),
    undefined,
    dir,
  );
  config = manifest.parse({
    ...plan,
    target: targetEndpoint,
    api: await serve(api as ReturnType<typeof createServer>),
  });
  const notifications = bindingDigest(config);
  const reader = { ...base.credentials[1]!, notifications };
  assert.throws(
    () => registry([{ ...base, credentials: [reader] }]),
    /independent product reader/,
  );
  assert.throws(() =>
    registry([
      { ...base, credentials: [{ ...reader, scopes: ["messages.write"] }] },
    ]),
  );
  const app = registry([
    {
      ...base,
      credentials: [
        base.credentials[0],
        reader,
        {
          ...credential,
          sha256: digest(randomToken()),
          scopes: ["events.read"],
        },
      ],
    },
  ])[0]!;
  apps[0] = app;
  await store.ready(app);
  const submit = () =>
    store.submitV2(
      { app, key: app.credentials[0]! },
      {
        to: [{ address: "reader@example.org" }],
        content: { subject: "local", text: "example" },
        reference: "private-marker",
      },
      randomToken(),
    );
  await submit();
  const sampled = async () => {
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [
        config.scope,
      ]);
      return (
        await db.query(
          "SELECT last_api_at,last_feed_at FROM hm_stream WHERE scope=$1",
          [config.scope],
        )
      ).rows[0]!;
    } finally {
      await db.query("rollback");
      db.release();
    }
  };
  const initialActivity = await sampled();
  assert.equal(initialActivity.last_feed_at, null);
  write("plan.json", JSON.stringify(config));
  const cli = (...args: string[]) =>
    execFileSync(
      process.execPath,
      ["dist/src/notifications/main.js", ...args],
      { timeout: 10000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ).trim();
  const stateDir = folder(t);
  const linked = folder(t);
  symlinkSync(join(linked, "missing"), join(linked, "progress.db"));
  assert.throws(() => cli("init", dir, linked));
  const executable = "dist/src/notifications/main.js";
  assert.match(
    (
      await promisify(execFile)(process.execPath, [
        executable,
        "preflight",
        dir,
      ])
    ).stdout,
    /No POST/,
  );
  acknowledge = false;
  await assert.rejects(connect(config, dir).preflight(), Denied);
  acknowledge = true;
  for (const suffix of ["cert.pem", "key.pem"])
    write("destination-" + suffix, file("source-" + suffix));
  try {
    await assert.rejects(connect(config, dir).preflight());
  } finally {
    write("destination-cert.pem", readFileSync(join(dest, "client.pem")));
    write("destination-key.pem", readFileSync(join(dest, "client-key.pem")));
  }
  await connect(config, dir).preflight();
  for (postStatus of [408, 429, 500, 503])
    assert.equal(await connect(config, dir).post(event), "retry");
  postStatus = 0;
  assert.equal(packets.length, 0);
  assert.equal(cli("digest", dir), notifications);
  assert.throws(() => cli("run", dir, stateDir));
  cli("init", dir, stateDir);
  assert.throws(() => cli("init", dir, stateDir));
  renameSync(join(dir, "token"), join(dir, "offline"));
  assert.deepEqual(JSON.parse(cli("status", dir, stateDir)), {
    hold: null,
    attempts: 0,
    pending: false,
    checkpoint: false,
  });
  renameSync(join(dir, "offline"), join(dir, "token"));
  assert.throws(() => cli("init", dir, stateDir));
  const state = join(dir, "checkpoint");
  let now = Date.now();
  const open = (init = false) =>
    new Relay(state, config, connect(config, dir), () => now, init);
  const start = open(true);
  assert.equal((await start.tick()).status, "retry");
  start.close();
  assert.equal(packets.length, 1);
  now += 1100;
  signer(second);
  const next = open();
  t.after(() => next.close());
  assert.equal((await next.tick()).status, "delivered");
  assert.deepEqual(packets, config.signers);
  assert.equal(count("wakeup"), 1);
  assert.equal((await next.tick()).status, "idle");
  assert.deepEqual(await sampled(), initialActivity);
  const pull = await store.events(
    { app, key: app.credentials[2]! },
    undefined,
    50,
  );
  assert.equal(pull.items.length, 1);
  assert.ok((await sampled()).last_feed_at);
  const source = connect(config, dir);
  await assert.rejects(source.read("0_" + "a".repeat(43)), Gap);
  assert.equal(source.reason(), "source_http_400");
  await assert.rejects(
    source.read(
      new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")).cursor(
        config.scope,
        "999999",
      ),
    ),
    Gap,
  );
  assert.equal(source.reason(), "source_http_410");
  const wrongName = connect(
    { ...config, target: { ...config.target, name: "different.internal" } },
    dir,
  );
  await assert.rejects(wrongName.post(event), Denied);
  assert.equal(wrongName.reason(), "target_tls");
  const wrong = connect(
    { ...config, target: { ...config.target, serverKeys: ["0".repeat(64)] } },
    dir,
  );
  await assert.rejects(wrong.post(event));
  assert.equal(wrong.reason(), "target_tls");
  assert.equal(packets.length, 2);
  refusal = true;
  await submit();
  assert.equal((await next.tick()).status, "refused");
  assert.equal((await next.tick()).status, "refused");
  assert.equal(packets.length, 3);
  refusal = false;
  next.resumeVerified();
  assert.equal((await next.tick()).status, "delivered");
  assert.equal(count("wakeup"), 2);

  // Simulate a consumer reconciling its own pull feed. Never apply an
  // external effect from a notification or include the generation in its key.
  const reconcile = async () => {
    const page = await store.events(
      { app, key: app.credentials[2]! },
      undefined,
      50,
    );
    for (const item of page.items)
      inbox
        .prepare("INSERT OR IGNORE INTO effect VALUES (?)")
        .run(item.message.id);
  };
  await reconcile();
  assert.equal(count("effect"), 2);
  inbox.close();
  inbox = openInbox();
  config = { ...config, generation: randomUUID() };
  app.credentials[1]!.notifications = bindingDigest(config);
  assert.equal((await next.tick()).status, "disabled");
  const restored = new Relay(
    join(dir, "new-generation"),
    config,
    connect(config, dir),
    () => now,
    true,
  );
  t.after(() => restored.close());
  slow = true;
  const waiting = restored.tick();
  await Promise.race([
    received.promise,
    waiting.then(() => assert.fail("POST missing")),
  ]);
  await reconcile();
  assert.equal(count("effect"), 2);
  assert.equal(count("wakeup"), 3);
  assert.equal((await waiting).status, "retry");
  slow = false;
  now += 1100;
  assert.equal((await restored.tick()).status, "delivered");
  assert.equal(count("wakeup"), 3);
  assert.equal((await restored.tick()).status, "delivered");
  assert.equal(count("wakeup"), 4);
  await reconcile();
  assert.equal(count("effect"), 2);
  write("plan.json", JSON.stringify(config));
  // Use the actual signed binding, PostgreSQL authority check, mTLS
  // discovery and relay process together for the final delivery.
  const platform = new Pool({ connectionString: process.env.HC_PLATFORM_DB! });
  t.after(() => platform.end());
  const publish = bindingFixture(platform, app, config.scope);
  const bound = connect(config, dir);
  await publish("check");
  assert.deepEqual(await bound.approval(), {
    scope: config.scope,
    batch: null,
    notifications: null,
  });
  await assert.rejects(bound.read(undefined), Denied);
  await publish("active");
  await bound.preflight();
  const checkpoint = folder(t);
  cli("init", dir, checkpoint);
  const proc = spawn(process.execPath, [executable, "run", dir, checkpoint]);
  const exit = once(proc, "exit");
  t.after(() => {
    proc.kill();
  });
  const [signal] = await Promise.race([
    once(createInterface({ input: proc.stdout }), "line"),
    exit.then(() => assert.fail("relay stopped before first signal")),
  ]);
  assert.equal(JSON.parse(signal).status, "delivered");
  proc.kill("SIGTERM");
  assert.equal((await exit)[0], 0);
  const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(() => operator.end());
  const before = packets.length;
  await control(
    operator,
    [app],
    ["revoke", config.scope, "0", "LAB-22", credentialId(reader.sha256)],
  );
  await assert.rejects(
    promisify(execFile)(process.execPath, [executable, "run", dir, checkpoint]),
    { code: 2 },
  );
  assert.equal(JSON.parse(cli("status", dir, checkpoint)).hold, "disabled");
  assert.equal(JSON.parse(cli("resume-verified", dir, checkpoint)).hold, null);
  await assert.rejects(connect(config, dir).preflight(), Denied);
  assert.equal(packets.length, before);
  await store.events(
    { app, key: app.credentials[2]!, peer: app.workload! },
    undefined,
    50,
  );
});

test("M6-04 | stop during approval does not claim a new delivery", async () => {
  const controller = new AbortController();
  let called = false;
  const relay = new Relay(
    ":memory:",
    plan,
    stub({
      approval: async () => {
        controller.abort();
        return stub().approval();
      },
      post: async () => {
        called = true;
        return "ack";
      },
    }),
    Date.now,
    true,
  );
  await relay.tick(controller.signal);
  assert.equal(called, false);
  assert.equal(relay.status().pending, false);
  relay.close();
});

test("M6-04 | claims survive process loss and a refused checkpoint conflict stops the worker", async (t) => {
  const file = join(folder(t), "pending");
  let now = Date.now();
  const claimed = Promise.withResolvers<void>(),
    reply = Promise.withResolvers<"refused">();
  const io = stub({
    post: async () => {
      claimed.resolve();
      return reply.promise;
    },
  });
  const first = new Relay(file, plan, io, () => now, true);
  const active = first.tick();
  await Promise.race([
    claimed.promise,
    active.then(() => assert.fail("claim not reached")),
  ]);
  const other = new Relay(file, plan, stub(), () => now);
  assert.deepEqual(await other.tick(), { status: "waiting", delay: 10000 });
  now += 10000;
  assert.equal((await other.tick()).status, "delivered");
  reply.resolve("refused");
  await assert.rejects(active, /Hold checkpoint conflict/);
  assert.equal(other.status().checkpoint, true);
  first.close();
  other.close();
});

test("M6-04 | cancelled reads, empty cursor drift and checkpoint window", async () => {
  const abort = new AbortController();
  let calls = 0;
  const io = stub({
    read: async () => {
      calls++;
      abort.abort();
      return { items: [], nextCursor };
    },
  });
  const r = new Relay(":memory:", plan, io, Date.now, true);
  await r.tick(AbortSignal.abort());
  assert.equal(calls, 0);
  await r.tick(abort.signal);
  assert.equal(calls, 1);
  assert.equal(r.status().checkpoint, false);
  assert.equal((await r.tick()).status, "idle");
  io.read = async () => ({ items: [], nextCursor: "b".repeat(32) });
  assert.equal((await r.tick()).status, "gap");
  r.close();
  const rotating = new Relay(":memory:", plan, io, Date.now, true);
  for (let i = 0; i <= 65; i++) {
    io.read = async () => ({
      items: [event],
      nextCursor: String(i).padStart(32, "0"),
    });
    assert.equal((await rotating.tick()).status, "delivered");
  }
  io.read = async () => ({ items: [event], nextCursor: "1".padStart(32, "0") });
  assert.equal((await rotating.tick()).status, "gap");
  rotating.close();
});

test("M6-04 | pending event divergence holds the relay and storage failures are fatal", async (t) => {
  let now = Date.now();
  const io = stub({ post: async () => "retry" });
  const r = new Relay(":memory:", plan, io, () => now, true);
  assert.equal((await r.tick()).status, "retry");
  io.read = async () => ({
    items: [{ ...event, kind: "feedback" }],
    nextCursor,
  });
  now += 1000;
  assert.equal((await r.tick()).status, "gap");
  r.close();
  for (const outcome of ["refused", "ack"] as const) {
    const file = join(folder(t), "fault");
    const failure = new Relay(
      file,
      plan,
      stub({
        post: async () => {
          const conn = new DatabaseSync(file);
          conn.exec(
            "CREATE TRIGGER fail BEFORE UPDATE ON progress BEGIN SELECT RAISE(ABORT,'failed checkpoint'); END;",
          );
          conn.close();
          return outcome;
        },
      }),
      Date.now,
      true,
    );
    await assert.rejects(failure.tick(), /failed checkpoint/);
    failure.close();
  }
});

test("M6-04 | a reader requires exact live approval after the read and before POST", async () => {
  const grant = { scope: plan.scope, notifications: bindingDigest(plan) };
  const order: string[] = [];
  const control = new Relay(
    ":memory:",
    plan,
    stub({
      read: async (after) => {
        order.push("read");
        return stub().read(after);
      },
      approval: async () => {
        order.push("approval");
        return { ...grant, batch: null };
      },
      post: async () => {
        order.push("post");
        return "ack";
      },
    }),
    Date.now,
    true,
  );
  assert.equal((await control.tick()).status, "delivered");
  assert.deepEqual(order, ["read", "approval", "post"]);
  control.close();
  for (const result of [
    grant,
    { ...grant, batch: null, notifications: "9".repeat(64) },
    { ...grant, batch: {} },
    { ...grant, batch: null, extra: true },
    { scope: plan.scope, notifications: null, batch: null },
  ]) {
    const relay = new Relay(
      ":memory:",
      plan,
      stub({ approval: async () => result }),
      Date.now,
      true,
    );
    assert.equal((await relay.tick()).status, "disabled");
    assert.equal(relay.status().attempts, 0);
    relay.close();
  }
});

test("M6-04 | repeated page cycles and changed retry positions hold across restarts", async (t) => {
  const file = join(folder(t), "loop");
  let pos = 0,
    sent = 0;
  const io = stub({
    read: async () => ({
      items: [{ ...event, eventId: "evt_" + String(pos).repeat(24) }],
      nextCursor: String(pos++ % 2).repeat(24),
    }),
    post: async () => {
      sent++;
      return "ack";
    },
  });
  for (const status of ["delivered", "delivered", "gap", "gap"]) {
    const relay = new Relay(file, plan, io, Date.now, pos === 0);
    assert.equal((await relay.tick()).status, status);
    relay.close();
  }
  assert.equal(sent, 2);
  let now = Date.now();
  const changed = new Relay(
    ":memory:",
    plan,
    stub({
      read: async () => ({
        items: [event],
        nextCursor: String(pos++).repeat(24),
      }),
      post: async () => "retry",
    }),
    () => now,
    true,
  );
  assert.equal((await changed.tick()).status, "retry");
  now += 1000;
  assert.equal((await changed.tick()).status, "gap");
  assert.equal(changed.status().attempts, 1);
  changed.close();
});

test("M6-04 | throttle delay is bounded and a malformed page holds without POST", async () => {
  let reads = 0;
  const relay = new Relay(
    ":memory:",
    plan,
    stub({
      read: async () => {
        if (!reads++) throw new Temporary(45000);
        return { items: [] };
      },
      post: async () => assert.fail(),
    }),
    Date.now,
    true,
  );
  assert.deepEqual(await relay.tick(), {
    status: "source_error",
    delay: 45000,
  });
  assert.equal((await relay.tick()).status, "disabled");
  assert.equal(relay.status().attempts, 0);
  relay.close();
});

test("M6-04 | published signature verifies independently of the encoder", () => {
  const { publicKeySpkiBase64, rawBody, signature } = JSON.parse(
    readFileSync("contracts/notification-vector.json", "utf8"),
  );
  const key = createPublicKey({
    key: Buffer.from(publicKeySpkiBase64, "base64"),
    format: "der",
    type: "spki",
  });
  const notice = JSON.parse(rawBody);
  const expected = {
    ...plan,
    scope: notice.scope,
    subscription: notice.subscription,
    generation: notice.generation,
    signers: [keyId(key)],
  };
  assert.deepEqual(
    verifyNotice(
      Buffer.from(rawBody),
      signature,
      expected,
      [key],
      notice.issuedAt * 1000,
    ),
    notice,
  );
});

test("M6-04 | expiry at the approval boundary holds without claiming a delivery", async () => {
  let now = Date.parse(plan.validUntil) - 1;
  const relay = new Relay(
    ":memory:",
    plan,
    stub({
      approval: async () => {
        now++;
        return stub().approval();
      },
      post: async () => assert.fail(),
    }),
    () => now,
    true,
  );
  assert.equal((await relay.tick()).status, "disabled");
  assert.throws(() => relay.resumeVerified());
  assert.equal(relay.status().pending, false);
  relay.close();
});

// Seed only the signed head for the local sink. Archive and publisher
// qualification have separate tests in private.test.ts.
function bindingFixture(pool: Pool, app: App, scope: string) {
  const root = signing(),
    issuer = signing(),
    trust = digest("fixture");
  const pem = (k: typeof root) =>
    k.publicKey.export({ type: "spki", format: "pem" }).toString();
  const pin = (k: typeof root) =>
    fingerprint(
      k.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    );
  const signature = (k: typeof root, value: unknown) =>
    sign(null, Buffer.from(canonicalize(value)), k.privateKey).toString(
      "base64url",
    );
  const request = {
    operation: randomUUID(),
    generation: randomUUID(),
    spec: {
      apiVersion: 2,
      route: "sink",
      purpose: "Test",
      name: "Delivery",
      team: "Lab",
      backup: "Ops",
      copies: false,
      grants: [],
      keys: ["messages.write", "events.read"],
    },
  };
  const expires = new Date(Date.now() + 600000).toISOString();
  const pairs = app.credentials.map((k) => ({
    credential: k.sha256,
    certificate: app.workload!,
  }));
  return async (mode: "check" | "active") => {
    const policy = {
      scope,
      mode,
      issuer: pin(issuer),
      trust,
      epoch: 1,
      revision: 1,
      registry: fingerprint(app),
      request,
      validUntil: expires,
      proposal: fingerprint({
        scope,
        phase: "requested",
        revision: 1,
        ...request,
      }),
    };
    const leaf = {
      ...pairs[0]!,
      extra: pairs.slice(1),
      generation: mode === "check" ? 1 : 2,
      notBefore: new Date(Date.now() - 1000).toISOString(),
      expires,
      policy: fingerprint(policy),
    };
    const proof = installBinding(
      app,
      {
        policy,
        leaf,
        approval: signature(root, policy),
        signature: signature(issuer, leaf),
      },
      pem(root),
      pem(issuer),
      1,
      trust,
    );
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [scope]);
      await db.query(
        `insert into hm_binding(scope,generation,digest,pair,epoch,revision,proposal,expires,mode,authority,route,identities,identity_context,registry,flexible)
      values($1,$2,$3,$4,1,1,$5,$6,$7,$8,'sink',$9,$10,$11,true)`,
        [
          scope,
          leaf.generation,
          proof.digest,
          fingerprint({ ...pairs[0], extras: leaf.extra }),
          policy.proposal,
          expires,
          mode,
          leaf.policy,
          JSON.stringify(
            pairs.map((p) => ({
              key: credentialId(p.credential),
              certificate: certificateId(p.certificate),
            })),
          ),
          fingerprint({
            registry: policy.registry,
            trust,
            issuer: policy.issuer,
            root: pin(root),
          }),
          policy.registry,
        ],
      );
      await db.query("commit");
    } finally {
      db.release(true);
    }
  };
}
