# HodeMail change history

## 0.2.0 · 22 December 2026 · Local

- **M2-01** [Scoped online controls](docs/roadmap/phases/02-hardening/access-controls.md) require [migration 002](db/002.sql) and separate [operator access](docs/runbooks/access.md). A revoked key now fails immediately on protected operations. New submissions to a paused service receive 503 with a retry hint. Discovery also needs database availability.
- **M2-02** [Admission quotas](docs/roadmap/phases/02-hardening/quota.md) use time-window indexes and return the remaining wait for 429 responses.
- **M2-10** [Documentation checks and client examples](docs/roadmap/phases/02-hardening/documentation.md) connect each phase to acceptance cases and detailed implementation evidence. [Three local examples](docs/integrations/README.md) exercise the v1 API. No real provider or product connection.

## 0.1.0 · 21 December 2026 · Local

- **M1-01 through M1-04** [Initial REST implementation](docs/roadmap/phases/01-rest/implementation.md) delivered the scoped API, worker, three template families, offline sink, simulator adapter, ordered feed and PostgreSQL schema. The earlier operator prototype remains independent of the service.
