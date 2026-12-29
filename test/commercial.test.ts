import { once } from "node:events";
import { generateKeyPairSync, sign } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { verifyBinding } from "../src/access/binding.js";
import { fingerprint } from "../src/platform/plan.js";
import { createMailClient } from "../scripts/integration/email.js";
import { server } from "../src/api/http.js";
import assert from "node:assert/strict";
import { after, test, type TestContext } from "node:test";
import { Pool } from "pg";
import { commercialRights } from "../src/access/commercial.js";
import { control, credentialId } from "../src/access/control.js";
import {
  registry,
  randomToken,
  scope,
  digest,
  type App,
  type Right,
} from "../src/access/registry.js";
import { proposal, commercialProposal } from "../src/access/proposal.js";
import { syntheticCapacity } from "../src/access/capacity.js";
import { providerPreview } from "../src/access/provider.js";
import { leaseRoute } from "../src/messages/render.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { Sink } from "../src/delivery/sink.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { dispatch } from "../src/delivery/worker.js";
import { usage } from "../src/staff/usage.js";
import { inventory, validatePolicy } from "../src/staff/applications.js";

const pool = new Pool({ connectionString: process.env.HC_DB! });
const operator = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
const reports = new Pool({ connectionString: process.env.HC_REPORTS_DB! });
after(async () => {
  await Promise.all([pool.end(), operator.end(), reports.end()]);
});
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
const origin = "https://news.example.org";
const address = "mail@news.example.org";
function fixture(t: TestContext, marketing = true) {
  const profile = marketing ? "news" : "identity";
  const from = marketing ? address : "id@auth.example.org";
  return registry([
    {
      organization: "m-" + digest(t.name).slice(0, 12),
      project: "example",
      app: profile,
      environment: "development",
      enabled: true,
      sharedSafety: true,
      from: { alerts: from },
      route: {
        type: "sink",
        oneClickOrigins: [origin],
        ...(marketing && { commercial: true }),
      },
      messaging: {
        revision: 1,
        managed: true,
        copies: false,
        schedule: false,
        validitySeconds: 60,
        senders: [
          {
            profile,
            address: from,
            class: marketing ? "marketing" : "identity",
            transport: "alerts",
          },
        ],
      },
      credentials: [...commercialRights, "templates.manage"].map((right) => ({
        apiVersion: 2,
        expiresAt: "2090-01-01T00:00:00Z",
        sha256: digest(randomToken()),
        scopes: [right],
        ...(right === "messages.write" && { profiles: [profile], batch: true }),
      })),
    },
  ])[0]!;
}
const caller = (app: App, right: Right = "messages.write") => ({
  app,
  key: app.credentials.find((k) => k.scopes.includes(right))!,
});
const body = {
  to: [{ address: "reader@example.org" }],
  content: { subject: "Yeni sayı", text: "Synthetic / Ürün içeriği" },
};
const mail = {
  ...body,
  unsubscribe: { url: origin + "/leave/test-token", oneClick: true },
};
const edit = (app: App, change: (a: App) => void) => {
  const clone = structuredClone(app);
  change(clone);
  return registry([clone])[0]!;
};
const grant = (app: App) =>
  proposal.parse({
    name: "Updates",
    team: "Team",
    purpose: "Mail",
    backup: "Backup",
    copies: false,
    apiVersion: 2,
    grants: [],
    keys: commercialRights,
    route: app.route.type,
    provision: {
      senders: app.messaging!.senders.map(
        ({ profile, address, class: kind }) => ({
          profile,
          address,
          class: kind,
        }),
      ),
      rights: commercialRights,
    },
  });

