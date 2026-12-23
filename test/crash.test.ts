import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { Pool } from "pg";
import { z } from "zod";
import {
  digest,
  randomToken,
  registry,
  scope,
  type App,
  type SesRoute,
} from "../src/access/registry.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import { Vault } from "../src/access/vault.js";
import { submission, validMessage } from "../src/api/openapi.js";
import { iso } from "../src/messages/model.js";
import { normalize } from "../src/delivery/ses/events.js";
import { poller, type Inbox } from "../src/delivery/ses/poller.js";
import { Store } from "../src/storage/store.js";
import type { Tx } from "../src/storage/transaction.js";
import type { Exercise } from "./crash-child.js";

const now = Date.parse("2027-02-01T10:00:00Z");
const pool = new Pool({ connectionString: process.env.HC_DB! });
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
after(async () => {
  await pool.end();
});

function fixture(name: string, route?: SesRoute) {
  const token = randomToken();
  const app = registry([
    {
      organization: "crash-" + name,
      capacity: syntheticCapacity,
      sharedSafety: true,
      project: "uptimefinch",
      app: name,
      environment: route ? "staging" : "development",
      route: route ?? { type: "sink" },
      limitPerMinute: 1,
      recipientLimitPerHour: 1,
      enabled: true,
      from: { alerts: "monitor@example.org" },
      credentials: [
        {
          sha256: digest(token),
          scopes: ["messages.write", "messages.read", "events.read"],
          expiresAt: iso(now + 3600000),
        },
      ],
    },
  ])[0]!;
  const caller = { app, key: app.credentials[0]! };
  const store = new Store(pool, vault, () => now);
  const message = submission(
    JSON.parse(readFileSync("contracts/examples/incident.json", "utf8")),
  );
  if (route) message.to.address = "success@simulator.amazonses.com";
  const key = randomToken();
  const events = async () =>
    (await store.events(caller, undefined, 20)).items.map((e) => e.message);
  const post = (port: number) =>
    fetch("http://127.0.0.1:" + port + "/v1/messages", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000),
    });
  return { app, caller, store, message, key, post, events };
}

async function ledger(app: App) {
  const client = await pool.connect();
  try {
    await client.query("begin read only");
    await client.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    return (
      await client.query(
        "select attempt, outcome from hm_ledger where scope=$1",
        [scope(app)],
      )
    ).rows;
  } finally {
    try {
      await client.query("rollback");
    } finally {
      client.release();
    }
  }
}

async function exercise<T>(
  input: Exercise,
  run: (next: () => Promise<unknown>) => Promise<T>,
) {
  const child = fork(new URL("./crash-child.js", import.meta.url), [], {
    env: { HC_DB: process.env.HC_DB, HC_MASTER: process.env.HC_MASTER },
    execArgv: [],
  });
  const exited = once(child, "exit");
  const next = async (): Promise<unknown> => {
    const event = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(15000) }),
      exited.then(() => {
        throw Error("Child exited before checkpoint");
      }),
    ]);
    return event[0];
  };
  try {
    const done = run(next);
    child.send(input);
    return await done;
  } finally {
    if (child.kill("SIGKILL")) {
      const [, signal] = await exited;
      assert.equal(signal, "SIGKILL");
    } else assert.fail("Child stopped before the controlled kill");
  }
}

