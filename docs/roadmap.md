# HodeConnect roadmap

[Phase tracker and delivery order](roadmap/README.md) · [Acceptance scenarios](roadmap/acceptance.md) · [Engineering handbook](engineering/README.md)

The phase tracker owns live execution status. This page preserves the original decision IDs. A local pass never opens an external route.

[Decision 0020](decisions/0020-product-fleet.md) defines [M4f](roadmap/phases/04f-fleet/README.md) for multiple products, workload identities, provider renewals and signed installation. [PR #7](roadmap/acceptance.md#pr-7-merge) merged M4e and M4f. [Product installation](runbooks/product-release.md) and permission to send require separate decisions.

[Local decision 0019](decisions/0019-common-messaging.md) defines [M4e](roadmap/phases/04e-messaging/README.md) for application-owned message types, locales and content, multi-application operations, reporting and optional quotas. [REST v2](integrations/v2.md) is the sole product API. Production acceptance remains separate.

[Local implementation decision 0016](decisions/0016-application-access.md) covers [M4d](roadmap/phases/04d-application-access/README.md), the private application onboarding and provider policy work required before the first product connection.

[Message channels](decisions/0012-message-channels.md) defines the current email contract and the conditions for assessing another channel.

[Decision 0014](decisions/0014-amazon-console.md) covers the local Amazon console. [Decision 0013](decisions/0013-controlled-release.md) records the local rollout and staff boundary after D01. [M4](roadmap/phases/04-rollout/implementation.md) and [M4b](roadmap/phases/04b-console/implementation.md) contain current evidence.

[Decision 0015](decisions/0015-staff-platform.md) covers the [M4c implementation](roadmap/phases/04c-platform/README.md) for persistent staff identity, console workflows and Hetzner deployments. Production approval remains separate.

## Decisions and assumptions

| ID | Status | Direction and reason | Revisit when |
| --- | --- | --- | --- |
| D01 | Confirmed | Prioritize a single REST API, documented parameters, event consumption, security and replaceable providers. Build UI and usage reports later. | A separate product must run independently. |
| D02 | Confirmed | HodeTech internal product backends first, with an organization boundary for possible future customers. | External customer, sender ownership or billing requirements appear. |
| D03 | Pilot choice | SES v2 first, Zoho second. Keep an offline fake for all deterministic tests. | Regional approval, data location, policy or support prevents use. |
| D04 | Implemented locally | One recipient per delivery. [Approved alert copies](decisions/0010-scoped-submission.md) share one admission transaction. A request key survives credential rotation. | Batch cost or thread semantics justify a separate API. |
| D05 | Implemented locally | PostgreSQL coordinates jobs and an ordered pull feed. Each subscriber owns a checkpoint. API and workers can run separately. | Measured queue lag, contention or recovery needs justify extra infrastructure. |
| D06 | Implemented locally | No automatic replay after an ambiguous handoff. Keep original bindings until evidence resolves. | A provider supplies an enforceable, independently tested guarantee covering the complete retry window. |
| D07 | Proposed | Separate campaign, reply routing and mailbox responsibilities. | Consent, content and abuse controls are independently qualified. |
| D08 | Confirmed service choice | All HodeTech projects use HodeConnect for product email integrations. [Product requirements](decisions/0002-product-templates.md) inform the M2c catalog. | The owner changes the service boundary or introduces external sending identities. |
| D09 | Confirmed sequence, local implementation | [M2c](decisions/0005-catalog.md) and the [versioned library](decisions/0011-template-library.md) own brand profiles, template engine and product templates before M3 and M4. M6 expands later use cases. | A new product requires another schema, simultaneous API versions or independent publishing. Reopened in [M4e](roadmap/phases/04e-messaging/README.md) for a single active product API under [decision 0019](decisions/0019-common-messaging.md). |
