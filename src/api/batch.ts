import { z } from "zod";
import type { Caller } from "../access/registry.js";
import { access } from "../messaging/policy.js";
import { binding, specFor } from "../access/binding.js";
import { itemCodes, maxItems } from "../shared/batch.js";
import { ItemForbidden, Problem } from "../messages/model.js";
import type { Store } from "../storage/store.js";
import { validKey } from "./openapi.js";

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

export function batchEnabled(caller: Caller) {
  const { app, key } = caller;
  const signed = binding(app);
  return (
    key.batch === true &&
    key.scopes.includes("messages.write") &&
    app.deliveryTest?.credential !== key.sha256 &&
    (signed
      ? signed.policy.mode === "active" &&
        !!specFor(app)?.keys.includes("messages.write")
      : app.environment === "development") &&
    access(caller).senders.length > 0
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
  if (!parsed.success) throw new Problem(400, "bad_request", "/items");
  const { items } = parsed.data;
  if (new Set(items.map((x) => x.key)).size !== items.length)
    throw new Problem(400, "bad_request", "/items");
  if (closed()) throw new Problem(503, "unavailable");
  charge(items.length - 1);
  const results = [];
  for (const [index, item] of items.entries()) {
    if (closed()) throw new Problem(503, "unavailable");
    try {
      const receipt = await store.submitV2(
        caller,
        item.message,
        item.key,
        parent,
      );
      results.push({ index, status: 202, receipt });
    } catch (error) {
      results.push(itemFailure(index, error));
    }
    const result = results.at(-1)!;
    observe?.(result.status, "code" in result ? result.code : undefined);
  }
  return { results };
}
function itemFailure(index: number, error: unknown) {
  // A failed transaction/commit may have an unknown outcome. The caller
  // must reconcile the original keys, never infer rollback of the list.
  if (
    !(error instanceof Problem) ||
    (error.status === 403 && !(error instanceof ItemForbidden)) ||
    !itemCodes[error.status]?.includes(error.code)
  )
    throw error;
  const { status, code, field, retryAfter } = error;
  return {
    index,
    status,
    code,
    field: field?.startsWith("/") ? publicField(field) : undefined,
    retryAfter: status === 429 ? (retryAfter ?? 1) : undefined,
  };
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
