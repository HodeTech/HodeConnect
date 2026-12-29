import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createMailClient, MailError } from "../scripts/integration/email.js";
import { server } from "../src/api/http.js";
import { registry, digest } from "../src/access/registry.js";
import { parse } from "../src/messaging/content.js";
import { request } from "../src/messaging/submission.js";
import type { Store } from "../src/storage/store.js";
const scope = "example/test/service/development";
const token = "a".repeat(43);
const key = "k".repeat(16);
const acceptedAt = "2027-01-01T00:00:00Z";
const expiresAt = "2027-01-01T01:00:00Z";
const selection = { mode: "direct", senderProfile: "mail", policyRevision: 1 };
const input = {
  to: [{ address: "reader@example.org" }],
  content: { subject: "Hello", text: "Example" },
};
const message = {
  id: "msg_" + "a".repeat(24),
  revision: 1,
  state: "queued",
  acceptedAt,
  updatedAt: acceptedAt,
  expiresAt,
};
const receipt = {
  id: "sub_" + "b".repeat(24),
  acceptedAt,
  expiresAt,
  selection,
  recipients: [
    {
      messageId: message.id,
      role: "to",
      index: 0,
      state: "queued",
      revision: 1,
    },
  ],
};

async function listen(t: TestContext, api: ReturnType<typeof createServer>) {
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const address = api.address();
  assert(address && typeof address !== "string");
  return createMailClient({
    scope,
    token,
    origin: "http://127.0.0.1:" + address.port,
  }).v2;
}
test("M4e-08 | v2 contract describes both choices and shared-copy requirements", () => {
  const { components } = JSON.parse(
    readFileSync("contracts/v2.openapi.json", "utf8"),
  );
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const check = (name: string) =>
    ajv.compile({ components, $ref: "#/components/schemas/" + name });
  const req = check("Submission"),
    reply = check("Receipt");
  assert(!check("TemplateResult")({}));
  assert(!check("Design")({ subject: "missing body" }));
  const envelope = check("Batch"),
    batchResult = check("BatchResponse");
  assert(envelope({ items: [{ key, message: null }] }));
  assert(!envelope({ items: [{ key }] }));
  const error = { index: 0, status: 422, code: "invalid_message" };
  assert(batchResult({ results: [error] }));
  assert(!batchResult({ results: [{ ...error, retryAfter: 1 }] }));
  assert(req(input));
  const examples = components.schemas.Submission.examples;
  for (const example of examples) {
    assert(req(example));
    assert.deepEqual(request.parse(example), example);
  }
  const optional = Array.from(
    readFileSync("docs/integrations/v2.md", "utf8").matchAll(
      /~~~json\n([\s\S]*?)\n~~~/g,
    ),
    (match) => JSON.parse(match[1]!),
  ).find((sample) => sample.classification && sample.unsubscribe);
  assert.ok(optional);
  assert.deepEqual(
    optional,
    examples.find(
      (x: Record<string, unknown>) => x.classification && x.unsubscribe,
    ),
  );
  const classification = { key: "invoice", version: "2" };
  const unsubscribe = { url: "https://example.org/out/token", oneClick: true };
  assert(req({ ...input, classification, unsubscribe }));
  for (const url of [
    "https://.example.org/token",
    "https://example..org/token",
    "https://example.org/?token=opaque",
  ]) {
    const invalid = { ...input, unsubscribe: { ...unsubscribe, url } };
    assert(!req(invalid));
    assert(!request.safeParse(invalid).success);
  }
  assert(!req({ ...input, unsubscribe, visibility: "shared" }));
  assert(
    !req({
      ...input,
      unsubscribe,
      to: [...input.to, { address: "two@example.org" }],
    }),
  );
  assert(!req({ ...input, classification: { ...classification, version: 1 } }));
  for (const address of [
    "a@b..c",
    "a@-b.com",
    "<script>@example.org",
    "x".repeat(65) + "@example.org",
    "a..b@example.org",
  ]) {
    const invalid = { ...input, to: [{ address }] };
    assert(!req(invalid));
    assert(!request.safeParse(invalid).success);
  }
  const international = { ...input, to: [{ address: "a+b@örnek.org" }] };
  assert(req(international));
  assert(request.safeParse(international).success);
  assert(!req({ ...input, cc: input.to }));
  assert(
    req({
      ...input,
      visibility: "shared",
      cc: [{ address: "copy@example.org" }],
    }),
  );
  assert(!req({ ...input, content: { subject: "Incomplete" } }));
  const template = { key: "report", contractVersion: 1, variables: {} };
  assert(req({ to: input.to, template }));
  assert(!req({ to: input.to, template, classification }));
  assert(!req({ ...input, template }));
  assert(reply(receipt));
  assert(!reply({ ...receipt, recipients: [] }));
  assert(!reply({ ...receipt, selection: { ...selection, mode: "template" } }));
  assert(check("TemplateCommand")({ action: "list" }));
});
test("M4e-08 | v2 client rejects inconsistent receipts, incomplete cancellations and malformed event pages", async (t) => {
  let response: unknown;
  let path = "";
  const v2 = await listen(
    t,
    createServer((req, res) => {
      path = req.url!;
      req.resume();
      res.statusCode = path === "/v2/messages" ? 202 : 200;
      res.end(JSON.stringify(response));
    }),
  );
  const body = JSON.stringify(input);
  const invalid = { code: "unconfirmed" };
  response = { valid: true, selection, recipientCount: 1 };
  await v2.validate(body);
  response = receipt;
  assert.deepEqual(await v2.submit(key, body), receipt);
  assert.deepEqual(await v2.lookup(key, body), receipt);
  await assert.rejects(
    v2.lookup(key, JSON.stringify({ ...input, bcc: input.to })),
    invalid,
  );
  const copyBody = JSON.stringify({
    ...input,
    cc: [{ address: "copy@example.org" }],
    visibility: "shared",
  });
  const first = receipt.recipients[0]!;
  const copy = { ...first, role: "cc", messageId: "msg_" + "c".repeat(24) };
  response = { ...receipt, recipients: [first, copy] };
  await v2.submit(key, copyBody);
  for (const recipients of [
    [first],
    [copy, first],
    [first, { ...copy, index: 1 }],
    [first, { ...copy, messageId: first.messageId }],
    [first, copy, copy],
  ]) {
    response = { ...receipt, recipients };
    await assert.rejects(v2.submit(key, copyBody), invalid);
    await assert.rejects(v2.lookup(key, copyBody), invalid);
  }
  const localized = JSON.stringify({
    to: input.to,
    template: {
      key: "report",
      contractVersion: 1,
      locale: "TR",
      exactLocale: true,
      variables: {},
    },
  });
  const chosen = {
    ...selection,
    mode: "template",
    key: "report",
    contractVersion: 1,
    contentVersion: 1,
    requestedLocale: "en",
    resolvedLocale: "en",
  };
  response = { ...receipt, selection: chosen };
  await assert.rejects(v2.submit(key, localized), invalid);
  await assert.rejects(v2.lookup(key, localized), invalid);
  response = {
    valid: true,
    selection: { ...chosen, requestedLocale: "tr" },
    recipientCount: 1,
  };
  await assert.rejects(v2.validate(localized), invalid);
  response = {
    ...receipt,
    selection: { ...chosen, requestedLocale: "tr", resolvedLocale: "tr" },
  };
  await v2.submit(key, localized);
  assert.throws(() => v2.lookup("bad", localized));
  assert.throws(() => v2.cancel("bad"));
  response = { ...receipt, selection: { mode: "direct" } };
  await assert.rejects(v2.submit(key, body), invalid);
  response = { id: receipt.id, recipientCount: 2, results: [message] };
  await assert.rejects(v2.cancel(key), invalid);
  response = { id: receipt.id, recipientCount: 1, results: [message] };
  assert.deepEqual(await v2.cancel(key), response);
  response = { ...message, state: "cancelled" };
  await v2.cancelMessage(message.id);
  assert.equal(path, "/v2/messages/" + message.id + "/cancel");
  const event = {
    message,
    eventId: "evt_" + "b".repeat(24),
    kind: "admission",
    recordedAt: acceptedAt,
  };
  response = { nextCursor: key, items: [] };
  await v2.events(key, 1);
  response = { nextCursor: key, items: [event] };
  await assert.rejects(v2.events(key, 1), invalid);
  const nextCursor = "b".repeat(16);
  response = { nextCursor, items: [event] };
  await v2.events(key, 1);
  assert.equal(path, "/v2/events?limit=1&after=" + key);
  for (const items of [
    [event, event],
    [{ message }],
    [{ ...event, kind: "unrecognized" }],
  ]) {
    response = { nextCursor, items };
    await assert.rejects(v2.events(key, 2), invalid);
  }
});
test("M4e-08 | v2 field pointers preserve static paths and exclude caller-controlled map keys", async (t) => {
  const apps = registry([
    {
      organization: "example",
      project: "test",
      app: "service",
      environment: "development",
      enabled: true,
      from: { alerts: "mail@example.org" },
      route: { type: "sink" },
      credentials: [
        {
          sha256: digest(token),
          apiVersion: 2,
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
      messaging: {
        revision: 1,
        managed: false,
        schedule: false,
        copies: false,
        senders: [
          {
            profile: "mail",
            address: "mail@example.org",
            transport: "alerts",
            class: "notification",
          },
        ],
      },
    },
  ]);
  const v2 = await listen(
    t,
    server(apps, {
      clock: Date.now,
      submitV2(_caller: unknown, raw: unknown) {
        parse(request, raw);
      },
    } as unknown as Store),
  );
  await assert.rejects(
    v2.validate(
      JSON.stringify({ ...input, labels: { "private@example.org": "test" } }),
    ),
    { field: "/labels", code: "invalid_message" },
  );
  await assert.rejects(
    v2.validate(JSON.stringify({ ...input, to: [{ address: "invalid" }] })),
    { field: "/to/0/address" },
  );
  assert.equal(
    new MailError(422, {
      code: "invalid_asset",
      field: "/labels/private@example.org",
    }).field,
    undefined,
  );
});

test("M4f-08/10/11 | optional discovery and independent evidence reads preserve the existing status response", async (t) => {
  let response: unknown;
  let path = "";
  const v2 = await listen(
    t,
    createServer((req, res) => {
      path = req.url!;
      req.resume();
      res.end(JSON.stringify(response));
    }),
  );
  const base = {
    apiVersion: 2,
    scope,
    policyRevision: 1,
    rights: ["messages.write"],
    credentialExpiresAt: expiresAt,
    senders: [
      {
        profile: "mail",
        address: "alerts@example.org",
        class: "notification",
        replyProfiles: [],
      },
    ],
    copies: false,
    assets: false,
    schedule: false,
    retentionDays: 32,
    quota: { mode: "off", revision: 0 },
    content: ["direct"],
  };
  response = base;
  assert.deepEqual(await v2.capabilities(), base);
  const classification = { key: "notice", version: "1" };
  response = {
    ...base,
    classifications: [classification],
    oneClickOrigins: ["https://example.org"],
  };
  const discovered = await v2.capabilities();
  assert.deepEqual(discovered.classifications, [classification]);
  assert.deepEqual(discovered.oneClickOrigins, ["https://example.org"]);
  const invalid = { code: "unconfirmed" };
  for (const extra of [
    { classifications: [{ ...classification, version: 1 }] },
    { oneClickOrigins: ["https://example.org/path"] },
    { oneClickOrigins: ["https://bad_host.example.org"] },
    { oneClickOrigins: ["https://example..org"] },
    { oneClickOrigins: ["http://example.org"] },
  ]) {
    response = { ...base, ...extra };
    await assert.rejects(v2.capabilities(), invalid);
  }
  const senders = [
    ...base.senders,
    { ...base.senders[0], address: "news@example.org" },
    { ...base.senders[0], profile: "news" },
  ];
  for (const quota of [
    { mode: "off", revision: 2 },
    { mode: "enforce", revision: 3 },
  ]) {
    response = {
      ...base,
      senders,
      defaultProfile: "mail",
      defaultAddress: "alerts@example.org",
      quota,
    };
    assert.deepEqual(await v2.capabilities(), response);
  }
  for (const ambiguous of [
    { defaultProfile: "mail" },
    { defaultAddress: "alerts@example.org" },
  ]) {
    response = { ...base, senders, ...ambiguous };
    await assert.rejects(v2.capabilities(), invalid);
  }
  response = message;
  assert.deepEqual(await v2.status(message.id), message);
  await assert.rejects(v2.delivery(message.id), invalid);
  assert.throws(() => v2.delivery("bad"));
  const detail = {
    id: message.id,
    state: "dispatching",
    cancellationRequested: true,
  };
  response = detail;
  assert.deepEqual(await v2.delivery(message.id), detail);
  assert.equal(path, "/v2/messages/" + message.id + "/delivery");
  response = {
    ...detail,
    state: "delivered",
    deliveredAt: "2027-01-01T00:00:00.004Z",
  };
  assert.deepEqual(await v2.delivery(message.id), response);
  response = {
    ...detail,
    state: "submitted",
    providerAcceptedAt: "2027-01-01T00:00:00.001Z",
  };
  assert.deepEqual(await v2.delivery(message.id), response);
  for (const change of [
    { state: "other" },
    { state: "cancelled", cancellationRequested: false },
    { id: "msg_" + "c".repeat(24) },
    { providerAcceptedAt: "2027-02-31T00:00:00.004Z" },
    { deliveredAt: null },
    { cancellationRequested: 1 },
  ]) {
    response = { ...detail, ...change };
    await assert.rejects(v2.delivery(message.id), invalid);
  }
});

test("M6-03 | a batch cannot alias receipts or recipients across items", async (t) => {
  const accepted = { index: 0, status: 202, receipt };
  const failed = { index: 1, status: 422, field: "/", code: "invalid_message" };
  let results: unknown[] = [accepted, failed];
  const v2 = await listen(
    t,
    createServer((req, res) => {
      req.resume();
      res.end(JSON.stringify({ results }));
    }),
  );
  const body = JSON.stringify({
    items: [
      { key, message: input },
      { key: key + "2", message: input },
    ],
  });
  assert.deepEqual((await v2.batch(body)).results, results);
  for (const invalid of [
    [accepted],
    [failed, accepted],
    [accepted, { ...accepted, index: 1 }],
    [
      accepted,
      {
        index: 1,
        status: 202,
        receipt: { ...receipt, id: "sub_" + "c".repeat(24) },
      },
    ],
    [accepted, { ...failed, field: "/items" }],
    [accepted, { ...failed, retryAfter: 3 }],
    [accepted, { ...failed, status: 429, code: "throttled", retryAfter: 0 }],
    [accepted, { ...failed, field: "/template/variables/private" }],
    [accepted, { ...failed, status: 429, code: "quota_exceeded" }],
    [accepted, { ...failed, status: 403, code: "quota_exceeded" }],
    [accepted, { ...failed, unexpected: true }],
  ]) {
    results = invalid;
    await assert.rejects(v2.batch(body), { code: "unconfirmed" });
  }
});

test("M6-03 | closed envelopes reject unknown fields without reproducing private input", async (t) => {
  let response: unknown;
  const v2 = await listen(
    t,
    createServer((req, res) => {
      req.resume();
      res.end(JSON.stringify(response));
    }),
  );
  for (const raw of ["null", '{"items":[{"key": private_demo_text}]}'])
    assert.throws(() => v2.batch(raw), { message: "Invalid batch envelope" });
  const extensions = { scope, batch: null, notifications: "a".repeat(64) };
  const enabled = {
    ...extensions,
    batch: { maxItems: 8, maxBytes: 32768 },
    notifications: null,
  };
  response = enabled;
  assert.deepEqual(await v2.extensions(), enabled);
  const item = { key, message: input };
  for (const items of [
    [item, item],
    Array.from({ length: 9 }, (_, i) => ({ ...item, key: key + i })),
  ]) {
    assert.throws(
      () => v2.batch(JSON.stringify({ items })),
      /Invalid batch envelope/,
    );
  }
  assert.throws(() => v2.batch(" ".repeat(32769)), /Invalid batch size/);
  const eight = Array.from({ length: 8 }, (_, i) => ({
    ...item,
    key: key + i,
  }));
  response = {
    results: eight.map((_, index) => ({
      index,
      status: 429,
      code: "quota_exceeded",
      retryAfter: 3,
    })),
  };
  const raw = JSON.stringify({ items: eight });
  const exact = raw.padEnd(32768);
  assert.deepEqual(await v2.batch(exact), response);
  const multilingual = raw.replace("message", "méssage").padEnd(32768);
  assert.throws(() => v2.batch(multilingual), /Invalid batch size/);
  response = extensions;
  assert.deepEqual(await v2.extensions(), extensions);
  for (const extra of [
    { ...extensions, scope: "other/other/other/development" },
    { ...extensions, extra: true },
    { ...extensions, notifications: "invalid" },
    { scope, batch: null },
    { scope, notifications: null, other: null },
    { ...extensions, batch: { maxItems: 8, maxBytes: 32768, extra: true } },
  ]) {
    response = extra;
    await assert.rejects(v2.extensions(), { code: "unconfirmed", status: 0 });
  }
  response = { results: [{ index: 0, status: 202, receipt }], extra: true };
  await assert.rejects(
    v2.batch(JSON.stringify({ items: [{ key, message: input }] })),
    { code: "unconfirmed" },
  );
});
