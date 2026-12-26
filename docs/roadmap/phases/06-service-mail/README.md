# M6 · Service mail and integration breadth

**Entry.** M4 exit and approved additional use cases. [M2c](../02c-catalog/README.md) already owns the template engine, brand profiles and product templates, including the first product. Former M6-05 and M6-07 work moved there. [M4e](../04e-messaging/README.md) plans the shared v2 platform and reusable content, asset and submission primitives. M6 owns business workflow qualification, item-level batching, push notifications to backends and the SMS assessment. Build each family behind its own template and data review. [Relavium requirements](../../../roadmap/relavium.md) are inputs to this phase. The [offline inventory](../00-scope/relavium.md) does not activate a template.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M6-01 | planned | Review S01 login v2 with lifetime and CLI warning. Qualify S04–S05 verification, distinct recovery, connected and disconnected device notices, and organization invitations with bounded product-owned destinations. Test link prefetch, expiry, revocation, role changes and missing translations. | T03, T05, T09, T31 | [Identity](../../../integrations/identity.md) |
| M6-02 | planned | Extend S06–S09 billing, orders, reports and contact forms with immutable event references and fixed destinations. Verify exact receipt access, independent failure, refund, recharge and price notices, and single ownership with mandatory merchant mail. | T01, T02, T03, T09, T30 | [Billing](../../../integrations/billing.md) |
| M6-03 | planned | Qualify S10 document workflows and implement batch contracts with item-level idempotency and partial rejection. Reuse [M4e-06](../04e-messaging/content.md) for scoped file references, scan, size accounting and expiry. | T03, T09, T12 | [Contract extensions](../../../application-api.md) |
| M6-04 | planned | Implement optional outbound webhooks with destination ownership, protected egress, signed events, retry limits and cursor replay. Add language clients only after conformance examples. | T08, T10 | [Delivery consumer](../../../integrations/events.md) |
| M6-06 | planned | Billing qualifies S02 renewal v3 with exact expected USD, local calendar date and approved management destination. Retain generic v2 for existing clients. Verify cancellation, merchant overlap and both locales. | T01, T02, T05, T29, T30 | [Billing](../../../integrations/billing.md) |
| M6-08 | planned | Assess a separate SMS channel only if a product needs it. Review phone-number handling, recipient verification, consent and suppression, sender identities, template limits, segment costs, delivery evidence, cancellation and safe retries. Prove no silent cross-channel fallback. | T01, T03, T09, T11, T38 | [Channel boundary](../../../decisions/0012-message-channels.md) |

**Exit.** Each new family has an approved data classification, positive and negative fixtures, versioned API and a runnable consumer example. A revoked asset stays inaccessible from old mail.

**Stop and recovery.** Disable only the affected revision or webhook. Preserve redacted status and existing pull consumers. Stop queued work that is no longer authorized.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
