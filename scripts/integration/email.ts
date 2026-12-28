// Server-side email client. Persist the intent and body in your application.
import { request as http } from "node:http";
import { request as https } from "node:https";

type Message = {
  id: string;
  state: string;
  revision: number;
  acceptedAt: string;
  updatedAt: string;
  expiresAt: string;
  reference?: string;
};
type Delivery = {
  id: string;
  state: string;
  cancellationRequested: boolean;
  providerAcceptedAt?: string;
  deliveredAt?: string;
};
type Page = {
  items: {
    eventId: string;
    kind: string;
    recordedAt: string;
    message: Message;
  }[];
  nextCursor: string;
};
type Config = {
  origin: string;
  scope: string;
  token: string;
  tls?: { ca: Buffer; cert: Buffer; key: Buffer };
};
const messageId = /^msg_[\w-]{16,64}$/;
const cursor = /^[\w-]{16,512}$/;
const utc = (v: string) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v.replace("Z", ".000Z");
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const rights = new Set([
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
  "templates.manage",
]);
const isState = (state: string) =>
  typeof state === "string" &&
  /^(scheduled|queued|dispatching|retry_wait|unknown|submitted|delayed|delivered|bounced|complained|suppressed|failed|expired|cancelled)$/.test(
    state,
  );
const evidenceTime = (value: string | undefined) =>
  value === undefined ||
  (typeof value === "string" && utc(value.replace(/\.\d{3}Z$/, "Z")));
const isMessage = (m: Message) =>
  !!m &&
  typeof m.id === "string" &&
  messageId.test(m.id) &&
  Number.isSafeInteger(m.revision) &&
  m.revision > 0 &&
  isState(m.state) &&
  [m.acceptedAt, m.updatedAt, m.expiresAt].every(utc);