test("M7-01 | independent route, explicit writer, staff proposal and domain", async (t) => {
  const app = fixture(t),
    regular = fixture(t, false);
  assert.equal(registry([regular, app]).length, 2);
  for (const change of [
    (a: App) => {
      a.route = { type: "sink", oneClickOrigins: [origin] };
    },
    (a: App) => {
      a.route = { type: "sink", commercial: true };
    },
    (a: App) => {
      a.messaging!.copies = true;
    },
    (a: App) => {
      a.messaging!.schedule = true;
    },
    (a: App) => {
      a.sharedSafety = false;
    },
    (a: App) => {
      a.credentials.splice(2, 1);
    },
    (a: App) => {
      delete a.credentials[0]!.profiles;
    },
    (a: App) => {
      a.messaging!.senders.push({
        ...a.messaging!.senders[0]!,
        profile: "alerts",
        class: "notification",
      });
    },
  ])
    assert.throws(() => edit(app, change));
  const conflict = edit(regular, (a) => {
    a.from.alerts = a.messaging!.senders[0]!.address = "test@NEWS.example.org";
  });
  assert.throws(() => registry([conflict, app]), /separate sender domain/);
  const spec = grant(app);
  const access = { live: [], rights: [...commercialRights] };
  assert.equal(commercialProposal(app, spec), true);
  assert.doesNotThrow(() => validatePolicy(app, spec, true, access));
  for (const change of [
    { keys: ["messages.write" as const] },
    { provision: undefined },
  ]) {
    assert.equal(commercialProposal(app, { ...spec, ...change }), false);
    assert.throws(() =>
      validatePolicy(app, { ...spec, ...change }, true, access),
    );
  }
  assert.deepEqual(inventory(app, access, true).oneClickOrigins, [origin]);
  assert.equal(inventory(app, access).oneClickOrigins, undefined);
  const store = new Store(pool, vault);
  await store.ready(app);
  await store.ready(regular);
  const caps = await store.describeV2(caller(app));
  assert.deepEqual(
    caps.senders.map((x) => x.class),
    ["marketing"],
  );
  assert.deepEqual(caps.oneClickOrigins, [origin]);
  assert.deepEqual(
    (await store.describeV2(caller(app, "messages.cancel"))).senders,
    [],
  );
  assert.deepEqual(
    (await store.describeV2(caller(regular))).senders.map((x) => x.class),
    ["identity"],
  );
  const restricted = edit(app, (a) =>
    a.messaging!.senders.push({
      ...a.messaging!.senders[0]!,
      profile: "hidden",
    }),
  );
  restricted.app = "another";
  await store.ready(restricted);
  assert.deepEqual(
    (await store.describeV2(caller(restricted))).senders.map((s) => s.profile),
    ["news"],
  );
  await assert.rejects(
    store.submitV2(
      caller(restricted),
      { ...mail, sender: { profile: "hidden" } },
      randomToken(),
    ),
    { status: 422 },
  );
  for (const data of [
    body,
    { ...mail, visibility: "shared" },
    {
      ...mail,
      unsubscribe: { url: "https://other.example.org/out", oneClick: true },
    },
    { ...mail, sendAt: "2030-01-01T00:00:00Z" },
  ])
    await assert.rejects(store.submitV2(caller(app), data, randomToken()), {
      status: 422,
    });
  await assert.rejects(
    store.submitV2(
      caller(app),
      { ...mail, to: [...body.to, { address: "also@example.org" }] },
      randomToken(),
    ),
    { status: 403 },
  );
});

