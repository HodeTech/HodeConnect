# M1-01 through M1-04 · Retrospective of the local REST pilot

**Baseline.** The [design commit](https://github.com/HodeTech/HodeMail/commit/80ef0907a7ee3aff1d3a91dd5f646a703bf1cb92) introduced the scenario inventory, provider seam, offline console and proposed wire contract. The [implementation commit](https://github.com/HodeTech/HodeMail/commit/a5a91132d2a071866766fcc117c8466249e4f924) delivered the first running path on 21 December 2026. This record describes that revision. [M2](../02-hardening/README.md) changes operational access and admission quotas.

| Work | Why and how | Evidence and consequences |
| --- | --- | --- |
| M1-01 | Backends need a transport-independent send API. [HTTP](../../../../src/api/http.ts) authorizes five routes. [Validation](../../../../src/api/openapi.ts) compiles the OpenAPI schemas, rejects unknown fields, malformed and duplicate JSON keys and validates time and recipient constraints. | [Client guide](../../../integration.md) and [fixtures](../../../../contracts/examples/sign-in.json). Local HTTP tests recover a rotated key's original receipt and reject a conflicting body. No client-provided raw content or routing. |
| M1-02 | [Database](../../../../db/001.sql), [vault](../../../../src/access/vault.ts) and [store](../../../../src/storage/store.ts) bind a protected request to a scoped intent, commit an event and claim due work. [Rendering](../../../../src/messages/render.ts) produces fixed English and Turkish alternatives. | Concurrent admissions converge on one message. Two workers share the claim decision. Cancellation, expiry and bounded throttle tests run through real PostgreSQL. Claims may become unknown even if a process died before starting I/O. |
| M1-03 | Feedback correlates opaque attempt and receipt with the protected destination. Late delivery cannot erase a complaint. Event cursors authenticate the scope and position. | Tests inject duplicate and early evidence, verify a stale cursor, isolate project and environment and recover a committed dispatch after recreating the Store. Same-scope holds outlive message cleanup. |
| M1-04 | [Provider adapters](../../../../src/delivery/ses/send.ts) isolate the SDK, fake delivery and optional SES simulator. The simulator uses one SDK attempt and a separate queue consumer. | A mock send inspects recipient, configuration and tag. Mock envelopes exercise foreign source and mixed-recipient denial. No live AWS test. |

**Reproduction.** The historical baseline passed 14 integration tests, 31 contract rejection cases, five success responses and the two-call demo. Use the current [checks](../../../engineering/delivery.md) to verify current behavior. The baseline did not measure production capacity, isolate operational roles or prove live delivery. No HodeTech product or staff mailbox changed.

**Deployment and rollback.** The initial migration introduced a new isolated database. Never apply it twice. For synthetic runs the harness disposes of the database. A durable upgrade now also requires all current [ordered migrations](../../../engineering/delivery.md) and the operator separation in [pilot setup](../../../pilot.md). Preserve all outstanding intent, receipt and suppression records during recovery.

## Local process loss and replay

22 December 2026 · M1-01 through M1-04 with [M2-08](../02-hardening/README.md) · Backend and QA. This follow-up applies to the changes implementing [attempt accounting](../../../decisions/0006-handoff.md) and [local qualification](../../../decisions/0007-qualification.md) on the 2de3f3e baseline. The five REST operations and [producer retry contract](../../../integration.md) are unchanged.

The original Store restart test simulated lost work in one process. Each [API test](../../../../test/api.test.ts) now has a separate clock, organization, credentials and Store. The [failure exercises](../../../../test/crash.test.ts) start [child processes](../../../../test/crash-child.ts) against the disposable primary. Checkpoints and SQL faults exist only in test code. The HTTP client reuses the same [synthetic incident](../../../../contracts/examples/incident.json) and intent key.

| Cases | Failure and observed result |
| --- | --- |
| T01, T04 | The parent killed the [HTTP server](../../../../src/api/http.ts) with SIGKILL after admission committed and before the response. A replacement returned 202 with the original ID. The feed contained one admission. |
| T04, T06, T08 | The synthetic provider sent the attempt and receipt IDs to the parent. The parent killed the [worker](../../../../src/delivery/worker.ts) before settlement. One reservation stayed open. After a 61-second test clock advance, the replacement swept the abandoned claim and applied matching evidence twice. The four revisions were queued, dispatching, unknown and delivered. There was one debit and no second handoff. |
| T04 | PostgreSQL rejected a statement after each of admission, claim and settlement had written but before [commit](../../../../src/storage/transaction.ts). Each rollback preserved the previous feed and [ledger](../../../../db/006.sql). The original request and settlement recovered on retry. |
| T08, T10 | The [poller](../../../../src/delivery/ses/poller.ts) received a truncated envelope and a valid delivery during two forced database failures. The in-memory queue moved both unacknowledged items to its dead-letter list. On two replays the malformed item remained unacknowledged. The valid item was acknowledged twice with one delivery transition and one debit. |

**Verification and limits.** Run `pnpm test` using [the local harness](../../../../scripts/local.mjs). On Darwin ARM64 with Node 22.23.1, pnpm 12.18.0 and PostgreSQL 16 in Docker, all 18 API tests and three failure exercises passed. The processes used loopback HTTP, synthetic receipts and an injected queue. No AWS calls or charges occurred. Real queue policies, visibility windows, redrive, host loss, database recovery and independent approval remain open under [M2](../02-hardening/README.md), [M3](../03-ses/README.md) and [M4](../04-rollout/README.md).

**Recovery.** The harness removes its disposable database. On any mismatch in a durable environment, freeze dispatch and follow [the recovery procedure](../../../runbooks/recovery.md). Preserve attempts, reservations, evidence and restrictions. Removing a test requires no schema change. [Acceptance](../../acceptance.md) · [Release notes](../../../../CHANGELOG.md) · [Phase](README.md)

## M1-01 · Second operations review on b3eddc8

22 December 2026. [OpenAPI](../../../../contracts/openapi.yaml) explicitly describes 429 and mandatory Retry-After on all five operations. The previous generic error response lacked the header. [Contract checks](../../../../checks/contract.py) and [real HTTP tests](../../../../test/private.test.ts) exercise every operation. Keep the request, key or feed cursor intact across retries. [Client guidance](../../../integration.md) distinguishes in-process pressure from persistent admission quotas. No payload shape changed. Restore a compatible API and matching catalog digest together on disagreement.

## M1-01 · PR 1 · Persistent connections

22 December 2026 · On `e3444cb`, the [HTTP regression](../../../../test/api.test.ts) lost socket reuse on request 201. The [listener](../../../../src/api/http.ts) now leaves Node’s request count limit disabled. The same socket handled 201 synthetic 503 responses with a JSON code, matching request ID and 30-second retry hint. [Traffic ceilings](../../../engineering/security.md) and the wire schema are unchanged. [Client guidance](../../../integrations/onboarding.md) and [checks, limits and rollback](../02-hardening/operations.md) apply.
