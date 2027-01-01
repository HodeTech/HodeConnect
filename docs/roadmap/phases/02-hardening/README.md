# M2 · Service hardening

**1 January 2027 · M2-09.** [PR 11 maintenance](operations.md#pr-11-maintenance) preserves the migration checksums.

**27 Aralık 2026 · M4e-01.** Bu fazdaki özgün API ve katalog senaryoları regresyon geçmişidir. Ürün entegrasyonu için [tek geçerli sözleşme](../../../integrations/README.md) kullanılır.

[Application recovery and retry decisions](../../../integrations/operations.md) · [Application telemetry](../../../integrations/observability.md) · [Provider qualification](../../../runbooks/ses-qualification.md).

**25 December 2026 · M2-09** · [Review of the main branch report](operations.md#main-094b3a2). The PR check passed. The comparison expression retains ASCII semantics. Follow-up changes require analysis on the merged revision. No release permission granted.

**25 December 2026 · [PR #4 merged](operations.md#pr-4-merge).** M2-09 · Both SonarCloud analyses completed. The PR passed and `main` failed the reliability and security conditions. Review the main branch results before releasing. M2-10 · [All 97 task records reconciled](documentation.md).

**24 December 2026 · [PR #3 merged](operations.md#pr-3-merge).** M2-09 and M2-10 verified the merged tree, package and [task records](documentation.md). Hosted analysis and independent release approval remain open.

**24 December 2026.** M2-05, M2-07, M2-09, M2-10 · [PR #3 review](operations.md#pr-3-review) covers 010, retained grants, synthetic restore and [follow-up SonarCloud findings](operations.md#sonarcloud-review-of-f0f15a3).

**23 December 2026 · [PR #2 merged](operations.md#pr-2-merge).** M2-09 and M2-10 completed merge verification and [roadmap reconciliation](documentation.md). The [review record](operations.md#pr-2-review) covers owner-only migration, privilege drift, restore reconciliation and release checks.

[008 ve 009 geçişlerinde](../../../engineering/delivery.md) yayın rolleri ve [kurtarma provası](../../../runbooks/recovery.md) şablon kayıtlarını da kapsar.

**Entry.** M1 operates on synthetic data. M0 must close before approving real limits, identities or data. Implement in the order below, with deployment work and test tooling in parallel. No public management endpoint is required.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M2-01 | local | Separate operator with a protected registry, online pause, revision guard, non-reversible credential denial and scoped audit | T05, T09 | [Control implementation](access-controls.md) |
| M2-02 | local | Bound admission quota queries, compute reopening time, benchmark and test boundaries | T02, T11, T16 | [Quota measurement](quota.md) |
| M2-03 | local | Backend reserves shared provider capacity and currency amounts once per dispatch. Pin profile and price, verify imported spend, retain each attempt, enforce a single debit or release on early evidence and late results, keep ambiguous holds and qualify encoded size before parallel sends. | T01, T07, T11 | [Dispatch evidence](handoff.md) |
| M2-04 | local | Backend maps sender and project holds across apps and routes. Pin receipts per attempt. Include refusal-first complaints and evidence on a retained route after cutover. | T05, T08, T10, T18 | [Dispatch evidence](handoff.md) |
| M2-05 | local | Separate API, worker and intake grants, guard state and payload writes, mTLS, request ceilings, epoch, ordered lease cancellation, primary time, retained intake and dispute fencing with unsent reservation release and provider retry preservation. Infrastructure enforcement remains open. | T03, T05, T06, T09, T15 | [Operational proof](operations.md) |
| M2-06 | local | Protected mounts, restricted intake key material, payload rotation, clock checks, bounded cleanup, erasure and audit rehearsal. Managed custody and backup disposal remain open. | T09, T12, T17 | [Operational proof](operations.md) |
| M2-07 | local | Reconcile two projects and four scopes under baseline, peak, overload and drain with telemetry off and on. Soak and owner sizing remain open. | T04, T11, T16 | [Operational proof](operations.md) |
| M2-08 | local | Backend and QA kill actual processes at handoff and after admission, isolate suite clocks and exercise transaction abort, malformed evidence, DLQ replay and conflicting terminal events. | T01, T04, T06, T08, T10 | [Dispatch evidence](handoff.md) |
| M2-09 | local | Check release revision and migration inventory, rehearse read-only restore, restore nonzero usage and holds within one UTC month, compare local and shared restrictions, receipt bindings and independent evidence and verify a signed synthetic package. Review [50 SonarCloud annotations](operations.md#sonarcloud-review-of-439d995) and the [follow-up](operations.md#follow-up-on-8dff892) against current code. The [main branch quality gate passed](operations.md#pr-5-quality-gate). Verify enforcement and independent release approval. | T12, T15, T17 | [Operational proof](operations.md) |
| M2-10 | local | Track each change with case IDs, operating evidence, recursive document checks, initial push and branch comparisons, task dependencies, [PR #4 merge evidence](../../acceptance.md#pr-4-merge) and onboarding paths | T03, T09 | [Documentation workflow](documentation.md) |
| M2-11 | local | Bound retention, preserve expiry and feed prefix across repeated cleanup | T04, T08, T12 | [Technical review](review.md) |
| M2-12 | local | Measure evidence cascade, independent status reads and synthetic worker drain | T04, T11, T16 | [Technical review](review.md) |
| M2-13 | local | Separate storage, delivery, template and evidence boundaries, test late refusal and profile drift | T03, T06, T07, T08, T10 | [Technical review](review.md) |

## Closure review

[PR #1](https://github.com/HodeTech/HodeConnect/pull/1) completed the local implementation of all 13 tasks. M2 is `local`. The [PR 5 main analysis passed](operations.md#pr-5-quality-gate). [Required checks and release approval](../../../engineering/delivery.md#release-authority) and the following exit evidence remain open.

- **Safety.** Demonstrate no duplicate external handoff after lost responses, no over-budget claim during parallel bursts and no new claim after a committed stop. Release gates T01–T12 require operational evidence beyond the unit and integration suite.
- **Resilience.** Exercise stale workers and clock differences, DB unavailability and recovery from expired credentials. Record queue age, lost time, unknowns and surviving holds. Independent review must cover key handling and rollback.
- **Operational usability.** A second operator must be able to pause only the chosen service and recover a consumer from its cursor using the runbooks. Record elapsed time and ambiguous steps. No dashboard prerequisite.
- **Rollback.** Freeze ingress and dispatch, drain old workers, preserve control and attempt history, then use a compatible build. Never deploy a build that ignores active restrictions into a serving environment.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md)

**26 December 2026 · M2-09.** [PR 5 verification](operations.md) includes the expanded browser rehearsal. Main analysis follows merge.

**26 December 2026 · M2-09, M2-11.** [Main comparison](operations.md#main-comparison-for-pr-5) records the remaining error constructor change and recovery timing cases.

**26 December 2026 · M2-09.** [Scoped restore fixture](operations.md#scoped-restore-fixture) aligns the queued data check with the submitted scope.