test("M7-01/02 | activation proof must cover this SES route, use and reputation", (t) => {
  const app = fixture(t);
  const domain = "news.hc-fixture.org";
  const production = edit(app, (a) => {
    a.environment = "production";
    a.workload = digest(randomToken());
    a.capacity = {
      ...syntheticCapacity,
      application: { ...syntheticCapacity.application, day: 100, second: 10 },
    };
    a.from.alerts = a.messaging!.senders[0]!.address = "news@" + domain;
    a.route = {
      type: "ses-production",
      account: "100000000000",
      region: "eu-north-1",
      version: 1,
      from: a.from,
      topic: "news",
      queue: "news",
      configurationSet: "news",
      commercial: true,
      oneClickOrigins: [origin],
    };
  });
  const now = Date.now();
  const proof = {
    account: "100000000000",
    region: "eu-north-1",
    observed: new Date(now).toISOString(),
    route: leaseRoute(production),
    productionAccessEnabled: true,
    sendingEnabled: true,
    verified: true,
    feedback: true,
    replyTested: true,
    health: "healthy",
    signedDKIM: true,
    oneClickVerified: true,
    reputationIsolated: true,
    commercialApproved: true,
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
    used: 0,
    reserveDay: 100,
    reserveSecond: 1,
    allocations: [{ scope: scope(production), day: 100, second: 10 }],
    identities: [
      {
        domain,
        mailFrom: "bounce." + domain,
        ttl: 60,
        mx: ["10 mail.example.org"],
        dmarc: ["v=DMARC1; p=reject"],
        bounceMx: ["10 feedback-smtp.eu-north-1.amazonses.com"],
        bounceTxt: ["v=spf1 include:amazonses.com -all"],
        conflicts: [],
        selectors: ["a", "b", "c"].map((v) => ({
          token: v.repeat(32),
          answers: [v.repeat(32) + ".dkim.amazonses.com"],
        })),
      },
    ],
  };
  const owner = generateKeyPairSync("ed25519"),
    issuer = generateKeyPairSync("ed25519");
  const pem = (pair: typeof owner) =>
    pair.publicKey.export({ type: "spki", format: "pem" }).toString();
  const pin = (pair: typeof owner) =>
    fingerprint(
      pair.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    );
  const signed = (pair: typeof owner, value: unknown) =>
    sign(null, Buffer.from(canonicalize(value)), pair.privateKey).toString(
      "base64url",
    );
  function verify(provider: unknown, spec: unknown = grant(production)) {
    const request = {
      spec,
      generation: crypto.randomUUID(),
      operation: crypto.randomUUID(),
    };
    const policy = {
      provider,
      request,
      epoch: 1,
      trust: digest("ca"),
      issuer: pin(issuer),
      scope: scope(production),
      revision: 1,
      proposal: fingerprint({
        scope: scope(production),
        phase: "requested",
        revision: 1,
        ...request,
      }),
      registry: fingerprint(production),
      mode: "active",
      validUntil: new Date(now + 60000).toISOString(),
    };
    const pairs = production.credentials
      .slice(0, 4)
      .map((k) => ({ certificate: production.workload, credential: k.sha256 }));
    const leaf = {
      policy: fingerprint(policy),
      generation: 1,
      notBefore: new Date(now).toISOString(),
      expires: policy.validUntil,
      ...pairs[0],
      extra: pairs.slice(1),
    };
    return verifyBinding(
      production,
      {
        policy,
        approval: signed(owner, policy),
        leaf,
        signature: signed(issuer, leaf),
      },
      pem(owner),
      pem(issuer),
      1,
      policy.trust,
      { now, expectedRoot: pin(owner) },
    );
  }
  assert.equal(verify(proof).policy.mode, "active");
  assert.throws(
    () => verify(proof, { ...grant(production), provision: undefined }),
    /Unapproved/,
  );
  assert.throws(
    () => verify({ ...proof, commercialApproved: undefined }),
    /Unapproved/,
  );
  assert.equal(providerPreview(production, proof, now)?.ceiling.day, 100);
  for (const flag of [
    "oneClickVerified",
    "commercialApproved",
    "reputationIsolated",
  ])
    assert.equal(
      providerPreview(production, { ...proof, [flag]: undefined }, now)?.ceiling
        .day,
      0,
    );
  assert.equal(
    providerPreview(production, { ...proof, route: leaseRoute(app) }, now)
      ?.ceiling.day,
    0,
  );
});

