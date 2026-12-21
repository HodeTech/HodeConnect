# M6 · Service mail and integration breadth

**Entry.** M4 exit and approved use cases. Build each family behind its own template and data review.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M6-01 | planned | Products add S04–S05 verification, recovery and invitation templates with bounded product-owned links. Test link prefetch, expiry, revocation and language fallback. | T03, T05 | [Identity](../../../integrations/identity.md) |
| M6-02 | planned | Extend S06–S09 billing, orders, reports and contact forms with immutable event references, fixed destinations, duplicate ownership and authenticated document retrieval. | T01, T02, T03 | [Billing](../../../integrations/billing.md) |
| M6-03 | planned | Design S10 file and batch contracts. Restrict content types, scan, meter encoded size, expire scoped asset references and isolate item results including partial rejection. | T03, T09, T12 | [Contract extensions](../../../application-api.md) |
| M6-04 | planned | Implement optional outbound webhooks with destination ownership, protected egress, signed events, retry limits and cursor replay. Add language clients only after conformance examples. | T08, T10 | [Delivery consumer](../../../integrations/events.md) |
| M6-07 | planned | Qualify a third product against the catalog, isolated grants, content revisions, rollbacks and consumer compatibility | T03, T05, T09, T32 | [Onboarding](../../../integrations/onboarding.md) |

**Exit.** Each new family has an approved data classification, positive and negative fixtures, versioned API and a runnable consumer example. A revoked asset stays inaccessible from old mail.

**Stop and recovery.** Disable only the affected revision or webhook. Preserve redacted status and existing pull consumers. Stop queued work that is no longer authorized.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
