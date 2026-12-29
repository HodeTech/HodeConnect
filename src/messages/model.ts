export type Sender = "accounts" | "alerts" | "billing";
export type Recipient = { address: string; name?: string };
export type Submission = {
  sender: Sender;
  senderAddress?: string;
  // Derived only from a validated structured sender. Never a routing input.
  expectedScope?: string;
  to: Recipient & { cc?: Recipient[]; bcc?: Recipient[] };
  replyTo?: "support";
  reference?: string;
  sendAt?: string;
  expiresAt: string;
  labels?: { feature: "monitoring" | "subscription" };
  template: {
    locale: "tr-TR" | "en-US";
    content?: { id: string; version: number };
  } & (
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
export type Admission = Message & {
  copies?: { cc: Message[]; bcc: Message[] };
};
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
    readonly reason?: "budget" | "paused" | "commercial",
  ) {
    super(code);
  }
}
// Keep per-message policy refusals distinct from revoked or inactive access.
export class ItemForbidden extends Problem {
  constructor() {
    super(403, "forbidden");
  }
}
export function invalid(field?: string): never {
  throw new Problem(422, "invalid_message", field);
}
export function timing(body: Submission, now: number) {
  const due = body.sendAt ? Date.parse(body.sendAt) : now;
  const end = Date.parse(body.expiresAt);
  let maxMinutes = 1440;
  if (body.template.key === "sign-in-code")
    maxMinutes = body.template.variables.validMinutes;
  else if (body.template.key === "monitor-change") maxMinutes = 15;
  if (!Number.isFinite(due) || due < now || due > now + 7 * 86400000)
    invalid("sendAt");
  if (!Number.isFinite(end) || end <= due || end > due + maxMinutes * 60000)
    invalid("expiresAt");
  return { due, end };
}
