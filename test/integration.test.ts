import { test } from "node:test";
import { parse } from "yaml";
import assert from "node:assert/strict";
import { once } from "node:events";
import { execFile, spawn } from "node:child_process";
import { request } from "node:https";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { randomUUID, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import {
  createMailClient,
  MailError,
  selectSender,
} from "../scripts/integration/email.js";
import { certificates } from "../scripts/explorer/certificates.js";
import {
  digest,
  randomToken,
  registry,
  scope,
  type App,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";
import { submission, validAdmission, validKey } from "../src/api/openapi.js";
import { dispatch } from "../src/delivery/worker.js";
import { activeProduct } from "../src/messages/catalog.js";
import { Sink } from "../src/delivery/sink.js";

const fixture = (file: string) =>
  JSON.parse(readFileSync("contracts/" + file + ".json", "utf8"));
const utc = (seconds: number) =>
  new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19) + "Z";

test("M4d-10 | public integration examples match the synthetic catalog and template contract", () => {
  const guide = (file: string) =>
    readFileSync("docs/integrations/" + file + ".md", "utf8");
  const examples = Array.from(
    guide("email").matchAll(/~~~http\n([\s\S]*?)\n~~~/g),
    (m) => m[1]!,
  );
  assert.equal(examples.length, 2);
  const [request, response] = examples as [string, string];
  const body = JSON.parse(request.split("\n\n")[1]!);
  submission(body);
  assert(validKey(/^Idempotency-Key: (.+)$/m.exec(request)?.[1]));
  assert(validAdmission(JSON.parse(response.split("\n\n")[1]!)));
  const sample: App = fixture("catalog/console");
  assert.equal(
    /^X-HodeConnect-Expected-Scope: (.+)$/m.exec(request)?.[1],
    scope(sample),
  );
  const product = activeProduct(
    sample.catalog!,
    "alerts",
    body.template.locale,
  );
  assert(product);
  assert.deepEqual(body.sender, {
    organization: sample.organization,
    project: sample.project,
    application: sample.app,
    environment: sample.environment,
    profile: product.sender,
  });
  assert.equal(body.template.key, product.key);
  assert.equal(body.template.version, product.version);
  assert.deepEqual(body.template.content, { id: product.revision, version: 1 });
  const json = (file: string) =>
    Array.from(guide(file).matchAll(/```json\n([\s\S]*?)\n```/g), (m) =>
      JSON.parse(m[1]!),
    );
  assert.deepEqual(json("product")[0], body);
  const [draft, selected] = json("template-library");
  const { schemas } = parse(
    readFileSync("contracts/templates.openapi.yaml", "utf8"),
  ).components;
  assert.deepEqual(draft, schemas.Create.examples[0]);
  assert.equal(draft.base, product.revision);
  const preview = schemas.Preview.examples[0];
  assert.deepEqual(selected, {
    key: product.key,
    version: product.version,
    content: { id: draft.id, version: 2 },
    locale: preview.locale,
    variables: preview.variables,
  });
  submission({ ...body, template: selected });
});

test("M4c-08 | product backends discover, submit, replay and consume scoped email over mTLS", async (t) => {
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  t.after(() => pool.end());
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
  );
  let previous: string | undefined;
  for (const sample of fixture("catalog/examples") as App[]) {
    assert.equal(sample.route.type, "sink");
    const dir = mkdtempSync(join(tmpdir(), "hc-app-"));
    t.after(() => rmSync(dir, { force: true, recursive: true }));
    certificates(dir);
    const file = (name: string) => readFileSync(join(dir, name));
    const tls = {
      ca: file("ca.pem"),
      cert: file("client.pem"),
      key: file("client-key.pem"),
    };
    // Use an independent namespace in the parallel test database.
    sample.organization = "integration";
    const alias = "incidents@uptimefinch.example.org";
    if (sample.project === "uptimefinch")
      sample.route = { type: "sink", aliases: { alerts: [alias] } };
    sample.catalog!.scope = scope(sample);
    for (const p of sample.catalog!.products) p.owner = scope(sample);
    const token = randomToken(),
      reader = randomToken(),
      expiresAt = utc(1800);
    const [app] = registry([
      {
        ...sample,
        workload: new X509Certificate(tls.cert).fingerprint256
          .replaceAll(":", "")
          .toLowerCase(),
        credentials: [
          {
            sha256: digest(token),
            scopes: ["messages.write", "messages.read", "messages.cancel"],
            expiresAt,
          },
          { sha256: digest(reader), scopes: ["events.read"], expiresAt },
        ],
      },
    ]);
    assert(app);
    await store.ready(app);
    const api = server([app], store, undefined, dir);
    api.listen(0, "127.0.0.1");
    await once(api, "listening");
    t.after(() => {
      api.close();
      api.closeAllConnections();
    });
    const addr = api.address();
    assert(addr && typeof addr !== "string");
    const config = {
      origin: "https://127.0.0.1:" + addr.port,
      scope: scope(app),
      token,
      tls,
    };
    const mail = createMailClient(config),
      feed = createMailClient({ ...config, token: reader });
    assert((await mail.capabilities()).scopes.includes("messages.write"));
    await assert.rejects(
      createMailClient({
        ...config,
        scope: config.scope.replace("/development", "/staging"),
      }).capabilities(),
      { status: 403 },
    );
    await assert.rejects(mail.events(), { status: 403 });
    if (previous) await assert.rejects(mail.status(previous), { status: 404 });
    const scenario =
      app.project === "relavium"
        ? "sign-in"
        : app.project === "uptimefinch"
          ? "incident"
          : "renewal";
    const body = fixture("examples/" + scenario);
    const { key, version, locale } = body.template;
    const entry = await mail.template(body.sender, key, version, locale);
    if (scenario === "incident") {
      assert.deepEqual(entry.senderAddresses, [app.from.alerts, alias]);
      assert.throws(() => selectSender(entry));
    } else assert.deepEqual(selectSender(entry), entry.sender);
    const choices = {
      ...entry,
      senderAddresses: ["primary@example.org", "other@example.org"],
    };
    for (const bad of [
      "a@",
      "a@b@c",
      "a@-invalid.org",
      "a@bad..net",
      "a@bad.net\n",
      "a".repeat(65) + "@mail.org",
    ])
      assert.throws(
        () =>
          selectSender(
            { ...entry, senderAddresses: ["one@example.org", bad] },
            bad,
          ),
        /Invalid sender address list/,
      );
    assert.throws(() => selectSender(choices));
    assert.throws(() => selectSender(choices, "foreign@example.org"));
    assert.deepEqual(selectSender(choices, "other@example.org"), {
      ...entry.sender,
      address: "other@example.org",
    });
    assert(entry.content);
    const tokenPath = join(dir, "writer");
    writeFileSync(tokenPath, token, { mode: 0o600 });
    const probe = (id: string) =>
      promisify(execFile)(
        process.execPath,
        [
          "dist/scripts/integration/check.js",
          body.sender,
          key,
          String(version),
          locale,
          id,
        ],
        {
          env: {
            HC_MAIL_ORIGIN: config.origin,
            HC_EXPECTED_SCOPE: config.scope,
            HC_TOKEN_FILE: tokenPath,
            HC_MAIL_TLS_DIR: dir,
          },
        },
      );
    const { stdout } = await probe(entry.content.id);
    assert(!stdout.includes(token));
    assert.equal(JSON.parse(stdout).content.version, entry.content.version);
    await assert.rejects(probe("custom.absent"), { code: 1 });
    assert.equal((await feed.events()).items.length, 0);
    await assert.rejects(
      mail.template(body.sender, key, version, locale, "custom.missing"),
      /one active/,
    );
    body.channel = "email";
    body.sender = selectSender(
      entry,
      scenario === "incident" ? alias : undefined,
    );
    body.template.content = entry.content;
    body.expiresAt = utc(240);
    if (body.sendAt) {
      assert(entry.schedule);
      body.sendAt = utc(60);
      body.template.variables.renewalDate = utc(86400).slice(0, 10);
    }
    const cursor = (await feed.events()).nextCursor;
    const intent = randomUUID(),
      bytes = JSON.stringify(body);
    const first = await mail.submit(intent, bytes);
    if (scenario === "incident") {
      const alternate = (address: string | undefined) =>
        JSON.stringify({ ...body, sender: { ...entry.sender, address } });
      await assert.rejects(mail.submit(intent, alternate(app.from.alerts)), {
        status: 409,
      });
      await assert.rejects(
        mail.submit(randomUUID(), alternate("foreign@uptimefinch.example.org")),
        { status: 403 },
      );
      await assert.rejects(mail.submit(randomUUID(), alternate(undefined)), {
        status: 403,
      });
    }
    assert.equal((await mail.submit(intent, bytes)).id, first.id);
    await assert.rejects(
      mail.submit(intent, JSON.stringify({ ...body, reference: "changed" })),
      { status: 409, code: "conflict" },
    );
    await assert.rejects(
      mail.submit(randomUUID(), JSON.stringify({ ...body, channel: "sms" })),
      { status: 422, code: "invalid_message" },
    );
    await assert.rejects(feed.status(first.id), { status: 403 });
    const target = body.sendAt ? "cancelled" : "delivered";
    if (body.sendAt) {
      assert.equal(first.state, "scheduled");
      assert.equal((await mail.cancel(first.id)).state, target);
      assert.equal((await mail.cancel(first.id)).state, target);
    } else {
      assert.equal(await dispatch(store, app, new Sink()), true);
      await assert.rejects(mail.cancel(first.id), {
        status: 409,
        code: "too_late",
      });
    }
    assert.equal((await mail.status(first.id)).state, target);
    const page = await feed.events(cursor);
    assert(
      page.items.some(
        (e) => e.message.id === first.id && e.message.state === target,
      ),
    );
    assert.equal((await feed.events(page.nextCursor, 1)).items.length, 0);
    previous = first.id;
  }
});