test("M7-02 | marketing templates require the same one-click envelope and exact adapter", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault);
  await store.ready(app);
  const manager = caller(app, "templates.manage");
  const definition = {
    key: "issue",
    name: "News",
    class: "marketing",
    contractVersion: 1,
    defaultLocale: "en",
    variables: {
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
      additionalProperties: false,
    },
    translations: { en: { subject: "{{title}}", text: "{{title}}" } },
  };
  await store.editV2(manager, { action: "draft", revision: 0, definition });
  await store.editV2(manager, {
    action: "publish",
    revision: 1,
    key: "issue",
    contractVersion: 1,
  });
  const content = {
    to: mail.to,
    template: {
      key: "issue",
      contractVersion: 1,
      locale: "en",
      variables: { title: "News" },
    },
  };
  await assert.rejects(store.submitV2(caller(app), content, randomToken()), {
    status: 422,
  });
  await store.submitV2(
    caller(app),
    { ...content, unsubscribe: mail.unsubscribe },
    randomToken(),
  );
  const job = await store.claim(app);
  assert.ok(job);
  assert.equal(job.purpose, "marketing");
  const route = {
    type: "ses-production" as const,
    account: "100000000000",
    region: "eu-north-1" as const,
    version: 1,
    from: app.from,
    topic: "news",
    queue: "news",
    configurationSet: "news",
    oneClickOrigins: [origin],
  };
  const message = {
    ...job,
    to: {
      address: "user@notify." + digest(randomToken()).slice(0, 24) + ".com",
    },
  };
  let sends = 0;
  const adapter = new SesTransport(
    { ...route, commercial: true },
    async (cmd) => {
      sends++;
      assert.deepEqual(
        Buffer.from(cmd.input.Content!.Raw!.Data!)
          .toString()
          .split("\r\n")
          .filter((x) => x.startsWith("List-")),
        [
          "List-Unsubscribe: <" + mail.unsubscribe.url + ">",
          "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
        ],
      );
      return { MessageId: "synthetic" };
    },
  );
  const signal = new AbortController().signal;
  const { unsubscribe: _, ...without } = message.version2!;
  assert.equal(
    (await adapter.sendOnce({ ...message, version2: without }, signal)).outcome,
    "not_accepted",
  );
  assert.equal(
    (await adapter.sendOnce({ ...message, purpose: "transactional" }, signal))
      .outcome,
    "not_accepted",
  );
  const other = new SesTransport(route, async () => {
    sends++;
    return {};
  });
  assert.equal((await other.sendOnce(message, signal)).outcome, "not_accepted");
  assert.equal((await adapter.sendOnce(message, signal)).outcome, "accepted");
  assert.equal(sends, 1);
  await store.settle(app, job, {
    outcome: "accepted",
    receiptId: randomToken(),
  });
});

