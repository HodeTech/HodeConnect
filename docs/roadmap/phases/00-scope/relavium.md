# M0-01 · Relavium Portal notification inventory

**22 December 2026 · Product and platform owners · Active · Local self-review.** Offline requirements and schema comparison on HodeConnect [4e8769e](https://github.com/HodeTech/HodeConnect/commit/4e8769e141cc0029605d08d69b1ac1204ecb4c3f) plus this change. Portal inputs were the local ADR-0013, `docs/reference/hodemail.md` and the P02, P06–P12 plans on top of [4d72c00](https://github.com/HodeTech/relavium-portal/commit/4d72c00df56228ddb22ab8007dfa1a56b3199d0a). The Portal mail profile was still uncommitted. Record immutable producer and consumer revisions together before qualifying a binding.

**27 December 2026 · M0-01 clarification.** This is a historical field comparison. The versions below identify old template revisions. The [current integration](../../../integrations/product.md) supports direct content or a product-defined schema. The product owns the CLI warning, time bounds, billing values and tests. See the [paired client checks](../04f-fleet/review-7.md#birleşmiş-sürüm) for the later evidence.

## Scope

The [inventory](../../../roadmap/relavium.md) distinguishes the local pilot fields from product requirements. [S01](../../../integrations/identity.md) lacks the requested lifetime and CLI distinction in its copy. [S02](../../../integrations/billing.md) v2 omits expected USD. Rewriting a published revision would invalidate prior contracts. [Proposed revisions](../../../../contracts/proposals/relavium.yaml) are isolated from [OpenAPI](../../../../contracts/openapi.yaml), discovery and dispatch. [Catalog review](../../../decisions/0002-product-templates.md) covers branding, grant separation, alternatives and the old-reader migration.

The [offline check](../../../../checks/relavium.py) runs inside [contract verification](../../../../checks/contract.py). It compares synthetic field sets with the service schema. No sibling checkout, provider, new dependency, migration, recipient data, credential or queue work is required. Sensitive values are never printed. No change to rendering, access, retries, latency or provider cost is proposed for the current build. No performance measurement or independent review was performed.

## Verification

Use the [local commands](../../../engineering/delivery.md) in the HodeConnect root. Compare the exact version and environment before reusing evidence.

- **Local PASS.** Darwin arm64, Node 22.23.1, pnpm 12.18.0, Python 3.12.13, Docker and disposable PostgreSQL 16. On the isolated 0.2.0 baseline plus this change, `pnpm verify` passed formatting, types, OpenAPI, document checks and 18 tests. `pnpm docs:change --base 4e8769e` passed. The comparison exercises v1 sign-in, v2 renewal and five candidate shapes in both locales. The pilot rejects the proposed shapes and the added amount on v2. The proposal rejects missing or inexact amounts, wrong senders, invalid destinations and codes on device notices.
- **Regression check.** In disposable copies, remove the required amount, permit extra device fields, relax the five-minute duration, or add an amount field to renewal v2. Each individual edit caused the comparison to fail. The unmodified inputs passed.
- **Parallel development.** The 0.3.0 working snapshot retained the same submission shapes. Its offline comparison passed, as did 38 tests under `pnpm test`. These observations cover a moving local checkout. The isolated 0.2.0 run above is the reproducible comparison base.
- **Open.** T03 and T29–T31 have partial field-level evidence only. No actual Portal client or candidate renderer ran. The producer and consumer must agree on amount scale, link destinations, expiry, content and access before activation.
- T01 and T17 require product outbox, interruption, restore and operator recovery evidence. Local schema checks cannot cover them. T20 and T21 remain with M7 and M8.

## Recovery and next decisions

Revert the draft and its checks together if they misrepresent the product. Keep existing affected integrations paused on any disagreement and preserve original IDs. There is no service rollback for this documentation and test change. Future activation requires [M0](README.md) decisions and [M4](../04-rollout/README.md) rollout evidence. Select an eligible non-critical candidate separately. For the managed catalog path require M2c and M6-01 evidence. Require [M6-06](../06-service-mail/README.md) cancellation and reconciliation evidence before activation. Verify publication independently. M6-02 covers documents and lifecycle notices. Require separate approval for campaigns, replies and each product context.

[Acceptance](../../acceptance.md) · [Release notes](../../../../CHANGELOG.md)