test("M4c-08 | local client rejects unsafe configurations, never follows redirects or retries automatically", async (t) => {
  const config = {
    origin: "http://127.0.0.1:3100",
    token: randomToken(),
    scope: "demo/mail/backend/development",
  };
  for (const origin of [
    "http://example.org",
    "https://example.org",
    "http://user@127.0.0.1",
    "http://127.0.0.1/path",
    "http://127.0.0.1?next",
  ])
    assert.throws(() => createMailClient({ ...config, origin }));
  assert.throws(() =>
    createMailClient({ ...config, scope: "demo/mail/backend/staging" }),
  );
  let count = 0;
  const fake = createServer((req, res) => {
    count++;
    assert.equal(req.headers["x-hodeconnect-expected-scope"], config.scope);
    res.writeHead([302, 503, 202][count - 1] ?? 404, {
      Location: "/other",
      "Retry-After": "30",
    });
    res.end(
      JSON.stringify({
        code: "unavailable",
        requestId: "req_example",
        field: "private@example.org",
        detail: config.token,
      }),
    );
  });
  fake.listen(0, "127.0.0.1");
  await once(fake, "listening");
  t.after(() => {
    fake.close();
    fake.closeAllConnections();
  });
  const addr = fake.address();
  assert(addr && typeof addr !== "string");
  const mail = createMailClient({
    ...config,
    origin: "http://127.0.0.1:" + addr.port,
  });
  assert.throws(() => mail.status("../other"));
  assert.throws(() => mail.events("bad&limit=1"));
  assert.throws(() => mail.submit(randomUUID(), "ü".repeat(16385)));
  await assert.rejects(mail.capabilities(), { status: 302 });
  await assert.rejects(mail.submit(randomUUID(), "{}"), (err) => {
    assert(err instanceof MailError);
    assert.equal(err.status, 503);
    assert.equal(err.retryAfter, 30);
    assert.equal(err.requestId, "req_example");
    assert.equal(err.field, undefined);
    assert(!JSON.stringify(err).includes(config.token));
    return true;
  });
  await assert.rejects(mail.submit(randomUUID(), "{}"), {
    code: "unconfirmed",
  });
  assert.equal(count, 3);
});

