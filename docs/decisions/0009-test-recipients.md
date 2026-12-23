# 0009 · Opt-in SES tests for named staging recipients

22 December 2026 · [M3-02 and M3-03](../roadmap/phases/03-ses/README.md) · Extends [0008](0008-ses-qualification.md) for an operator-directed mailbox test. The simulator qualification and [M4 product release gates](../roadmap/phases/04-rollout/README.md) remain separate.

## Decision

The existing sink stays offline. The simulator accepts only its fixed destinations. For a requested mailbox test, select a separate private staging route, `ses-test`, with a bounded list of complete addresses. Require exact matches including case, an independent startup opt-in and a reviewed profile. Never let a request switch transport, redirect recipients, expand the list or select an arbitrary sender. Keep the list out of the repository, API responses, diagnostics and command output.

The operator binds the worker to the same From, configuration set and exact [SES recipients](https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html) in IAM. Use temporary role sessions. The intake can receive and delete only on the bound queue. The API gets neither permission. The existing API credential, mTLS, content, suppression, rate, cost, dispatch lease, heartbeat and stop controls all apply. A one-message exercise needs a separately authorized destination and count. Neither the list nor a console test grants a lease.

```mermaid
flowchart LR
    API -->|sink| Local[Offline sink]
    API -->|ses-simulator| Fixed[Fixed simulator destinations]
    API -->|ses-test| List[Private exact recipients]
    List --> DB[Encrypted queue]
    DB --> Worker[Recheck list and lease]
    Worker -->|Scoped role| SES
    SES --> SNS --> SQS --> Intake
    Intake -->|Attempt, receipt and original recipient| DB
```

## Alternatives and recovery

A global exception in the simulator would silently expand existing deployments. An API-only filter would miss queued work and direct adapter calls. Bind the list to the catalog, queued handoff and lease. Pause, revoke the old lease and narrow the AWS permission before removal. Rotate the catalog generation, reviewed profile and epoch together. Old queued work fails closed. A new list cannot erase the original event path for a late complaint. Intake still needs a matching stored attempt and recipient.

Keep account and recipient data in the private environment. If approval expires, the test window closes or any check fails, stop the worker, revoke sending and keep intake for outstanding evidence. Revisit before broadening the scope to customer notifications, non-staging environments or marketing. [Operations](../runbooks/ses.md) owns the procedure.
