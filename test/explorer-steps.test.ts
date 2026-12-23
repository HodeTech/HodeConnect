import assert from "node:assert/strict";
import { test } from "node:test";
import {
  prepare,
  plan,
  evaluate,
  intentCache,
} from "../scripts/explorer/steps.js";

const context = {
  now: Date.parse("2027-02-01T10:00:00Z"),
  uuid: "a-local-reference",
};
const source = JSON.stringify({
  template: { locale: "en-US" },
  expiresAt: "2027-02-01T10:01:00Z",
});
const fields = {
  "headers.Accept": "application/json",
  "headers.Content-Type": "application/json",
};

test("M1-01 | request rules preserve the original input and replay the same generated values", () => {
  const before = JSON.stringify({
    "body.template.locale": "tr-TR",
    "body.reference": "{{uuid}}",
    "body.expiresAt": "{{now+300}}",
    "headers.Accept": "*/*",
    "headers.Content-Type": "application/json; charset=utf-8",
  });
  const prepared = prepare(before, fields, source, new Map(), context);
  assert.deepEqual(JSON.parse(prepared.body!), {
    reference: context.uuid,
    expiresAt: "2027-02-01T10:05:00Z",
    template: { locale: "tr-TR" },
  });
  assert.equal(prepared.fields["headers.Accept"], "*/*");
  assert.equal(
    prepared.fields["headers.Content-Type"],
    "application/json; charset=utf-8",
  );
  assert.equal(fields["headers.Accept"], "application/json");
  assert.deepEqual(
    prepare(before, prepared.fields, prepared.body, new Map(), context),
    prepared,
  );
  assert.equal(prepare("", fields, source, new Map(), context).body, source);
});

test("M1-01 | reject unknown fields, malformed scripts, unsupported headers and missing variables before sending", () => {
  const vars = new Map();
  for (const rule of [
    "{",
    "[]",
    "return 1",
    '{"body.template.missing":42}',
    '{"headers.Authorization":"test"}',
    '{"headers.Accept":"text/html"}',
    '{"params.limit":4}',
    '{"body.reference":"{{missing}}"}',
    '{"body.prototype":"x"}',
    " ".repeat(4097),
  ])
    assert.throws(
      () => prepare(rule, fields, source, vars, context),
      /JSON|4096|Gövde|alan|Başlıklar|Değişken/,
    );
  assert.throws(() =>
    prepare('{"body.reference":"x"}', fields, undefined, vars, context),
  );
  for (const rule of [
    "[]",
    '{"expect":{"status":{}}}',
    '{"expect":{"no.field":3}}',
    '{"run":"x"}',
    '{"save":{"uuid":"body.id"}}',
    '{"save":{"mesaj":5}}',
    '{"save":{"mesaj":"url"}}',
    '{"save":{"mesaj":"body.constructor"}}',
    JSON.stringify({
      expect: Object.fromEntries(
        Array.from({ length: 17 }, (_, i) => ["body.f" + i, i]),
      ),
    }),
  ])
    assert.throws(
      () => plan(rule, vars),
      /JSON|Yanıt|[Aa]lan|yolu|[Dd]eğişken|save|[Kk]ayıt/,
    );
  assert.equal(vars.size, 0);
});

