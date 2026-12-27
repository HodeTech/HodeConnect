# End-to-end workflows

The [queue and worker guide](queue-worker.md) documents polling, priority, retries and crash recovery. [Product responsibilities](product-architecture.md) apply to both direct and managed content. [Historical catalog activation](catalog.md) describes the original pilot.

## Current responsibility boundaries

| Boundary | Entrypoint | Authoritative data | Failure contract |
| --- | --- | --- | --- |
| Product | [Example client](../../scripts/example.mjs) | Business eligibility, recipient, challenge lifetime and outbox key | Preserve intent and deadline on retry. Never infer business completion from mail delivery. |
| API | [HTTP](../../src/api/http.ts), [contract](../../src/api/openapi.ts), [settings](../../src/access/registry.ts) | Scoped credential, request validation and response | No 202 until the DB commit. Request ID survives redacted errors. |
| Transaction layer | [Store](../../src/storage/store.ts), [limits](../../src/storage/limits.ts), [vault](../../src/access/vault.ts) | Single scoped writer order, idempotency, encrypted job, holds and feed | Roll back the whole transaction on failure. A lost response can hide a successful commit. |
| Worker | [Process](../../src/main.ts), [prepared v2 message](../../src/messaging/submission.ts), [port](../../contracts/provider.ts) | Due jobs, authorized sender and prepared content | Commit dispatch before I/O. A crash at the boundary moves to unknown. |
| Feedback | [Poller](../../src/delivery/ses/poller.ts) | Correlated provider evidence, message projection and restriction | Delete queue entry only after successful persistence. Invalid and unmatched events require redrive or review. |
| Operations | [CLI](../../src/operator.ts), [control](../../src/access/control.ts) | Revisioned restrictions and ticket history | Re-read status after a lost response. Never guess the next revision. |

## Admission, handoff and observation

```mermaid
sequenceDiagram
    participant P as Product outbox
    participant A as REST API
    participant DB as PostgreSQL primary
    participant W as Worker
    participant S as Bound provider
    participant F as Feedback consumer
    P->>A: Send with stable key and exact body
    A->>DB: Scope, lock, policy and intent lookup
    alt Same key, same fingerprint
        DB-->>A: Original admission receipt
    else New authorized intent
        A->>DB: Check direct envelope or resolve scoped template
        A->>DB: Applicable quota, hold, encrypted payload, event and commit
        DB-->>A: Durable message ID
    else Conflict or refusal
        DB-->>A: Rollback and typed failure
        A-->>P: 4xx or 503
    end
    opt Existing or newly committed message
        A-->>P: 202 with original recipient revisions
    end
    opt Eligible job due
        W->>DB: Check pause, expiry, suppression and route
        W->>DB: Commit dispatching and unique attempt
        W->>S: One transport attempt outside the lock
        par SDK result
            S-->>W: Accepted, definite refusal or uncertainty
            W->>DB: Settle only the active attempt
        and Evidence can arrive first
            S-->>F: Delivery evidence
            F->>DB: Correlate and commit restrictions and state
            F-->>S: Acknowledge committed evidence
        end
    end
    P->>A: Poll events with saved cursor
    A-->>P: Redacted snapshots and next cursor
```

A scheduled or retrying record can go directly to dispatching. Suppressed admissions contain no payload and never become jobs. The diagram shows the provider path. The local sink commits acceptance, debit and delivery together in the worker. See [state definitions](../integrations/operations.md) and [provider qualification](../runbooks/ses-qualification.md).

## Races and recovery

| Interleaving | Required observation | Current boundary |
| --- | --- | --- |
| Two requests for one key | Exact duplicates return the original ID. A changed body fails 409 even during a pause. | Per-scope stream lock, unique intent and keyed canonical fingerprint. |
| Cancel, pause and claim | A successful cancellation prevents a later claim. A committed claim can finish after a pause. | Control lock then stream lock in the transaction. Status and capability reads use a read-only transaction under the shared operator lock. A read-only event query reads floor, head and page from one snapshot. A signed cursor outside that interval requires reconciliation. |
| Key expires while waiting | Recheck key expiry and denial after locks. No new work for an invalid caller. | Registry still controls initial grants and sender ownership. |
| Throttle, timeout and restart | Retry only a documented safe refusal before the deadline. A missing receipt creates a hold. | Backoff with jitter, maximum two auth attempts or three other attempts. Worker sweeps abandoned dispatches. |
| Receipt follows delivery | Preserve the most advanced verified state. Duplicate evidence does not duplicate an event. | First terminal outcome holds, later complaint wins. Contradictory terminal outcomes create restricted review records. |
| Consumer dies after handling a page | Resume the same page and deduplicate effects locally. | No server-side subscription registration. [Consumer protocol](../integrations/events.md). |
| Provider route changes | Keep prior events correlated. Never move uncertain work to another transport. | New jobs pin relevant render settings and bind feedback to the separate transport route. Legacy jobs require their entire old binding. A staff routing revision affects new intents, while a hold also blocks earlier handoffs. Drain and reconcile before replacing the signed inventory or messaging policy, including scopes without provider selection. |

