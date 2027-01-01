import { alarmPolicy } from "./egress.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import worker, { PairInbox } from "../../infra/monitoring/receiver.mjs";
import { compact, receiver, sender } from "./alarm.mjs";
import { workerConfig } from "./alarm-config.mjs";
import { names, signedBytes, route } from "./alarm-wire.mjs";

const host = "hc-pair-alerts.synthetic.workers.dev";
const key = () => generateKeyPairSync("ed25519");
const ids = { a: key(), b: key() };
const keys = Object.fromEntries(
  Object.entries(ids).map(([s, p]) => [
    s,
    Buffer.from(p.publicKey.export({ format: "jwk" }).x, "base64url").toString(
      "base64",
    ),
  ]),
);
const config = {
  mode: "armed",
  host,
  keys,
  from: "signals@example.org",
  to: "owner@example.org",
};
const policy = {
  host,
  keys,
  ipv4: ["1.1.1.1", "1.0.0.1"],
  profile: "alarm-v1",
};
const pulse = (side = "a") => ({ kind: "pulse", at: Date.now(), side });
const watch = () => ({ kind: "watchdog", at: Date.now(), side: "b" });
function webhook(name = "PairDiskCritical", status = "firing") {
  return {
    version: "4",
    groupKey: "internal label",
    groupLabels: { alertname: name },
    status,
    truncatedAlerts: 0,
    alerts: [
      {
        status,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(
          Date.now() + (status === "firing" ? 60000 : 0),
        ).toISOString(),
        labels: { alertname: name, instance: "private" },
        annotations: { summary: "do not forward" },
      },
    ],
  };
}
function request(data, role = data.side, target = host) {
  const body = JSON.stringify(data);
  const sig = sign(
    null,
    signedBytes(target, body),
    ids[role].privateKey,
  ).toString("base64url");
  return new Request("https://" + host + route, {
    method: "POST",
    headers: {
      "x-hc-signature": sig,
      "content-type": "application/json",
      "content-length": String(body.length),
    },
    body,
  });
}
function fixture(t, mode = "armed") {
  t.mock.timers.enable({ apis: ["Date"], now: 1800000000000 });
  let db,
    wake,
    calls = 0;
  const letters = [];
  const tx = {
    get: async () => structuredClone(db),
    put: async (_, v) => {
      db = structuredClone(v);
    },
    setAlarm: async (v) => {
      wake = v;
    },
  };
  const env = {
    ...workerConfig({
      ...config,
      mode,
      ...(mode === "probe" ? { until: Date.now() + 300000 } : {}),
    }).vars,
    MAIL: {
      send: async (letter) => {
        letters.push(letter);
        return { messageId: "mock" };
      },
    },
  };
  let receipt;
  const storage = {
    transaction: (f) => f(tx),
    put: async (_, v) => {
      receipt = v;
    },
    get: async () => receipt,
  };
  const instance = () => new PairInbox({ storage }, env);
  env.PAIR = {
    idFromName: (x) => x,
    get: () => ({
      fetch: (u, init) => {
        calls++;
        return instance().fetch(new Request(u, init));
      },
    }),
  };
  return {
    env,
    letters,
    tick: (n) => t.mock.timers.tick(n),
    state: () => db,
    wake: () => wake,
    calls: () => calls,
    post: async (...args) => (await worker.fetch(request(...args), env)).status,
    alarm: () => instance().alarm(),
    cron: () => worker.scheduled(null, env),
  };
}

test("T126 only fresh, bounded and host-bound signed events reach durable storage", async (t) => {
  const f = fixture(t);
  assert.equal(await f.post(pulse(), "b"), 403);
  assert.equal(await f.post(pulse(), "a", "other.workers.dev"), 403);
  assert.equal(await f.post({ ...pulse(), extra: "no" }), 403);
  assert.equal(await f.post({ ...pulse(), at: Date.now() - 15001 }), 403);
  assert.equal(await f.post({ ...pulse(), at: Date.now() + 5001 }), 403);
  assert.equal(await f.post({ ...watch(), side: "a" }), 403);
  for (const path of ["/", "/v1/signals?to=x"]) {
    const bad = new Request("https://" + host + path, request(pulse()));
    assert.equal((await worker.fetch(bad, f.env)).status, 403);
  }
  assert.equal(f.calls(), 0);
  const q = pulse();
  assert.equal(await f.post(q), 204);
  const wake = f.wake();
  f.tick(4000);
  assert.equal(await f.post(q), 204);
  assert.equal(f.wake(), wake);
  f.env.MODE = "off";
  assert.equal(await f.post(pulse()), 503);
});

