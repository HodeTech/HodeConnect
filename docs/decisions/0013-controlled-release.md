# 0013 · Controlled rollout and staff access

23 December 2026 · [M4](../roadmap/phases/04-rollout/README.md) and [M4b](../roadmap/phases/04b-console/README.md). Local engineering scope. Extends [0008](0008-ses-qualification.md), [0009](0009-test-recipients.md) and [0011](0011-template-library.md). Platform, product, security, operations and finance retain their respective release decisions.

## Boundaries and sequence

Today a development sink and two private staging routes coexist with a headless operator. The [UptimeFinch hold](../roadmap/phases/00-scope/review.md) and outstanding M2c and M3 decisions still apply. The following architecture can be built and tested in isolation. Live integration, staff access to real data, approval of production credentials and real traffic remain closed.

```mermaid
flowchart LR
    Product[Single owner and opt-in] --> Outbox --> API
    API --> DB[(Scoped ledger)]
    DB --> Worker --> Gate[One approved alert route]
    Gate --> Capture[Synthetic capture in tests]
    Gate -.-> SES[Separately authorized SES]
    DB --> Events --> Subscriber[Generation and durable effects]
    Operator[Independent private controls] --> DB
    Staff[Staff session] --> Backend[Separate console]
    Backend --> Read[Scoped redacted projection]
    Read --> DB
    Backend --> Editor[Development sink library]
    Backend --> Audit
```

1. **M4-01…05.** Reserve production for one private, opt-in, non-critical alert scope per deployment. Require an independently pinned registry and reviewed artifacts, separate workload, credentials, AWS account, configuration and database, explicit recipient inventory and a short UTC window with count and budget caps. Never broaden staging routes. Keep the SES feedback path stable for late evidence. Freeze on discrepancies. Compare every product, ledger and provider identity before proposing any expansion. The local product example uses synthetic data. Replays retain the original intent, purpose and expiry. A restored snapshot alone has no authority to reopen. Exercise login separately without granting the pilot authentication rights.
2. **M4b-01…04.** Use an independent server with expiring, revocable staff grants and two factors. Never pass application secrets to the browser. Bind every command to the actor, complete scope, role, action, revision and reason. Record intent before mutation and outcome afterwards. Investigate missing outcomes before retry. Retain independent emergency commands. Compute scoped UTC cohorts from a consistent ledger snapshot, separate occurrence from receipt, reconcile per currency and withhold conclusions for incomplete feeds. Use the existing template lifecycle and server validation. Preview only synthetic substitutions without scripts or network access.

## Alternatives, consequences and review

A generic SES destination switch would inherit staging trust. Reusing the application console would conflate sender and staff rights. Rendering arbitrary HTML would bypass the approved engine. Independent processes require separate deployment, readiness and revocation tests. Offline probes cannot prove IAM enforcement, actual consent, invoice correctness, on-call response, MFA custody or operator comprehension.

On disagreement close the route, retain intake, stop console writes and reconcile using the [recovery procedure](../runbooks/recovery.md). Keep tombstones, decisions and reservations. Reopen this decision before a second class, customer mail, hosted identity, real template publication, broader data access or multi-instance staff sessions. Never infer acceptance from a successful rehearsal.

## Review outcome · 23 December 2026

The pre-implementation review found three limits in the current model. Persist nullable provider occurrence and database receipt on distinct evidence, including late facts that never transition state. Leave historical gaps visible. Keep per-message rates separate from per-attempt estimates. A machine credential in template history cannot identify a staff actor. Require an independent append-only journal with target, actor and precondition, and freeze writes on uncertain outcomes. Support gets exact redacted lookup, finance gets aggregates, operations gets scoped controls and editors get development templates. No console resume or grant expansion. A restored gate can carry a still-valid lease and heartbeat. Keep service roles disconnected, remove copied authority and require a higher independently assigned epoch after subscriber and consent reconciliation.

**25 December 2026 · Sequence update.** [Application access](0016-application-access.md) adds M4d acceptance before M4 product rollout. The per-product review and stop conditions remain mandatory.
