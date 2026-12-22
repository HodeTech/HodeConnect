# 0007 · Evidence before enabling a workload

22 December 2026 · M0, M1, M2, M2b and M2c. Extends [0003](0003-observability.md) and [0005](0005-catalog.md). Local verification only.

```mermaid
flowchart LR
    P[Reviewed product and contract] --> A[Archive and verify by digest]
    A --> I[Isolated private API]
    I --> D[(Primary)]
    D --> W[Fenced dispatch]
    Q[Evidence intake] --> D
    D --> S[Scoped snapshot]
    S --> M[Private operational signals]
    M --> O[Independent observer]
    D --> R[Isolated restore with no dispatch]
```

1. Select UptimeFinch internal optional monitor updates. The existing two-language contract fits. Login and amount-bearing renewals have different approval and schema requirements. A fixed reviewed, local decorative logo must preserve the accessible name and plain text without remote loads. Preserve existing renderer revisions. Compare the contract, copy, brand, artifact and recovery evidence separately. Restore known-good content at a higher generation. A development package supplies no owner signature.
2. The current [deployment](../pilot.md) shares a runtime role. Retain the combined sink for the disposable lab. Separate the private API, dispatch, intake and control credentials at deployment. Use bounded listeners and authenticated workload identities. Fence stale processes, require healthy authorization for any non-local route, keep outbound access off for recovered snapshots. A policy outage closes new dispatch. A diagnostic outage alone cannot change a delivery decision.
3. Keep the lookup secret with the API and worker. Provision the intake with the two derived values per scope described in the [mount procedure](../runbooks/private.md). This preserves correlation without exposing legacy decryption or cursor signing to the inbox role. Keep the lookup stable and rotate versioned payload keys from a protected mount. Never log values. Preserve readers while needed. Erase eligible data in bounded work. Keep minimal audit evidence independently of the application. Do not equate removal of a live value with backup erasure.
4. Use low-cardinality signals and reconcile to durable records. Exercise the API and worker under load and failure with and without instrumentation. An independent observer must detect missing monitoring. Reject stale samples and unapproved release inputs. Keep operator, provider, human review, real 24-hour soak and production acceptance separate from short synthetic tests.

Alternatives include granting the same DB identity everywhere, changing old mail in place, reporting only process counters, or opening a live route to test delivery. Those choices lose role isolation, reproducibility, restart continuity or the offline boundary. The selected approach adds separate grants, artifact custody, migration and recovery work. Platform owns runtime and release controls, product owns copy and eligibility, operations owns paging, and data owners approve retention. Reopen on changes to hosting, email clients, approval authority, persistent monitoring or recovery objectives. Retain the freeze and roll forward from approved versions if any evidence is incomplete.