test("T126 independent clock, total outage, partial recovery and replay across cold starts", async (t) => {
  const f = fixture(t);
  await f.cron();
  assert.equal(f.wake(), Date.now() + 90000);
  f.tick(60000);
  await f.cron();
  f.tick(30000);
  await f.alarm();
  assert.equal(f.letters.length, 1);
  for (const text of ["A sunucusu", "B sunucusu", "Alertmanager"])
    assert.ok(f.letters[0].text.includes(text));
  await f.alarm();
  assert.equal(f.letters.length, 1);
  await f.post(pulse());
  await f.post(watch());
  f.tick(1000);
  await f.alarm();
  assert.equal(f.letters.length, 2);
  assert.match(f.letters[1].subject, /Düzelme/);
  assert.doesNotMatch(f.letters[1].text, /B sunucusu/);
  assert.equal(f.state().sources.b.missing, true);
});

test("T126 a missing watchdog cannot hide behind heartbeat or incident traffic", async (t) => {
  const f = fixture(t);
  await f.post(watch());
  for (let i = 0; i < 4; i++) {
    await f.post(pulse());
    await f.post(pulse("b"));
    await f.post(compact(webhook(), Date.now()));
    await f.alarm();
    f.tick(30000);
  }
  assert.equal(f.letters.length, 2);
  assert.match(f.letters[1].text, /Alertmanager/);
  assert.doesNotMatch(
    JSON.stringify(f.letters),
    /internal label|private|do not forward/,
  );
  await f.post(compact(webhook("PairDiskCritical", "resolved"), Date.now()));
  await f.alarm();
  assert.match(f.letters[2].text, /Kapandı/);
});
test("T126 failed notification retains the alert and its eventual resolution", async (t) => {
  const f = fixture(t);
  await f.post(compact(webhook(), Date.now()));
  const send = f.env.MAIL.send;
  f.env.MAIL.send = () => Promise.reject(new Error("unavailable"));
  await f.alarm();
  assert.equal(f.state().queue.length, 1);
  assert.equal(f.wake(), Date.now() + 5000);
  f.tick(2000);
  await f.post(compact(webhook("PairDiskCritical", "resolved"), Date.now()));
  f.env.MAIL.send = send;
  await f.alarm();
  assert.equal(f.letters.length, 0);
  f.tick(3000);
  await f.alarm();
  assert.equal(f.state().queue.length, 0);
  assert.match(f.letters[0].text, /Açıldı.*\n.*Kapandı/);
});
test("T126 live probe permits only one alarm and one recovery with a fixed expiry", async (t) => {
  const f = fixture(t, "probe");
  await f.cron();
  assert.equal(f.calls(), 0);
  assert.equal(await f.post(pulse("b")), 403);
  assert.equal(await f.post(pulse()), 204);
  f.tick(90000);
  await f.alarm();
  const check = async () =>
    (
      await worker.fetch(request({ ...pulse(), kind: "receipt" }), f.env)
    ).headers.get("x-hc-probe");
  assert.equal(await check(), "open-accepted");
  f.tick(5000);
  await f.post(pulse());
  await f.alarm();
  assert.equal(await check(), "close-accepted");
  f.tick(90000);
  await f.alarm();
  assert.equal(f.letters.length, 2);
  assert.match(f.letters[0].subject, /Test.*Alarm/);
  assert.match(f.letters[1].subject, /Test.*Düzelme/);
  f.tick(150000);
  assert.equal(await f.post(pulse()), 503);
});
test("T126 configuration fixes sender and single recipient, only armed cron starts the clock", () => {
  const off = workerConfig({ mode: "off" });
  assert.equal(off.workers_dev, false);
  assert.deepEqual(off.vars, { MODE: "off" });
  assert.deepEqual(off.triggers.crons, []);
  const conf = workerConfig(config);
  assert.deepEqual(conf.send_email, [
    {
      name: "MAIL",
      destination_address: config.to,
      allowed_sender_addresses: [config.from],
    },
  ]);
  assert.equal(conf.migrations[0].new_sqlite_classes[0], "PairInbox");
  assert.equal(conf.triggers.crons.length, 1);
  assert.deepEqual(workerConfig({ mode: "off" }).send_email, []);
  for (const change of [
    { host: "example.org" },
    { mode: "probe" },
    { until: 1 },
    { to: "a@example.org,b@example.org" },
    { keys: { a: keys.a, b: keys.a } },
  ])
    assert.throws(() => workerConfig({ ...config, ...change }));
  const rules = parse(readFileSync("infra/monitoring/rules.yml", "utf8"));
  assert.deepEqual(
    rules.groups.flatMap((g) => g.rules.map((x) => x.alert)).sort(),
    [...names, "PairWatchdog"].sort(),
  );
});
test("T123 sender connects to the approved literal, authenticates the exact name, never follows a redirect", async () => {
  const sent = [];
  const send = (options, cb) => {
    const e = new EventEmitter();
    e.end = (body) => {
      sent.push({ options, body });
      cb({ statusCode: sent.length === 1 ? 302 : 204, destroy() {} });
    };
    return e;
  };
  const pem = ids.a.privateKey.export({ type: "pkcs8", format: "pem" });
  const post = sender(policy, "a", pem, send);
  await assert.rejects(post(pulse()));
  assert.equal(sent.length, 1);
  await post(pulse());
  assert.deepEqual(
    sent.map((x) => x.options.hostname),
    policy.ipv4,
  );
  for (const { options: o } of sent) {
    assert.equal(o.servername, host);
    assert.equal(o.headers.host, host);
    assert.equal(o.method, "POST");
    assert.equal(o.port, 443);
    assert.equal(o.path, route);
    assert.equal(o.agent, false);
    assert.equal(o.rejectUnauthorized, true);
    assert.equal(o.minVersion, "TLSv1.3");
  }
  assert.throws(() => sender(policy, "b", pem, send));
  await assert.rejects(post({ ...pulse(), url: "other" }));
  assert.equal(sent.length, 2);
});
test("T126 Alertmanager local input authenticates, bounds and minimizes payloads", async (t) => {
  const secret = randomBytes(32).toString("base64url");
  let received;
  const server = receiver(secret, async (msg) => {
    received = msg;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/alerts";
  async function post(message, auth = secret) {
    return (
      await fetch(url, {
        method: "POST",
        body: JSON.stringify(message),
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + auth,
        },
      })
    ).status;
  }
  assert.equal(await post(webhook(), "wrong"), 403);
  assert.equal(await post({ ...webhook(), truncatedAlerts: 1 }), 400);
  assert.equal(await post(webhook("unknown")), 400);
  assert.equal(await post(webhook("PairWatchdog", "resolved")), 400);
  const active = webhook("PairWatchdog");
  active.alerts[0].endsAt = "0001-01-01T00:00:00Z";
  assert.equal(await post(active), 204);
  active.alerts[0].endsAt = "2000-01-01T00:00:00Z";
  assert.equal(await post(active), 400);
  assert.equal(await post(webhook("PairWatchdog")), 204);
  assert.equal(received.kind, "watchdog");
  assert.equal(await post(webhook()), 204);
  assert.deepEqual(Object.keys(received).sort(), [
    "at",
    "changed",
    "group",
    "kind",
    "name",
    "open",
    "side",
  ]);
  assert.doesNotMatch(JSON.stringify(received), /internal|private|forward/);
});
test("T126 old probe alarms cannot dispatch after a mode change or an uncertain test send", async (t) => {
  const f = fixture(t, "probe");
  const event = pulse();
  assert.equal(await f.post(event), 204);
  f.tick(90000);
  f.env.MODE = "armed";
  await f.alarm();
  assert.equal(f.letters.length, 0);
  f.env.MODE = "probe";
  let attempts = 0;
  f.env.MAIL.send = async () => {
    attempts++;
    throw new Error("unknown outcome");
  };
  await f.alarm();
  f.tick(30000);
  await f.alarm();
  assert.equal(attempts, 1);
  assert.equal(
    (
      await worker.fetch(request({ ...pulse(), kind: "receipt" }), f.env)
    ).headers.get("x-hc-probe"),
    "open-unconfirmed",
  );
});

test("T126 notification backlog is bounded and signals the need to reconcile", async (t) => {
  const f = fixture(t);
  for (let i = 0; i < 193; i++) {
    const msg = compact({ ...webhook(), groupKey: "sample-" + i }, Date.now());
    assert.equal(await f.post(msg), 204);
  }
  assert.equal(f.state().queue.length, 128);
  assert.equal(Object.keys(f.state().groups).length, 192);
  assert.equal(f.state().overflow, true);
  await f.alarm();
  assert.equal(f.state().queue.length, 113);
  assert.equal(f.state().queue.at(-1).label, "overflow");
  assert.equal(f.state().overflow, false);
});

test("T126 stale and repeated incident transitions cannot reopen a closed group", async (t) => {
  const f = fixture(t);
  const old = webhook();
  const event = compact(old, Date.now());
  await f.post(event);
  f.tick(5);
  await f.post(compact(webhook("PairDiskCritical", "resolved"), Date.now()));
  await f.post(event);
  assert.deepEqual(
    f.state().queue.map((x) => x.open),
    [true, false],
  );
  f.tick(61000);
  await f.post(compact(old, Date.now()));
  assert.equal(f.state().groups[event.group].open, false);
  const next = webhook();
  await f.post(compact(next, Date.now()));
  assert.equal(f.state().groups[event.group].open, true);
  await f.post(compact(webhook("PairDiskCritical", "resolved"), Date.now()));
  f.tick(48 * 3600000 + 1);
  await f.cron();
  assert.deepEqual(f.state().groups, {});
  assert.equal(await f.post(event), 403);
});
test("T123 special address range boundaries stay outside alarm egress", () => {
  for (const ip of [
    "0.255.255.255",
    "10.255.255.255",
    "100.64.0.0",
    "100.127.255.255",
    "127.255.255.255",
    "169.254.255.255",
    "172.16.0.0",
    "172.31.255.255",
    "192.0.0.255",
    "192.0.2.0",
    "192.88.99.255",
    "192.168.255.255",
    "198.18.0.0",
    "198.19.255.255",
    "198.51.100.0",
    "203.0.113.255",
    "224.0.0.0",
    "255.255.255.255",
    "0x7f000001",
    "1.2.3.4:443",
    "01.2.3.4",
  ])
    assert.equal(
      alarmPolicy.safeParse({ ...policy, ipv4: [ip] }).success,
      false,
      ip,
    );
  for (const ip of [
    "100.63.255.255",
    "100.128.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "198.17.255.255",
    "198.20.0.0",
  ]) {
    assert.equal(
      alarmPolicy.safeParse({ ...policy, ipv4: [ip] }).success,
      true,
      ip,
    );
  }
});
test("T126 reject an oversized stream before consuming the rest of the request", async (t) => {
  const f = fixture(t);
  const r = request(pulse());
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(513));
    },
    cancel() {
      cancelled = true;
    },
  });
  const oversized = new Request(r.url, {
    method: "POST",
    headers: r.headers,
    body: stream,
    duplex: "half",
  });
  assert.equal((await worker.fetch(oversized, f.env)).status, 403);
  assert.equal(cancelled, true);
  assert.equal(f.calls(), 0);
});

test("T123 a late transport failure cannot undo the next target selection", async () => {
  const pending = [];
  const send = (options, cb) => {
    const emitter = new EventEmitter();
    emitter.end = () =>
      pending.push({
        ip: options.hostname,
        fail: () => emitter.emit("error", new Error("offline")),
        ack: () => cb({ statusCode: 204, destroy() {} }),
      });
    return emitter;
  };
  const pem = ids.a.privateKey.export({ type: "pkcs8", format: "pem" });
  const post = sender(policy, "a", pem, send);
  const stale = assert.rejects(post(pulse()));
  for (let index = 1; index <= 2; index++) {
    const current = assert.rejects(post(pulse()));
    pending[index].fail();
    await current;
  }
  pending[0].fail();
  await stale;
  const last = post(pulse());
  pending[3].ack();
  await last;
  assert.deepEqual(
    pending.map((x) => x.ip),
    [policy.ipv4[0], policy.ipv4[0], policy.ipv4[1], policy.ipv4[0]],
  );
});
