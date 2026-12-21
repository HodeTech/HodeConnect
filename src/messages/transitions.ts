import type { DispatchResult, FeedbackKind } from "../../contracts/provider.js";
import type { State } from "./model.js";

export const waiting = ["scheduled", "queued", "retry_wait"];

export function settlement(
  old: State,
  result: DispatchResult,
  now: Date,
  deadline: Date,
  tries: number,
  limit: number,
  jitter: number,
) {
  if (old !== "dispatching" && old !== "unknown") return;
  if (result.outcome === "accepted")
    return { state: "submitted", receipt: result.receiptId } as const;
  if (result.outcome === "unknown")
    return old === "unknown" ? undefined : ({ state: "unknown" } as const);
  // A late definitive rejection can close an abandoned attempt but cannot restart it.
  if (old === "dispatching" && result.reason === "throttled" && tries < limit) {
    const due = new Date(
      +now +
        Math.max(
          1000 * 2 ** (tries - 1) + jitter,
          1000 * (result.retryAfterSeconds ?? 0),
        ),
    );
    if (due < deadline) return { state: "retry_wait", due } as const;
  }
  return { state: now >= deadline ? "expired" : "failed" } as const;
}

const outcomes = {
  accepted: "submitted",
  delivered: "delivered",
  delayed: "delayed",
  hard_bounce: "bounced",
  soft_bounce: "bounced",
  complaint: "complained",
  rejected: "failed",
  suppressed: "suppressed",
} as const satisfies Record<FeedbackKind, State>;

export function evidenceTransition(old: State, kind: FeedbackKind) {
  const state = outcomes[kind];
  if (old === state || old === "complained") return;
  if (
    state !== "complained" &&
    !["dispatching", "unknown", "submitted", "delayed"].includes(old)
  )
    return;
  if (old === "delayed" && state === "submitted") return;
  return state;
}
