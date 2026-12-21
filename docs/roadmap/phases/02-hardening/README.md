# M2 · Service hardening

**Entry.** M1 operates on synthetic data. M0 must close before approving real limits, identities or data. Implement in the order below, with deployment work and test tooling in parallel. No public management endpoint is required.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M2-01 | local | Separate operator, online pause, revision guard, non-reversible credential denial and scoped audit | T05, T09 | [Control implementation](access-controls.md) |
| M2-02 | local | Bound admission quota queries, compute reopening time, benchmark and test boundaries | T02, T11, T16 | [Quota measurement](quota.md) |
| M2-03 | planned | Backend reserves shared provider capacity and currency amounts once per dispatch. Retain each attempt, enforce a single debit or release on early evidence and late results, keep ambiguous holds and qualify encoded size before parallel sends. | T01, T07, T11 | [Reservation workflow](../../../engineering/workflows.md) |
| M2-04 | planned | Backend maps sender and project holds across apps and routes. Test correlated complaint before attempt and after cutover. | T05, T08, T10, T18 | [Data lifecycle](../../../engineering/data.md) |
| M2-05 | planned | Platform separates API, worker and intake DB rights and egress. Add private TLS ingress, workload identity, abuse ceilings, worker fencing and fail-closed route health. | T03, T09, T15 | [Trust boundaries](../../../engineering/security.md) |
| M2-06 | planned | Security provisions managed secrets, versioned payload keys, rotation, retention sweeps, verified erasure and independently retained audit. Exercise time and key drift. | T09, T12, T17 | [Data lifecycle](../../../engineering/data.md) |
| M2-07 | planned | Use [M2b telemetry](../02b-observability/README.md) to qualify drain, baseline, burst, overload, overhead and soak. M2b owns instrumentation and incident routing. | T04, T11, T16 | [Performance](../../../engineering/performance.md) |
| M2-08 | planned | Backend and QA kill actual processes at handoff and after admission, isolate suite clocks and exercise transaction abort, malformed evidence, DLQ replay and conflicting terminal events. | T01, T04, T06, T08, T10 | [Failure handling](../../../engineering/workflows.md) |
| M2-09 | planned | Platform rehearses deployment, rollback, read-only restore and second-review release checks. Confirm CI enforcement, dependency inventory and signed artifact evidence. | T12, T15, T17 | [Delivery](../../../engineering/delivery.md) |
| M2-10 | local | Track each change with case IDs, operating evidence, recursive document checks and onboarding paths | T03, T09 | [Documentation workflow](documentation.md) |
| M2-11 | local | Bound retention, preserve expiry and feed prefix across repeated cleanup | T04, T08, T12 | [Technical review](review.md) |
| M2-12 | local | Measure evidence cascade, independent status reads and synthetic worker drain | T04, T11, T16 | [Technical review](review.md) |
| M2-13 | local | Separate storage, delivery, template and evidence boundaries, test late refusal and profile drift | T03, T06, T07, T08, T10 | [Technical review](review.md) |

## Closure review

- **Safety.** Demonstrate no duplicate external handoff after lost responses, no over-budget claim during parallel bursts and no new claim after a committed stop. Release gates T01–T12 require operational evidence beyond the unit and integration suite.
- **Resilience.** Exercise stale workers and clock differences, DB unavailability and recovery from expired credentials. Record queue age, lost time, unknowns and surviving holds. Independent review must cover key handling and rollback.
- **Operational usability.** A second operator must be able to pause only the chosen service and recover a consumer from its cursor using the runbooks. Record elapsed time and ambiguous steps. No dashboard prerequisite.
- **Rollback.** Freeze ingress and dispatch, drain old workers, preserve control and attempt history, then use a compatible build. Never deploy a build that ignores active restrictions into a serving environment.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md)
