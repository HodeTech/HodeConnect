import { z } from "zod";
import { canonicalize } from "json-canonicalize";
import { createHash } from "node:crypto";
import type { Sender, Submission } from "./model.js";
import {
  brandProfile,
  engineRevision,
  locale,
  revision,
  translations,
  validateCopy,
  type Locale,
} from "./engine.js";
import { templates } from "./templates.js";

const product = z.strictObject({
  owner: z.string().min(1).max(200),
  allowCopies: z.literal(true).optional(),
  revision,
  sender: z.enum(["accounts", "alerts", "billing"]),
  key: z.enum(["sign-in-code", "monitor-change", "renewal-reminder"]),
  version: z.int().positive(),
  copy: translations,
});
const grant = z.strictObject({
  brand: revision,
  template: revision,
  locales: z.array(locale).min(1).max(2),
  state: z.enum(["active", "draining"]),
});
export const catalogSchema = z.strictObject({
  scope: z.string().min(1).max(200),
  generation: z.int().positive().max(2147483647),
  brands: z.array(brandProfile).min(1).max(16),
  products: z.array(product).min(1).max(32),
  grants: z.array(grant).max(64),
});
export type Catalog = z.infer<typeof catalogSchema>;
export type Product = Catalog["products"][number];
export type Content = {
  id: string;
  version: number;
  base: string;
  copy: Product["copy"];
};
type Profiles = Partial<Record<Sender, string | undefined>>;
type Grant = z.infer<typeof grant>;
const hash = (value: unknown) =>
  createHash("sha256").update(canonicalize(value)).digest("hex");
// The owner is a mandatory assertion of the scope already in the pin,
// generation digest and scoped revision key. Keep pre-assertion hashes stable.
function definition(
  c: Catalog,
  { owner, ...record }: Catalog["products"][number],
) {
  if (owner !== c.scope) throw new Error("Foreign template owner");
  return record;
}
function resolve(c: Catalog, permission: Grant) {
  const brand = c.brands.find((b) => b.revision === permission.brand);
  const product = c.products.find((t) => t.revision === permission.template);
  if (!brand || !product) throw new Error("Missing catalog revision");
  return { brand, product: definition(c, product) };
}
export function checkCatalog(c: Catalog, scope: string, from: Profiles) {
  if (c.scope !== scope) throw new Error("Foreign catalog scope");
  for (const records of [c.brands, c.products]) {
    if (new Set(records.map((r) => r.revision)).size !== records.length)
      throw new Error("Duplicate revision");
  }
  for (const t of c.products) {
    definition(c, t);
    if (t.allowCopies && t.sender !== "alerts")
      throw new Error("Unsupported copy permission");
    const allowed = templates[t.sender];
    if (t.version !== allowed.version || t.key !== allowed.key)
      throw new Error("Unsupported product contract");
    for (const copy of Object.values(t.copy)) validateCopy(t.key, copy.body);
  }
  checkGrants(c, from);
}
function checkGrants(c: Catalog, from: Profiles) {
  const active = new Set<string>();
  const permissions = new Set<string>();
  for (const g of c.grants) {
    const { brand, product } = resolve(c, g);
    const sender = from[product.sender];
    if (!sender || sender.split("@").at(-1)?.toLowerCase() !== brand.domain)
      throw new Error("Unapproved catalog sender");
    for (const language of g.locales) {
      const tuple = product.sender + "/" + language;
      const identity = tuple + "/" + brand.revision + "/" + product.revision;
      if (
        permissions.has(identity) ||
        (g.state === "active" && active.has(tuple))
      )
        throw new Error("Ambiguous grant");
      permissions.add(identity);
      if (g.state === "active") active.add(tuple);
    }
  }
}
export function published(
  c: Catalog,
  sender: Sender,
  defaults?: ReadonlySet<string>,
) {
  const available = new Set<Locale>();
  for (const grant of c.grants) {
    if (
      grant.state === "active" &&
      (!defaults || defaults.has(grant.template)) &&
      resolve(c, grant).product.sender === sender
    )
      for (const lang of grant.locales) available.add(lang);
  }
  return locale.options.filter((lang) => available.has(lang));
}
export function activeProduct(c: Catalog, sender: Sender, language: Locale) {
  for (const g of c.grants) {
    if (g.state !== "active" || !g.locales.includes(language)) continue;
    const { product } = resolve(c, g);
    if (product.sender === sender) return product;
  }
  return undefined;
}
export function artifacts(c: Catalog) {
  return [
    ...c.brands.map((b) => ({
      kind: "brand",
      revision: b.revision,
      digest: hash(b),
    })),
    ...c.products.map((p) => ({
      kind: "product",
      revision: p.revision,
      digest: hash(definition(c, p)),
    })),
  ];
}
export function catalogDigest(
  c: Catalog,
  from: Profiles,
  support: string | undefined,
  origin: string | undefined,
  route: unknown,
) {
  return hash({
    catalog: { ...c, products: c.products.map((p) => definition(c, p)) },
    engineRevision,
    from,
    support: support ?? null,
    origin: origin ?? null,
    route,
  });
}

function contentPin(
  c: Catalog,
  selected: ReturnType<typeof resolve>,
  locale: Locale,
) {
  return hash({ engineRevision, scope: c.scope, ...selected, locale });
}
export function retainedPins(c: Catalog) {
  return c.grants.flatMap((g) =>
    g.locales.map((locale) => contentPin(c, resolve(c, g), locale)),
  );
}

function matchesSelection(template: Submission["template"], content?: Content) {
  if (!template.content) return !content || content.id === content.base;
  return (
    template.content.id === content?.id &&
    template.content.version === content.version
  );
}

function matchesProduct(
  product: Omit<Product, "owner">,
  body: Submission,
  content?: Content,
) {
  if ((body.to.cc || body.to.bcc) && !product.allowCopies) return false;
  return (
    product.sender === body.sender &&
    product.key === body.template.key &&
    product.version === body.template.version &&
    (!content || content.base === product.revision)
  );
}

// Discovery and admission use active entries. A worker can additionally use a
// retained entry only when the stored content hash matches that exact edition.
export function edition(
  c: Catalog,
  body: Submission,
  pin?: string,
  content?: Content,
) {
  const t = body.template;
  if (!matchesSelection(t, content)) return undefined;
  for (const grant of c.grants) {
    if (
      (pin === undefined && grant.state !== "active") ||
      !grant.locales.includes(t.locale)
    )
      continue;
    const { brand, product } = resolve(c, grant);
    if (!matchesProduct(product, body, content)) continue;
    const basePin = contentPin(c, { brand, product }, t.locale);
    const fingerprint =
      content && (content.id !== content.base || content.version !== 1)
        ? hash({ basePin, content })
        : basePin;
    if (pin === undefined || pin === fingerprint)
      return {
        brand,
        copy: (content?.copy ?? product.copy)[t.locale],
        pin: fingerprint,
        basePin,
      };
  }
  return undefined;
}
