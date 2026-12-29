import { itemCodes, maxItems } from "../../src/shared/batch.js";
export const messageId = /^msg_[\w-]{16,64}$/;
export const utc = (v: string) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v.replace("Z", ".000Z");
export const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const staticFields = new Set([
  "items",
  "classification",
  "unsubscribe",
  "version",
  "oneClick",
  "channel",
  "sender",
  "replyTo",
  "to",
  "cc",
  "bcc",
  "visibility",
  "template",
  "content",
  "sendAt",
  "expiresAt",
  "reference",
  "labels",
  "attachments",
  "action",
  "definition",
  "variables",
  "defaultLocale",
  "fallbacks",
  "translations",
  "url",
  "repeat",
  "key",
  "contractVersion",
  "contentVersion",
  "revision",
  "name",
  "type",
  "data",
  "before",
  "locale",
  "exactLocale",
  "after",
  "q",
  "address",
  "profile",
  "subject",
  "html",
  "text",
  "assetId",
  "inline",
  "brand",
  "class",
  "profiles",
  "color",
  "logo",
  "plural",
  "forms",
]);
export function safeField(field: string) {
  if (typeof field !== "string") return false;
  if (field === "/") return true;
  if (!field.startsWith("/"))
    return /^(channel|sender|replyTo|to|template|sendAt|expiresAt|reference|labels|after)$/.test(
      field,
    );
  if (field.length > 160) return false;
  const parts = field.slice(1).split("/");
  return (
    staticFields.has(parts[0]!) &&
    parts.every((part) => staticFields.has(part) || /^\d{1,5}$/.test(part))
  );
}
export type Selection = {
  senderProfile: string;
  policyRevision: number;
  resolvedLocale?: string;
} & (
  | { mode: "direct" }
  | {
      mode: "template";
      key: string;
      contractVersion: number;
      contentVersion: number;
      requestedLocale: string;
      resolvedLocale: string;
    }
);
export type Receipt = {
  id: string;
  acceptedAt: string;
  expiresAt: string;
  selection: Selection;
  recipients: {
    messageId: string;
    role: string;
    index: number;
    state: string;
    revision: number;
  }[];
};
export const slug = (s: string) =>
  typeof s === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(s);
export const isSubmissionId = (id: string) =>
  typeof id === "string" && /^sub_[\w-]{24}$/.test(id);