[Retention and late results](../roadmap/phases/02-hardening/review.md) detail the two bounded cleanup transactions, provisional unknowns and final rejections. A proven late rejection never schedules a new handoff. A late complaint on the matching route still applies after an unrelated brand edit.

## Private process boundaries

[Deployment](../runbooks/private.md) separates API, worker and intake. Private claims verify current key version, catalog, route epoch, lease and any required polling heartbeat. Before the external call, a second transaction checks the attempt, pause, time, catalog and lease. A rejected pre-send check releases the unsent reservation and lets an eligible job retry under a new claim. A swept job has no payload left and closes without retry on proof that transport never started. Keep ambiguous handoffs for reconciliation without automatic replay or provider fallback. No network call holds a transaction open. Once a worker passes the last check, infrastructure must fence it before replacement.

## M2-03 reservations and M2-04 restrictions

[Accounting decision](../decisions/0006-handoff.md) · [Registry schema](../../src/access/capacity.ts) · [Dispatch](../../src/storage/dispatch.ts) · [Migration](../../db/006.sql)

Admission still counts intent volume. At claim, take the operator lock, one application stream, sorted safety tags and then sorted capacity buckets. Recheck time after the locks. Only one dispatching event and the reservation commit together. Wait on exhausted capacity without moving the deadline. Use the adapter ceiling or 128 KiB, whichever is smaller. The estimate allows 3× UTF-8 JSON plus folding and 8 KiB overhead for current body types. Actual wire bytes need M3 evidence.

- The optional registry `capacity` object has five limits named `organization`, `provider`, `sender`, `project` and `application`. Each requires positive integer `second`, `day`, `concurrent`, `monthlyMicros` and nonnegative `authSlots` below all three count limits. The latter reserves count and concurrency headroom for accounts. Allocate smaller project caps to protect other projects. Money is shared, with no overdraft. Synthetic defaults apply only to sink. API startup reconciles the full sender profile set for enabled apps. Withdrawal removes only the active mapping and preserves the historical pools. A worker with a missing, extra or reassigned sender fails the snapshot check. Freeze old processes through every registry or epoch cutover. The combined lab also supports lazy initialization. Dispatch locks the published set. PostgreSQL checks the message, profile, rate, tariff, cost for the reported size, clock and open attempts. A mismatch aborts the claim. The worker still owns the rendered length and provider outcome. For changes freeze transport, stop all publishers and drain holds. Reconcile opening balances, shared owners, all affected profiles and historical liabilities. The migration owner must apply a reviewed change to the exact affected pool rows in one transaction, with an old-policy equality guard. Preserve counters and history. Verify each profile through API startup and the ledger before renewing leases. Roll back disagreements while frozen.
- `tariff` contains a revision slug, USD currency, positive integer `recipientMicros` and nonnegative `kibMicros`. Every committed attempt consumes a rolling second and 24-hour slot. One immutable disposition debits the estimated cost in the UTC dispatch month on acceptance or verified downstream evidence, or releases it on definite non-acceptance. Unresolved amounts and slots continue to count across months. A late refusal closes without retry. If proof contradicts an earlier release, quarantine a pending retry as unknown. Preserve the existing disposition, record the conflict and honor verified restrictions without changing a newer handoff. On temporary shortage, try each remaining sender at most once with new locks. Use the scoped `hm_ledger` view to reconcile. Record invoice adjustments independently before any cap change. No invoice is inferred here.
- `sharedSafety: true` pins participation at scope creation. Use only with an approved shared lookup secret. Complaint and hard bounce restrict the same project or exact sender within the organization and environment. Provider suppression restricts a provider account and region, or a synthetic organization and environment. All three also create a local hold. Safety tags on the message preserve original bindings. Retain the old authenticated intake for late evidence. No address or source scope is returned. No automatic release. The [product](../integrations/subscriptions.md) checks permission and records withdrawal. The planned [M7 route](../roadmap/phases/07-campaigns/README.md) enforces transport authority independently.

Review `hm_review` for conflicting terminal outcomes, receipts, reused event keys and conflicting settlements. Preserve the first outcome and any safety restriction. [Recovery](../runbooks/recovery.md) applies. Transport redrive remains the source for malformed and unmatched envelopes.