test("M4e-16 | v2 guide on a new scope, two mTLS clients and one right per token", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-v2-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  certificates(dir);
  const file = (name: string) => readFileSync(join(dir, name));
  const tls = {
    ca: file("ca.pem"),
    cert: file("client.pem"),
    key: file("client-key.pem"),
  };
  const tokens = Object.fromEntries(
    [
      "messages.write",
      "messages.read",
      "messages.cancel",
      "events.read",
      "templates.manage",
    ].map((k) => [k, randomToken()]),
  );
  const address = "notify@example.org";
  const [app] = registry([
    {
      organization: "lab",
      project: "guide",
      app: "reports",
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      from: { alerts: address },
      messaging: {
        revision: 1,
        managed: true,
        copies: true,
        schedule: true,
        validitySeconds: 3600,
        senders: [
          {
            profile: "service",
            class: "notification",
            address,
            transport: "alerts",
          },
        ],
      },
      workload: new X509Certificate(tls.cert).fingerprint256
        .replaceAll(":", "")
        .toLowerCase(),
      credentials: Object.entries(tokens).map(([right, token]) => ({
        apiVersion: 2,
        sha256: digest(token),
        scopes: [right],
        expiresAt: utc(1800),
      })),
    },
  ]);
  assert.ok(app);
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  t.after(() => pool.end());
  const store = new Store(
    pool,
    new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
  );
  await store.ready(app);
  const api = server([app], store, undefined, dir);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const addr = api.address();
  assert.ok(addr && typeof addr !== "string");
  const config = {
    origin: "https://127.0.0.1:" + addr.port,
    scope: scope(app),
    tls,
  };
  const client = (right: string) =>
    createMailClient({ ...config, token: tokens[right]! }).v2;
  const examples = (guide: string) =>
    Array.from(
      readFileSync("docs/integrations/" + guide + ".md", "utf8").matchAll(
        /~~~json\n([\s\S]*?)\n~~~/g,
      ),
      (m) => JSON.parse(m[1]!),
    );
  const json = examples("v2");
  const sample = json.find((x) => x.content?.text && x.to);
  assert.ok(sample);
  const lab = spawn("python3", ["-I", "scripts/integration/local-v2.py"], {
    stdio: ["pipe", "ignore", "inherit"],
    env: { PATH: process.env.PATH },
    timeout: 15000,
  });
  const finished = once(lab, "close");
  lab.stdin.end(
    JSON.stringify({
      dir,
      port: addr.port,
      scope: scope(app),
      tokens: Object.fromEntries(
        Object.entries(tokens).filter(([name]) => name !== "templates.manage"),
      ),
      body: sample,
    }),
  );
  assert.equal((await finished)[0], 0);
  const write = client("messages.write"),
    read = client("messages.read"),
    feed = client("events.read");
  const before = await feed.events();
  assert.equal((await write.capabilities()).scope, config.scope);
  const send = async (body: unknown) => {
    const original = JSON.stringify(body),
      key = randomToken();
    assert.equal((await write.validate(original)).recipientCount, 1);
    const receipt = await write.submit(key, original);
    assert.deepEqual(await write.submit(key, original), receipt);
    assert.deepEqual(await read.lookup(key, original), receipt);
    assert.equal(await dispatch(store, app, new Sink()), true);
    assert.equal(
      (await read.status(receipt.recipients[0]!.messageId)).state,
      "delivered",
    );
    return receipt.recipients[0]!.messageId;
  };
  const first = await send(sample);
  // Use the public mTLS route for the guide's editor operations too.
  const edit = async (
    op: unknown,
    right = "templates.manage",
    expected = 200,
  ) => {
    const req = request(config.origin + "/v2/template-library", {
      ...tls,
      agent: false,
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + tokens[right],
        "Content-Type": "application/json",
        "X-HodeConnect-Expected-Scope": config.scope,
      },
    });
    const response = once(req, "response");
    req.end(JSON.stringify(op));
    const [res] = await response;
    assert.equal(res.statusCode, expected);
    let content = "";
    for await (const part of res.setEncoding("utf8")) content += part;
    return JSON.parse(content);
  };
  const draft = json.find((x) => x.action === "draft"),
    publish = json.find((x) => x.action === "publish"),
    managed = json.find((x) => x.template?.key && x.to);
  assert.ok(draft && publish && managed);
  await edit(draft, "messages.write", 403);
  assert.equal((await edit(draft)).revision, 1);
  const preview = await edit({
    action: "preview",
    definition: draft.definition,
    locale: managed.template.locale,
    variables: managed.template.variables,
  });
  assert.equal(preview.locale, managed.template.locale);
  assert.ok(preview.text.includes(managed.template.variables.title));
  assert.equal((await edit(publish)).revision, 2);
  const second = await send(managed);
  assert.notEqual(first, second);
  const page = await feed.events(before.nextCursor);
  assert.deepEqual(
    page.items
      .filter((e) => e.message.state === "delivered")
      .map((e) => e.message.id),
    [first, second],
  );

  await t.test(
    "multilingual library example, exact locale and withdrawal",
    async () => {
      const library = examples("template-library");
      const draft = library.find((x) => x.definition?.key === "summary"),
        publish = library.find(
          (x) => x.action === "publish" && x.key === "summary",
        ),
        message = library.find((x) => x.template?.key === "summary");
      assert.ok(draft && publish && message);
      const { template } = message;
      for (const [locale, chosen, subject] of [
        ["tr", "tr", "Özetiniz"],
        [template.locale, "en", "Your summary"],
      ]) {
        const view = await edit({
          action: "preview",
          definition: draft.definition,
          locale,
          variables: template.variables,
        });
        assert.equal(view.locale, chosen);
        assert.equal(view.subject, subject);
        assert.match(view.html, /A &amp; B/);
        assert.match(view.text, /12[,.]34/);
      }
      const op = { ...draft, operation: randomUUID() };
      const saved = await edit(op);
      assert.equal(saved.revision, 1);
      assert.deepEqual(await edit(op), saved);
      const published = await edit(publish);
      assert.equal(published.revision, 2);
      await assert.rejects(
        write.validate(
          JSON.stringify({
            ...message,
            template: { ...template, exactLocale: true },
          }),
        ),
        { status: 422, code: "locale_unavailable" },
      );
      await send(message);
      await edit({
        action: "disable",
        key: template.key,
        contractVersion: template.contractVersion,
        revision: published.revision,
      });
      await assert.rejects(write.validate(JSON.stringify(message)), {
        status: 422,
        code: "template_unavailable",
      });
    },
  );

  await t.test(
    "shared recipients, immutable receipt and pre-admission cancellation",
    async () => {
      const shared = json.find((x) => x.visibility === "shared");
      assert.ok(shared);
      const cancel = client("messages.cancel");
      const body = JSON.stringify(shared),
        key = randomToken();
      assert.equal((await write.validate(body)).recipientCount, 3);
      const receipt = await write.submit(key, body);
      const result = await cancel.cancel(key);
      assert.ok("results" in result);
      assert.equal(result.id, receipt.id);
      assert.deepEqual(
        new Set(result.results.map((m) => m.id)),
        new Set(receipt.recipients.map((r) => r.messageId)),
      );
      assert.ok(result.results.every((m) => m.state === "cancelled"));
      assert.deepEqual(await read.lookup(key, body), receipt);
      const blocked = randomToken();
      assert.deepEqual(await cancel.cancel(blocked), { cancelled: true });
      assert.deepEqual(await read.lookup(blocked, body), { cancelled: true });
      await assert.rejects(write.submit(blocked, body), {
        status: 409,
        code: "cancelled",
      });
    },
  );
});

