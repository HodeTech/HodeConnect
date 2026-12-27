import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import https, { request } from "node:https";
import { certificates } from "./tls-fixture.js";
import { ZohoTransport, zohoRoute } from "../src/delivery/zoho/send.js";
import {
  verifyBatch,
  webhookLimit,
  signingKeys,
} from "../src/delivery/zoho/events.js";
import { webhookServer } from "../src/delivery/zoho/webhook.js";
import { mail, route, now, signed, envelope } from "./zoho-fixture.js";

const accepted = {
  data: [
    {
      code: "EM_104",
      additional_info: [
        { to: { email_address: { address: mail.to.address } } },
      ],
      message: "OK",
    },
  ],
  message: "OK",
  request_id: "example.1",
};
const signal = new AbortController().signal;
test("M5-01 | one envelope, exact direct parts, immutable revision, no silent fallback", async () => {
  const sent: string[] = [];
  const original = structuredClone(route);
  const adapter = new ZohoTransport(original, async (body) => {
    sent.push(body);
    return Response.json(accepted, { status: 201 });
  });
  original.senders.length = 0;
  for (const parts of ["text", "html", "both"] as const) {
    const m = {
      ...mail,
      version2: { ...mail.version2!, parts },
      html: parts === "text" ? "" : mail.html,
      text: parts === "html" ? "" : mail.text,
    };
    assert.deepEqual(await adapter.sendOnce(m, signal, now), {
      outcome: "accepted",
      receiptId: "example.1",
    });
    assert.deepEqual(JSON.parse(sent.at(-1)!), {
      from: { address: mail.from.address, name: mail.from.displayName },
      to: [{ email_address: mail.to }],
      reply_to: [mail.replyTo],
      subject: mail.subject,
      client_reference: mail.attemptId,
      track_opens: false,
      track_clicks: false,
      ...(m.html && { htmlbody: m.html }),
      ...(m.text && { textbody: m.text }),
    });
  }
  const v = mail.version2!;
  for (const m of [
    { ...mail, from: mail.to },
    { ...mail, replyTo: mail.to },
    { ...mail, purpose: "alert" as const },
    { ...mail, visible: { to: mail.to, cc: [mail.from] } },
    { ...mail, version2: { ...v, extraTo: [mail.from] } },
    {
      ...mail,
      version2: {
        ...v,
        files: [
          { name: "x", type: "image/png", data: "AA==", inline: true, id: "x" },
        ],
      },
    },
    { ...mail, version2: { ...v, unsubscribe: "https://example.org/out" } },
    { ...mail, subject: "x\ny" },
    { ...mail, html: "x".repeat(131073) },
    { ...mail, expiresAt: new Date(now).toISOString() },
  ])
    assert.equal(
      (await adapter.sendOnce(m, signal, now)).outcome,
      "not_accepted",
    );
  assert.equal(
    (await adapter.sendOnce(mail, signal, Date.parse(mail.expiresAt) - 1))
      .outcome,
    "not_accepted",
  );
  assert.equal(sent.length, 3);
  const mixed = { ...mail, to: { address: "Reader@example.org" } };
  assert.equal(
    (
      await adapter.sendOnce(
        { ...mixed, visible: { to: mixed.to, cc: [] } },
        signal,
        now,
      )
    ).outcome,
    "accepted",
  );
  const receipt = envelope(mixed);
  Object.assign(receipt.event_message[0]!.event_data.details, {
    to: mail.to.address,
  });
  const key = randomBytes(32);
  assert.equal(
    verifyBatch(signed(receipt, key), route, { current: key }, now)?.items[0]
      ?.destination,
    mixed.to.address,
  );
  assert.deepEqual(await adapter.reconcile(), { outcome: "unsupported" });
  for (const p of [
    { savedContent: true },
    { region: "other" },
    { url: "https://example.org" },
    { tracking: "enabled" },
    { day: 10000001 },
    { second: 10001 },
    { tariff: { ...route.tariff, recipientMicros: Number.MAX_SAFE_INTEGER } },
    { tariff: { ...route.tariff, revision: "_bad" } },
    { senders: ["x".repeat(65) + "@example.org"] },
    { reply: "a@" + "x".repeat(64) + ".org" },
    { day: 0 },
  ])
    assert(!zohoRoute.safeParse({ ...route, ...p }).success);
});

