import { test } from "node:test";
import assert from "node:assert/strict";
import { design, compose } from "../src/messaging/content.js";

const row = {
  type: "object",
  properties: { title: { type: "string" } },
  additionalProperties: false,
};
const fixture = {
  key: "notice",
  class: "notification",
  contractVersion: 1,
  name: "Example",
  variables: {
    type: "object",
    additionalProperties: false,
    properties: {
      item: { type: "string" },
      row,
      items: { type: "array", items: row, maxItems: 500 },
      secret: { type: "string", sensitive: true },
    },
  },
  defaultLocale: "EN-us",
};
const translations = (block: unknown, subject = "{{item}}") => ({
  "en-US": { subject, blocks: [block] },
});
const b = { type: "paragraph", text: "{{item.title}}", repeat: "items" };
const vars = {
  key: "notice",
  contractVersion: 1,
  variables: { item: "Subject", items: [{ title: "A" }, { title: "B" }] },
};
test("M4e-04 · template references bind nested fields and loop items at draft time", () => {
  const d = design({ ...fixture, translations: translations(b) });
  const body = compose(d, vars);
  assert.equal(body.subject, "Subject");
  assert.equal(body.text, "A\nB");
  for (const x of [
    { ...b, text: "{{item.missing}}" },
    { ...b, whenPresent: "row.missing" },
    { ...b, text: "{{row}}" },
    { ...b, repeat: "row" },
    { ...b, type: "button" },
    { ...b, plural: "row.title" },
    { ...b, text: "{{row..title}}" },
  ])
    assert.throws(() => design({ ...fixture, translations: translations(x) }), {
      status: 422,
    });
  assert.throws(
    () => design({ ...fixture, translations: translations(b, "{{secret}}") }),
    { status: 422 },
  );
});
test("M4e-05 · canonical locale collisions and inconsistent field constraints are explicit", () => {
  const a = translations(b);
  assert.equal(
    design({ ...fixture, translations: { "EN-us": a["en-US"] } }).defaultLocale,
    "en-US",
  );
  assert.throws(
    () => design({ ...fixture, translations: { ...a, "EN-us": a["en-US"] } }),
    { status: 422 },
  );
  for (const field of [
    { type: "number", minimum: 5, maximum: 4 },
    { type: "string", format: "date-time", timeZone: "invalid" },
    { type: "string", minLength: 3, enum: ["a"] },
  ]) {
    assert.throws(
      () =>
        design({
          ...fixture,
          variables: {
            ...fixture.variables,
            properties: { ...fixture.variables.properties, field },
          },
          translations: a,
        }),
      { status: 422 },
    );
  }
});
test("M4e-06 · repeated static links count against output growth", () => {
  const d = design({
    ...fixture,
    translations: translations({
      ...b,
      type: "button",
      url: "https://example.org/" + "x".repeat(1000),
    }),
  });
  assert.throws(
    () =>
      compose(d, {
        ...vars,
        variables: {
          ...vars.variables,
          items: Array(200).fill({ title: "a" }),
        },
      }),
    { status: 422 },
  );
});

test("M4e-05 · scaled amounts preserve precision and exact locale skips the fallback", () => {
  const amount = design({
    ...fixture,
    variables: {
      ...fixture.variables,
      properties: { amount: { type: "integer", currency: "USD", scale: 3 } },
    },
    fallbacks: { "en-GB": ["en-US"] },
    translations: { "en-US": { subject: "Receipt", text: "{{amount}}" } },
  });
  const request = {
    ...vars,
    locale: "en-GB",
    variables: { amount: Number.MAX_SAFE_INTEGER },
  };
  assert.equal(compose(amount, request).text, "$9,007,199,254,740.991");
  assert.throws(() => compose(amount, { ...request, exactLocale: true }), {
    status: 422,
    code: "locale_unavailable",
  });
});
test("M4e-06 · brand survives HTML import and a plain message has no artificial HTML alternative", () => {
  const brand = { name: "Example", color: "#003300" };
  const render = (body: object) =>
    compose(
      design({
        ...fixture,
        brand,
        translations: { "en-US": { subject: "Hello", ...body } },
      }),
      vars,
    );
  assert.equal(render({ text: "Plain" }).html, undefined);
  const html = render({ html: "<p>Body</p>" }).html!;
  assert.match(html, /Example<\/header><p>Body<\/p>/);
  assert.throws(() => render({ text: "unsavable\0" }), { status: 422 });
  assert.equal(render({ text: "literal\\u0000" }).text, "literal\\u0000");
});

import { publishable } from "../src/messaging/content.js";
test("publication needs a body even with no repeating items", () => {
  const d = design({ ...fixture, translations: translations(b) });
  assert.throws(() => publishable(d));
  assert.throws(() =>
    design({ ...fixture, translations: { "en-US": { subject: "Empty" } } }),
  );
});

test("M4e-04 | optional paths must be guarded, including repeat and nested children", () => {
  const make = (block: object, subject = "Notice") =>
    design({
      ...fixture,
      translations: { en: { subject, text: "Notice", blocks: [block] } },
      defaultLocale: "en",
    });
  const optional = { type: "paragraph", text: "{{row.title}}" };
  for (const x of [
    optional,
    b,
    { ...optional, whenPresent: "row" },
    { ...b, whenPresent: "items" },
  ])
    assert.throws(() => publishable(make(x)), { status: 422 });
  publishable(make({ ...optional, whenPresent: "row.title" }));
  assert.throws(
    () =>
      publishable(make({ ...optional, whenPresent: "row.title" }, "{{item}}")),
    { status: 422 },
  );
  assert.throws(() => make({ ...optional, whenPresent: "secret" }), {
    status: 422,
  });
  assert.throws(
    () => make({ type: "button", text: "Link", url: "javascript:{{item}}" }),
    { status: 422 },
  );
  for (const c of ["\u202e", "\u2067", "\u200b", "\ufeff"])
    assert.throws(() => make(optional, "Notice" + c), { status: 422 });
});