const staticFields = new Set([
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
function safeField(field: string) {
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
export class MailError extends Error {
  receipt?: string;
  status: number;
  code: string;
  requestId?: string;
  field?: string;
  retryAfter?: number;
  constructor(status = 0, problem?: Record<string, unknown>, wait?: string) {
    const code =
      typeof problem?.code === "string" &&
      /^(bad_request|unauthenticated|forbidden|missing|cursor_expired|conflict|too_late|oversized|unsupported_media|invalid_message|quota_exceeded|quota_request_too_large|sender_unavailable|template_unavailable|invalid_asset|asset_unavailable|locale_unavailable|contract_changed|cancelled|throttled|unavailable)$/.test(
        problem.code,
      )
        ? problem.code
        : "unconfirmed";
    super("HodeConnect " + status + " " + code);
    this.status = status;
    this.code = code;
    if (
      typeof problem?.requestId === "string" &&
      /^req_[\w-]{1,92}$/.test(problem.requestId)
    )
      this.requestId = problem.requestId;
    if (typeof problem?.field === "string" && safeField(problem.field))
      this.field = problem.field;
    if (wait && /^[1-9]\d{0,9}$/.test(wait)) this.retryAfter = Number(wait);
  }
}

export function createMailClient({ origin, scope, token, tls }: Config) {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error("Invalid HodeConnect configuration");
  }
  const secure = url.protocol === "https:";
  if (
    !/^(?:[a-z][a-z0-9-]{0,47}\/){3}(development|staging|production)$/.test(
      scope,
    ) ||
    !/^[\w-]{43}$/.test(token) ||
    ![url.origin, url.origin + "/"].includes(origin) ||
    (secure
      ? !tls?.ca.length || !tls.cert.length || !tls.key.length
      : tls ||
        url.protocol !== "http:" ||
        url.hostname !== "127.0.0.1" ||
        !scope.endsWith("/development"))
  )
    throw new Error("Invalid HodeConnect configuration");

  // Fixed paths, no redirects or hidden retries. Restrict response size and total duration.
  async function call<T>(
    path: string,
    valid: (value: T) => boolean,
    method = "GET",
    body?: string,
    key?: string,
    receipt?: { ticket: string },
  ): Promise<T> {
    try {
      return await new Promise<T>((resolve, reject) => {
        const fail = () => reject(new MailError());
        const request = (secure ? https : http)(
          new URL("/v2/" + path, url),
          {
            method,
            signal: AbortSignal.timeout(5000),
            ...(tls && {
              ca: tls.ca,
              cert: tls.cert,
              key: tls.key,
              minVersion: "TLSv1.3" as const,
              rejectUnauthorized: true,
            }),
            headers: {
              ...(receipt && { "X-HodeConnect-Probe": receipt.ticket }),
              Authorization: "Bearer " + token,
              "X-HodeConnect-Expected-Scope": scope,
              ...(body !== undefined && {
                ...(key && { "Idempotency-Key": key }),
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(body!),
              }),
            },
          },
          (response) => {
            const chunks: Buffer[] = [];
            let bytes = 0;
            response.on("error", fail);
            response.on("data", (chunk: Buffer) => {
              bytes += chunk.length;
              if (bytes > 1024 * 1024) {
                response.destroy();
                fail();
                return;
              }
              chunks.push(chunk);
            });
            response.on("end", () => {
              const status = response.statusCode ?? 0;
              const wait = response.headers["retry-after"];
              try {
                const value = JSON.parse(
                  Buffer.concat(chunks).toString("utf8"),
                );
                if (status !== (key ? 202 : 200))
                  reject(
                    new MailError(
                      status,
                      status >= 400 ? value : undefined,
                      wait,
                    ),
                  );
                else if (!response.complete || !valid(value)) fail();
                else {
                  if (receipt) {
                    const id = response.headers["x-hodeconnect-probe"];
                    if (
                      typeof id !== "string" ||
                      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
                        id,
                      ) ||
                      (receipt.ticket !== "pending" && id !== receipt.ticket)
                    )
                      return fail();
                    receipt.ticket = id;
                  }
                  resolve(value);
                }
              } catch {
                reject(new MailError(status, undefined, wait));
              }
            });
          },
        );
        request.on("error", fail);
        request.end(body);
      });
    } catch (error) {
      const safe = error instanceof MailError ? error : new MailError();
      if (receipt && receipt.ticket !== "pending")
        safe.receipt = receipt.ticket;
      throw safe;
    }
  }
  function events(after: string | undefined, limit: number) {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (after !== undefined && !cursor.test(after))
    )
      throw new Error("Invalid event page");
    return call<Page>(
      "events?limit=" + limit + (after ? "&after=" + after : ""),
      (x) =>
        typeof x.nextCursor === "string" &&
        cursor.test(x.nextCursor) &&
        Array.isArray(x.items) &&
        x.items.length <= limit &&
        (x.items.length === 0 || x.nextCursor !== after) &&
        new Set(x.items.map((item) => item.eventId)).size === x.items.length &&
        x.items.every(
          (item) =>
            typeof item.eventId === "string" &&
            /^evt_[\w-]{16,64}$/.test(item.eventId) &&
            utc(item.recordedAt) &&
            [
              "admission",
              "dispatch",
              "feedback",
              "cancellation",
              "expiry",
              "policy",
              "reconciliation",
            ].includes(item.kind) &&
            isMessage(item.message),
        ),
    );
  }
  return v2Client(call, scope, secure, events);
}
type RequestV2 = <T>(
  path: string,
  valid: (value: T) => boolean,
  method: string,
  body: string | undefined,
  key: string | undefined,
  ticket: { ticket: string } | undefined,
) => Promise<T>;
type Discovery = {
  apiVersion: number;
  scope: string;
  rights: string[];
  policyRevision: number;
  content: string[];
  credentialExpiresAt: string;
  senders: {
    profile: string;
    address: string;
    class: string;
    name?: string;
    replyProfiles: string[];
  }[];
  defaultProfile?: string;
  defaultAddress?: string;
  classifications?: { key: string; version: string }[];
  oneClickOrigins?: string[];
  validitySeconds?: number;
  copies: boolean;
  assets: boolean;
  schedule: boolean;
  retentionDays: number;
  quota: { mode: "off" | "warn" | "enforce"; revision: number };
};
type Selection = {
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
type Receipt = {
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
const slug = (s: string) =>
  typeof s === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(s);
const isSubmissionId = (id: string) =>
  typeof id === "string" && /^sub_[\w-]{24}$/.test(id);
type Expected = {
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
function selected(s: Selection, expected: Expected) {
  if (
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
function isReceipt(r: Receipt, expected: Expected) {
  if (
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
    roles.every((k, i) => (expected[k]?.length ?? 0) === counts[i])
  );
}
function validOptions({ classifications, oneClickOrigins }: Discovery) {
  if (
    classifications !== undefined &&
    !(
      Array.isArray(classifications) &&
      classifications.length > 0 &&
      classifications.length <= 256 &&
      classifications.every(
        (x) =>
          slug(x?.key) &&
          typeof x.version === "string" &&
          /^[1-9]\d{0,8}$/.test(x.version),
      )
    )
  )
    return false;
  return (
    oneClickOrigins === undefined ||
    (Array.isArray(oneClickOrigins) &&
      oneClickOrigins.length > 0 &&
      oneClickOrigins.length <= 16 &&
      oneClickOrigins.every((origin) => {
        if (
          typeof origin !== "string" ||
          origin.length > 260 ||
          !URL.canParse(origin)
        )
          return false;
        const url = new URL(origin);
        return (
          url.origin === origin &&
          url.protocol === "https:" &&
          !url.port &&
          /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
            url.hostname,
          )
        );
      }))
  );
}
type BatchResult =
  | { index: number; status: 202; receipt: Receipt }
  | {
      index: number;
      status: 400 | 403 | 404 | 409 | 413 | 422 | 429;
      code: string;
      field?: string;
      retryAfter?: number;
    };
const itemCodes: Record<number, readonly string[]> = {
  400: ["bad_request"],
  403: ["forbidden"],
  404: ["missing"],
  409: ["conflict", "cancelled", "contract_changed", "too_late"],
  413: ["oversized"],
  422: [
    "invalid_message",
    "invalid_asset",
    "asset_unavailable",
    "template_unavailable",
    "sender_unavailable",
    "locale_unavailable",
    "quota_request_too_large",
  ],
  429: ["quota_exceeded", "throttled"],
};
function batchItems(body: string) {
  try {
    const raw = JSON.parse(body);
    if (
      raw &&
      Object.keys(raw).length === 1 &&
      Array.isArray(raw.items) &&
      raw.items.every(
        (x: unknown) =>
          !!x && typeof x === "object" && Object.keys(x).length === 2,
      )
    )
      return raw.items as { key: string; message: Expected }[];
  } catch {
    // JSON parser errors may include parts of the original message.
  }
  throw new Error("Invalid batch envelope");
}
function validBatch(results: BatchResult[], items: { message: Expected }[]) {
  if (!Array.isArray(results) || results.length !== items.length) return false;
  const receipts = new Set<string>();
  const messages = new Set<string>();
  return results.every((r, i) => {
    if (r.index !== i) return false;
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
      (r.field === undefined || safeField(r.field)) &&
      (r.retryAfter === undefined ? r.status !== 429 : positive(r.retryAfter))
    );
  });
}
function v2Client(
  call: RequestV2,
  scope: string,
  secure: boolean,
  events: (after: string | undefined, limit: number) => Promise<Page>,
) {
  const capabilities = (ticket?: { ticket: string }) =>
    call<Discovery>(
      "capabilities",
      (v) =>
        v.apiVersion === 2 &&
        v.scope === scope &&
        positive(v.policyRevision) &&
        validOptions(v) &&
        Array.isArray(v.rights) &&
        v.rights.length > 0 &&
        v.rights.every((r) => rights.has(r)) &&
        new Set(v.rights).size === v.rights.length &&
        typeof v.credentialExpiresAt === "string" &&
        utc(v.credentialExpiresAt.replace(/\.\d+Z$/, "Z")) &&
        (v.validitySeconds === undefined || positive(v.validitySeconds)) &&
        Array.isArray(v.senders) &&
        v.senders.every(
          (s) =>
            slug(s.profile) &&
            typeof s.address === "string" &&
            /^[^\s@]+@[^\s@]+$/.test(s.address) &&
            (s.name === undefined || typeof s.name === "string") &&
            ["identity", "notification", "transactional"].includes(s.class) &&
            Array.isArray(s.replyProfiles) &&
            s.replyProfiles.every(slug),
        ) &&
        [v.copies, v.assets, v.schedule].every((x) => typeof x === "boolean") &&
        positive(v.retentionDays) &&
        ["off", "warn", "enforce"].includes(v.quota.mode) &&
        (v.quota.revision === 0 || positive(v.quota.revision)) &&
        (v.defaultProfile === undefined || slug(v.defaultProfile)) &&
        (v.defaultAddress === undefined ||
          typeof v.defaultAddress === "string") &&
        ((v.defaultProfile === undefined && v.defaultAddress === undefined) ||
          v.senders.filter(
            (s) =>
              (v.defaultProfile === undefined ||
                s.profile === v.defaultProfile) &&
              (v.defaultAddress === undefined ||
                s.address === v.defaultAddress),
          ).length === 1) &&
        Array.isArray(v.content) &&
        v.content.every((k) => k === "direct" || k === "template") &&
        new Set(v.content).size === v.content.length &&
        (!v.rights.includes("messages.write") || v.content.includes("direct")),
      "GET",
      undefined,
      undefined,
      ticket,
    );
  return {
    v2: {
      extensions() {
        return call<{
          scope: string;
          notifications: string | null;
          batch: { maxItems: number; maxBytes: number } | null;
        }>(
          "extensions",
          (x) =>
            x.scope === scope &&
            Object.keys(x).length === 3 &&
            (x.notifications === null ||
              (typeof x.notifications === "string" &&
                /^[a-f0-9]{64}$/.test(x.notifications))) &&
            (x.batch === null ||
              (Object.keys(x.batch).length === 2 &&
                x.batch.maxItems === 8 &&
                x.batch.maxBytes === 32768)),
          "GET",
          undefined,
          undefined,
          undefined,
        );
      },
      batch(body: string) {
        if (typeof body !== "string" || Buffer.byteLength(body) > 32768)
          throw new Error("Invalid batch size");
        const items = batchItems(body);
        if (
          !Array.isArray(items) ||
          !items.length ||
          items.length > 8 ||
          items.some(
            (x) =>
              typeof x?.key !== "string" ||
              !/^[\w-]{16,96}$/.test(x.key) ||
              !Object.hasOwn(x, "message"),
          ) ||
          new Set(items.map((x) => x.key)).size !== items.length
        )
          throw new Error("Invalid batch envelope");
        return call<{ results: BatchResult[] }>(
          "submissions/batch",
          (r) => Object.keys(r).length === 1 && validBatch(r.results, items),
          "POST",
          body,
          undefined,
          undefined,
        );
      },
      validate(body: string) {
        if (
          typeof body !== "string" ||
          !body ||
          Buffer.byteLength(body) > 32768
        )
          throw new Error("Invalid submission size");
        return call<{
          valid: true;
          selection: Selection;
          recipientCount: number;
        }>(
          "messages/validate",
          (r) => {
            const expected: Expected = JSON.parse(body);
            return (
              r.valid === true &&
              selected(r.selection, expected) &&
              r.recipientCount ===
                expected.to.length +
                  (expected.cc?.length ?? 0) +
                  (expected.bcc?.length ?? 0)
            );
          },
          "POST",
          body,
          undefined,
          undefined,
        );
      },
      submit(key: string, body: string) {
        if (
          !/^[\w-]{16,96}$/.test(key) ||
          typeof body !== "string" ||
          !body ||
          Buffer.byteLength(body) > 32768
        )
          throw new Error("Invalid submission key or size");
        return call<Receipt>(
          "messages",
          (r) => isReceipt(r, JSON.parse(body)),
          "POST",
          body,
          key,
          undefined,
        );
      },
      lookup(key: string, original: string) {
        if (!/^[\w-]{16,96}$/.test(key))
          throw new Error("Invalid submission key");
        return call<Receipt | { cancelled: true }>(
          "submissions/lookup",
          (r) =>
            "cancelled" in r
              ? r.cancelled === true && Object.keys(r).length === 1
              : isReceipt(r, JSON.parse(original)),
          "POST",
          JSON.stringify({ key }),
          undefined,
          undefined,
        );
      },
      cancel(key: string) {
        if (!/^[\w-]{16,96}$/.test(key))
          throw new Error("Invalid submission key");
        return call<
          | { cancelled: true }
          | { id: string; recipientCount: number; results: Message[] }
        >(
          "submissions/cancel",
          (r) =>
            "cancelled" in r
              ? r.cancelled === true && Object.keys(r).length === 1
              : isSubmissionId(r.id) &&
                positive(r.recipientCount) &&
                Array.isArray(r.results) &&
                r.results.length === r.recipientCount &&
                r.results.every(isMessage) &&
                new Set(r.results.map((m) => m.id)).size === r.recipientCount,
          "POST",
          JSON.stringify({ key }),
          undefined,
          undefined,
        );
      },
      status(id: string) {
        if (!messageId.test(id)) throw new Error("Invalid message ID");
        return call<Message>(
          "messages/" + id,
          (m) => isMessage(m) && m.id === id,
          "GET",
          undefined,
          undefined,
          undefined,
        );
      },
      delivery(id: string) {
        if (typeof id !== "string" || !messageId.test(id))
          throw new Error("Invalid message ID");
        return call<Delivery>(
          "messages/" + id + "/delivery",
          (m) =>
            m.id === id &&
            isState(m.state) &&
            typeof m.cancellationRequested === "boolean" &&
            (m.state !== "cancelled" || m.cancellationRequested) &&
            evidenceTime(m.providerAcceptedAt) &&
            evidenceTime(m.deliveredAt),
          "GET",
          undefined,
          undefined,
          undefined,
        );
      },
      cancelMessage(id: string) {
        if (!messageId.test(id)) throw new Error("Invalid message ID");
        return call<Message>(
          "messages/" + id + "/cancel",
          (m) => isMessage(m) && m.id === id && m.state === "cancelled",
          "POST",
          undefined,
          undefined,
          undefined,
        );
      },
      events(after?: string, limit = 50) {
        return events(after, limit);
      },
      capabilities: () => capabilities(),
      async probe() {
        if (!secure) throw new Error("Private mTLS required");
        const ticket = { ticket: "pending" };
        const a = await capabilities(ticket);
        const unconfirmed = () => {
          const e = new MailError();
          e.receipt = ticket.ticket;
          return e;
        };
        if (a.rights.length !== 1) throw unconfirmed();
        const b = await capabilities(ticket);
        if (
          b.rights.length !== 1 ||
          b.rights[0] !== a.rights[0] ||
          a.policyRevision !== b.policyRevision
        )
          throw unconfirmed();
        return { scope, right: a.rights[0], receipt: ticket.ticket };
      },
    },
  };
}
