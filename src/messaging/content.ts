import { z } from "zod";
import { Problem } from "../messages/model.js";
import { header, slug } from "./settings.js";

export function parse<S extends z.ZodType>(
  schema: S,
  raw: unknown,
): z.output<S> {
  const r = schema.safeParse(raw);
  if (!r.success)
    throw new Problem(
      422,
      "invalid_message",
      "/" +
        r.error.issues[0]!.path.map((x) =>
          String(x).replaceAll("~", "~0").replaceAll("/", "~1"),
        )
          .join("/")
          .slice(0, 160),
    );
  return r.data;
}
export const locale = z
  .string()
  .refine((v) => {
    try {
      return !!Intl.getCanonicalLocales(v)[0];
    } catch {
      return false;
    }
  })
  .transform((v) => Intl.getCanonicalLocales(v)[0]!);
const text = z.string().min(1);
export const direct = z
  .strictObject({
    subject: header,
    text: text.optional(),
    html: text.optional(),
    locale: locale.optional(),
  })
  .refine((x) => x.text !== undefined || x.html !== undefined);
export type Body = z.output<typeof direct>;
const field = z
  .string()
  .regex(/^[A-Za-z][a-zA-Z0-9_]{0,63}$/)
  .refine((x) => !Object.hasOwn(Object.prototype, x));
const path = z.string().regex(/^[A-Za-z]\w*(?:\.[a-zA-Z]\w*)*$/);
const common = {
  description: z.string().optional(),
  sensitive: z.boolean().optional(),
};
const atom = z.union([
  z.strictObject({
    ...common,
    type: z.literal("string"),
    minLength: z.int().nonnegative().optional(),
    maxLength: z.int().positive().optional(),
    enum: z.array(z.string()).nonempty().optional(),
    format: z.enum(["date", "date-time"]).optional(),
  }),
  z.strictObject({
    ...common,
    type: z.enum(["integer", "number"]),
    minimum: z.number().optional(),
    maximum: z.number().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    scale: z.int().min(0).max(9).optional(),
  }),
  z.strictObject({ ...common, type: z.literal("boolean") }),
]);
type Spec =
  | z.output<typeof atom>
  | { type: "array"; items: Spec; maxItems: number }
  | {
      type: "object";
      properties: Record<string, Spec>;
      additionalProperties: false;
      required?: string[] | undefined;
    };
const property: z.ZodType<Spec> = z.lazy(() =>
  z.union([
    atom,
    object,
    z.strictObject({
      type: z.literal("array"),
      items: property,
      maxItems: z.int().positive().max(1000),
    }),
  ]),
);
const object = z.strictObject({
  type: z.literal("object"),
  properties: z.record(field, property),
  additionalProperties: z.literal(false),
  required: z.array(field).optional(),
});
const block = z.strictObject({
  type: z.enum([
    "heading",
    "paragraph",
    "button",
    "image",
    "divider",
    "list",
    "table",
    "header",
    "footer",
  ]),
  text: z.string(),
  url: z.string().optional(),
  whenPresent: path.optional(),
  repeat: path.optional(),
  plural: path.optional(),
  forms: z.record(z.string(), z.string()).optional(),
  when: z
    .strictObject({
      field: path,
      equals: z.union([z.string(), z.number(), z.boolean()]),
    })
    .optional(),
});
const translation = z
  .strictObject({
    subject: header,
    blocks: z.array(block).nonempty().optional(),
    html: text.optional(),
    text: text.optional(),
    direction: z.enum(["rtl", "ltr", "auto"]).optional(),
  })
  .refine((x) => x.blocks || x.html || x.text);
