# 0008 · Review an isolated SES route before authorizing transport

22 December 2026 · M3-01 through M3-05 · Local engineering decision. Extends [0006](0006-handoff.md) and [0007](0007-qualification.md). No provider or production approval.

## Decision

Keep the [M3 entry conditions](../roadmap/phases/03-ses/README.md). Offline preparation can exercise code and compare supplied observations. Infrastructure and operations must still obtain independent evidence in an authorized account. Neither a passing tool nor a merged change grants an epoch, sends email or approves a quota.

1. Prepare one staging application with a scoped active M2c catalog and one sending subdomain. Bind the reviewed plan to the full credential-free application, identity, roles, region, cost policy and expected event path. Store the digest separately from the observation. Preserve the existing route identifier for receipts and delayed feedback. A catalog, sender, policy or role change requires renewed review. At startup require API and worker to match the approved application fingerprint, including the renderer revision. Rotation of bearer credentials remains separate. A new client certificate changes the workload fingerprint and requires renewed review. Intake must remain available on previous routes.
2. Generate a deterministic reference for least-privilege policies. Compare normalized, bounded observations offline. Review DNS before and after, including staff MX, regional identity, signing and alignment, and check resource policies and observed denial probes independently. Platform owns DNS, IAM, account inspection and audit access. The API gets no AWS credentials. The worker can send through SES and [explicitly disable both tracking features](../runbooks/ses.md#tracking-permission). Intake can only receive and delete from its assigned queue. No new network capability or administrative endpoint.
3. Restrict rehearsal to synthetic messages, fixed simulator destinations and one SDK call per attempt. Verify a provider receipt and the account, route, attempt and destination before acknowledging evidence. The encoded size bound and tariff estimate cannot establish the AWS wire size or final charge. Keep a delayed complaint even when it signals an unhealthy pipeline. Once an intake failure is recorded or its heartbeat expires, preserve the stop for that epoch, including process restarts. Do not turn an old poll or an empty queue into proof of working publication.
4. On loss of verification, queue access or publication, the independent platform controller must revoke affected leases through `hm_platform` and remove send permission. The offline checker cannot operate these controls. Preserve intake and unresolved holds. Recover under a higher epoch after fresh checks and measure backlog drain. The final dispatch check cannot recall a request already in flight. A separate observer must verify alarms and stop authority.
5. Record a regional production-access decision separately from the quota, recipient sources and independent reviewer. Simulated identities cannot prove delivery to a human mailbox, recipient consent or real header authentication. [M4](../roadmap/phases/04-rollout/README.md) owns controlled delivery after separate approval.

## Current rehearsal and target environment

The [local tests](../../test/ses-drill.test.ts) use separate PostgreSQL roles and a disposable queue fixture. The checker has no connection to the service.

```mermaid
flowchart LR
    Synthetic[Example plan and observations] --> Check[Offline comparison]
    Check --> Report[Redacted result]
    Client[Local test client] -->|mTLS| API
    API --> DB[(PostgreSQL)]
    DB --> Worker
    Worker --> Stub[Captured SES command]
    Stub -->|Test events| Queue[In-memory inbox]
    Queue --> Intake
    Intake --> DB
    Test[Simulated controller] -->|Lease or revoke| DB
```

The [target trust diagram](../engineering/security.md) requires a real restricted provider path. Infrastructure verifies identity and DNS. Platform owns the runtime pins and lease. Operations verifies alerts and stop authority. The account owner and independent reviewer check limits and evidence. See the [operator procedure](../runbooks/ses.md) before any commissioning.

## Alternatives and consequences

Giving management privileges to a delivery worker would couple checks to the service they must stop. A cloud provisioning command in the local test path could change shared DNS or incur charges. The offline plan instead requires an independent operator to obtain truthful, current observations. Matching files alone cannot establish AWS provenance, effective access, a real alert or uninterrupted health. Keep evidence in the restricted environment, including private identifiers and proof of authority. Publish only redacted outcomes.

Revisit before another AWS partition, cross-account messaging, another signing scheme or a live recipient route. On mismatch leave outbound permission disabled, retain the original feedback path and follow [recovery](../runbooks/recovery.md). Remove only isolated resources after settling in-flight evidence. Never overwrite staff MX or re-enable a revoked grant to roll back.
