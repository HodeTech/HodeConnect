import { z } from "zod";
import type { Caller } from "../access/registry.js";
import { Problem } from "../messages/model.js";
import type { Store } from "../storage/store.js";
import { validKey } from "./openapi.js";

export const maxItems = 8;
const envelope = z.strictObject({
  items: z
    .array(
      z.strictObject({
        key: z.string().refine(validKey),
        message: z.unknown().refine((x) => x !== undefined),
      }),
    )
    .min(1)
    .max(maxItems),
});

export function batchEnabled({ app, key }: Caller) {
  return (
    key.batch === true &&
    key.scopes.includes("messages.write") &&
    app.deliveryTest?.credential !== key.sha256
  );
}

export async function batch(
  raw: unknown,
  store: Store,
  caller: Caller,
  parent: string | undefined,
  charge: (extra: number) => void,
  closed: () => boolean,
  observe?: (status: number, code?: string) => void,
) {
  const parsed = envelope.safeParse(raw);
  if (!parsed.success) throw new Problem(400, "bad_request");
  const { items } = parsed.data;
  if (new Set(items.map((x) => x.key)).size !== items.length)
    throw new Problem(400, "bad_request");
  charge(items.length - 1);
  const results = [];
  for (const [index, item] of items.entries()) {
    if (closed()) break;
    try {
      const receipt = await store.submitV2(
        caller,
        item.message,
        item.key,
        parent,
      );
      results.push({ index, status: 202, receipt });
    } catch (error) {
      // A failed transaction/commit may have an unknown outcome. The caller
      // must reconcile the original keys, never infer rollback of the list.
      if (
        !(error instanceof Problem) ||
        error.status === 401 ||
        error.status >= 500
      )
        throw error;
      const { status, code, field, retryAfter } = error;
      results.push({
        index,
        status,
        code,
        field: publicField(field),
        retryAfter: retryAfter ?? (status === 429 ? 1 : undefined),
      });
    }
    const result = results.at(-1)!;
    observe?.(result.status, result.code);
  }
  return { results };
}
// Object keys in record-shaped inputs belong to the caller. Return the
// containing field, never user-provided label, variable or translation keys.
export function publicField(field: string | undefined) {
  if (!field?.startsWith("/")) return field;
  const parts = field.split("/");
  const dynamic = parts.findIndex((part) =>
    [
      "labels",
      "translations",
      "fallbacks",
      "properties",
      "variables",
      "forms",
    ].includes(part),
  );
  return dynamic < 0 ? field : parts.slice(0, dynamic + 1).join("/");
}
