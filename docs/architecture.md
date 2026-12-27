# Delivery architecture

**Private staff platform.** [Decision 0015](decisions/0015-staff-platform.md) compares the current loopback process and the [M4c](roadmap/phases/04c-platform/README.md) implementation with separate staff identity, environment boundaries and an independently promoted release.

For the current PostgreSQL job, pull feed, worker loops and handoff guarantees see [queue and worker](engineering/queue-worker.md). [Decision 0021](decisions/0021-transport-boundary.md) separates product decisions from transport. Admission accepts either direct content or an authorized template from the scoped [library](integrations/template-library.md). The [earlier catalog](engineering/catalog.md) describes historical work.

**Product boundaries.** The [six responsibilities](engineering/product-architecture.md) govern code ownership, authority and versioning. See [runtime modules](decisions/0004-module-boundaries.md) and [telemetry](engineering/observability.md).

**Production target.** The [working pilot](pilot.md) uses a TypeScript API, a worker and PostgreSQL. The [private rehearsal](runbooks/private.md) separates API, dispatch and intake. It exercises route leases, shared cost reservations and evidence settlement against a local database. The [scoped template API](integrations/template-library.md) already supports versioned editing and preview. The [isolated alert route](runbooks/rollout.md) has only synthetic evidence. [Local staff sessions](runbooks/staff.md) exercise redacted lookup, template changes and fixture invoice reconciliation. The [management installation](roadmap/acceptance.md#pr-6-merge-and-manual-management) and [product activation](runbooks/product-release.md) have separate approvals. Provider-side deduplication and real invoice reconciliation require independent evidence. Products use [private HTTPS](integrations/network.md). Use the [provider port](../contracts/provider.ts) only inside HodeConnect. The first release can run outside AWS. Adapters handle vendor protocols. The core pins provider, tariff and evidence source and checks route eligibility. [M5](runbooks/zoho.md) exercises Zoho offline. Production qualification is pending.

```mermaid
flowchart LR
  App[Product outbox] --> API[Application API]
  API --> Content[Direct content or authorized template]
  Content --> DB[(PostgreSQL ledger and due work)]
  Staff[Private staff portal] --> Control[Policy and audit]
  Control --> DB
  Staff --> Library[Template library API]
  Content -->|Managed only| Library
  Staff --> Operator[Private pause and revoke]
  Operator --> DB
  Staff --> Reports[Scoped read-only reporting]
  Reports --> DB
  Library --> DB
  DB --> W[Dispatch workers]
  W --> R[Delivery policy and envelope checks]
  R --> Adapter[Bound provider adapter]
  Adapter --> SES[Amazon SES]
  Adapter -. qualification .-> Zoho[Zoho CPaaS]
  SES --> Q[Scoped SNS to SQS]
  Q --> F[Verified event intake]
  Zoho -. signed HTTPS .-> F
  F --> DB
  DB --> Read[Scoped projections and event feed]
  Read --> App
  Read -.-> Control
```

Use one repository and one migration history. Isolate API, administration, rendering, dispatch and provider ingestion with separate identities and database grants. Only dispatch needs outbound send permission. A dashboard outage must leave existing approved routes usable while their policy remains current. A policy authority outage stops new submissions to providers. Keep secrets in the deployment secret store. An application has no direct path to a provider.

The local service uses [private operator commands](runbooks/access.md) for scoped stops and revocation. Their [locking decision](decisions/0001-online-controls.md) and the [implementation map](engineering/workflows.md) explain the current boundary. The [handoff implementation](decisions/0006-handoff.md) keeps five shared ceilings. The final check serializes evidence through its commit. Later evidence can still race the transport call. A worker may already be able to transmit, so the service preserves disputes and blocks further automatic retries. M3 must qualify provider guarantees before any claim of exactly-once delivery.

See [product mail and versioned brand profiles](decisions/0002-product-templates.md) for the original mapping. [Decision 0005](decisions/0005-catalog.md) describes the implemented versioned catalog and grant withdrawal. [Decision 0011](decisions/0011-template-library.md) extends it with immutable PostgreSQL source, scoped publication and permanent job withdrawals.

## Message channels

[Decision 0012](decisions/0012-message-channels.md) reserves `channel` at admission. Today only email reaches the email-specific schema, renderer, queue and provider port. Use the [REST v2 product contract](integrations/v2.md) for every integration. New channels require separate contract and lifecycle decisions.

## Records and invariants

Scope every transport record to organization, project, application and environment or an explicit, separately authorized ancestor. Require scoped foreign keys, database row policies, service authorization and tests for cross-scope references. A route may reference a shared provider account through an explicit binding. Never join by vendor ID alone.

| Record | Durable facts and invariants |
| --- | --- |
| Organization, project, application, environment | Ownership, classification, isolation, residency, allowed purposes, timezone for display, budget and responsible team. Production uses separate trust roots and data stores. |
| Credential and grant | Opaque key ID, verifier, scopes, validity, last use, revocation generation. Keep a stable client identity across credential rotation. |
| Domain, sender, reply profile | Verified ownership, DNS evidence, provider account and region, status, From and reply mapping, review and recheck times. Suspend on verification loss. |
| Template revision | Explicit full owner scope, copy permission, immutable localized source, variable schema, renderer digest, link policy, purpose, sensitivity, expiry, approver. A new revision cannot alter queued content. |
| Provider binding and route revision | Adapter version, account, region, secret reference, capability evidence, allowed sender and class, limits and status. Record history and a rollback target. |
| Message and idempotency record | Unique scope + key, keyed fingerprint, opaque ID, authorized profile, content selection, due and expiry, protected recipient reference, revision, state. One delivery per recipient. A [multi-recipient submission](integrations/v2.md) has one admission receipt. |
| Payload vault | Separately encrypted recipient and personalization with a per-message lifecycle. Work queues contain the ID only. Keep encryption keys away from operators. |
| Work, attempt, reservation | Unique message + sequence, lease owner, fencing generation, frozen route, quota and cost hold, request correlation, receipt, resolution. At most one unresolved handoff. |
| Feedback inbox, event journal | Scoped source ID + event key + item index, evidence time, ingestion time, correlation and disposition. Unique event per projection revision. Append corrections, preserve history. |
| Delivery restriction | Keyed recipient lookup, scope, source, evidence, effective time and review authority. Products retain recipient preferences and request cancellation of affected intents. |
| Usage ledger and audit | Unique metered unit per attempt and tariff revision, immutable corrections, operator action, actor, scope and reason. Avoid addresses, URLs and raw provider bodies. |

The admission transaction claims the key, checks capacity, writes the intent and encrypted payload if needed, appends a first event and schedules work. A pre-existing suppression can return a durable suppressed receipt with no body stored. No send occurs in this transaction. Workers claim due work with short row locks and renewable leases. Never hold database locks during network calls. Candidate indexes cover scoped key, due time and priority, lease expiry, route/receipt, event cursor and recipient lookup.

## From intent to evidence

```mermaid
stateDiagram-v2
  [*] --> scheduled
  [*] --> queued
  [*] --> suppressed
  scheduled --> queued: due
  queued --> cancelled
  queued --> expired
  queued --> suppressed
  queued --> dispatching: commit attempt and reserve
  dispatching --> retry_wait: proven temporary refusal
  retry_wait --> dispatching: delay elapsed and new reservation
  dispatching --> failed: final refusal
  dispatching --> unknown: ambiguous handoff
  dispatching --> submitted: provider receipt
  unknown --> submitted: verified evidence
  unknown --> failed: proven late refusal before deadline
  unknown --> expired: proven late refusal after deadline
  submitted --> delayed
  submitted --> delivered
  submitted --> bounced
  delayed --> delivered
  delayed --> bounced
  delivered --> complained
```

The diagram shows common paths. The following rules also cover direct feedback, races and exceptions.

1. **Before handoff.** Check the prepared envelope, encoded size, expiry, application generation, current permission, sender, route, delivery restrictions, cancellation and capacity. The product checks eligibility before requesting delivery and signals changes with cancellation. There is no transaction shared with its preference store. An explicit withdrawal or permanent incompatibility ends in failed or suppressed. A pause or transient capacity shortage holds eligible work until expiry. All undispatched states can expire, cancel or become suppressed. Cancellation and dispatch serialize on the same row.
2. **Commit a single attempt.** Reserve rate and budget atomically before transmission. Fence a stale worker at handoff. Persist dispatching before invoking the network. Transport, SDK, proxy and job-level retries must not independently replay a send. A lapsed route lease requires a newly authorized epoch. If the process crashes after the transaction, treat it as unknown even if the network might never have been called. Isolate an old sender before resolving a disputed attempt.
3. **Proven negative.** Release a hold only against evidence the provider did not accept the message. Retry transient failures on the same approved route with bounded exponential backoff, jitter and provider delay. Allow up to three provider calls for normal mail and two for authentication. A proven pre-send refusal preserves provider retries and still consumes pacing. Clip retries to the deadline. A definitive refusal ends in `failed` before the deadline or `expired` at or after it. Capacity shortage leaves the job waiting until capacity returns or the original deadline expires. A subsequent attempt gets a new ID. A route change requires the [cutover procedure](providers.md).
4. **Ambiguous outcome.** Timeout, process failure, partial write, an undocumented 5xx response or unreadable receipt moves to unknown. Block replay and automatic failover. Keep the reservation, poll only supported lookups and correlate later evidence. Missing logs or an expired deadline never prove a negative. Flag unresolved items for review. An explicit new user challenge requires product-side invalidation of the old code and a new intent. It never reuses expired material.
5. **Provider-owned delivery.** Accepted receipts become submitted. A receiving server may delay, accept or reject later. Never resubmit after a soft bounce, delay or provider retry. A final soft bounce becomes bounced without permanent suppression. A policy rejection after acceptance becomes failed. The deadline prevents a new dispatch, never retracts accepted mail. Provider-side suppression is recorded even if the provider originally returned success.
6. **Evidence wins over arrival order.** A verified delivery, complaint or bounce may precede the API return and resolve dispatching or unknown directly. Record acceptance once when proven. Never regress to submitted on a late receipt. Duplicate receipts are harmless. A complaint takes precedence over delivery. A delayed event cannot undo a final outcome. Contradictory terminal evidence freezes automatic correction for review and retains all restrictions. Record genuine later complaints even after delivery. Reconcile costs separately.
7. **At-least-once event intake.** Authenticate source and raw envelope, limit size, then normalize each item. Validate the source account, binding, region, recipient correlation and attempt before mutating state. Reject unauthenticated traffic. Save valid unmatched or conflicting events to a bounded quarantine and investigate. Deduplicate across both transport redelivery and stable provider feedback identity. Atomically record evidence, suppression, status, metering and application event before acknowledging the source. Replay a projection from the ledger without triggering sends.

## Scheduling and capacity

- Separate authentication, alerts and normal mail. Reserve capacity for short deadlines and use weighted fairness per project. Campaigns eventually use their own limited pool. Keep the product's time-sensitive outbox independent of reporting jobs.
- Apply shared technical limits for concurrency, rate, rolling volume and provider spend. [Product usage quotas](roadmap/phases/04e-messaging/usage.md) are optional and start disabled. Preserve atomic admission and dispatch accounting. Check provider quotas before opening traffic. Back off on throttling. A paused project cannot exhaust healthy projects' worker slots.
- Example demand for four projects at 10,000 messages per month combined averages under one message per minute. A simultaneous launch of 200 sign-ins over 20 seconds needs at least 10 handoffs/second before retries. Measure bursts independently. For a 30-second queue target and 5-second processing reserve, a 10/second route can clear at most 250 pending messages without new arrivals. Shed work before codes become stale.
- Start with a durable PostgreSQL work table and outbox. A future message broker transports references, never the only copy of a job. Introduce one after measuring lock contention or sustained backlog. Do not require cross-region orchestration for the pilot.

## Trust boundaries and operating modes

Keep development offline with a fake clock, template fixtures and deterministic provider outcomes. A vendor sandbox still transmits data externally. Use it only in a separately approved integration environment. Production must reject test identities, sample domains, unpublished managed templates and cross-environment keys. On recovery disable dispatch by default. The [operations guide](operations.md) defines retention, restoration, monitoring and emergency stops.