import { createServer as probeServer } from "node:https";
import { tlsConfig as probeTLS } from "../src/access/tls.js";
test("v2 mTLS probe keeps the ticket on second-step drift and rejects unrelated trust roots", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-probe-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const file = (name: string) => readFileSync(join(dir, name));
  const tls = {
    ca: file("ca.pem"),
    cert: file("client.pem"),
    key: file("client-key.pem"),
  };
  const ticket = randomUUID(),
    scope = "lab/guide/reports/development";
  let revision = 1;
  const api = probeServer(probeTLS(dir), (req, res) => {
    const start = req.headers["x-hodeconnect-probe"] === "pending";
    assert.equal(req.url, "/v2/capabilities");
    if (!start) assert.equal(req.headers["x-hodeconnect-probe"], ticket);
    res.setHeader("X-HodeConnect-Probe", ticket);
    res.end(
      JSON.stringify({
        apiVersion: 2,
        scope,
        rights: ["messages.read"],
        credentialExpiresAt: utc(1800),
        policyRevision: start ? 1 : revision,
        content: [],
        senders: [],
        copies: false,
        assets: false,
        schedule: false,
        retentionDays: 32,
        quota: { revision: 0, mode: "off" },
      }),
    );
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const addr = api.address();
  assert.ok(addr && typeof addr !== "string");
  const config = {
    origin: "https://127.0.0.1:" + addr.port,
    scope,
    tls,
    token: randomToken(),
  };
  const client = createMailClient(config).v2;
  assert.deepEqual(await client.probe(), {
    scope,
    right: "messages.read",
    receipt: ticket,
  });
  revision = 2;
  await assert.rejects(client.probe(), { receipt: ticket });
  await assert.rejects(
    createMailClient({ ...config, tls: { ...tls, ca: tls.cert } }).v2.probe(),
    { code: "unconfirmed" },
  );
});
