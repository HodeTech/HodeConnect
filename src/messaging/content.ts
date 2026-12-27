import { z } from "zod";
import { Problem } from "../messages/model.js";
import { encodedBytes } from "../storage/accounting.js";
import { features } from "../delivery/features.js";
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
  .max(255)
  .describe("BCP 47 language tag, canonicalized by Intl.getCanonicalLocales.")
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
  .regex(/^[A-Za-z]\w{0,63}$/)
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
    timeZone: z
      .string()
      .refine((x) => {
        try {
          return !!new Intl.DateTimeFormat("en", { timeZone: x });
        } catch {
          return false;
        }
      })
      .optional(),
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
  contractVersion: z.int().positive().max(2147483647),
  profiles: z.array(slug).nonempty().optional(),
  brand: z
    .strictObject({
      name: header,
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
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
  contractVersion: z.int().positive().max(2147483647),
  contentVersion: z.int().positive().max(2147483647).optional(),
  locale: locale.optional(),
  exactLocale: z.boolean().optional(),
  variables: z.record(field, z.unknown()),
});
function bad(at: string): never {
  throw new Problem(422, "invalid_message", at);
}
function formatString(
  spec: Extract<Spec, { type: "string" }>,
  v: unknown,
  lang: string,
  at: string,
) {
  if (typeof v !== "string" || (spec.enum && !spec.enum.includes(v))) bad(at);
  const length = Array.from(v).length;
  if (length < (spec.minLength ?? 0) || length > (spec.maxLength ?? Infinity))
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
    timeZone: spec.format === "date-time" ? (spec.timeZone ?? "UTC") : "UTC",
  })
    .format(new Date(v))
    .replace(/\p{Bidi_Control}/gu, "");
}
function formatNumber(
  spec: Extract<Spec, { type: "number" | "integer" }>,
  v: unknown,
  lang: string,
  at: string,
) {
  if (
    typeof v !== "number" ||
    !Number.isFinite(v) ||
    (spec.type === "integer" && !Number.isSafeInteger(v)) ||
    v < (spec.minimum ?? -Infinity) ||
    v > (spec.maximum ?? Infinity)
  )
    bad(at);
  // Convert minor units with decimal exponent notation to avoid rounding
  // a large integer during binary division before Intl sees it.
  const scale = spec.scale;
  if (scale !== undefined && !Number.isSafeInteger(v)) bad(at);

  const options: Intl.NumberFormatOptions = {};
  if (spec.currency) {
    options.style = "currency";
    options.currency = spec.currency;
  }
  if (scale !== undefined) {
    options.maximumFractionDigits = scale;
    options.minimumFractionDigits = scale;
  } else if (!spec.currency) options.maximumSignificantDigits = 17;
  const formatter = new Intl.NumberFormat(lang, options);
  return formatter
    .format(
      scale === undefined
        ? v
        : ((String(v) + "e-" + scale) as Intl.StringNumericLiteral),
    )
    .replace(/\p{Bidi_Control}/gu, "");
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
    case "string":
      return formatString(spec, v, lang, at);
    default:
      return formatNumber(spec, v, lang, at);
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
function url(s: string, at = "/translations/url") {
  if (!/^https:\/\/[^\s]+$|^cid:[a-zA-Z0-9_-]+$/.test(s)) bad(at);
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
  else if (s.type === "string") {
    if (
      (s.minLength ?? 0) > (s.maxLength ?? Infinity) ||
      (s.timeZone && s.format !== "date-time")
    )
      bad("/variables");
    for (const entry of s.enum ?? [])
      value({ ...s, enum: undefined }, entry, "en", "/variables/enum");
  } else if (
    s.type !== "boolean" &&
    (s.minimum ?? -Infinity) > (s.maximum ?? Infinity)
  )
    bad("/variables");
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
function lookup(root: Spec, key: string): Spec {
  let current = root;
  for (const name of key.split(".")) {
    if (current.type !== "object" || !Object.hasOwn(current.properties, name))
      bad("/translations");
    current = current.properties[name]!;
  }
  return current;
}
function slot(root: Spec, key: string, item?: Spec) {
  if (item && key === "item") return item;
  if (item && key.startsWith("item.")) return lookup(item, key.slice(5));
  return lookup(root, key);
}
function checkSlots(root: Spec, source: string, item?: Spec, header = false) {
  for (const [, key] of source.matchAll(tag)) {
    const field = slot(root, key!, item);
    if (
      field.type === "object" ||
      field.type === "array" ||
      (header && field.sensitive)
    )
      bad("/translations");
  }
  if (/\{\{|\}\}/.test(source.replace(tag, ""))) bad("/translations");
}
function checkConditions(root: Spec, b: z.output<typeof block>, item?: Spec) {
  for (const condition of [b.whenPresent, b.plural])
    if (condition) {
      const spec = slot(root, condition, item);
      if ("sensitive" in spec && spec.sensitive)
        bad(
          "/translations/" +
            (condition === b.plural ? "plural" : "whenPresent"),
        );
    }
  if (b.when) {
    const spec = slot(root, b.when.field, item);
    if ("sensitive" in spec && spec.sensitive) bad("/translations/when");
    value(spec, b.when.equals, "en", "/translations/when");
  }
}
function checkBlock(root: Spec, b: z.output<typeof block>) {
  const repeat = b.repeat ? lookup(root, b.repeat) : undefined;
  if (repeat && repeat.type !== "array") bad("/translations/repeat");
  const item = repeat?.items;
  checkConditions(root, b, item);
  if (
    b.plural &&
    !["number", "integer"].includes(slot(root, b.plural, item).type)
  )
    bad("/translations/plural");
  if (
    b.forms &&
    (!b.plural ||
      Object.keys(b.forms).some(
        (k) => !["zero", "one", "two", "few", "many", "other"].includes(k),
      ))
  )
    bad("/translations/forms");
  if ((b.type === "button" || b.type === "image") !== (b.url !== undefined))
    bad("/translations/url");
  if (b.url !== undefined && !/^\{\{[a-zA-Z][\w.]*\}\}$/.test(b.url))
    url(b.url.replace(tag, "x"));
  for (const source of [b.text, b.url ?? "", ...Object.values(b.forms ?? {})])
    checkSlots(root, source, repeat?.items);
}
function canonical<T>(map: Record<string, T>, at: string) {
  const result: Record<string, T> = {};
  for (const [name, v] of Object.entries(map)) {
    const parsed = locale.safeParse(name);
    if (!parsed.success || Object.hasOwn(result, parsed.data)) bad(at);
    const key = parsed.data;
    result[key] = v;
  }
  return result;
}
function containsNul(v: unknown): boolean {
  if (typeof v === "string") return v.includes("\0");
  return (
    v !== null &&
    typeof v === "object" &&
    Object.entries(v).some(
      ([key, item]) => key.includes("\0") || containsNul(item),
    )
  );
}
export function design(raw: unknown) {
  const d = parse(definition, raw);
  // PostgreSQL jsonb cannot persist NUL. Do not accept an unsavable preview.
  if (containsNul(d)) bad("/definition");
  checkSpec(d.variables);
  d.translations = canonical(d.translations, "/translations");
  if (d.fallbacks) d.fallbacks = canonical(d.fallbacks, "/fallbacks");
  if (d.brand?.logo) url(d.brand.logo, "/brand/logo");
  const has = (l: string) => Object.hasOwn(d.translations, l);
  if (!has(d.defaultLocale)) bad("/defaultLocale");
  for (const t of Object.values(d.translations)) {
    if (t.html) checkHtml(t.html);
    checkSlots(d.variables, t.subject, undefined, true);
    checkSlots(d.variables, t.text ?? "");
    checkSlots(d.variables, t.html ?? "");
    for (const b of t.blocks ?? []) checkBlock(d.variables, b);
  }
  for (const [l, choices] of Object.entries(d.fallbacks ?? {})) {
    if (
      has(l) ||
      new Set(choices).size !== choices.length ||
      choices.some((x) => !has(x))
    )
      bad("/fallbacks");
  }
  // With no variables every language is completely determined.
  if (!Object.keys(d.variables.properties).length)
    for (const locale of Object.keys(d.translations))
      compose(d, {
        key: d.key,
        contractVersion: d.contractVersion,
        locale,
        variables: {},
      });
  return d;
}
// A required child may still have an optional parent. A block guard
// guarantees only that path and its ancestors, never a sibling or loop item.
function requirePath(root: Spec, path: string, guards: string[], at: string) {
  let current = root;
  let prefix = "";
  for (const name of path.split(".")) {
    prefix = prefix ? prefix + "." + name : name;
    if (current.type !== "object" || !Object.hasOwn(current.properties, name))
      bad(at);
    if (
      !current.required?.includes(name) &&
      !guards.some((g) => g === prefix || g.startsWith(prefix + "."))
    )
      bad(at);
    current = current.properties[name]!;
  }
  return current;
}
function itemGuards(guards: string[]) {
  return guards.filter((g) => g.startsWith("item.")).map((g) => g.slice(5));
}
function requireSlots(
  root: Spec,
  source: string,
  at: string,
  guards: string[] = [],
  item?: Spec,
) {
  for (const [, field] of source.matchAll(tag)) {
    if (item && field === "item") continue;
    if (item && field!.startsWith("item."))
      requirePath(item, field!.slice(5), itemGuards(guards), at);
    else requirePath(root, field!, guards, at);
  }
}
function checkBlockSlots(variables: Spec, b: Block, at: string) {
  const guards = [b.whenPresent, b.when?.field].filter((x): x is string => !!x);
  const repeat = b.repeat
    ? requirePath(variables, b.repeat, guards, at + "/repeat")
    : undefined;
  const item = repeat?.type === "array" ? repeat.items : undefined;
  if (item && b.plural?.startsWith("item."))
    requirePath(item, b.plural.slice(5), itemGuards(guards), at + "/plural");
  else if (b.plural && !(item && b.plural === "item"))
    requirePath(variables, b.plural, guards, at + "/plural");
  for (const source of [b.text, b.url ?? "", ...Object.values(b.forms ?? {})])
    requireSlots(variables, source, at, guards, item);
}
export function publishable(d: Design) {
  for (const [locale, t] of Object.entries(d.translations)) {
    const base = "/translations/" + locale + "/";
    for (const key of ["subject", "text", "html"] as const)
      requireSlots(d.variables, t[key] ?? "", base + key);
    for (const [i, b] of (t.blocks ?? []).entries()) {
      checkBlockSlots(d.variables, b, base + "blocks/" + i);
    }
    if (
      !t.html &&
      !t.text &&
      !t.blocks?.some((b) => !b.when && !b.whenPresent && !b.repeat)
    )
      bad("/translations/" + locale + "/blocks");
  }
}
export function bodyParts(body: Pick<Body, "text" | "html">) {
  if (!body.html) return "text";
  return body.text ? "both" : "html";
}
type Block = z.output<typeof block>;
function blockMarkup(kind: Block["type"], safe: string, href: string) {
  const simple = {
    heading: "h2",
    paragraph: "p",
    header: "header",
    footer: "footer",
  };
  switch (kind) {
    case "divider":
      return "<hr>";
    case "list":
      return "<li>" + safe + "</li>";
    case "table":
      return "<tr><td>" + safe + "</td></tr>";
    case "button":
      return '<a href="' + url(href) + '">' + safe + "</a>";
    case "image":
      return '<img src="' + url(href) + '" alt="' + safe + '">';
    default:
      return "<" + simple[kind] + ">" + safe + "</" + simple[kind] + ">";
  }
}
function substitutions(vars: unknown) {
  let remaining = 131072;
  const subst = (s: string, html = false, item?: unknown) => {
    let fieldBytes = 0;
    return s.replace(tag, (_, k: string) => {
      if (--remaining < 0) bad("/template");
      const x = get(
        item !== undefined && (k === "item" || k.startsWith("item."))
          ? { item }
          : vars,
        k,
      );
      if (
        typeof x !== "string" &&
        typeof x !== "number" &&
        typeof x !== "boolean"
      )
        bad("/template/variables");
      const result = html ? escape(String(x)) : String(x);
      if ((fieldBytes += Buffer.byteLength(result)) > 131072) bad("/template");
      return result;
    });
  };

  return subst;
}
function conditionalValue(raw: unknown, key: string, item: unknown) {
  return get(
    item !== undefined && (key === "item" || key.startsWith("item."))
      ? { item }
      : raw,
    key,
  );
}
function blockSource(b: Block, root: Spec, raw: unknown, lang: string) {
  if (!b.plural || !b.forms) return () => b.text;
  const repeat = b.repeat ? lookup(root, b.repeat) : undefined;
  const field = slot(
    root,
    b.plural,
    repeat?.type === "array" ? repeat.items : undefined,
  );
  if (field.type !== "number" && field.type !== "integer")
    bad("/translations/plural");
  const scale = field.scale;
  const fraction =
    scale ??
    (field.currency
      ? new Intl.NumberFormat(lang, {
          style: "currency",
          currency: field.currency,
        }).resolvedOptions().maximumFractionDigits
      : undefined);
  const rules = new Intl.PluralRules(
    lang,
    fraction === undefined
      ? { maximumSignificantDigits: 17 }
      : { maximumFractionDigits: fraction },
  );
  return (item: unknown) => {
    const n = conditionalValue(raw, b.plural!, item);
    if (typeof n !== "number") bad("/translations/plural");
    return b.forms![rules.select(n / 10 ** (scale ?? 0))] ?? b.text;
  };
}
function renderBlocks(
  root: Spec,
  tr: z.output<typeof translation>,
  vars: unknown,
  raw: unknown,
  lang: string,
  subst: ReturnType<typeof substitutions>,
) {
  let size = 0;
  function account(bytes: number) {
    size += bytes;
    if (size > 131072) bad("/template");
  }
  const lines: string[] = [],
    blocks: string[] = [];
  function appendBlock(b: Block, items: unknown[], rawItems: unknown[]) {
    const source = blockSource(b, root, raw, lang);
    const group = b.type === "list" ? "ul" : undefined;
    const wrapper = b.type === "table" ? "table" : group;
    if (wrapper && items.length) blocks.push("<" + wrapper + ">");
    for (const [index, item] of items.entries()) {
      const entry = rawItems[index];
      if (
        (b.whenPresent &&
          conditionalValue(raw, b.whenPresent, entry) === undefined) ||
        (b.when && conditionalValue(raw, b.when.field, entry) !== b.when.equals)
      )
        continue;
      const str = subst(source(entry), false, item),
        safe = escape(str);
      const href = b.url ? subst(b.url, false, item) : "";
      lines.push(str + (href ? " " + href : ""));

      blocks.push(blockMarkup(b.type, safe, href));
      account(
        Buffer.byteLength(lines.at(-1)!) +
          1 +
          Buffer.byteLength(blocks.at(-1)!),
      );
    }
    if (wrapper && items.length) blocks.push("</" + wrapper + ">");
  }
  for (const b of tr.blocks ?? []) {
    const items = b.repeat ? get(vars, b.repeat) : [undefined];
    const rawItems = b.repeat ? get(raw, b.repeat) : [undefined];
    if (
      items === undefined &&
      ((b.whenPresent && get(raw, b.whenPresent) === undefined) ||
        (b.when && get(raw, b.when.field) !== b.when.equals))
    )
      continue;
    if (!Array.isArray(items) || !Array.isArray(rawItems)) bad("/repeat");
    appendBlock(b, items, rawItems);
  }

  return { lines, blocks };
}
function checkPreviewSize(result: Body) {
  // Use the same transport encoder as admission. Address headers and files
  // supplied only at send time are checked again against the actual envelope.
  if (
    encodedBytes({
      subject: result.subject,
      html: result.html ?? "",
      text: result.text ?? "",
      from: { address: "a@example.org" },
      to: { address: "b@example.org" },
      attemptId: "preview",
      purpose: "alert",
      tracking: "disabled",
      expiresAt: "2000-01-01T00:00:00Z",
      version2: {
        transport: "alerts",
        parts: bodyParts(result),
        files: [],
        extraTo: [],
      },
    }) > features.maxEncodedBytes
  )
    throw new Problem(413, "oversized", "/template");
}
export function compose(d: Design, request: z.output<typeof ref>) {
  const requested = request.locale ?? d.defaultLocale;
  const lang = [
    requested,
    ...(request.exactLocale ? [] : (d.fallbacks?.[requested] ?? [])),
  ].find((l) => Object.hasOwn(d.translations, l));
  if (!lang) throw new Problem(422, "locale_unavailable", "/template/locale");
  const tr = d.translations[lang]!;
  const vars = value(
    d.variables,
    request.variables,
    lang,
    "/template/variables",
  );

  const subst = substitutions(vars);
  const subject = subst(tr.subject);
  const { lines, blocks } = renderBlocks(
    d.variables,
    tr,
    vars,
    request.variables,
    lang,
    subst,
  );
  const brand = d.brand;
  if (brand && (tr.blocks || tr.html))
    blocks.unshift(
      '<header style="color:' +
        brand.color +
        '">' +
        (brand.logo ? '<img src="' + url(brand.logo) + '" alt="">' : "") +
        escape(brand.name) +
        "</header>",
    );
  const plain = tr.text ? subst(tr.text) : lines.join("\n");
  const markup = blocks.join("") + (tr.html ? subst(tr.html, true) : "");
  if (!markup && !plain) bad("/translations");
  const result = parse(direct, {
    subject,
    locale: lang,
    ...(plain ? { text: plain } : {}),
    ...(markup
      ? {
          html:
            '<div lang="' +
            lang +
            '" dir="' +
            (tr.direction ?? "auto") +
            '">' +
            markup +
            "</div>",
        }
      : {}),
  });

  checkPreviewSize(result);
  return result;
}
