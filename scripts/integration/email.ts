// Server-side v1 and v2 example. The product owns durable intent storage and retry decisions.
import { request as http } from "node:http";
import { request as https } from "node:https";

type Identity = {
  organization: string;
  project: string;
  application: string;
  environment: string;
};
type Template = {
  owner: string;
  sender: Identity & { profile: string };
  senderAddresses?: string[];
  key: string;
  version: number;
  locale: string;
  revision: string;
  content?: { id: string; version: number };
  schedule: boolean;
  replyProfiles: string[];
  maxCopiesPerList: number;
  variables: Record<string, unknown>;
  placeholders: unknown[];
};
type Message = {
  id: string;
  state: string;
  revision: number;
  acceptedAt: string;
  updatedAt: string;
  expiresAt: string;
  reference?: string;
};
type Admission = Message & { copies?: { cc: Message[]; bcc: Message[] } };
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
const identity = (x: Identity) =>
  [x.organization, x.project, x.application, x.environment].join("/");
const messageId = /^msg_[\w-]{16,64}$/;
const cursor = /^[\w-]{16,512}$/;
const utc = (v: string) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v.replace("Z", ".000Z");
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
type Capabilities = Identity & {
  scopes: string[];
  credentialExpiresAt: string;
  limitPerMinute: number;
  recipientLimitPerHour: number;
  templates: unknown[];
};
const rights = new Set([
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
  "templates.manage",
]);
function validCapabilities(x: Capabilities, scope: string) {
  return (
    identity(x) === scope &&
    Array.isArray(x.scopes) &&
    x.scopes.length > 0 &&
    x.scopes.every((r) => rights.has(r)) &&
    new Set(x.scopes).size === x.scopes.length &&
    utc(x.credentialExpiresAt) &&
    positive(x.limitPerMinute) &&
    positive(x.recipientLimitPerHour) &&
    Array.isArray(x.templates)
  );
}
function validChoices(values: unknown) {
  if (values === undefined) return true;
  if (!Array.isArray(values) || values.length < 2 || values.length > 16)
    return false;
  const seen = new Set<string>();
  for (const address of values) {
    if (
      typeof address !== "string" ||
      address.length > 254 ||
      /\s/.test(address)
    )
      return false;
    const [local, domain, ...extra] = address.split("@");
    if (
      !local ||
      local.length > 64 ||
      !domain ||
      extra.length ||
      seen.has(address.toLowerCase())
    )
      return false;
    const labels = domain.split(".");
    if (
      labels.length < 2 ||
      !/^[a-z]/i.test(labels.at(-1)!) ||
      labels.some((label) => !validLabel(label)) ||
      local.split(".").some((atom) => !validAtom(atom))
    )
      return false;
    seen.add(address.toLowerCase());
  }
  return true;
}
const validLabel = (value: string) =>
  value.length <= 63 &&
  /^[a-z0-9][a-z0-9-]*$/i.test(value) &&
  !value.endsWith("-");
