import { canonicalize } from "json-canonicalize";
import type { App } from "../access/registry.js";
import { variableSchema } from "../api/openapi.js";
import type { Content, Product } from "./catalog.js";
import {
  engineRevision,
  fields,
  translations,
  validateCopy,
} from "./engine.js";
import { Problem } from "./model.js";

export const editable = (app: App) =>
  app.environment === "development" && app.route.type === "sink";
export function definition(product: Product, copy = product.copy) {
  const { sender, key, version } = product;
  return {
    sender,
    key,
    version,
    allowCopies: !!product.allowCopies,
    engine: engineRevision,
    variables: variableSchema(key, version),
    placeholders: fields[key],
    copy,
  };
}
export function validCopy(product: Product, value: unknown) {
  const result = translations.safeParse(value);
  if (!result.success) {
    const field = ["copy", ...result.error.issues[0]!.path].join(".");
    throw new Problem(422, "invalid_template", field);
  }
  for (const [language, item] of Object.entries(result.data)) {
    try {
      validateCopy(product.key, item.body);
    } catch {
      throw new Problem(422, "invalid_template", "copy." + language + ".body");
    }
  }
  return result.data;
}
export type Version = Omit<Content, "copy"> & {
  definition: ReturnType<typeof definition>;
};

// Compare assertion keywords and actual content, ignoring only descriptive
// metadata on the supported flat schema. Never strip keys from user data.
function contract(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const {
    description: _description,
    title: _title,
    examples: _examples,
    ...rest
  } = value as Record<string, unknown>;
  if (
    rest.properties &&
    typeof rest.properties === "object" &&
    !Array.isArray(rest.properties)
  )
    rest.properties = Object.fromEntries(
      Object.entries(rest.properties).map(([k, v]) => [k, contract(v)]),
    );
  return rest;
}
export function compatible(a: Version["definition"], b: Version["definition"]) {
  const comparable = (d: Version["definition"]) =>
    canonicalize({ ...d, variables: contract(d.variables) });
  return comparable(a) === comparable(b);
}

export class IncompatibleTemplate extends Problem {
  constructor() {
    super(503, "unavailable");
  }
}

// Recheck persisted source and contract before use. The registry still owns
// every grant, including the brand, sender domain and allowed locales.
export function checkedContent(app: App, row: Version): Content {
  const { id, base, version } = row;
  const product = app.catalog?.products.find((p) => p.revision === base);
  const imported = id === base && version === 1;
  if (!product || (!imported && !editable(app)))
    throw new Problem(403, "forbidden");
  let copy = product.copy;
  if (!imported) {
    try {
      copy = validCopy(product, row.definition.copy);
    } catch (error) {
      if (error instanceof Problem && error.code === "invalid_template")
        throw new IncompatibleTemplate();
      throw error;
    }
  }
  if (!compatible(definition(product, copy), row.definition))
    throw new IncompatibleTemplate();
  return { id, base, version, copy };
}
