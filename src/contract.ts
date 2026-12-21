import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import formatPlugin from "ajv-formats";
import { isEmailValid } from "@hapi/address";
import { visit } from "jsonc-parser";
import { parse } from "yaml";

export type Sender = "accounts" | "alerts" | "billing";
export type Submission = {
  sender: Sender;
  to: { address: string; name?: string };
  replyTo?: "support";
  reference?: string;
  sendAt?: string;
  expiresAt: string;
  labels?: { feature: "monitoring" | "subscription" };
  template: { locale: "tr-TR" | "en-US" } & (
    | {
        key: "sign-in-code";
        version: 1;
        variables: { code: string; validMinutes: number };
      }
    | {
        key: "monitor-change";
        version: 1;
        variables: {
          monitor: string;
          state: "down" | "degraded" | "recovered";
          incidentId: string;
        };
      }
    | {
        key: "renewal-reminder";
        version: 2;
        variables: {
          plan: string;
          renewalDate: string;
          accountPage: "billing";
        };
      }
  );
};
export type State =
  | "scheduled"
  | "queued"
  | "dispatching"
  | "retry_wait"
  | "unknown"
  | "submitted"
  | "delayed"
  | "delivered"
  | "bounced"
  | "complained"
  | "suppressed"
  | "failed"
  | "expired"
  | "cancelled";
export type Kind =
  | "admission"
  | "dispatch"
  | "feedback"
  | "cancellation"
  | "expiry"
  | "policy"
  | "reconciliation";
export interface Message {
  id: string;
  state: State;
  acceptedAt: string;
  updatedAt: string;
  expiresAt: string;
  revision: number;
  reference?: string;
}
export interface Event {
  eventId: string;
  kind: Kind;
  recordedAt: string;
  message: Message;
}
export const iso = (now: number) =>
  new Date(Math.floor(now / 1000) * 1000).toISOString().replace(".000Z", "Z");
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly field?: string,
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}
export function invalid(field?: string): never {
  throw new Problem(422, "invalid_message", field);
}
// Compile the same OpenAPI schemas that clients use. No coercion or property stripping.
const spec = parse(
  readFileSync(
    new URL("../../contracts/openapi.yaml", import.meta.url),
    "utf8",
  ),
);
const ajv = new Ajv2020({
  strict: false,
  ownProperties: true,
  validateFormats: true,
});
formatPlugin.default(ajv, { mode: "full" });
function schema<T>(name: string) {
  return ajv.compile<T>({
    components: spec.components,
    $ref: "#/components/schemas/" + name,
  });
}
const validate = schema<Submission>("Submission");
export const validMessage = schema<Message>("Message");
export const validEvent = schema<Event>("Event");
export const validId = schema<string>("MessageId");
export const validCursor = schema<string>("Cursor");
export const validKey = ajv.compile<string>(
  spec.components.parameters.IdempotencyKey.schema,
);
export const validCapabilities = schema<unknown>("Capabilities");

export function decode(raw: Uint8Array): unknown {
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    const keys: Set<string>[] = [];
    let depth = 0;
    const enter = () => {
      if (++depth > 12) throw Error();
    };
    const leave = () => {
      depth--;
    };
    const check = (s: string) => {
      if (!s.isWellFormed()) throw Error();
    };
    visit(
      json,
      {
        onObjectBegin: () => {
          enter();
          keys.push(new Set());
        },
        onObjectEnd: () => {
          leave();
          keys.pop();
        },
        onArrayBegin: enter,
        onArrayEnd: leave,
        onObjectProperty: (key) => {
          check(key);
          const current = keys.at(-1);
          if (!current || current.has(key)) throw Error();
          current.add(key);
        },
        onLiteralValue: (value: unknown) => {
          if (typeof value === "string") check(value);
        },
        onError: () => {
          throw Error();
        },
      },
      { disallowComments: true, allowTrailingComma: false },
    );
    return JSON.parse(json);
  } catch {
    throw new Problem(400, "bad_request");
  }
}
export function submission(body: unknown): Submission {
  if (!validate(body)) {
    const field = validate.errors?.[0]?.instancePath.split("/")[1];
    invalid(
      field &&
        [
          "sender",
          "replyTo",
          "to",
          "template",
          "sendAt",
          "expiresAt",
          "reference",
          "labels",
        ].includes(field)
        ? field
        : undefined,
    );
  }
  if (!isEmailValid(body.to.address, { allowUnicode: false })) invalid("to");
  if (body.sendAt && !Number.isFinite(Date.parse(body.sendAt)))
    invalid("sendAt");
  if (!Number.isFinite(Date.parse(body.expiresAt))) invalid("expiresAt");
  return body;
}
export function timing(body: Submission, now: number) {
  const due = body.sendAt ? Date.parse(body.sendAt) : now;
  const end = Date.parse(body.expiresAt);
  const maxMinutes =
    body.template.key === "sign-in-code"
      ? body.template.variables.validMinutes
      : body.template.key === "monitor-change"
        ? 15
        : 1440;
  if (!Number.isFinite(due) || due < now || due > now + 7 * 86400000)
    invalid("sendAt");
  if (!Number.isFinite(end) || end <= due || end > due + maxMinutes * 60000)
    invalid("expiresAt");
  return { due, end };
}
