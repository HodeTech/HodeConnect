# M7 · Permission-based campaigns

**Entry.** M4 and M6 plus a jurisdiction, processor, consent and product decision. Keep campaigns unavailable on the service-mail endpoint.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M7-01 | planned | Data owner records policy version, source, brand, channel, topic, consent and withdrawal history. Reject unproven imports, expired authority and cross-brand enrollment. | T09, T20 | [Eligibility](../../../scenarios.md) |
| M7-02 | planned | Marketing builds S11–S12 immutable audiences and waves. Revalidate preferences at handoff. Implement one-click opt-out, immediate holds and external sync with duplicate-safe processing. Exclude portal-only and unlisted [Relavium offers](../../../integrations/relavium.md) from email distribution. | T05, T20 | [Policy order](../../../engineering/workflows.md) |
| M7-03 | planned | Operations isolates budget, worker capacity and sender reputation. Test unsubscribe during a wave, mid-wave pause and critical login throughput during saturation. | T11, T16, T20 | [Capacity](../../../engineering/performance.md) |

**Exit.** A reviewed pilot wave respects late withdrawals and preserves critical traffic. Demonstrate documented deletion, suppression retention and vendor reconciliation.

**Stop and recovery.** Stop future waves, retain holds, consume pending feedback and reconcile every accepted recipient. No automatic replay on restart.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