test("M2-08 | T01, T04, T06, T08 | process loss after admission and after an external receipt", async () => {
  const { app, post, events, message } = fixture("process");
  const port = z.object({ port: z.number().int() });
  const { admitted, response } = await exercise(
    { app, now, mode: "admit" },
    async (next) => {
      const address = port.parse(await next());
      const committed = next();
      const response = post(address.port).then(
        (r) => r.status,
        () => null,
      );
      const { admitted } = z
        .object({ admitted: z.string() })
        .parse(await committed);
      return { admitted, response };
    },
  );
  assert.equal(await response, null);
  const replay = await exercise({ app, now, mode: "retry" }, async (next) => {
    const result = await post(port.parse(await next()).port);
    assert.equal(result.status, 202);
    const body: unknown = await result.json();
    assert(validMessage(body));
    return body;
  });
  assert.equal(replay.id, admitted);
  assert.equal(replay.state, "queued");
  assert.deepEqual(await events(), [replay]);

  const marker = await exercise({ app, now, mode: "send" }, async (next) =>
    z
      .object({ attemptId: z.string(), receiptId: z.string() })
      .strict()
      .parse(await next()),
  );
  assert.deepEqual(
    (await events()).map((m) => m.state),
    ["queued", "dispatching"],
  );
  assert.deepEqual(await ledger(app), [
    { attempt: marker.attemptId, outcome: null },
  ]);
  const evidence = {
    ...marker,
    kind: "delivered" as const,
    occurredAt: iso(now),
    eventKey: marker.receiptId,
    destination: message.to.address,
  };
  await exercise(
    { app, now: now + 61000, mode: "recover", evidence },
    async (next) => {
      // A second send reaches the transport barrier instead and fails this assertion.
      assert.deepEqual(await next(), { reconciled: true });
    },
  );
  assert.deepEqual(await ledger(app), [
    { attempt: marker.attemptId, outcome: "debit" },
  ]);
  const history = await events();
  assert(history.every((m) => m.id === admitted));
  assert.deepEqual(
    history.map((m) => [m.revision, m.state]),
    [
      [1, "queued"],
      [2, "dispatching"],
      [3, "unknown"],
      [4, "delivered"],
    ],
  );
});

// Force a PostgreSQL error after the real writes and before their COMMIT.
class Aborted extends Store {
  protected override run<T>(
    app: App,
    action: (tx: Tx) => Promise<T>,
    read = false,
  ) {
    return super.run(
      app,
      async (tx) => {
        const value = await action(tx);
        await tx.db.query("select 1 / 0");
        return value;
      },
      read,
    );
  }
}

test("M2-08 | T04 | aborted SQL leaves no admission, claim or settlement behind", async () => {
  const { app, caller, store, message, key, events } = fixture("abort");
  await store.ready(app);
  const broken = new Aborted(pool, vault, () => now);
  const failed = { code: "22012" };
  await assert.rejects(broken.submit(caller, message, key), failed);
  assert.deepEqual(await events(), []);
  assert.deepEqual(await ledger(app), []);
  const first = await store.submit(caller, message, key);
  assert.equal(first.state, "queued");
  await assert.rejects(broken.claim(app), failed);
  assert.deepEqual(await events(), [first]);
  assert.deepEqual(await ledger(app), []);
  assert.deepEqual(await store.get(caller, first.id), first);
  const job = await store.claim(app);
  assert(job);
  const result = { outcome: "accepted", receiptId: randomToken() } as const;
  await assert.rejects(broken.settle(app, job, result), failed);
  assert.equal((await store.get(caller, first.id)).state, "dispatching");
  assert.equal(await store.claim(app), undefined);
  assert.deepEqual(await ledger(app), [
    { attempt: job.attemptId, outcome: null },
  ]);
  await store.settle(app, job, result);
  assert.deepEqual(await ledger(app), [
    { attempt: job.attemptId, outcome: "debit" },
  ]);
  assert.deepEqual(
    (await events()).map((m) => m.state),
    ["queued", "dispatching", "submitted"],
  );
});

