# M4 · Controlled product rollout

**Entry.** [M2c](../02c-catalog/README.md) and M3 accepted. Verify the selected scope, production candidate brand, product copy, approved locales and rollback evidence before any product integration. Named release owner, criticality and opt-in list approved. Production mode and route still need implementation.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M4-01 | planned | Platform adds a separately configured production runtime with approved domain and route versions, independent credentials and explicit deny rules for simulator, test and example destinations. | T09, T15, T19 | [Isolation](../../../engineering/security.md) |
| M4-02 | planned | Product team proves the outbox, send, cancellation, event consumer and recovery in staging. Select one non-critical class. Disable duplicate notifications at the previously responsible sender. | T01, T05, T08 | [Product guides](../../../integrations/README.md) |
| M4-03 | planned | Operations restores an encrypted backup without send access. Reconcile newer attempts, consent, controls and suppressions. Prove no snapshot can blindly restart dispatch. | T06, T12, T17 | [Restore drill](../../../runbooks/recovery.md) |
| M4-04 | planned | After M4-01 to M4-03, the release owner checks the M2c artifact identities against M3 and runs an approved internal canary with explicit count, budget, observation window and stop thresholds. Compare provider, product and local counts, then expand by one service. | T11, T14, T16 | [Release checks](../../../engineering/delivery.md) |
| M4-05 | planned | Identity owner qualifies login separately with code lifetime, p95 queue delay, peak plus retry load, invalidation, outage fallback and independent paging. | T02, T07, T16 | [Identity guide](../../../integrations/identity.md) |

**Exit.** A real non-critical notification and its recovery path pass in the approved window. Log costs, known gaps and owner decision per producer. Authentication remains gated until its own tests pass.

**Stop and recovery.** Pause the service. Route only newly created business intents back to the prior path after verifying ownership. Reconcile previously admitted IDs in HodeMail.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
