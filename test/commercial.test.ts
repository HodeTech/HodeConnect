import { Work } from "../src/staff/work.js";
import { providerReport, validateProviders } from "../src/staff/providers.js";
import { Observability } from "../src/observability/metrics.js";
import { diagnostics, snapshot } from "../src/observability/diagnostics.js";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { certificates } from "./tls-fixture.js";
import {
  scoped,
  stageRequest,
  vault as privateVault,
} from "./private-fixture.js";
import { intakeHeartbeat } from "../src/storage/gate.js";
import { generateKeyPairSync, sign, X509Certificate } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import {
  installBinding,
  expectedWitness,
  followRenewals,
  publishBinding,
} from "../src/access/binding.js";
import { fingerprint } from "../src/platform/plan.js";
import { createMailClient } from "../scripts/integration/email.js";
import { server } from "../src/api/http.js";
import assert from "node:assert/strict";
import { after, test, type TestContext } from "node:test";
import { Pool } from "pg";
import { commercialRights } from "../src/access/commercial.js";
import {
  canFinishAttempt,
  control,
  certificateId,
  credentialId,
} from "../src/access/control.js";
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
import { tx } from "../src/staff/common.js";
import {
  inventory,
  manage,
  validatePolicy,
} from "../src/staff/applications.js";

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
  assert.throws(
    () => registry([{ ...regular, sharedSafety: false }, app]),
    /shared restrictions/,
  );
  assert.throws(
    () =>
      edit(app, (a) => {
        a.route = { type: "sink", oneClickOrigins: [origin] };
      }),
    /Commercial route required/,
  );
  for (const change of [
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
    assert.throws(
      () => edit(app, change),
      /Incomplete or mixed commercial scope/,
    );
  const conflict = edit(regular, (a) => {
    a.from.alerts = a.messaging!.senders[0]!.address = "test@NEWS.example.org";
  });
  assert.throws(() => registry([conflict, app]), /separate sender domain/);
  const spec = grant(app);
  const access = { live: [], rights: [...commercialRights] };
  const closed = { ...spec, keys: [] };
  assert.doesNotThrow(() => validatePolicy(regular, closed, false, access));
  assert.throws(
    () =>
      validatePolicy(
        regular,
        { ...closed, route: "sink-secondary" },
        false,
        access,
      ),
    { status: 422, field: "route" },
  );
  assert.equal(commercialProposal(app, spec), true);
  assert.doesNotThrow(() => validatePolicy(app, spec, true, access));
  for (const change of [
    { keys: ["messages.write" as const] },
    { provision: undefined },
  ]) {
    assert.equal(commercialProposal(app, { ...spec, ...change }), false);
    assert.throws(
      () => validatePolicy(app, { ...spec, ...change }, true, access),
      { status: 422, field: "provision" },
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
    { status: 422, code: "sender_unavailable", field: "/sender" },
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

function productionFixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "hc-commercial-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  certificates(dir);
  const client = new X509Certificate(readFileSync(join(dir, "client.pem")));
  // A second certificate on the cancellation slot needs its own proof.
  const cancel = new X509Certificate(
    execFileSync(
      "/usr/bin/openssl",
      [
        "x509",
        "-req",
        "-in",
        "client.csr",
        "-CA",
        "ca.pem",
        "-CAkey",
        "ca-key.pem",
        "-set_serial",
        "4",
        "-days",
        "1",
        "-extfile",
        "test.cnf",
        "-extensions",
        "client",
      ],
      { cwd: dir, stdio: ["ignore", "pipe", "ignore"] },
    ),
  );
  const der = client.raw.toString("base64");
  const app = fixture(t);
  const domain = "news.hc-fixture.org";
  const production = edit(app, (a) => {
    a.environment = "production";
    a.nextWorkload = cancel.fingerprint256.replaceAll(":", "").toLowerCase();
    a.workload = client.fingerprint256.replaceAll(":", "").toLowerCase();
    a.capacity = {
      ...syntheticCapacity,
      provider: { ...syntheticCapacity.provider, day: 1000, second: 13 },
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
    oneClickDkim: {
      reviewDigest: digest("synthetic signed header review"),
      signedTogether: ["List-Unsubscribe", "List-Unsubscribe-Post"],
    },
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
        ttl: 240,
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
  const request = {
    spec: grant(production),
    generation: crypto.randomUUID(),
    operation: crypto.randomUUID(),
  };
  function issue(
    provider: unknown,
    spec: unknown = request.spec,
    generation = 2,
    clients = [der, cancel.raw.toString("base64")],
    at = now,
    rotate = false,
  ) {
    const proposalRequest = { ...request, spec };
    const policy = {
      clientCertificates: clients,
      provider,
      request: proposalRequest,
      epoch: 1,
      trust: digest("ca"),
      issuer: pin(issuer),
      scope: scope(production),
      revision: 1,
      proposal: fingerprint({
        scope: scope(production),
        phase: "requested",
        revision: 1,
        ...proposalRequest,
      }),
      registry: fingerprint(production),
      mode: provider === undefined ? "check" : "active",
      validUntil: new Date(at + 240000).toISOString(),
    };
    const pairs = production.credentials.slice(0, 4).map((k) => ({
      certificate:
        rotate || k.scopes[0] === "messages.cancel"
          ? production.nextWorkload
          : production.workload,
      credential: k.sha256,
    }));
    const leaf = {
      policy: fingerprint(policy),
      generation,
      notBefore: new Date(at).toISOString(),
      expires: policy.validUntil,
      ...pairs[0],
      extra: pairs.slice(1),
    };
    return {
      policy,
      approval: signed(owner, policy),
      leaf,
      signature: signed(issuer, leaf),
    };
  }
  function install(
    target: App,
    file: ReturnType<typeof issue>,
    time = Date.now(),
  ) {
    const binding = installBinding(
      target,
      file,
      pem(owner),
      pem(issuer),
      1,
      file.policy.trust,
      { now: time, expectedRoot: pin(owner) },
    );
    return binding;
  }
  return {
    production,
    nonClients: ["ca.pem", "cert.pem"].map((file) =>
      new X509Certificate(readFileSync(join(dir, file))).raw.toString("base64"),
    ),
    request,
    proof,
    now,
    issue,
    install,
    client,
    rotate: (generation: number, active: boolean, at: number) =>
      issue(
        active
          ? { ...proof, used: 1, observed: new Date(at).toISOString() }
          : undefined,
        request.spec,
        generation,
        [cancel.raw.toString("base64")],
        at,
        true,
      ),
    follow: (a: App, read: () => unknown) =>
      followRenewals(a, read, pem(owner), pem(issuer)),
  };
}
test("M7-01/02 | activation proof must cover this SES route, use and reputation", (t) => {
  const { production, proof, issue, install, client, now, nonClients } =
    productionFixture(t);
  const verify = (provider: unknown, spec?: unknown) =>
    install(production, issue(provider, spec));
  assert.equal(verify(proof).policy.mode, "active");
  assert.throws(
    () =>
      install(
        production,
        issue(proof, undefined, 2, [client.raw.toString("base64")]),
      ),
    /Missing commercial client certificate/,
  );
  const expired = Date.parse(client.validTo) - 30000;
  assert.throws(
    () =>
      install(
        production,
        issue(undefined, undefined, 1, undefined, expired),
        expired,
      ),
    /commercial client certificate/,
  );
  assert.throws(
    () =>
      install(
        production,
        issue(
          { ...proof, observed: new Date(expired).toISOString() },
          undefined,
          3,
          undefined,
          expired,
        ),
        expired,
      ),
    /commercial client certificate/,
  );
  assert.throws(
    () => install(production, issue(proof, undefined, 2, [])),
    /clientCertificates/,
  );
  for (const clients of [
    ...nonClients.map((der) => [der]),
    [client.raw.toString("base64"), client.raw.toString("base64")],
    Array(3).fill(client.raw.toString("base64")),
  ])
    assert.throws(
      () => install(production, issue(proof, undefined, 2, clients)),
      /clientCertificates|Invalid commercial client/,
    );
  assert.throws(
    () =>
      verify({
        ...proof,
        oneClickDkim: {
          ...proof.oneClickDkim,
          signedTogether: ["List-Unsubscribe"],
        },
      }),
    /signedTogether/,
  );
  for (const change of [
    { second: 13 },
    { used: 49000 },
    ...[
      { day: 901, second: 1 },
      { day: 1, second: 4 },
    ].map((share) => ({
      allocations: [...proof.allocations, { scope: "another", ...share }],
    })),
  ])
    assert.equal(
      providerPreview(production, { ...proof, ...change }, now)?.ceiling.second,
      0,
    );
  assert.throws(
    () => verify(proof, { ...grant(production), provision: undefined }),
    /Unapproved/,
  );
  assert.throws(
    () => verify({ ...proof, commercialApproved: undefined }),
    /Unapproved/,
  );
  assert.equal(providerPreview(production, proof, now)?.ceiling.day, 100);
  const full = {
    ...proof,
    day: production.capacity!.provider.day + proof.reserveDay,
    used: 1,
  };
  assert.throws(() => verify(full), /Unapproved/);
  assert.equal(verify({ ...full, retainedInPool: 1 }).policy.mode, "active");
  for (const retainedInPool of [2, -1, 1001])
    assert.equal(
      providerPreview(production, { ...full, retainedInPool }, now),
      null,
    );
  assert.throws(
    () => verify({ ...full, used: 1001, retainedInPool: 1001 }),
    /Unapproved/,
  );
  for (const flag of [
    "oneClickVerified",
    "oneClickDkim",
    "commercialApproved",
    "reputationIsolated",
  ])
    assert.equal(
      providerPreview(production, { ...proof, [flag]: undefined }, now)?.ceiling
        .day,
      0,
    );
  assert.equal(
    providerPreview(
      production,
      { ...proof, route: leaseRoute(fixture(t)) },
      now,
    )?.ceiling.day,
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
  await assert.rejects(
    store.editV2(manager, {
      action: "draft",
      revision: 0,
      definition: { ...definition, class: "notification" },
    }),
    { status: 403 },
  );
  await assert.rejects(
    store.editV2(manager, {
      action: "preview",
      definition: { ...definition, class: "identity" },
      locale: "en",
      variables: { title: "test" },
    }),
    { status: 403 },
  );
  const service = fixture(t, false);
  await store.ready(service);
  await assert.rejects(
    store.editV2(caller(service, "templates.manage"), {
      action: "draft",
      revision: 0,
      definition,
    }),
    { status: 403 },
  );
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
    code: "invalid_message",
    field: "/unsubscribe",
  });
  await store.submitV2(
    caller(app),
    { ...content, unsubscribe: mail.unsubscribe },
    randomToken(),
  );
  const job = await store.claim(app);
  assert.ok(job);
  assert.equal(job.purpose, "marketing");
  for (const candidate of [
    { ...job, visible: { to: job.to, cc: [] } },
    { ...job, version2: { ...job.version2!, extraTo: [job.to] } },
  ])
    assert.deepEqual(await new Sink().sendOnce(candidate), {
      outcome: "not_accepted",
      reason: "policy",
    });
  assert.deepEqual(
    await new Sink().sendOnce({
      ...job,
      version2: {
        ...job.version2!,
        unsubscribe: "http://invalid.example.org/",
      },
    }),
    { outcome: "not_accepted", reason: "policy" },
  );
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
  await submit(queued); // Discard the receipt to model a lost product response.
  assert.deepEqual(await store.lookupV2(reader, inFlight, false), receipt);
  assert.equal(product("POST", "List-Unsubscribe=One-Click"), true);
  assert.equal(product("POST", "List-Unsubscribe=One-Click"), false);
  assert.equal(await submit(randomToken()), undefined);
  for (const key of pending) {
    const first = await store.lookupV2(cancel, key, true);
    assert.deepEqual(await store.lookupV2(cancel, key, true), first);
    if (key === early) assert.deepEqual(first, { cancelled: true });
    else
      assert.equal(
        first.results[0].state,
        key === queued ? "cancelled" : "dispatching",
      );
  }
  await assert.rejects(store.submitV2(writer, mail, early), { status: 409 });
  assert.deepEqual(
    await scoped(
      pool,
      app,
      "select cancel_requested from hm_message where scope=$1 and attempt=$2",
      [scope(app), job.attemptId],
    ),
    [{ cancel_requested: true }],
  );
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
  assert.equal((await snapshot(pool, app)).commercialReady, false);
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
  let pending;
  for (const id of keys) {
    const row = await store.lookupV2(caller(news, "messages.read"), id, false);
    const current = await store.get(
      caller(news, "messages.read"),
      row.recipients[0].messageId,
    );
    if (current.state === "queued") {
      pending = id;
      break;
    }
  }
  assert.ok(pending);
  const cancelled = await store.lookupV2(
    caller(news, "messages.cancel"),
    pending,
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
  assert.deepEqual([a.total.debit, b.total.debit], ["2550", "3672"]);
  for (const p95 of [baseline, loaded, paused])
    assert.ok(p95 < 30000, "Login claim must precede its 30 s deadline");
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
  const obs = new Observability("all", undefined, false);
  obs.register(app);
  const scrapeToken = randomToken();
  const http = diagnostics(obs, scrapeToken);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const scrape = async (ready: boolean) => {
    obs.snapshot(app, await snapshot(pool, app));
    const response = await fetch(
      "http://127.0.0.1:" +
        (http.address() as { port: number }).port +
        "/metrics",
      { headers: { Authorization: "Bearer " + scrapeToken } },
    );
    assert.equal(response.status, 200);
    const lines = (await response.text()).split("\n");
    for (const metric of [
      "commercial_ready",
      "commercial_expected",
      "dispatch_configured",
    ])
      assert.ok(
        lines.some(
          (line) =>
            line.startsWith("hodeconnect_" + metric + "{") &&
            line.endsWith(
              " " + Number(ready || metric === "commercial_expected"),
            ),
        ),
        metric,
      );
    return lines
      .filter(
        (line) =>
          line.startsWith("hodeconnect_http_requests_total{") &&
          (line.includes('operation="submit"') ||
            line.includes('operation="validate"')) &&
          line.includes('status="503"') &&
          line.includes('reason="commercial"') &&
          !line.includes('service_id="unknown"'),
      )
      .map((line) => Number(line.split(" ").at(-1)));
  };
  const api = server([app], store, obs);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(async () => {
    for (const listener of [api, http]) {
      listener.closeAllConnections();
      await new Promise<void>((resolve) => listener.close(() => resolve()));
    }
    await obs.close();
  });
  assert.deepEqual(await scrape(true), [0, 0]);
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
  assert.ok((await client.extensions()).batch);
  const results = await client.batch(raw);
  assert.deepEqual(
    results.results.map((r) => r.status),
    [422, 202],
  );
  assert.deepEqual(await client.batch(raw), results);
  assert.ok(!JSON.stringify(results).includes("test-token"));
  await control(operator, [app], ["pause", scope(app), "0", "LAB-712"]);
  assert.equal((await client.extensions()).batch, null);
  const caps = await client.capabilities();
  assert.deepEqual(caps.senders, []);
  assert.equal(caps.oneClickOrigins, undefined);
  assert.deepEqual(await scrape(false), [0, 0]);
  await assert.rejects(client.batch(raw), { status: 503 });
  const onlyAccepted = JSON.stringify({
    items: JSON.parse(raw).items.slice(1),
  });
  assert.equal((await client.batch(onlyAccepted)).results[0]!.status, 202);
  await control(operator, [app], ["resume", scope(app), "1", "LAB-713"]);
  await control(
    operator,
    [app],
    [
      "revoke",
      scope(app),
      "2",
      "LAB-714",
      credentialId(caller(app, "events.read").key.sha256),
    ],
  );
  for (const path of ["/v2/messages/validate", "/v2/messages"]) {
    const response = await fetch(
      "http://127.0.0.1:" + (api.address() as { port: number }).port + path,
      {
        method: "POST",
        headers: {
          "x-hodeconnect-expected-scope": scope(app),
          Authorization: "Bearer " + token,
          "content-type": "application/json",
          ...(path === "/v2/messages" && { "idempotency-key": randomToken() }),
        },
        body: JSON.stringify(mail),
      },
    );
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("retry-after"), "30");
    assert.deepEqual(await response.json(), {
      code: "unavailable",
      requestId: response.headers.get("x-request-id"),
    });
  }
  assert.deepEqual(await scrape(false), [1, 1]);
});

test("M7-01 | a drained scope cannot change traffic family or inherit its history", async (t) => {
  const store = new Store(pool, vault);
  for (const marketing of [true, false]) {
    const app = fixture(t, marketing);
    await store.ready(app);
    const key = randomToken();
    const receipt = await store.submitV2(
      caller(app),
      marketing ? mail : body,
      key,
    );
    assert.ok(await dispatch(store, app, new Sink()));
    const next = edit(fixture(t, !marketing), (a) => {
      a.app = app.app;
      a.messaging!.revision++;
    });
    await assert.rejects(store.ready(next), /Master key mismatch/);
    await assert.rejects(
      store.events(caller(next, "events.read"), undefined, 10),
      /Master key mismatch/,
    );
    assert.deepEqual(
      await store.lookupV2(caller(app, "messages.read"), key, false),
      receipt,
    );
  }
});

test("M7-03 | unsupported provider does not consume rolling reservations", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault);
  await store.ready(app);
  await store.submitV2(caller(app), mail, randomToken());
  for (const change of [
    { supportsOneClickUnsubscribe: false },
    { canDisableTracking: false },
    { purposes: [] },
  ]) {
    const sink = new Sink();
    Object.assign(sink.features, change);
    await assert.rejects(dispatch(store, app, sink), /Unsupported commercial/);
  }
  assert.deepEqual(
    await scoped(pool, app, "select 1 from hm_ledger where scope=$1", [
      scope(app),
    ]),
    [],
  );
  assert.ok(await dispatch(store, app, new Sink()));
});

test("M7-01/02 | signed commercial pause requires independent reconciliation on warm role connections", async (t) => {
  const {
    production: app,
    request,
    issue,
    proof,
    install,
    follow,
    rotate,
  } = productionFixture(t);
  const name = scope(app);
  const before = process.env.HC_ACCESS_WITNESS;
  t.after(() => {
    if (before === undefined) delete process.env.HC_ACCESS_WITNESS;
    else process.env.HC_ACCESS_WITNESS = before;
  });
  function lab(role: string, max = 1) {
    const url = new URL(process.env[role ? "HC_" + role + "_DB" : "HC_DB"]!);
    assert.equal(url.hostname, "127.0.0.1");
    url.pathname = "/commercial_lab";
    const db = new Pool({ connectionString: url.toString(), max });
    t.after(() => db.end());
    return db;
  }
  const api = lab("API"),
    platform = lab("PLATFORM"),
    controls = lab("CONTROL"),
    worker = lab("WORKER");
  const witness = (head: unknown, revision: string | null = null) =>
    fingerprint({ scope: name, head, revision, stopped: null });
  process.env.HC_ACCESS_WITNESS = witness(null);
  const start = (role: "api" | "worker" = "api") =>
    new Store(
      role === "api" ? api : worker,
      privateVault,
      Date.now,
      undefined,
      { role, epoch: 1 },
    );
  await start().ready(app, true);
  const panel = lab("PANEL");
  const { actor, event } = await stageRequest(
    app,
    request,
    panel,
    lab("SYNC"),
    lab(""),
  );
  await lab("ARCHIVE").query("insert into staff.archived(seq) values($1)", [
    event.seq,
  ]);
  async function publish(
    file: ReturnType<typeof issue>,
    target = app,
    revision: string | null = null,
  ) {
    const b = install(target, file);
    await publishBinding(platform, target);
    const head = [b.leaf.generation, b.digest, "0"];
    process.env.HC_ACCESS_WITNESS = witness(head, revision);
    return head;
  }
  const product = (right: Right) => ({
    ...caller(app, right),
    peer: right === "messages.cancel" ? app.nextWorkload! : app.workload!,
  });
  const work = new Work(
    app,
    randomToken(),
    lab("REPORTS"),
    controls,
    () => [],
    async () => {
      throw new Error("No external call");
    },
    () => proof,
  );
  async function assertLocked(mode: string) {
    const state = await work.entitlements();
    assert.equal(state.head?.mode, mode);
    assert.equal(state.head?.unexpired, true);
    const expires = new Date(Date.now() + 60000);
    for (const submit of [true, false])
      await assert.rejects(
        tx(panel, (db) =>
          manage(
            db,
            { generation: request.generation, scopes: [name], issuer: "lab" },
            {
              id: crypto.randomUUID(),
              person: actor,
              label: "Admin",
              role: "admin",
              scope: name,
              revision: 1,
              fresh: true,
              readonly: false,
              authenticated: new Date(),
              expires,
              ends: expires,
            },
            work,
            {
              action: "applicationSave",
              confirm: name,
              subject: name,
              revision: 1,
              reason: "LAB-731",
              spec: request.spec,
              submit,
            },
            crypto.randomUUID(),
            fingerprint(request.spec),
          ),
        ),
        { status: 423, field: "publication" },
      );
  }
  const checkPrevious = async (expected: string, allowed: boolean) => {
    const db = await worker.connect();
    try {
      await db.query("begin read only");
      await db.query("select set_config('hodeconnect.scope',$1,true)", [name]);
      assert.equal(await canFinishAttempt(db, name, expected), allowed);
    } finally {
      await db.query("rollback");
      db.release();
    }
  };
  const writer = product("messages.write");
  await publish(issue(undefined, undefined, 1));
  const check = start();
  await assertLocked("check");
  await checkPrevious(witness(null), false);
  assert.equal((await snapshot(worker, app)).commercialExpected, false);
  assert.deepEqual((await check.describeV2(writer)).senders, []);
  async function probeAll(
    api: Store,
    generation: number,
    identity: typeof product,
  ) {
    for (const right of commercialRights) {
      const who = identity(right);
      await scoped(
        controls,
        who.app,
        "insert into hm_probe(scope,generation,credential,certificate) values($1,$2,$3,$4)",
        [
          name,
          generation,
          credentialId(who.key.sha256),
          certificateId(who.peer),
        ],
      );
      const probe = await api.probe(who, "pending", false);
      await api.probe(who, probe.id, false);
    }
  }
  await probeAll(check, 1, product);
  let file = issue(proof);
  await publish(file);
  follow(app, () => file);
  const write = start();
  await write.ready(app);
  const send = start("worker");
  await send.ready(app);
  await assertLocked("active");
  const report = providerReport.parse(
    await work.run({ action: "providers", days: 1 }, "admin"),
  );
  assert.equal(report.synthetic, false);
  assert.equal(report.primary.region, "eu-north-1");
  assert.equal(report.alternative, null);
  assert.equal(report.config.primary, "primary");
  assert.equal(report.testing, false);
  assert.equal((await snapshot(worker, app)).commercialReady, true);
  for (const config of [
    { primary: "hold", overrides: [], zoho: null },
    {
      primary: "primary",
      overrides: [{ profile: "news", use: "hold" }],
      zoho: null,
    },
  ] as const)
    assert.throws(
      () =>
        validateProviders(app, { ...config, overrides: [...config.overrides] }),
      { status: 422, field: "route" },
    );
  const access = await work.entitlements();
  assert.doesNotThrow(() =>
    validatePolicy(
      app,
      request.spec,
      true,
      { ...access, head: { unexpired: false } },
      false,
    ),
  );
  await scoped(
    platform,
    app,
    "select * from hm_lease(1,$1,clock_timestamp()+interval '60 seconds',true)",
    [leaseRoute(app)],
  );
  await intakeHeartbeat(lab("INBOX"), app, 1, true);
  const content = { ...mail, to: [{ address: "local@hc-fixture.org" }] };
  const key = randomToken();
  const admitted = await write.submitV2(writer, content, key);
  let handed = 0;
  assert.ok(app.route.type === "ses-production");
  const adapter = new SesTransport(app.route, async () => {
    handed++;
    return { MessageId: "signed-synthetic" };
  });
  assert.ok(await dispatch(send, app, adapter));
  assert.deepEqual(await write.submitV2(writer, content, key), admitted);
  assert.equal(await dispatch(send, app, adapter), false);
  assert.equal(handed, 1);
  assert.equal(
    (
      await write.get(
        product("messages.read"),
        admitted.recipients[0].messageId,
      )
    ).state,
    "submitted",
  );
  assert.deepEqual(
    await scoped(worker, app, "select outcome from hm_ledger where scope=$1", [
      name,
    ]),
    [{ outcome: "debit" }],
  );
  // A renewal can serialize the same two public certificates in either
  // order. Do not reinstall the follower or alter its existing pins.
  const at = Date.now();
  file = issue(
    {
      ...proof,
      used: 1,
      retainedInPool: 1,
      observed: new Date(at).toISOString(),
    },
    request.spec,
    3,
    [...file.policy.clientCertificates].reverse(),
    at,
  );
  const head = await publish(file, structuredClone(app));
  assert.notEqual(expectedWitness(app), witness(head));
  assert.equal((await write.describeV2(writer)).senders[0]?.class, "marketing");
  assert.equal(expectedWitness(app), witness(head));
  await assert.rejects(
    publish(rotate(4, false, Date.now()), structuredClone(app)),
    /Pause commercial/,
  );
  await intakeHeartbeat(lab("INBOX"), app, 1, true);
  const id = randomToken();
  const receipt = await write.submitV2(writer, content, id);
  const reserved = await send.claim(app);
  assert.ok(reserved);
  // Another worker has crossed its final fence when the operator pauses.
  const pending = await write.submitV2(writer, content, randomToken());
  const inFlight = start("worker");
  await inFlight.ready(app);
  let calls = 0;
  // Observe a different primary on a second connection while the first
  // is reading the control history. Exercise the transaction gate alone.
  const connections = lab("WORKER", 2);
  class SettlementProbe extends Store {
    finish() {
      return this.run(app, async (tx) => tx.now, "finishAttempt");
    }
  }
  const race = new SettlementProbe(
    connections,
    privateVault,
    Date.now,
    undefined,
    {
      role: "worker",
      epoch: 1,
    },
  );
  let swapped = false;
  connections.on("connect", (client) => {
    const other = swapped;
    client.query = new Proxy(client.query, {
      apply(query, receiver, args) {
        const sql = String(args[0]);
        if (other && sql.includes("pg_postmaster_start_time()"))
          return Promise.resolve({ rows: [{ server: "second-primary" }] });
        if (
          !swapped &&
          sql.startsWith("select revision::text,action from hm_control")
        ) {
          swapped = true;
          return assert
            .rejects(race.claim(app), /Primary or access/)
            .then(() => Reflect.apply(query, receiver, args));
        }
        return Reflect.apply(query, receiver, args);
      },
    });
  });
  await race.ready(app);
  const delayed = new SesTransport(app.route, async () => {
    calls++;
    await control(controls, [app], ["pause", name, "0", "LAB-732"]);
    return { MessageId: "accepted-while-pausing" };
  });
  assert.ok(await dispatch(inFlight, app, delayed));
  const paused = await control(controls, [app], ["status", name]);
  assert.ok(paused.paused);
  await assert.rejects(race.finish(), /Primary or access/);
  assert.ok(swapped);
  await assert.rejects(race.finish(), /Primary or access/);
  await assertLocked("active");
  assert.equal((await snapshot(worker, app)).commercialReady, false);
  await assert.rejects(dispatch(inFlight, app, delayed), /reconcile/i);
  assert.equal(calls, 1);
  assert.deepEqual(
    await scoped(
      worker,
      app,
      `select state,receipt,acknowledged_at is not null as acknowledged,outcome
       from hm_message join hm_ledger using(scope,attempt)
       where scope=$1 and id=$2`,
      [name, pending.recipients[0].messageId],
    ),
    [
      {
        state: "submitted",
        receipt: "accepted-while-pausing",
        acknowledged: true,
        outcome: "debit",
      },
    ],
  );
  await assert.rejects(write.describeV2(writer), {
    status: 503,
    reason: "commercial",
    retryAfter: 30,
  });
  await assert.rejects(send.fence(app, reserved.attemptId), /reconcile/i);
  await assert.rejects(inFlight.releaseUnsent(app, reserved), /reconcile/i);
  await assert.rejects(
    inFlight.settle(app, reserved, {
      outcome: "unknown",
      reason: "interrupted",
    }),
    /reconcile/i,
  );
  await assert.rejects(send.releaseUnsent(app, { ...reserved }), /reconcile/i);
  await send.releaseUnsent(app, reserved);
  await assert.rejects(send.releaseUnsent(app, reserved), /reconcile/i);
  assert.deepEqual(
    await scoped(
      worker,
      app,
      "select outcome from hm_ledger where scope=$1 and attempt=$2",
      [name, reserved.attemptId],
    ),
    [{ outcome: "release" }],
  );
  await assert.rejects(send.claim(app), /reconcile/i);
  const expected = witness(head, "1");
  assert.equal(paused.witness, expected);
  process.env.HC_ACCESS_WITNESS = expected;
  await assert.rejects(write.describeV2(writer), /reconcile/i);
  // The controller verifies the expected head and control revision before
  // re-pinning. Use independent API and worker instances after the restart.
  const next = structuredClone(app);
  install(next, file);
  follow(next, () => file);
  const after = start(),
    jobs = start("worker");
  await after.ready(next);
  await jobs.ready(next);
  const client = (right: Right) => ({
    ...caller(next, right),
    peer: right === "messages.cancel" ? next.nextWorkload! : next.workload!,
  });
  assert.deepEqual(
    (await after.describeV2(client("messages.write"))).senders,
    [],
  );
  await assert.rejects(
    after.submitV2(client("messages.write"), content, randomToken()),
    { status: 503 },
  );
  assert.equal(await jobs.claim(next), undefined);
  const cancelled = await after.lookupV2(client("messages.cancel"), id, true);
  assert.equal(cancelled.results[0].state, "cancelled");
  assert.equal(
    (await after.get(client("messages.read"), receipt.recipients[0].messageId))
      .state,
    "cancelled",
  );
  assert.equal(
    (await after.events(client("events.read"), undefined, 10)).items.at(-1)
      ?.message.state,
    "cancelled",
  );
  // While paused move all four rights onto the other approved leaf. The
  // old writer certificate cannot carry over, even for connection checks.
  const rotated = structuredClone(app);
  const replacement = (right: Right) => ({
    ...caller(rotated, right),
    peer: rotated.nextWorkload!,
  });
  await publish(rotate(4, false, Date.now()), rotated, "1");
  await checkPrevious(witness(head), false);
  const checkNew = start();
  await assert.rejects(
    checkNew.describeV2({
      ...replacement("messages.write"),
      peer: rotated.workload!,
    }),
    { status: 403 },
  );
  await probeAll(checkNew, 4, replacement);
  await publish(rotate(5, true, Date.now()), rotated, "1");
  const renewed = start();
  assert.deepEqual(
    (await renewed.describeV2(replacement("messages.write"))).senders,
    [],
  );
  assert.equal(
    (
      await renewed.get(
        replacement("messages.read"),
        receipt.recipients[0].messageId,
      )
    ).state,
    "cancelled",
  );
  const resumed = await control(
    controls,
    [rotated],
    ["resume", name, "1", "LAB-733"],
  );
  await checkPrevious(expected, false);
  assert.equal((await snapshot(worker, rotated)).commercialReady, false);
  await assert.rejects(
    renewed.describeV2(replacement("messages.write")),
    /reconcile/i,
  );
  const revoked = await control(
    controls,
    [rotated],
    ["certificate", name, "2", "LAB-734", certificateId(rotated.nextWorkload!)],
  );
  assert.equal(
    revoked.peers.every((peer) => peer.certificateRevoked),
    true,
  );
  await checkPrevious(resumed.witness, true);
  await checkPrevious(expected, false);
  const staged = await control(
    controls,
    [rotated],
    ["certificate", name, "3", "LAB-735", certificateId(rotated.workload!)],
  );
  assert.equal(
    staged.recent[0].credential_id,
    certificateId(rotated.workload!),
  );
  await checkPrevious(resumed.witness, false);
  await control(controls, [rotated], ["stop", name, "4", "LAB-736"]);
  await checkPrevious(staged.witness, false);
});

test("M7-03 | an occupied commercial slot leaves reserved identity capacity", async (t) => {
  const store = new Store(pool, vault);
  const app = (commercial: boolean) =>
    edit(fixture(t, commercial), (a) => {
      a.capacity = {
        ...syntheticCapacity,
        provider: {
          ...syntheticCapacity.provider,
          concurrent: 2,
          second: 2,
          authSlots: 1,
        },
      };
    });
  const news = app(true),
    auth = app(false);
  for (const a of [news, auth]) await store.ready(a);
  for (let i = 0; i < 2; i++)
    await store.submitV2(caller(news), mail, randomToken());
  await store.submitV2(caller(auth), body, randomToken());
  const reserved = await store.claim(news);
  assert.ok(reserved);
  assert.equal(await store.claim(news), undefined);
  const login = await store.claim(auth);
  assert.equal(login?.purpose, "authentication");
  await store.releaseUnsent(news, reserved.attemptId);
  await store.releaseUnsent(auth, login!.attemptId);
});

test("M7-01/03 | expiration during quota evaluation cannot admit or consume a slot", async (t) => {
  const start = Math.floor(Date.now() / 1000) * 1000;
  const end = start + 30000;
  const app = edit(fixture(t), (a) => {
    caller(a, "messages.cancel").key.expiresAt = new Date(end).toISOString();
  });
  let now = start;
  let crossDeadline = true;
  const db = new Pool({ connectionString: process.env.HC_DB!, max: 1 });
  t.after(() => db.end());
  // Move only the isolated store clock, exactly at the quota query.
  db.on("connect", (client) => {
    client.query = new Proxy(client.query, {
      apply(query, receiver, args) {
        if (
          crossDeadline &&
          String(args[0]).startsWith("select rules from hm_rules")
        )
          now = end;
        return Reflect.apply(query, receiver, args);
      },
    });
  });
  const store = new Store(db, vault, () => now);
  await store.ready(app);
  const writer = caller(app);
  const id = randomToken();
  await assert.rejects(store.submitV2(writer, mail, id), { status: 503 });
  assert.equal(now, end);
  const service = fixture(t, false);
  now = start;
  await store.ready(service);
  await assert.rejects(
    store.submitV2(
      caller(service),
      { ...body, expiresAt: new Date(end).toISOString().replace(".000Z", "Z") },
      id,
    ),
    { status: 422, code: "invalid_message", field: "/expiresAt" },
  );
  assert.equal(now, end);
  now = start;
  crossDeadline = false;
  const read = caller(app, "messages.read");
  await assert.rejects(store.lookupV2(read, id, false), { status: 404 });
  const receipt = await store.submitV2(writer, mail, id);
  crossDeadline = true;
  assert.equal(await store.claim(app), undefined);
  assert.equal(now, end);
  assert.deepEqual(
    await scoped(db, app, "select 1 from hm_ledger where scope=$1", [
      scope(app),
    ]),
    [],
  );
  assert.equal(
    (await store.get(read, receipt.recipients[0].messageId)).state,
    "queued",
  );
});

test("M7-02 | final primary time caps an unbound handoff and refuses equality before sending", async (t) => {
  const start = Date.now();
  const end = start + 1500;
  const app = edit(fixture(t), (a) => {
    caller(a, "events.read").key.expiresAt = new Date(end).toISOString();
  });
  const db = new Pool({ connectionString: process.env.HC_DB!, max: 1 });
  t.after(() => db.end());
  let instant = start;
  db.on("connect", (client) => {
    client.query = new Proxy(client.query, {
      apply(query, receiver, args) {
        if (args[0] === "select clock_timestamp() instant")
          return Promise.resolve({ rows: [{ instant: new Date(instant) }] });
        return Reflect.apply(query, receiver, args);
      },
    });
  });
  const store = new Store(db, vault, () => start);
  await store.ready(app);
  const receipt = await store.submitV2(caller(app), mail, randomToken());
  const job = await store.claim(app);
  assert.ok(job);
  const budget = await store.fence(app, job.attemptId);
  assert.equal(budget?.access, 1500);
  await store.releaseUnsent(app, job.attemptId);
  instant = end;
  const sink = new Sink();
  const send = t.mock.method(sink, "sendOnce");
  await assert.rejects(dispatch(store, app, sink), { status: 503 });
  assert.equal(send.mock.callCount(), 0);
  const message = await store.get(
    caller(app, "messages.read"),
    receipt.recipients[0].messageId,
  );
  assert.equal(message.state, "retry_wait");
  assert.deepEqual(
    await scoped(db, app, "select outcome from hm_ledger where scope=$1", [
      scope(app),
    ]),
    [{ outcome: "release" }, { outcome: "release" }],
  );
});

test("M7-03 | commercial quota warns or enforces without blocking receipt recovery", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault),
    writer = caller(app);
  await store.ready(app);
  assert.equal((await snapshot(pool, app)).commercialReady, true);
  const rule = (mode: string, revision: number) =>
    scoped(
      pool,
      app,
      "insert into hm_rules(scope,revision,rules,actor) values($1,$2,$3,'test')",
      [
        scope(app),
        revision,
        JSON.stringify([
          {
            id: "news",
            period: { seconds: 60 },
            class: "marketing",
            measure: "accepted",
            mode,
            limit: 1,
          },
        ]),
      ],
    );
  await rule("warn", 1);
  const id = randomToken();
  const receipt = await store.submitV2(writer, mail, id);
  await store.submitV2(writer, mail, randomToken());
  await rule("enforce", 2);
  await assert.rejects(store.submitV2(writer, mail, randomToken()), {
    status: 429,
  });
  assert.deepEqual(await store.submitV2(writer, mail, id), receipt);
});

test("M7-02 | cancellation after accepted handoff cannot retract completed delivery", async (t) => {
  const app = fixture(t),
    store = new Store(pool, vault),
    key = randomToken();
  await store.ready(app);
  const receipt = await store.submitV2(caller(app), mail, key);
  assert.ok(await dispatch(store, app, new Sink()));
  const result = await store.lookupV2(
    caller(app, "messages.cancel"),
    key,
    true,
  );
  assert.equal(result.results[0].state, "delivered");
  assert.equal(
    (
      await store.get(
        caller(app, "messages.read"),
        receipt.recipients[0].messageId,
      )
    ).state,
    "delivered",
  );
  assert.equal(await store.claim(app), undefined);
});
