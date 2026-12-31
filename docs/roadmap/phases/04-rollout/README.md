# M4 · Controlled product rollout

**24 December 2026 · [PR #3 merged](../../acceptance.md#pr-3-merge).** M4-01…05 · All five local implementations and their regression tests are complete on `main`. The table tracks field acceptance under [decision 0013](../../../decisions/0013-controlled-release.md).

**24 December 2026.** M4-02 · [Pending admissions](implementation.md#pending-admissions) now block other jobs and downstream effects.

**24 December 2026.** M4-01…05 · [Retry and recovery review](implementation.md#pr-3-recovery-review) covers a throttled canary, uncertain admissions and evidence validation. The live gate stays closed.

**REST v2 field acceptance.** Complete [M4g](../04g-production/README.md) before activating the first product. Its temporary provider trial grants no product permissions. Keep the M2c platform, M3 and M4d exit gates. Require [M4e technical acceptance](../04e-messaging/qualification.md) and [M4f evidence](../04f-fleet/README.md) for the selected capabilities. Keep the approved canary window distinct from ongoing, optional application quotas. For [direct content](../04e-messaging/delivery.md#şablonsuz-gönderim), the application owns content review. Use sender, transport format and delivery evidence in place of catalog artifacts. A managed template additionally requires scope, publication, variable schema, locale and version evidence. Historical rehearsals and management publication grant no product authority. Keep delivery blocked until a controlled production test is independently authorized.

**Entry.** [M2c](../02c-catalog/README.md), M3, [M4d](../04d-application-access/README.md) and [M4g](../04g-production/qualification.md) accepted before the first real product connection. The historical local rehearsal remains synthetic. Verify scope and rollback evidence before any product integration. Named release owner, criticality and opt-in list approved. After two reviews the [local implementation](implementation.md) remains unapproved for live use.

| ID | Field acceptance | Deliverable and proof | Cases | Development |
| --- | --- | --- | --- | --- |
| M4-01 | blocked | Platform adds a separately configured production runtime with approved domain and route versions, independent credentials and explicit deny rules for simulator, test and example destinations. | T09, T15, T19 | [✓ Complete](implementation.md) |
| M4-02 | blocked | Product team proves the outbox, send, cancellation, event consumer and recovery in staging. Select one eligible non-critical class. Exclude login codes and [Relavium renewals](../../../roadmap/relavium.md) from the first rollout. The product owner tests scheduling and replacement decisions. Disable duplicate notifications at the previously responsible sender. | T01, T05, T08 | [✓ Complete](implementation.md) |
| M4-03 | blocked | Operations restores an encrypted backup without send access. Reconcile newer attempts, controls and suppressions. Obtain separate confirmation from the product that subsequent withdrawals are reflected in cancellations. Prove no snapshot can blindly restart dispatch. | T06, T12, T17 | [✓ Complete](implementation.md) |
| M4-04 | blocked | After M4-01 to M4-03, the release owner checks the chosen content path and sender against M3 and runs an approved internal canary with explicit count, budget, observation window and stop thresholds. Compare provider, product and local counts, then expand by one service. | T11, T14, T16 | [✓ Complete](implementation.md) |
| M4-05 | blocked | Identity owner qualifies login separately with code lifetime, p95 queue delay, peak plus retry load, invalidation, safe outage handling and independent paging. The product validates its supported locales, copy, purpose and expiry from issuance. M6-01 tests transport timing across unrelated workloads. | T02, T07, T16, T31 | [✓ Complete](implementation.md) |

**Exit.** A real non-critical notification and its recovery path pass in the approved window. Log costs, known gaps and owner decision per producer. Authentication remains gated until its own tests pass.

**Stop and recovery.** Pause the service. Reconcile admitted IDs before resuming. Use only a compatible approved HodeConnect revision for new product mail. Keep the affected feature paused when none is available. Escalate independently of email.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)

**25 Aralık 2026 · M4d-13.** [Ürünlerden önce yönetim kurulumu ve üretim geçişi](../04d-application-access/production.md). Sahada etkinleştirme açık.
