# 0004 · Keep delivery in one modular service

**Local decision · 22 December 2026 · M0-05, M2-11 through M2-13.** The [six responsibilities](../engineering/product-architecture.md) describe ownership. The API and worker can deploy independently from one versioned build. Product authority stays with each producer. Platform owns the transport and approval mechanisms.

**Context.** Admission, expiration, correlation and provider clients previously shared two large modules. The review of `4e8769e` identified unrelated configuration drift, unbounded deletion and contention. Duplicated send paths would create competing retry and consent authorities. Separate microservices would introduce transaction and deployment boundaries without a measured need.

**Decision.** Keep one PostgreSQL primary. Use [scope controls](0001-online-controls.md) ahead of every protected transaction. Writers and event pages serialize on the stream row. Independent status and discovery reads retain the shared operator lock and current policy check under READ COMMITTED. They require an initialized stream and key match. Event paging keeps the lock until a consistent floor and page can be proven another way.

| Module | Contract |
| --- | --- |
| [api](../../src/api/http.ts) and [shared](../../src/shared/json.ts) | Parse bounded input, validate against [OpenAPI](../../src/api/openapi.ts), return redacted projections. |
| [messages](../../src/messages/transitions.ts) | Data types, eligibility, template mapping, rendering and pure transition decisions. No PostgreSQL, provider or telemetry client. |
| [access](../../src/access/registry.ts) | Registration, verification, scope, controls and payload protection. |
| [storage](../../src/storage/store.ts) | One transaction context per atomic operation. Admission, dispatch, [feedback](../../src/storage/feedback.ts) and [retention](../../src/storage/retention.ts) share transition and event persistence. |
| [delivery](../../src/delivery/worker.ts) | External calls only after claim commit. Separate [SES send](../../src/delivery/ses/send.ts), [normalization](../../src/delivery/ses/events.ts), [queue](../../src/delivery/ses/poller.ts) and [local sink](../../src/delivery/sink.ts). |
| [observability](../../src/observability/metrics.ts) | Narrow, optional observers at the composition root. Counters cannot authorize a send, lift a restriction or settle an invoice. |

**Consequences.** Separating content from the transport binding allows late complaints through after unrelated profile edits. The original route and renderer remain required for legacy jobs. A template incompatibility after authenticated decryption stops that record. A key or integrity failure aborts processing and requires investigation. Limits remain per application until M2-03. Only the offline sink drains without a fixed per-send delay. Production pacing requires shared accounting and worker fencing.

**Revisit** if measured contention persists after M2-07, an external tenant needs a separate trust domain, an old renderer must coexist during rollout or hosting rules require isolated processing. New profiles must pass the [onboarding checks](../integrations/onboarding.md) first.