export const definition = z.strictObject({
  key: slug,
  name: header,
  class: z.enum(["transactional", "identity", "notification"]),
  contractVersion: z.int().positive(),
  profiles: z.array(slug).nonempty().optional(),
  brand: z
    .strictObject({
      name: header,
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      logo: z.string().optional(),
    })
    .optional(),
  variables: object,
  defaultLocale: locale,
  fallbacks: z.record(z.string(), z.array(locale)).optional(),
  translations: z.record(z.string(), translation),
});
export type Design = z.output<typeof definition>;
export const ref = z.strictObject({
  key: slug,
  contractVersion: z.int().positive(),
  contentVersion: z.int().positive().optional(),
  locale: locale.optional(),
  variables: z.record(field, z.unknown()),
});
function bad(at: string): never {
  throw new Problem(422, "invalid_message", at);
}
function value(spec: Spec, v: unknown, lang: string, at: string): unknown {
  switch (spec.type) {
    case "object": {
      if (!v || typeof v !== "object" || Array.isArray(v)) bad(at);
      for (const required of spec.required ?? [])
        if (!Object.hasOwn(v, required)) bad(at + "/" + required);
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => {
          if (!Object.hasOwn(spec.properties, k)) bad(at);
          return [k, value(spec.properties[k]!, x, lang, at + "/" + k)];
        }),
      );
    }
    case "array":
      if (!Array.isArray(v) || v.length > spec.maxItems) bad(at);
      return v.map((x, i) => value(spec.items, x, lang, at + "/" + i));
    case "boolean":
      if (typeof v !== "boolean") bad(at);
      return v;
    case "string": {
      if (typeof v !== "string" || (spec.enum && !spec.enum.includes(v)))
        bad(at);
      const length = Array.from(v).length;
      if (
        length < (spec.minLength ?? 0) ||
        length > (spec.maxLength ?? Infinity)
      )
        bad(at);
      if (!spec.format) return v;
      if (
        !(spec.format === "date" ? z.iso.date() : z.iso.datetime()).safeParse(v)
          .success
      )
        bad(at);
      return new Intl.DateTimeFormat(lang, {
        dateStyle: "medium",
        ...(spec.format === "date-time" && { timeStyle: "short" }),
        timeZone: "UTC",
      }).format(new Date(v));
    }
    default:
      if (
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        (spec.type === "integer" && !Number.isSafeInteger(v)) ||
        v < (spec.minimum ?? -Infinity) ||
        v > (spec.maximum ?? Infinity)
      )
        bad(at);
      return new Intl.NumberFormat(
        lang,
        spec.currency ? { style: "currency", currency: spec.currency } : {},
      ).format(v / 10 ** (spec.scale ?? 0));
  }
}
function get(input: unknown, key: string) {
  let v = input;
  for (const name of key.split(".")) {
    if (!v || typeof v !== "object" || !Object.hasOwn(v, name)) return;
    v = (v as Record<string, unknown>)[name];
  }
  return v;
}
const escape = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const tag = /\{\{([a-zA-Z][\w.]*)\}\}/g;
function url(s: string) {
  if (!/^https:\/\/[^\s]+$|^cid:[a-zA-Z0-9_-]+$/.test(s)) bad("/url");
  return escape(s);
}
function checkSpec(s: Spec, depth = 0) {
  if (depth > 5) bad("/variables");
  if (s.type === "object") {
    if (s.required?.some((x) => !Object.hasOwn(s.properties, x)))
      bad("/variables/required");
    for (const child of Object.values(s.properties))
      checkSpec(child, depth + 1);
  } else if (s.type === "array") checkSpec(s.items, depth + 1);
}
function langKey(v: string) {
  return parse(locale, v);
}
// Static markup only. Dynamic values always belong to a text node.
function checkHtml(html: string) {
  if (
    html
      .split("<")
      .slice(1)
      .some(
        (x) =>
          !/^\/?(?:p|br|strong|em|h[1-6]|ul|ol|li|table|tr|td|th|div|span|b|i)\/?>/i.test(
            x,
          ),
      )
  )
    bad("/translations/html");
}
export function design(raw: unknown) {
  const d = parse(definition, raw);
  checkSpec(d.variables);
  if (d.brand?.logo) url(d.brand.logo);
  const has = (l: string) => Object.hasOwn(d.translations, l);
  if (!has(d.defaultLocale)) bad("/defaultLocale");
  for (const [k, t] of Object.entries(d.translations)) {
    if (langKey(k) !== k) bad("/translations");
    if (t.html) checkHtml(t.html);
    for (const [, key] of JSON.stringify(t).matchAll(tag)) {
      const base = key!.split(".")[0]!;
      if (base !== "item" && !Object.hasOwn(d.variables.properties, base))
        bad("/translations");
    }
  }
  for (const [l, choices] of Object.entries(d.fallbacks ?? {})) {
    if (langKey(l) !== l || choices.some((x) => !has(x) || x === l))
      bad("/fallbacks");
  }
  return d;
}
export function compose(d: Design, request: z.output<typeof ref>) {
  const requested = request.locale ?? d.defaultLocale;
  const lang = [requested, ...(d.fallbacks?.[requested] ?? [])].find((l) =>
    Object.hasOwn(d.translations, l),
  );
  if (!lang) throw new Problem(422, "locale_unavailable", "/template/locale");
  const tr = d.translations[lang]!;
  const vars = value(
    d.variables,
    request.variables,
    lang,
    "/template/variables",
  );
  let size = 0;
  const subst = (s: string, html = false, item?: unknown) =>
    s.replace(tag, (_, k: string) => {
      const x = get(k === "item" || k.startsWith("item.") ? { item } : vars, k);
      if (x === undefined || typeof x === "object") bad("/template/variables");
      const result = html ? escape(String(x)) : String(x);
      if ((size += result.length) > 131072) bad("/template");
      return result;
    });
  const subject = subst(tr.subject);
  const lines: string[] = [],
    blocks: string[] = [];
  const brand = d.brand;
  if (brand)
    blocks.push(
      '<header style="color:' +
        brand.color +
        '">' +
        (brand.logo ? '<img src="' + url(brand.logo) + '" alt="">' : "") +
        escape(brand.name) +
        "</header>",
    );
  for (const b of tr.blocks ?? []) {
    if (
      (b.whenPresent && get(vars, b.whenPresent) === undefined) ||
      (b.when && get(request.variables, b.when.field) !== b.when.equals)
    )
      continue;
    const items = b.repeat ? get(vars, b.repeat) : [null];
    if (!Array.isArray(items)) bad("/repeat");
    const n = b.plural ? get(request.variables, b.plural) : null;
    const source =
      typeof n === "number"
        ? (b.forms?.[new Intl.PluralRules(lang).select(n)] ?? b.text)
        : b.text;
    for (const item of items) {
      if ((size += source.length + 64) > 131072) bad("/template");
      const str = subst(source, false, item),
        safe = escape(str);
      const href = b.url ? subst(b.url, false, item) : "";
      lines.push(str + (href ? " " + href : ""));
      const simple = {
        heading: "h2",
        paragraph: "p",
        header: "header",
        footer: "footer",
        list: "li",
        table: "td",
      };
      const kind = b.type;
      if (kind === "divider") blocks.push("<hr>");
      else if (kind === "button")
        blocks.push('<a href="' + url(href) + '">' + safe + "</a>");
      else if (kind === "image")
        blocks.push('<img src="' + url(href) + '" alt="' + safe + '">');
      else
        blocks.push(
          "<" + simple[kind] + ">" + safe + "</" + simple[kind] + ">",
        );
    }
  }
  const markup = tr.html ? subst(tr.html, true) : blocks.join("");
  return parse(direct, {
    subject,
    locale: lang,
    ...(tr.text || lines.length
      ? { text: tr.text ? subst(tr.text) : lines.join("\n") }
      : {}),
    ...(markup
      ? {
          html:
            '<div dir="' + (tr.direction ?? "auto") + '">' + markup + "</div>",
        }
      : {}),
  });
}
