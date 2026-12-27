import { test } from "node:test";

import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { request } from "node:https";
import { createServer } from "node:http";
import { randomUUID, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { createMailClient, MailError } from "../scripts/integration/email.js";
import { certificates } from "../scripts/explorer/certificates.js";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";
import { dispatch } from "../src/delivery/worker.js";

import { Sink } from "../src/delivery/sink.js";

const utc = (seconds: number) =>
  new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19) + "Z";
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
  }).v2;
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
  // Use the public mTLS route for the guide’s editor and catalog operations too.
  const contact = async (
    path: string,
    op: unknown,
    right: string,
    expected = 200,
  ) => {
    const req = request(config.origin + "/v2/" + path, {
      ...tls,
      agent: false,
      method: op ? "POST" : "GET",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + tokens[right],
        ...(op ? { "Content-Type": "application/json" } : {}),
        "X-HodeConnect-Expected-Scope": config.scope,
      },
    });
    const response = once(req, "response");
    req.end(JSON.stringify(op));
    const [res] = await response;
    assert.equal(res.statusCode, expected);
    assert.match(String(res.headers["x-request-id"]), /^req_[\w-]{24}$/);
    let content = "";
    for await (const part of res.setEncoding("utf8")) content += part;
    const result = JSON.parse(content);
    if (expected >= 400)
      assert.equal(result.requestId, res.headers["x-request-id"]);
    return result;
  };
  const edit = (op: unknown, right = "templates.manage", expected = 200) =>
    contact("template-library", op, right, expected);
  const catalog = (path: string, expected = 200) =>
    contact("templates" + path, undefined, "messages.write", expected);
  const draft = json.find((x) => x.action === "draft"),
    publish = json.find((x) => x.action === "publish"),
    managed = json.find((x) => x.template?.key && x.to);
  assert.ok(draft && publish && managed);
  await edit(draft, "messages.write", 403);
  assert.equal((await edit(draft)).revision, 1);
  await catalog("/report/1", 404);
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

  await t.test("direct use cases in the product guides", async () => {
    for (const scenario of ["identity", "billing", "monitoring"]) {
      const [body] = examples(scenario);
      assert.ok(body?.content, scenario);
      await send(body);
    }
  });

  await t.test(
    "draft, publication and history have distinct versions",
    async () => {
      const key = { key: "report", contractVersion: 1 };
      const operation = randomUUID();
      const next = { ...draft, revision: 2, operation };
      const result = await edit(next);
      assert.equal(result.contentVersion, 3);
      assert.deepEqual(await edit(next), result);
      await edit({ ...next, revision: 3 }, "templates.manage", 409);
      const [head] = (await edit({ action: "list", q: key.key })).templates;
      assert.equal(head.publishedVersion, 1);
      assert.equal(head.contentVersion, 3);
      const history = await edit({ action: "history", ...key, before: 3 });
      assert.deepEqual(
        history.history.map((row: { revision: number }) => row.revision),
        [2, 1],
      );
      const active = await catalog("/report/1");
      assert.equal(active.scope, config.scope);
      assert.equal(active.templates[0].contentVersion, 1);
      assert.equal(active.templates[0].revision, 2);
      assert.deepEqual(await catalog("?q=report"), active);
    },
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
        const previewRequest = {
          action: "preview",
          definition: draft.definition,
          locale,
          variables: template.variables,
        };
        const view = await edit(previewRequest);
        assert.equal(view.locale, chosen);
        assert.equal(view.subject, subject);
        assert.match(view.html, /A &amp; B/);
        assert.match(view.text, /12[,.]34/);
        const annotated = await edit({
          ...previewRequest,
          variables: { ...template.variables, note: "Ek bilgi" },
        });
        assert.doesNotMatch(view.text, /Ek bilgi/);
        assert.match(annotated.text, /Ek bilgi/);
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
      const ref = {
        key: template.key,
        contractVersion: template.contractVersion,
      };
      const version = await edit({
        action: "version",
        ...ref,
        contentVersion: 1,
      });
      assert.equal(version.definition.key, template.key);
      await edit({ action: "publish", ...ref, revision: 3, contentVersion: 1 });
      const job = await write.submit(randomToken(), JSON.stringify(message));
      await edit({ action: "archive", ...ref, revision: 4 });
      assert.equal(await dispatch(store, app, new Sink()), false);
      assert.equal(
        (await read.status(job.recipients[0]!.messageId)).state,
        "failed",
      );
      await edit({ ...draft, revision: 5 }, "templates.manage", 409);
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
      await assert.rejects(read.lookup(key, JSON.stringify(sample)), MailError);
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
  let multi = false,
    expired = false;
  const api = probeServer(probeTLS(dir), (req, res) => {
    const start = req.headers["x-hodeconnect-probe"] === "pending";
    assert.equal(req.url, "/v2/capabilities");
    if (!start && req.headers["x-hodeconnect-probe"])
      assert.equal(req.headers["x-hodeconnect-probe"], ticket);
    res.setHeader("X-HodeConnect-Probe", ticket);
    res.end(
      JSON.stringify({
        apiVersion: 2,
        scope,
        rights: multi ? ["messages.read", "messages.write"] : ["messages.read"],
        credentialExpiresAt: utc(expired ? -60 : 1800),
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
  const filePath = join(dir, "test-token");
  writeFileSync(filePath, config.token, { mode: 0o600 });
  async function cli(expected: number, ...args: string[]) {
    const child = spawn(
      process.execPath,
      ["dist/scripts/integration/check.js", ...args],
      {
        env: {
          HC_TOKEN_FILE: filePath,
          HC_MAIL_TLS_DIR: dir,
          HC_EXPECTED_SCOPE: scope,
          HC_MAIL_ORIGIN: config.origin,
        },
      },
    );
    let output = "";
    for (const ch of [child.stdout, child.stderr])
      ch.on("data", (d) => (output += d));
    const [code] = await once(child, "close");
    assert(!output.includes(config.token));
    assert.equal(code, expected, output);
    if (!code) assert.equal(JSON.parse(output).scope, scope);
  }
  await cli(0);
  await cli(0, "--probe");
  multi = true;
  await cli(1);
  multi = false;
  expired = true;
  await cli(1);
  expired = false;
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
