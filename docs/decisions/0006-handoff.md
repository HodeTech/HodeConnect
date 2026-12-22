# 0006 · Attempt accounting and recipient safety

22 December 2026 · Local engineering decision for M2-03, M2-04 and M2-08. Extends [0001](0001-online-controls.md) and [0004](0004-module-boundaries.md). Platform owns the limits. The data owner must authorize any shared recipient domain before using real addresses.

The [old workflow](../engineering/workflows.md) overwrote the attempt pointer on retry. A process-local sleep cannot count concurrent workers. Charging on admission would include cancelled schedules and omit retries. A second queue or external ledger would add a dual write at the most sensitive boundary.

```mermaid
flowchart LR
    A[Admission and scoped quota] --> B[Encrypted waiting job]
    B --> S[Scope control and one stream]
    S --> D[Ordered shared policy locks]
    D --> H{Current safety and capacity}
    H -->|eligible| T[Reserve and commit dispatching]
    H -->|temporary shortage| B
    H -->|restriction| X[Suppress]
    T --> N[One transport invocation]
    N --> F[Result or verified evidence]
    F -->|first proof| C[Debit or release]
    F -->|uncertain| U[Hold until proof]
    F -->|contradiction| R[Restricted review]
```

Use one primary. Keep the current admission limits and scoped event stream. Order shared locks deterministically after the single application stream. Refresh the clock, safety and budget after waiting. An approved policy applies to the whole pool. A stale or inconsistent policy closes handoff. Simulated rates and integer USD micro-units are fixtures. Keep organization and provider ceilings, reserved authentication capacity, sender, project and application limits, one rolling second, rolling day, open holds and the UTC dispatch month. Count committed reservations for pacing even when their financial reservation is released. Keep unresolved liabilities across month boundaries. Store tariff and estimated encoded bytes with the attempt. M3 must verify actual size and invoice assumptions.

Record one immutable reservation and at most one financial disposition per attempt, alongside the matching state transition. Delivery proof before an SDK response counts once. A definitive refusal releases funds. Only timely proven throttling can retry. A late refusal closes an unknown without retry. A contradiction preserves the first disposition, logs a review item and retains safety restrictions. Never use a metric or absence of feedback as proof. Drain older outstanding handoffs and reconcile past usage before migration. Block unsupported upgrades.

Use keyed, environment-bound membership checks for shared project, sender and provider restrictions. Original transport correlation is mandatory through a cutover. Preserve local suppressions, share only in an explicit trust boundary and never reveal the source. Do not fetch a sibling's message. Locking on one shared pool can limit throughput. Measure contention before replacing it. Review again for another currency, sender domain, tariff, provider or ownership change.

Rollback requires frozen producers and transport, retained attempts, dispositions, shared restrictions and a compatible forward repair. [Recovery](../runbooks/recovery.md) applies.
