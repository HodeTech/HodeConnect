# M1 · Local REST delivery

[Module map for current source paths](../../../decisions/0004-module-boundaries.md)

**Entry.** Use deterministic fixtures, a disposable database and a sink. The acceptance boundary is a local backend submitting one recipient and reading a redacted result.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M1-01 | local | Scoped contract, request validation and discovery, reusable client example | T01, T02, T03 | [Pilot record](implementation.md) |
| M1-02 | local | Transactional admission, queue, expiry, cancellation, rendering and handoff state | T04, T05, T06, T07 | [Pilot record](implementation.md) |
| M1-03 | local | Recording feedback, suppressions, ordered events, key rotation and scoped reads | T08, T09, T10 | [Pilot record](implementation.md) |
| M1-04 | local | Offline SES adapter fixtures, simulator-only send guard, sink delivery | T10, T14 | [Pilot record](implementation.md) |

**Exit.** [Demo](../../../../README.md) returns one identity across retries and the matching delivery event. Local checks cover portions of the listed release scenarios. Reassess with controlled process kills in M2 and a real provider in M3. **Rollback.** Stop the disposable demo and discard its synthetic database. Durable instances must follow [migration guidance](../../../engineering/delivery.md).

[Phase tracker](../../README.md)