test("M5-01 | the validated region pins a single HTTPS target without cross-region retries", async (t) => {
  const calls: string[] = [];
  const options: https.RequestOptions[] = [];
  t.mock.method(https, "request", (url: string, opts: https.RequestOptions) => {
    options.push(opts);
    calls.push(url);
    throw new Error("Offline");
  });
  for (const region of ["eu", "com"] as const) {
    const config = { ...route, region };
    const sender = ZohoTransport.sender(config, "synthetic");
    config.region = region === "eu" ? "com" : "eu";
    assert.equal((await sender.sendOnce(mail, signal, now)).outcome, "unknown");
  }
  for (const [i, opts] of options.entries()) {
    assert.equal(opts.minVersion, "TLSv1.2");
    assert.equal(opts.rejectUnauthorized, true);
    assert.equal(opts.servername, new URL(calls[i]!).hostname);
    assert.equal(opts.agent, false);
  }
  assert.deepEqual(calls, [
    "https://cpaas.zoho.eu/v1.1/email",
    "https://cpaas.zoho.com/v1.1/email",
  ]);
  for (const region of [
    undefined,
    "EU",
    "eu.example.org",
    "https://example.org",
  ])
    assert(!zohoRoute.safeParse({ ...route, region }).success);
});

test("M5-01 | only documented definitive results release the hold, transport failures never retry", async () => {
  const error = {
    message: "error",
    data: { error_code: "TM_3004", message: "Invalid request" },
  };
  for (const [status, body, outcome] of [
    [400, error, "not_accepted"],
    [400, { ...error, request_id: "example.1" }, "unknown"],
    [201, { ...accepted, request_id: "" }, "unknown"],
    [201, { ...accepted, data: [] }, "unknown"],
    [
      201,
      { ...accepted, data: [...accepted.data, ...accepted.data] },
      "unknown",
    ],
    [202, accepted, "unknown"],
    [201, "x".repeat(16385), "unknown"],
    [429, error, "unknown"],
    [503, error, "unknown"],
    [0, null, "unknown"],
  ] as const) {
    let calls = 0;
    const a = new ZohoTransport(route, async () => {
      calls++;
      if (!status) throw new Error("lost response");
      return Response.json(body, { status });
    });
    assert.equal((await a.sendOnce(mail, signal, now)).outcome, outcome);
    assert.equal(calls, 1);
  }
});
test("M5-02 | Agent-bound bytes, timestamp, overlap, malformed messages and mixed batches", async () => {
  const old = randomBytes(32),
    key = randomBytes(32);
  const keys = { current: key, previous: { key: old, rotatedAt: now } };
  const body = envelope(),
    input = signed(body, key);
  const check = (raw = input) => verifyBatch(raw, route, keys, now);
  const event = check()?.items[0];
  assert.equal(event?.kind, "delivered");
  const retry = check(signed({ ...body, webhook_request_id: "second" }, key))!;
  assert.notEqual(retry.payloadHash, check()?.payloadHash);
  assert.notEqual(retry.requestHash, check()?.requestHash);
  const alt = { ...mail, from: { address: "second@example.org" } };
  const copy = verifyBatch(
    signed(envelope(alt), key),
    { agent: route.agent, senders: [...route.senders, alt.from.address] },
    keys,
    now,
  );
  assert(copy?.items[0]?.source && copy.items[0].source !== event.source);
  assert.equal(
    check(signed({ ...body, webhook_request_id: "retry" }, old))?.items[0]
      ?.eventKey,
    event?.eventKey,
  );
  assert(
    !verifyBatch(signed(body, old, now + 300000), route, keys, now + 300000),
  );
  assert(!check(signed({ ...body, mailagent_key: "another" }, key)));
  assert(!check(signed(body, key, now + 300001)));
  assert(!check(signed(body, key, now - 300001)));
  assert(
    !check({ ...input, raw: Buffer.concat([input.raw, Buffer.from(" ")]) }),
  );
  assert(!check(signed('{"a":1,"a":2}', key)));
  for (const suffix of [";ts=" + now, ";s=%", "x"])
    assert(
      !check({
        ...input,
        headers: {
          "producer-signature": input.headers["producer-signature"] + suffix,
        },
      }),
    );
  for (const [name, kind] of [
    ["fbl_complaint", "complaint"],
    ["hardbounce", "hard_bounce"],
    ["softbounce", "soft_bounce"],
  ] as const) {
    assert.equal(
      check(signed(envelope(mail, name), key))?.items[0]?.kind,
      kind,
    );
  }
  assert.deepEqual(
    check(signed(envelope(mail, "_h_ar_d   bounce_"), key))?.items,
    [null],
  );
  const msg = body.event_message[0]!;
  assert(!check(signed({ ...body, event_message: Array(65).fill(msg) }, key)));
  const mixed = signed(
    {
      ...body,
      event_message: [
        msg,
        {},
        { ...msg, event_data: { object: "hardbounce", details: {} } },
        { ...msg, email_info: { ...msg.email_info, to: [] } },
      ],
    },
    key,
  );
  assert.deepEqual(check(mixed)?.items, [event, null, null, null]);
  const upper = envelope({
    ...mail,
    from: { address: mail.from.address.toUpperCase() },
  });
  assert.equal(check(signed(upper, key))?.items[0]?.source, event.source);
  const port = new ZohoTransport(route, async () => Response.error(), keys);
  assert.deepEqual(await port.verifyAndNormalize(input), {
    outcome: "verified",
    events: [event],
  });
  assert.deepEqual(await port.verifyAndNormalize(mixed), {
    outcome: "quarantine",
  });
});
test("M5-02 | independent TLS ingress acknowledges only after persistence", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-zoho-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const read = (name: string) => readFileSync(join(dir, name + ".pem"));
  const key = randomBytes(32);
  const source = structuredClone(route),
    rotation = { current: Buffer.from(key) };
  let commits = 0;
  const server = webhookServer(
    { key: read("key"), cert: read("cert") },
    source,
    rotation,
    async (batch) => {
      assert.equal(batch.items[0]?.kind, "delivered");
      if (++commits === 1) throw new Error("database down");
    },
  );
  source.agent = "changed";
  source.senders.length = 0;
  rotation.current.fill(0);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  const post = (
    data: ReturnType<typeof signed>,
    path = "/events",
    method = "POST",
    extra: Record<string, string | string[]> = {},
  ) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: address.port,
          ca: read("ca"),
          method,
          path,
          headers: {
            "content-type": "application/json",
            ...data.headers,
            ...extra,
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end(method === "GET" ? undefined : data.raw);
    });
  const data = signed(envelope(), key);
  assert.equal(await post(data, "/events", "GET"), 404);
  assert.equal(
    await post(data, "/events", "POST", { "content-type": "text/plain" }),
    415,
  );
  assert.equal(
    await post(data, "/events", "POST", { "content-encoding": "gzip" }),
    415,
  );
  assert.equal(
    await post(data, "/events", "POST", {
      "producer-signature": ["first", "second"],
    }),
    401,
  );
  assert.equal(await post(signed("x".repeat(webhookLimit), key)), 401);
  assert.throws(() =>
    signingKeys({ current: key, previous: { key, rotatedAt: now } }),
  );
  assert.throws(() => signingKeys({ current: randomBytes(31) }));
  assert.equal(await post(data, "/v2/messages"), 404);
  assert.equal(await post(signed(envelope(), randomBytes(32))), 401);
  assert.equal(await post(signed("x".repeat(webhookLimit + 1), key)), 413);
  assert.equal(await post(data), 503);
  assert.equal(await post(data), 200);
  assert.equal(commits, 2);
});

