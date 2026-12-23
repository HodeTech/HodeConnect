# M1 · Local REST delivery

**23 December 2026.** [PR 2 review](connect.md) covers channel validation, compatibility, multi-recipient retries and [automated browser checks](implementation.md).

[Module map for current source paths](../../../decisions/0004-module-boundaries.md)

**Entry.** Use deterministic fixtures, a disposable database and a sink. The acceptance boundary is a local backend submitting one delivery per recipient and reading redacted results.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M1-01 | local | [Local API console](implementation.md#local-api-console) with scoped sender assertions, template discovery, per-recipient alert copies, operation guides, named, keyboard-accessible results and origin checks, editable requests and checks, scoped contract, recipient boundaries, credential and quota retry hints across persistent connections, validation, discovery and replay after losing the HTTP response | T01, T02, T03, T36 | [Pilot record](implementation.md) |
| M1-02 | local | Transactional admission, rollback, expiry, cancellation, rendering and recovery after worker loss | T04, T05, T06, T07 | [Pilot record](implementation.md) |
| M1-03 | local | Feedback, suppressions, ordered events, HTTP cursor recovery, pending effect reconciliation independent of message revisions and deduplication across feed generations, key rotation, scoped reads and duplicate evidence after restart | T08, T09, T10 | [Pilot record](implementation.md) |
| M1-04 | local | Offline SES fixtures, malformed envelope redrive, simulator-only send guard and sink delivery | T10, T14 | [Pilot record](implementation.md) |
| M1-05 | local | HodeConnect identity, explicit email channel, delivery compatibility and migration | T01, T02, T03, T09, T12, T17, T36, T38 | [Channel and name transition](connect.md) |

**Exit.** [Demo](../../../../README.md) returns one identity across retries and the matching delivery event. [M2-08 exercises](implementation.md#local-process-loss-and-replay) cover local process loss and SQL rollback. Provider behavior, real queue redrive and IAM still require [M3](../03-ses/README.md).

**Rollback.** Stop the disposable demo and discard its synthetic database. Durable instances must follow [migration guidance](../../../engineering/delivery.md).

[Phase tracker](../../README.md)