const validAtom = (value: string) =>
  /^[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+$/i.test(value);
export function selectSender(template: Template, address?: string) {
  if (!validChoices(template.senderAddresses))
    throw new Error("Invalid sender address list");
  if (!template.senderAddresses && address === undefined)
    return template.sender;
  if (!address || !template.senderAddresses?.includes(address))
    throw new Error("Choose a registered sender address");
  return { ...template.sender, address };
}
function validTemplate(t: Template, scope: string) {
  if (
    t.owner !== scope ||
    !validChoices(t.senderAddresses) ||
    identity(t.sender) !== scope ||
    !positive(t.version) ||
    typeof t.schedule !== "boolean" ||
    !Array.isArray(t.replyProfiles) ||
    ![0, 4].includes(t.maxCopiesPerList) ||
    !t.variables ||
    typeof t.variables !== "object" ||
    !Array.isArray(t.placeholders)
  )
    return false;
  return (
    [t.sender.profile, t.key, t.locale, t.revision].every(
      (x) => typeof x === "string" && x.length > 0,
    ) &&
    (t.content === undefined ||
      (typeof t.content.id === "string" && positive(t.content.version)))
  );
}
const isMessage = (m: Message) =>
  !!m &&
  typeof m.id === "string" &&
  messageId.test(m.id) &&
  Number.isSafeInteger(m.revision) &&
  m.revision > 0 &&
  typeof m.state === "string" &&
  /^(scheduled|queued|dispatching|retry_wait|unknown|submitted|delayed|delivered|bounced|complained|suppressed|failed|expired|cancelled)$/.test(
    m.state,
  ) &&
  [m.acceptedAt, m.updatedAt, m.expiresAt].every(utc);

const staticFields = new Set([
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
    version = 1,
  ): Promise<T> {
    try {
      return await new Promise<T>((resolve, reject) => {
        const fail = () => reject(new MailError());
        const request = (secure ? https : http)(
          new URL("/v" + version + "/" + path, url),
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
  function path(id: string) {
    if (!messageId.test(id)) throw new Error("Invalid message ID");
    return "messages/" + id;
  }
  function events(after: string | undefined, limit: number, version: 1 | 2) {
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
      "GET",
      undefined,
      undefined,
      undefined,
      version,
    );
  }
  return {
    ...v2Client(call, scope, secure, events),
    async probe() {
      if (!secure) throw new Error("Private mTLS required");
      const ticket = { ticket: "pending" };
      const verify = (x: Capabilities) =>
        validCapabilities(x, scope) && x.scopes.length === 1;
      const c = await call(
        "capabilities",
        verify,
        "GET",
        undefined,
        undefined,
        ticket,
      );
      if (c.scopes[0] === "messages.write") {
        await call<{ templates: Template[] }>(
          "templates",
          (x) =>
            Array.isArray(x.templates) &&
            x.templates.length > 0 &&
            x.templates.every((t) => validTemplate(t, scope)),
          "GET",
          undefined,
          undefined,
          ticket,
        );
      } else
        await call<Capabilities>(
          "capabilities",
          (x) => verify(x) && x.scopes[0] === c.scopes[0],
          "GET",
          undefined,
          undefined,
          ticket,
        );
      return { scope, right: c.scopes[0], receipt: ticket.ticket };
    },
    capabilities: () =>
      call<Capabilities>("capabilities", (x) => validCapabilities(x, scope)),
    async template(
      profile: string,
      key: string,
      version: number,
      locale: string,
      contentId?: string,
    ) {
      const { templates } = await call<{ templates: Template[] }>(
        "templates",
        (x) =>
          Array.isArray(x.templates) &&
          x.templates.every((t) => validTemplate(t, scope)),
      );
      const matches = templates.filter(
        (t) =>
          t.sender.profile === profile &&
          t.key === key &&
          t.version === version &&
          t.locale === locale &&
          (contentId !== undefined
            ? t.content?.id === contentId
            : !t.content || t.content.id === t.revision),
      );
      if (matches.length !== 1)
        throw new Error("Expected one active HodeConnect template");
      return matches[0]!;
    },
    submit(key: string, serialized: string) {
      if (
        !/^[\w-]{16,96}$/.test(key) ||
        typeof serialized !== "string" ||
        !serialized ||
        Buffer.byteLength(serialized) > 32768
      )
        throw new Error("Invalid submission key or size");
      return call<Admission>(
        "messages",
        (x) => {
          // Validate inside the response boundary. JSON.parse errors can quote
          // private data and must never escape the client's redacted errors.
          const to = JSON.parse(serialized)?.to;
          return completeAdmission(
            x,
            to?.cc?.length ?? 0,
            to?.bcc?.length ?? 0,
          );
        },
        "POST",
        serialized,
        key,
      );
    },
    status: (id: string) =>
      call<Message>(path(id), (x) => isMessage(x) && x.id === id),
    cancel: (id: string) =>
      call<Message>(
        path(id) + "/cancel",
        (x) => isMessage(x) && x.id === id && x.state === "cancelled",
        "POST",
      ),
    events(after?: string, limit = 50) {
      return events(after, limit, 1);
    },
  };
}

export function completeAdmission(x: Admission, cc: number, bcc: number) {
  if (!isMessage(x)) return false;
  if (!x.copies) return x.copies === undefined && cc + bcc === 0;
  const lists = [x.copies.cc, x.copies.bcc];
  return (
    lists.every(
      (l, i) =>
        Array.isArray(l) && l.length === (i ? bcc : cc) && l.every(isMessage),
    ) && new Set([x, ...lists.flat()].map((m) => m.id)).size === 1 + cc + bcc
  );
}
type RequestV2 = <T>(
  path: string,
  valid: (value: T) => boolean,
  method: string,
  body: string | undefined,
  key: string | undefined,
  ticket: { ticket: string } | undefined,
  version: 2,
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
function v2Client(
  call: RequestV2,
  scope: string,
  secure: boolean,
  events: (
    after: string | undefined,
    limit: number,
    version: 2,
  ) => Promise<Page>,
) {
  const capabilities = (ticket?: { ticket: string }) =>
    call<Discovery>(
      "capabilities",
      (v) =>
        v.apiVersion === 2 &&
        v.scope === scope &&
        positive(v.policyRevision) &&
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
      2,
    );
  return {
    v2: {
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
          2,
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
          2,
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
          2,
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
          2,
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
          2,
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
          2,
        );
      },
      events(after?: string, limit = 50) {
        return events(after, limit, 2);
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
