// Pilot internal port. A dispatch is one network attempt for one recipient.
// The application API never sees provider request types or provider credentials.
export type ProviderFeatures = Readonly<{
  purposes: readonly (
    "authentication" | "transactional" | "alert" | "marketing"
  )[];
  events: readonly FeedbackKind[];
  maxEncodedBytes: number;
  maxAttachmentBytes: number;
  supportsInlineImages: boolean;
  supportsOneClickUnsubscribe: boolean;
  canDisableTracking: boolean;
  canLookupAttempt: boolean;
  providerDedupWindowSeconds: number | null;
}>;

export type Mailbox = Readonly<{ address: string; displayName?: string }>;

export type RenderedMail = Readonly<{
  attemptId: string;
  from: Mailbox;
  to: Mailbox; // sole envelope recipient
  visible?: Readonly<{ to: Mailbox; cc: readonly Mailbox[] }>;
  replyTo?: Mailbox;
  purpose: "authentication" | "transactional" | "alert";
  version2?: Readonly<{
    unsubscribe?: string;
    transport: "accounts" | "billing" | "alerts";
    parts: "text" | "html" | "both";
    extraTo: readonly Mailbox[];
    files: readonly {
      name: string;
      type: string;
      data: string;
      id: string;
      inline: boolean;
    }[];
  }>;
  subject: string;
  text: string;
  html: string;
  expiresAt: string;
  tracking: "disabled";
}>;

export type Rejection =
  | "throttled"
  | "bad_address"
  | "invalid_content"
  | "identity"
  | "permission"
  | "policy"
  | "unavailable"
  | "quota";

export type DispatchResult =
  | { outcome: "accepted"; receiptId: string }
  | { outcome: "not_accepted"; reason: Rejection; retryAfterSeconds?: number }
  | {
      outcome: "unknown";
      reason: "interrupted" | "timeout" | "ambiguous_response";
    };

export type FeedbackKind =
  | "accepted"
  | "delivered"
  | "delayed"
  | "hard_bounce"
  | "soft_bounce"
  | "complaint"
  | "rejected"
  | "suppressed";

// Only fully correlated events cross the normalization boundary.
type Correlation = { attemptId: string; receiptId: string };

export type Feedback = Readonly<
  Correlation & {
    destination: string; // transient correlation only, never persist in evidence
    eventKey: string;
    occurredAt: string | null;
    kind: FeedbackKind;
  }
>;

export type Incoming =
  | {
      transport: "https";
      headers: Readonly<Record<string, string>>;
      raw: Uint8Array;
    }
  | { transport: "queue"; queueRef: string; raw: Uint8Array };

export type EvidenceResult =
  | { outcome: "verified"; events: readonly Feedback[] }
  | { outcome: "invalid" | "quarantine" };

export type Lookup =
  | { outcome: "found"; events: readonly Feedback[] }
  | { outcome: "proven_not_accepted"; reason: Rejection }
  | { outcome: "unknown" | "unsupported" };

// Instances are constructed with one immutable server-side route revision.
// A queue envelope alone cannot attest the identity of the queue consumer.
export interface ProviderPort {
  readonly features: ProviderFeatures;
  sendOnce(
    mail: RenderedMail,
    signal: AbortSignal,
    primaryNow?: number,
  ): Promise<DispatchResult>;
  verifyAndNormalize(input: Incoming): Promise<EvidenceResult>;
  reconcile(attemptId: string, receiptId?: string): Promise<Lookup>;
}