export type Expected = {
  to: unknown[];
  cc?: unknown[];
  bcc?: unknown[];
  content?: { locale?: string };
  template?: {
    key: string;
    contractVersion: number;
    contentVersion?: number;
    locale?: string;
    exactLocale?: boolean;
  };
  sender?: { profile?: string };
  expiresAt?: string;
};
function language(x: string | undefined) {
  if (typeof x !== "string") return undefined;
  try {
    return Intl.getCanonicalLocales(x)[0];
  } catch {
    return undefined;
  }
}
function selectionSize(s: Selection) {
  if (s.mode === "template") return 8;
  return s.resolvedLocale === undefined ? 3 : 4;
}
export function selected(s: Selection, expected: Expected) {
  if (
    !s ||
    typeof s !== "object" ||
    !expected ||
    Object.keys(s).length !== selectionSize(s) ||
    !slug(s.senderProfile) ||
    !positive(s.policyRevision) ||
    (expected.sender?.profile && s.senderProfile !== expected.sender.profile)
  )
    return false;
  if (s.mode === "direct")
    return (
      !!expected.content &&
      !expected.template &&
      (expected.content.locale === undefined
        ? s.resolvedLocale === undefined
        : !!s.resolvedLocale &&
          s.resolvedLocale === language(expected.content.locale))
    );
  const t = expected.template;
  return (
    s.mode === "template" &&
    !expected.content &&
    !!t &&
    slug(s.key) &&
    s.key === t.key &&
    positive(s.contractVersion) &&
    s.contractVersion === t.contractVersion &&
    positive(s.contentVersion) &&
    (t.contentVersion === undefined || t.contentVersion === s.contentVersion) &&
    !!s.requestedLocale &&
    language(s.requestedLocale) === s.requestedLocale &&
    !!s.resolvedLocale &&
    language(s.resolvedLocale) === s.resolvedLocale &&
    (t.locale === undefined || language(t.locale) === s.requestedLocale) &&
    (!t.exactLocale || s.resolvedLocale === s.requestedLocale)
  );
}
export function isReceipt(r: Receipt, expected: Expected) {
  if (
    !r ||
    Object.keys(r).length !== 5 ||
    !Array.isArray(expected?.to) ||
    !isSubmissionId(r.id) ||
    !utc(r.acceptedAt) ||
    !utc(r.expiresAt) ||
    r.acceptedAt >= r.expiresAt ||
    (expected.expiresAt !== undefined && expected.expiresAt !== r.expiresAt) ||
    !selected(r.selection, expected) ||
    !Array.isArray(r.recipients) ||
    !r.recipients.length
  )
    return false;
  const ids = new Set<string>();
  const roles: ("to" | "cc" | "bcc")[] = ["to", "cc", "bcc"];
  const counts = [0, 0, 0];
  let last = 0;
  const roleNames: readonly string[] = roles;
  for (const x of r.recipients) {
    if (!x || Object.keys(x).length !== 5) return false;
    const pos = roleNames.indexOf(x.role);
    if (
      pos < last ||
      x.index !== counts[pos] ||
      typeof x.messageId !== "string" ||
      !messageId.test(x.messageId) ||
      ids.has(x.messageId) ||
      x.revision !== 1 ||
      !["scheduled", "queued", "suppressed"].includes(x.state)
    )
      return false;
    last = pos;
    counts[pos] = x.index + 1;
    ids.add(x.messageId);
  }
  return (
    !!counts[0] &&
    roles.every(
      (k, i) =>
        (expected[k] === undefined || Array.isArray(expected[k])) &&
        (expected[k]?.length ?? 0) === counts[i],
    )
  );
}
export type BatchResult =
  | { index: number; status: 202; receipt: Receipt }
  | {
      index: number;
      status: 403 | 409 | 413 | 422 | 429;
      code: string;
      field?: string;
      retryAfter?: number;
    };
export function batchItems(body: string) {
  try {
    const raw = JSON.parse(body);
    if (
      raw &&
      Object.keys(raw).length === 1 &&
      Array.isArray(raw.items) &&
      raw.items.length >= 1 &&
      raw.items.length <= maxItems &&
      new Set(raw.items.map((x: { key: string }) => x.key)).size ===
        raw.items.length &&
      raw.items.every(
        (x: unknown) =>
          !!x &&
          typeof x === "object" &&
          Object.keys(x).length === 2 &&
          "key" in x &&
          typeof x.key === "string" &&
          /^[A-Za-z0-9_-]{16,96}$/.test(x.key) &&
          Object.hasOwn(x, "message"),
      )
    )
      return raw.items as { key: string; message: Expected }[];
  } catch {
    // JSON parser errors may include parts of the original message.
  }
  throw new Error("Invalid batch envelope");
}
export function validBatch(
  results: BatchResult[],
  items: { message: Expected }[],
) {
  if (!Array.isArray(results) || results.length !== items.length) return false;
  const receipts = new Set<string>();
  const messages = new Set<string>();
  return results.every((r, i) => {
    if (r?.index !== i) return false;
    if (r.status === 202) {
      if (
        Object.keys(r).length !== 3 ||
        !isReceipt(r.receipt, items[i]!.message) ||
        receipts.has(r.receipt.id)
      )
        return false;
      for (const recipient of r.receipt.recipients) {
        if (messages.has(recipient.messageId)) return false;
        messages.add(recipient.messageId);
      }
      receipts.add(r.receipt.id);
      return true;
    }
    return (
      Object.keys(r).every((k) =>
        ["index", "status", "code", "field", "retryAfter"].includes(k),
      ) &&
      typeof r.status === "number" &&
      !!itemCodes[r.status]?.includes(r.code) &&
      (r.field === undefined ||
        (safeField(r.field) &&
          r.field.startsWith("/") &&
          !/^\/items(?:\/|$)/.test(r.field))) &&
      (r.status === 429 ? positive(r.retryAfter!) : r.retryAfter === undefined)
    );
  });
}