test("M7-02 | product owns preference, loss of acceptance, cancellation and late evidence", async (t) => {
  const store = new Store(pool, vault),
    app = fixture(t),
    other = fixture(t, false);
  await store.ready(app);
  await store.ready(other);
  const writer = caller(app),
    reader = caller(app, "messages.read"),
    cancel = caller(app, "messages.cancel");
  const [early, queued, inFlight] = [
    randomToken(),
    randomToken(),
    randomToken(),
  ] as const;
  // Product fixture only, never a public HodeConnect endpoint.
  let consent = true,
    sourceOnline = true;
  const pending = new Set<string>();
  function product(method: "GET" | "POST", value: string) {
    if (method !== "POST" || value !== "List-Unsubscribe=One-Click" || !consent)
      return false;
    consent = false;
    for (const key of [early, queued, inFlight]) pending.add(key);
    return true;
  }
  async function submit(key: string) {
    if (sourceOnline && consent) return store.submitV2(writer, mail, key);
  }
  assert.equal(product("GET", "List-Unsubscribe=One-Click"), false);
  assert.equal(product("POST", "invalid"), false);
  sourceOnline = false;
  assert.equal(await submit(early), undefined);
  sourceOnline = true;
  const receipt = await submit(inFlight);
  const job = await store.claim(app);
  assert.ok(job);
  await store.fence(app, job.attemptId);
  await submit(queued); // Response lost at the product.
  assert.deepEqual(await store.lookupV2(reader, inFlight, false), receipt);
  assert.equal(product("POST", "List-Unsubscribe=One-Click"), true);
  assert.equal(product("POST", "List-Unsubscribe=One-Click"), false);
  assert.equal(await submit(randomToken()), undefined);
  for (const key of pending) {
    const first = await store.lookupV2(cancel, key, true);
    assert.deepEqual(await store.lookupV2(cancel, key, true), first);
    assert.equal(
      first.results?.[0].state,
      key === early ? undefined : key === queued ? "cancelled" : "dispatching",
    );
  }
  await assert.rejects(store.submitV2(writer, mail, early), { status: 409 });
  await store.settle(app, job, { outcome: "unknown", reason: "timeout" });
  assert.equal(
    (await store.get(reader, receipt.recipients[0].messageId)).state,
    "unknown",
  );
  const event = {
    attemptId: job.attemptId,
    destination: job.to.address,
    receiptId: randomToken(),
    occurredAt: new Date().toISOString(),
  };
  const evidence = {
    ...event,
    kind: "delivered" as const,
    eventKey: randomToken(),
  };
  await store.feedback(app, evidence);
  await store.feedback(app, evidence);
  assert.equal(
    (await store.get(reader, receipt.recipients[0].messageId)).state,
    "delivered",
  );
  assert.equal(await store.claim(app), undefined);
  const ordinary = caller(other);
  assert.equal(
    (await store.submitV2(ordinary, body, randomToken())).recipients[0].state,
    "queued",
  );
  await store.feedback(app, {
    ...event,
    kind: "complaint",
    eventKey: randomToken(),
  });
  assert.equal(
    (await store.submitV2(ordinary, body, randomToken())).recipients[0].state,
    "suppressed",
  );
  assert.equal(await store.claim(other), undefined);
});

test("M7-01/02 | losing lifecycle access stops new, queued and reserved work, not receipt recovery", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault);
  await store.ready(app);
  const write = caller(app),
    read = caller(app, "messages.read");
  const key = randomToken(),
    first = await store.submitV2(write, mail, key);
  const job = await store.claim(app);
  assert.ok(job);
  await store.submitV2(write, mail, randomToken());
  const id = credentialId(caller(app, "messages.cancel").key.sha256);
  const state = await control(
    operator,
    [app],
    ["revoke", scope(app), "0", "LAB-710", id],
  );
  assert.equal(state.recent[0].credential_id, id);
  assert.deepEqual((await store.describeV2(write)).senders, []);
  await assert.rejects(store.submitV2(write, mail, randomToken()), {
    status: 503,
  });
  assert.deepEqual(await store.lookupV2(read, key, false), first);
  assert.deepEqual(await store.submitV2(write, mail, key), first);
  assert.equal(await store.claim(app), undefined);
  await assert.rejects(store.fence(app, job.attemptId), { status: 503 });
  await store.releaseUnsent(app, job.attemptId);
});