test("M1-02/03 | only complete passing checks export values for status and event requests", () => {
  const vars = new Map();
  const response = {
    status: 200,
    body: {
      items: [{ message: { id: "msg_0123456789abcdef", revision: 3 } }],
      nextCursor: "next_page_0123456789",
    },
    headers: { "x-request-id": "req_demo" },
  };
  const program = plan(
    JSON.stringify({
      expect: {
        status: 200,
        "body.items.0.message.revision": 3,
        "headers.X-Request-Id": { exists: true },
      },
      save: { mesaj: "body.items.0.message.id", imlec: "body.nextCursor" },
    }),
    vars,
  );
  const results = evaluate(program, response, vars);
  assert.equal(results.length, 5);
  assert(results.every((r) => r.pass));
  assert.equal(
    prepare(
      '{"params.messageId":"{{mesaj}}"}',
      { "params.messageId": "" },
      undefined,
      vars,
      context,
    ).fields["params.messageId"],
    response.body.items[0]!.message.id,
  );
  assert.deepEqual(
    prepare(
      '{"params.limit":2,"params.after":"{{imlec}}"}',
      { "params.limit": "10", "params.after": "" },
      undefined,
      vars,
      context,
    ).fields,
    { "params.limit": "2", "params.after": response.body.nextCursor },
  );
  const check = (text: string) => evaluate(plan(text, vars), response, vars);
  assert(check('{"expect":{"body.nextCursor":"{{imlec}}"}}')[0]!.pass);
  for (const script of [
    '{"expect":{"status":"200"},"save":{"mesaj":"body.nextCursor"}}',
    '{"save":{"missing":"body.none","mesaj":"body.nextCursor"}}',
    '{"expect":{"body.missing":{"exists":true}},"save":{"mesaj":"body.nextCursor"}}',
    '{"save":{"list":"body.items","mesaj":"body.nextCursor"}}',
  ]) {
    assert(check(script).some((r) => !r.pass));
    assert.equal(vars.get("mesaj"), response.body.items[0]!.message.id);
    assert.equal(vars.size, 2);
  }
});

test("M1-01 | retries retain generated values across key switches and shortcuts preserve their target", () => {
  const cache = intentCache();
  const vars = new Map([["mesaj", "first"]]);
  const first = cache.prepare("A", "rule", vars);
  first.commit();
  vars.set("mesaj", "second");
  const other = cache.prepare("B", "rule", vars);
  assert.notEqual(first.snapshot.uuid, other.snapshot.uuid);
  other.commit();
  assert.deepEqual(cache.prepare("A", "rule", vars).snapshot, first.snapshot);
  const invalid = cache.prepare("A", "edited", vars);
  assert.equal(invalid.snapshot.vars.get("mesaj"), "second");
  assert.equal(
    cache.prepare("A", "rule", vars).snapshot.vars.get("mesaj"),
    "first",
  );
  const field = { "params.messageId": "selected" };
  const rule = '{"params.messageId":"{{mesaj}}"}';
  assert.equal(
    prepare(rule, field, undefined, vars, context).fields["params.messageId"],
    "second",
  );
  assert.deepEqual(
    prepare(rule, field, undefined, vars, context, "params.messageId").fields,
    field,
  );
  cache.clearVariables();
  assert.equal(first.snapshot.vars.size, 0);
});

test("M1-01 | generating a key then restoring the submitted key leaves the visible dates intact", () => {
  const cache = intentCache();
  const original = JSON.stringify({
    sendAt: "2027-02-01T10:05:00Z",
    expiresAt: "2027-02-01T10:10:00Z",
  });
  const firstKey = crypto.randomUUID();
  assert.equal(cache.canRefresh(firstKey, original, original), true);
  cache.prepare(firstKey, "", new Map()).commit();
  const newKey = crypto.randomUUID();
  assert.equal(cache.canRefresh(newKey, original + " ", original), false);
  assert.equal(cache.canRefresh(firstKey, original, original), false);
});

test("M1-01 | copy scripts edit only existing addresses and can save a blind message id", () => {
  const payload = JSON.stringify({
    to: { cc: [{ address: "first@example.org" }] },
  });
  const vars = new Map();
  const result = prepare(
    '{"body.to.cc.0.address":"second@example.org"}',
    fields,
    payload,
    vars,
    context,
  );
  assert.equal(JSON.parse(result.body!).to.cc[0].address, "second@example.org");
  for (const path of [
    "1.address",
    "length",
    "0",
    "0.unknown",
    "__proto__",
    "01.address",
  ]) {
    assert.throws(() =>
      prepare(
        JSON.stringify({ ["body.to.cc." + path]: "invalid" }),
        fields,
        payload,
        vars,
        context,
      ),
    );
  }
  evaluate(
    plan('{"save":{"blind":"body.copies.bcc.0.id"}}', vars),
    {
      status: 202,
      body: { copies: { bcc: [{ id: "synthetic" }] } },
      headers: {},
    },
    vars,
  );
  assert.equal(vars.get("blind"), "synthetic");
});