test("M2-08 | T08, T10 | offline redrive isolates malformed evidence and replays after rollback", async () => {
  const route: SesRoute = {
    type: "ses-simulator",
    account: "123456789012",
    region: "eu-central-1",
    configurationSet: "demo",
    queue: "offline",
    topic: "events",
  };
  const { app, store, caller, message, key, events } = fixture(
    "redrive",
    route,
  );
  await store.submit(caller, message, key);
  const job = await store.claim(app);
  assert(job);
  const envelope = JSON.stringify({
    Type: "Notification",
    TopicArn: "arn:aws:sns:eu-central-1:123456789012:events",
    Message: JSON.stringify({
      eventType: "Delivery",
      mail: {
        messageId: "synthetic-receipt",
        sendingAccountId: route.account,
        timestamp: iso(now),
        destination: [job.to.address],
        tags: {
          hm_attempt: [job.attemptId],
          "ses:configuration-set": [route.configurationSet],
        },
      },
      delivery: { recipients: [job.to.address], timestamp: iso(now) },
    }),
  });
  const live = new Map([
    ["malformed", envelope.slice(0, -1)],
    ["valid", envelope],
  ]);
  const dead = new Map<string, string>();
  const acknowledged: string[] = [];
  const inbox: Inbox = {
    async receive() {
      return [...live].map(([ReceiptHandle, Body]) => ({
        ReceiptHandle,
        Body,
      }));
    },
    async remove(handle) {
      acknowledged.push(handle);
      live.delete(handle);
    },
  };
  const dispositions: string[] = [];
  const consume = (db: Store) =>
    poller(
      db,
      app,
      route,
      {
        async verifyAndNormalize(input) {
          return normalize(route, input);
        },
      },
      {
        feedback(_app, result) {
          dispositions.push(result);
        },
      },
      inbox,
    );
  const failing = consume(new Aborted(pool, vault, () => now));
  const signal = new AbortController().signal;
  // The synthetic queue moves only unacknowledged entries after two deliveries.
  for (let i = 0; i < 2; i++)
    await assert.rejects(failing(signal), /Incomplete feedback batch/);
  for (const [id, body] of live) dead.set(id, body);
  live.clear();
  assert.deepEqual([...dead.keys()], ["malformed", "valid"]);
  assert.deepEqual(acknowledged, []);
  assert.deepEqual(await ledger(app), [
    { attempt: job.attemptId, outcome: null },
  ]);
  assert.deepEqual(
    (await events()).map((m) => m.state),
    ["queued", "dispatching"],
  );
  const healthy = consume(store);
  for (let i = 0; i < 2; i++) {
    for (const [id, body] of dead) live.set(id, body);
    await healthy(signal);
    assert.deepEqual([...live.keys()], ["malformed"]);
  }
  assert.deepEqual(dispositions, [
    "quarantine",
    "quarantine",
    "quarantine",
    "quarantine",
  ]);
  assert.deepEqual(acknowledged, ["valid", "valid"]);
  assert.deepEqual(await ledger(app), [
    { attempt: job.attemptId, outcome: "debit" },
  ]);
  assert.deepEqual(
    (await events()).map((m) => m.state),
    ["queued", "dispatching", "delivered"],
  );
});

test("M2-08 | multi-recipient rollback and lost HTTP response preserve a single atomic intent", async () => {
  const { app, caller, store, message, key, events, post } = fixture("copies");
  const sample = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  sample.catalog.scope = scope(app);
  for (const p of sample.catalog.products) p.owner = scope(app);
  app.catalog = sample.catalog;
  app.from = sample.from;
  app.support = sample.support;
  app.accountOrigin = sample.accountOrigin;
  app.limitPerMinute = 3;
  message.to.cc = [{ address: "cc@example.org" }];
  message.to.bcc = [{ address: "bcc@example.org" }];
  await store.ready(app);
  const broken = new Aborted(pool, vault, () => now);
  await assert.rejects(broken.submit(caller, message, key), { code: "22012" });
  assert.deepEqual(await events(), []);
  const { admitted, response } = await exercise(
    { app, now, mode: "admit" },
    async (next) => {
      const { port } = z.object({ port: z.number() }).parse(await next());
      const committed = next();
      const response = post(port).then(
        (r) => r.status,
        () => null,
      );
      return {
        admitted: z.object({ admitted: z.string() }).parse(await committed)
          .admitted,
        response,
      };
    },
  );
  assert.equal(await response, null);
  const replay = await store.submit(caller, message, key);
  assert.equal(replay.id, admitted);
  assert.deepEqual(
    (await events()).map((x) => x.id),
    [admitted, replay.copies!.cc[0]!.id, replay.copies!.bcc[0]!.id],
  );
  await assert.rejects(store.submit(caller, message, randomToken()), {
    status: 429,
  });
});