test("M7-03 | login latency during commercial backlog, independent pause, cost and feedback", async (t) => {
  const start = new Date(Date.now() - 1000).toISOString();
  const store = new Store(pool, vault),
    news = fixture(t),
    auth = fixture(t, false);
  await store.ready(news);
  await store.ready(auth);
  const write = caller(news),
    signIn = caller(auth);
  const sink = new Sink();
  async function measure() {
    const values = [];
    for (let i = 0; i < 12; i++) {
      const sent = await store.submitV2(
        signIn,
        {
          ...body,
          expiresAt: new Date(Date.now() + 30000)
            .toISOString()
            .replace(/\.\d+Z$/, "Z"),
        },
        randomToken(),
      );
      const then = performance.now();
      const job = await store.claim(auth);
      assert.ok(job);
      values.push(performance.now() - then);
      assert.equal(job.purpose, "authentication");
      await store.fence(auth, job.attemptId);
      await store.settleSink(auth, job, randomToken());
      assert.equal(
        (
          await store.get(
            caller(auth, "messages.read"),
            sent.recipients[0].messageId,
          )
        ).state,
        "delivered",
      );
    }
    return values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;
  }
  const baseline = await measure();
  const keys = Array.from({ length: 48 }, () => randomToken());
  for (const key of keys)
    await store.submitV2(
      write,
      {
        ...mail,
        unsubscribe: { ...mail.unsubscribe, url: origin + "/leave/" + key },
      },
      key,
    );
  const late = await store.claim(news);
  assert.ok(late);
  await store.fence(news, late.attemptId);
  const receiptId = randomToken();
  await store.settle(news, late, { outcome: "accepted", receiptId });
  const [loaded] = await Promise.all([
    measure(),
    (async () => {
      for (let i = 0; i < 24; i++) assert.ok(await dispatch(store, news, sink));
    })(),
  ]);
  const pause = await control(
    operator,
    [news],
    ["pause", scope(news), "0", "LAB-711"],
  );
  assert.equal(pause.paused, true);
  assert.deepEqual((await store.describeV2(write)).senders, []);
  assert.equal(await dispatch(store, news, sink), false);
  await assert.rejects(store.submitV2(write, mail, randomToken()), {
    status: 503,
  });
  assert.ok(
    await store.feedback(news, {
      attemptId: late.attemptId,
      receiptId,
      kind: "delivered",
      eventKey: randomToken(),
      destination: late.to.address,
      occurredAt: new Date().toISOString(),
    }),
  );
  const cancelled = await store.lookupV2(
    caller(news, "messages.cancel"),
    keys.at(-1)!,
    true,
  );
  assert.equal(cancelled.results[0].state, "cancelled");
  const paused = await measure();
  const query = {
    action: "usage",
    basis: "admitted",
    start,
    end: new Date(Date.now() + 1000).toISOString(),
    zone: "UTC",
    interval: "day",
  } as const;
  const [a, b] = await Promise.all(
    [news, auth].map((app) => usage(reports, scope(app), query, "admin")),
  );
  assert.ok(a && b);
  assert.deepEqual(
    [
      a.total.admitted,
      a.total.sent,
      a.total.delivered,
      a.total.pending,
      a.total.stopped,
    ],
    [48, 25, 25, 22, 1],
  );
  assert.deepEqual(
    [b.total.admitted, b.total.sent, b.total.delivered],
    [36, 36, 36],
  );
  assert.ok(
    +a.total.debit > 0 && +b.total.debit > 0 && a.total.debit !== b.total.debit,
  );
  assert.deepEqual([a.total.held, b.total.held], ["0", "0"]);
  t.diagnostic(
    JSON.stringify({
      claimP95ms: { baseline, loaded, paused },
      commercialMicros: a.total.debit,
      authMicros: b.total.debit,
    }),
  );
});

test("M7-01/02 | REST v2 discovery and batch require one approved unsubscribe per intent", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault),
    token = randomToken();
  caller(app).key.sha256 = digest(token);
  await store.ready(app);
  const api = server([app], store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const client = createMailClient({
    origin: "http://127.0.0.1:" + (api.address() as { port: number }).port,
    scope: scope(app),
    token,
  }).v2;
  assert.equal((await client.capabilities()).senders[0]?.class, "marketing");
  const raw = JSON.stringify({
    items: [
      { key: randomToken(), message: body },
      { key: randomToken(), message: mail },
    ],
  });
  const results = await client.batch(raw);
  assert.deepEqual(
    results.results.map((r) => r.status),
    [422, 202],
  );
  assert.deepEqual(await client.batch(raw), results);
  assert.ok(!JSON.stringify(results).includes("test-token"));
  await control(operator, [app], ["pause", scope(app), "0", "LAB-712"]);
  const caps = await client.capabilities();
  assert.deepEqual(caps.senders, []);
  assert.equal(caps.oneClickOrigins, undefined);
});
