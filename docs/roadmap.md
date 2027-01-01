# HodeConnect roadmap

[M4g](roadmap/phases/04g-production/README.md) is next. [Decision 0026](decisions/0026-independent-operation.md) separates platform release, initial transport qualification and later product activation. [M4d-14](roadmap/phases/04d-application-access/two-host.md) owns the shared installation evidence. [Decision 0025](decisions/0025-two-cx23.md) describes the initial installation on two dedicated servers.

[Phase tracker and delivery order](roadmap/README.md) · [Acceptance scenarios](roadmap/acceptance.md) · [Engineering handbook](engineering/README.md)

The phase tracker owns live execution status. This page preserves the original decision IDs. A local pass never opens an external route.

[PR #10](roadmap/acceptance.md#pr-10-merge) merged all three [M7](roadmap/phases/07-campaigns/README.md) tasks for separate commercial email scopes under [Decision 0024](decisions/0024-commercial.md). Product consent, provider qualification and field approval remain open. [Product verification and closed installation](roadmap/README.md#sıradaki-işler) follow the independent platform and transport checks. [M8 inbound routing](roadmap/phases/08-conversations/README.md) requires M4 acceptance and a product that needs inbound mail.

[PR #9](roadmap/acceptance.md#pr-9-merge) merged all five M6 email tasks. SMS remains out of scope. [Decision 0023](decisions/0023-service-mail.md) separates M6 batch admission and signed event notifications from the existing single submission and pull paths.

[PR #8](roadmap/acceptance.md#pr-8-merge) delivered the three M5 tasks for local use. [Decision 0022](decisions/0022-provider-portability.md) defines the provider boundary. [Live qualification](runbooks/zoho.md) remains open.

[Decision 0021](decisions/0021-transport-boundary.md) applies the PR #7 boundary to M5–M8. Product teams own business decisions and tests. [T102–116](roadmap/acceptance.md#ortak-taşıma-kabulü) specify the transport checks for those phases.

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
| D04 | Implemented locally | A [REST v2 submission](integrations/v2.md) has one intent and one delivery per recipient. A request key survives credential rotation. | [M6-03](roadmap/phases/06-service-mail/README.md) preserves independent item keys and results. Reopen if a cross-item atomic guarantee becomes necessary. |
| D05 | Implemented locally | PostgreSQL coordinates jobs and an ordered pull feed. Each subscriber owns a checkpoint. API and workers can run separately. | Measured queue lag, contention or recovery needs justify extra infrastructure. |
| D06 | Implemented locally | No automatic replay after an ambiguous handoff. Keep original bindings until evidence resolves. | A provider supplies an enforceable, independently tested guarantee covering the complete retry window. |
| D07 | [Commercial scope](decisions/0024-commercial.md) merged, inbound planned | Products own campaigns, recipient preferences and conversations. M7 and M8 cover authorized transport and routing. | A new channel, data flow or stronger cancellation guarantee is needed. |
| D08 | Confirmed service choice | All HodeTech projects use HodeConnect for product email integrations. [Product requirements](decisions/0002-product-templates.md) inform the M2c catalog. | The owner changes the service boundary or introduces external sending identities. |
| D09 | Updated after PR #7 | [M2c](decisions/0005-catalog.md) covers historical catalog work. [Decision 0019](decisions/0019-common-messaging.md) allows direct content and optional product-owned templates. M6 tests common delivery behavior. | Revisit when a new technical capability is needed. New business fields, copy and locales belong to the product. |
