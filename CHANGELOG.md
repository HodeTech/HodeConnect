# HodeMail change history

## Unreleased

- **M1-01, M2-05, M2-09, M2b-09** · Preserve [HTTP error responses](docs/roadmap/phases/01-rest/implementation.md) on reused connections, release [unsent reservations](docs/roadmap/phases/02-hardening/operations.md) and check [dashboard reset order](docs/roadmap/phases/02b-observability/implementation.md). Follow the [006 owner reconciliation](docs/engineering/delivery.md#deployment-order-through-schema-007). Upgrade and restore checks now verify intact grants and retain sanitized failure codes.

- **M0-01…04, M2c-05, M2c-07 and M2c-08** · [Delegated review](docs/roadmap/phases/00-scope/review.md) records the UptimeFinch migration hold and brand mismatch. [Local catalog handoff](docs/roadmap/phases/02c-catalog/qualification.md) passed. Independent release approval remains open. No API, profile or deployment change.

[Two-step local evidence and remaining approvals](docs/roadmap/phases/00-scope/decisions.md) · [Current phase status](docs/roadmap/README.md)

- **M1-01, M2-05…07, M2-09, M2b and M2c review 2** cover retry hints for all five operations, complete packaged examples, private catalog activation, serialized lease changes and database loss between queries. The current [007](db/007.sql) and [role grants](db/roles.sql) are required. Replace earlier development snapshots in a disposable lab. Rehearse a compatible forward migration for any retained installation.

- **M2 and M2b review 1** fence stale workers before changing jobs, recheck late evidence, tighten role checks, compare shared restrictions and receipt bindings on restore, keep monthly totals in 007 and hide partial monitoring aggregates. Interrupted checks fail.

- **M2-05, M2-06, M2-07, M2-09** add [private roles, mTLS, bounded key rotation, mixed load, isolated restore and a signed release rehearsal](docs/roadmap/phases/02-hardening/operations.md). Apply [007 and role grants](docs/runbooks/private.md) before starting. The simulator now requires separate private processes and an authorized lease.
- **M2b-06…10** add [private monitoring, class and cost panels, error budget rules and independent outage detection](docs/roadmap/phases/02b-observability/implementation.md). No real paging, provider approval or production access.

- **M2-03 and M2c-08 review 2** stop a third handoff after prior proof, pin receipts, use primary time at reservation and prevent restored permissions from reactivating withdrawn jobs.

- **M2-03 review 1** retains disputed prior attempts, rechecks admission time, lets independent senders progress, checks simulator configuration and tightens the M2c recovery exercise.

- **M0-01…04, M1-01…04, M2-03, M2-04 and M2-08** record the [candidate](docs/roadmap/phases/00-scope/decisions.md), [process loss](docs/roadmap/phases/01-rest/implementation.md) and [dispatch accounting](docs/roadmap/phases/02-hardening/handoff.md). Apply 006 and grants before starting. No new REST fields.
- **M2c-05, 07 and 08** add a [versioned UptimeFinch candidate, third fixture and disabled archive restore](docs/roadmap/phases/02c-catalog/qualification.md).

- **M0-01** [Relavium inventory and offline comparison](docs/roadmap/phases/00-scope/relavium.md) document the account, device and renewal template gaps. [Product guide](docs/integrations/relavium.md) covers the remaining handoffs. The v1 API, grants and queued jobs are unchanged.

## 0.4.0 · 22 December 2026 · Local

- **M2c-01, M2c-02, M2c-03, M2c-04 and M2c-06** add [localized templates, brand profiles and scoped product copy](docs/roadmap/phases/02c-catalog/implementation.md). Discovery follows active grants. A queued job retains its edition or stops on revocation. The five v1 operations stay compatible. [Preview and exercise three synthetic products](docs/integrations/catalog.md).
- Apply [005](db/005.sql) and [new grants](docs/runbooks/catalog.md) with older processes stopped. An activated catalog cannot be removed to roll back. Publish the previous approved assets at a higher generation.
- [M2c](docs/roadmap/phases/02c-catalog/README.md) now precedes M3 and M4. [Queue and worker](docs/engineering/queue-worker.md) documents the three flows, contention and recovery. Provider and production approval remain open.

## 0.3.0 · 22 December 2026 · Local

- **M2-11 to M2-13** [Review corrections and measurements](docs/roadmap/phases/02-hardening/review.md) preserve expiry events, bound retention, separate status reads, isolate content and transport bindings, and split provider, policy and storage code. [003](db/003.sql) and [004](db/004.sql) are required. Follow the [deployment order](docs/engineering/delivery.md).
- **M2b-01 to M2b-05** [Optional telemetry and local incident lab](docs/roadmap/phases/02b-observability/implementation.md) add protected metrics, safe logs, traces, health probes, a dashboard and tested local alerts. No new product HTTP surface.
- **M0-05** [Product boundaries](docs/engineering/product-architecture.md) and [onboarding](docs/integrations/onboarding.md) define ownership and future brand and revision grants. Existing v1 templates and requests remain compatible.

## 0.2.0 · 22 December 2026 · Local

- **M2-01** [Scoped online controls](docs/roadmap/phases/02-hardening/access-controls.md) require [migration 002](db/002.sql) and separate [operator access](docs/runbooks/access.md). A revoked key now fails immediately on protected operations. New submissions to a paused service receive 503 with a retry hint. Discovery also needs database availability.
- **M2-02** [Admission quotas](docs/roadmap/phases/02-hardening/quota.md) use time-window indexes and return the remaining wait for 429 responses.
- **M2-10** [Documentation checks and client examples](docs/roadmap/phases/02-hardening/documentation.md) connect each phase to acceptance cases and detailed implementation evidence. [Three local examples](docs/integrations/README.md) exercise the v1 API. No real provider or product connection.

## 0.1.0 · 21 December 2026 · Local

- **M1-01 through M1-04** [Initial REST implementation](docs/roadmap/phases/01-rest/implementation.md) delivered the scoped API, worker, three template families, offline sink, simulator adapter, ordered feed and PostgreSQL schema. The earlier operator prototype remains independent of the service.