test("M5-01 | conflicting acceptance and stalled body stay unknown", async () => {
  const response = { ...accepted, error_code: "TM_3004" };
  const port = new ZohoTransport(route, async () =>
    Response.json(response, { status: 201 }),
  );
  assert.equal((await port.sendOnce(mail, signal, now)).outcome, "unknown");
  let cancelled = false;
  const slow = new ZohoTransport(
    route,
    async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
        { status: 201 },
      ),
  );
  const abort = new AbortController();
  const pending = slow.sendOnce(mail, abort.signal, now);
  await Promise.resolve();
  abort.abort();
  assert.deepEqual(await pending, { outcome: "unknown", reason: "timeout" });
  assert(cancelled);
});

test("M5-01, M5-02 | v2 canonical mailbox syntax survives transport and evidence", async () => {
  const m = { ...mail, to: { address: "foo&bar@xn--rnek-4qa.xn--55qx5d" } };
  const key = randomBytes(32);
  const a = new ZohoTransport(
    route,
    async () =>
      Response.json(
        {
          ...accepted,
          data: [
            {
              ...accepted.data[0],
              additional_info: [{ to: { email_address: {} } }],
            },
          ],
        },
        { status: 201 },
      ),
    { current: key },
  );
  assert.equal((await a.sendOnce(m, signal, now)).outcome, "accepted");
  const event = envelope(m);
  assert.equal(
    (await a.verifyAndNormalize(signed(event, key))).outcome,
    "verified",
  );
  Object.assign(event.event_message[0]!.event_data.details, {
    to: mail.to.address,
  });
  assert.equal(
    (await a.verifyAndNormalize(signed(event, key))).outcome,
    "quarantine",
  );
});
