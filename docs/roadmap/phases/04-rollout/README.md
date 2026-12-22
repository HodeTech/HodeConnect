# M4 · Controlled product rollout

**Entry.** [M2c](../02c-catalog/README.md) and M3 accepted. Verify the selected scope, production candidate brand, product copy, approved locales and rollback evidence before any product integration. Named release owner, criticality and opt-in list approved. Production mode and route still need implementation.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M4-01 | planned | Platform adds a separately configured production runtime with approved domain and route versions, independent credentials and explicit deny rules for simulator, test and example destinations. | T09, T15, T19 | [Isolation](../../../engineering/security.md) |
| M4-02 | planned | Product team proves the outbox, send, cancellation, event consumer and recovery in staging. Select one eligible non-critical class. Exclude login codes and [Relavium renewals](../../../integrations/relavium.md) from the first rollout. Relavium renewal needs M6-06. Disable duplicate notifications at the previously responsible sender. | T01, T05, T08 | [Product guides](../../../integrations/README.md) |
| M4-03 | planned | Operations restores an encrypted backup without send access. Reconcile newer attempts, consent, controls and suppressions. Prove no snapshot can blindly restart dispatch. | T06, T12, T17 | [Restore drill](../../../runbooks/recovery.md) |
| M4-04 | planned | After M4-01 to M4-03, the release owner checks the M2c artifact identities against M3 and runs an approved internal canary with explicit count, budget, observation window and stop thresholds. Compare provider, product and local counts, then expand by one service. | T11, T14, T16 | [Release checks](../../../engineering/delivery.md) |
| M4-05 | planned | Identity owner qualifies login separately with code lifetime, p95 queue delay, peak plus retry load, invalidation, safe outage handling and independent paging. Verify both locales and expiry from issuance. M6-01 separately owns the Relavium copy and CLI distinction. | T02, T07, T16, T31 | [Identity guide](../../../integrations/identity.md) |

**Exit.** A real non-critical notification and its recovery path pass in the approved window. Log costs, known gaps and owner decision per producer. Authentication remains gated until its own tests pass.

**Stop and recovery.** Pause the service. Reconcile admitted IDs before resuming. Use only a compatible approved HodeConnect revision for new product mail. Keep the affected feature paused when none is available. Escalate independently of email.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
