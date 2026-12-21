# M1-01 through M1-04 · Retrospective of the local REST pilot

**Baseline.** The [design commit](https://github.com/HodeTech/HodeMail/commit/80ef0907a7ee3aff1d3a91dd5f646a703bf1cb92) introduced the scenario inventory, provider seam, offline console and proposed wire contract. The [implementation commit](https://github.com/HodeTech/HodeMail/commit/a5a91132d2a071866766fcc117c8466249e4f924) delivered the first running path on 21 December 2026. This record describes that revision. [M2](../02-hardening/README.md) changes operational access and admission quotas.

| Work | Why and how | Evidence and consequences |
| --- | --- | --- |
| M1-01 | Backends need a transport-independent send API. [HTTP](../../../../src/http.ts) authorizes five routes. [Validation](../../../../src/contract.ts) compiles the OpenAPI schemas, rejects unknown fields, malformed and duplicate JSON keys and validates time and recipient constraints. | [Client guide](../../../integration.md) and [fixtures](../../../../contracts/examples/sign-in.json). Local HTTP tests recover a rotated key's original receipt and reject a conflicting body. No client-provided raw content or routing. |
| M1-02 | [Database](../../../../db/001.sql), [vault](../../../../src/vault.ts) and [store](../../../../src/store.ts) bind a protected request to a scoped intent, commit an event and claim due work. [Rendering](../../../../src/render.ts) produces fixed English and Turkish alternatives. | Concurrent admissions converge on one message. Two workers share the claim decision. Cancellation, expiry and bounded throttle tests run through real PostgreSQL. Claims may become unknown even if a process died before starting I/O. |
| M1-03 | Feedback correlates opaque attempt and receipt with the protected destination. Late delivery cannot erase a complaint. Event cursors authenticate the scope and position. | Tests inject duplicate and early evidence, verify a stale cursor, isolate project and environment and recover a committed dispatch after recreating the Store. Same-scope holds outlive message cleanup. |
| M1-04 | [Provider adapters](../../../../src/provider.ts) isolate the SDK, fake delivery and optional SES simulator. The simulator uses one SDK attempt and a separate queue consumer. | A mock send inspects recipient, configuration and tag. Mock envelopes exercise foreign source and mixed-recipient denial. No live AWS test. |

**Reproduction.** The historical baseline passed 14 integration tests, 31 contract rejection cases, five success responses and the two-call demo. Use the current [checks](../../../engineering/delivery.md) to verify current behavior. The baseline did not measure production capacity, isolate operational roles or prove live delivery. No HodeTech product or staff mailbox changed.

**Deployment and rollback.** The initial migration introduced a new isolated database. Never apply it twice. For synthetic runs the harness disposes of the database. A durable upgrade now also requires 002 and the operator separation in [pilot setup](../../../pilot.md). Preserve all outstanding intent, receipt and suppression records during recovery.

[Phase](README.md)
