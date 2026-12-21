# Incident response and recovery

This is the release rehearsal plan. Only the [local controls](access.md) have been implemented. No production environment, paging destination or approved RTO/RPO exists. Record the responsible incident lead, event time, scope, last known revision, evidence source and next decision in an access-controlled incident record. Alert outside HodeMail.

| Signal | Immediate containment | Verify before resuming |
| --- | --- | --- |
| Unauthorized activity or unexpected recipients | Pause the smallest credible affected scope. Deny the affected key. Block provider egress if older workers or a compromised service might ignore the pause. | Compare registry, access history, attempts, message references and provider evidence. Rotate affected secrets. Security and data owners assess disclosure. |
| Unknown handoff, duplicate suspicion or conflicting proof | Freeze automatic retries and affected routing. Preserve the original binding, receipt, attempt and committed events. | Match provider account, region, configuration, recipient digest and attempt. Absence of evidence cannot authorize another send. Escalate unresolved cases. |
| Feedback silence, complaint or DNS failure | Pause new claims on all affected routes. Keep intake running if trustworthy. Isolate unmatched messages in the protected DLQ. | Reconfirm publisher restrictions and domain authority, process backlog through normal deduplication and compare last event times with accepted volume. |
| Database failure, replication lag or lost key | Stop ingress and all workers, disable send credentials at the infrastructure boundary. Fence the former writer. Do not create an empty replacement ledger. | Restore using the sequence below. Test role permissions, key check and sample controlled reads before enabling writes. |
| Capacity or cost threshold | Stop lower priority work, preserve authentication headroom and shed new intents with explicit client backoff. | Account for outstanding reservations, measure queue age and estimated drain time. Do not raise caps solely to clear a spike. |

## Restore drill for M2-09 and M4-03

1. Take a controlled backup including migrations, scoped streams, control history, catalog generation, revision digests, independently archived release packages, attempts, financial dispositions, message ledger, events, suppression, evidence and the independent key version inventory. Document recovery point and last known business admission separately.
2. Restore to an isolated environment without provider send permission. Verify schema, grants, RLS, clocks, master-key checks, stream floor and sequence monotonicity. Disable all restored dispatch loops. Do not assume a restored pause is current.
3. Compare with independently retained changes since the snapshot. Compare the restored catalog and grant history with the latest reviewed bundle. Reconcile all holds and debits before considering fresh capacity. Reapply missing revocations, opt-outs, sender holds, route changes and ledger corrections. Quarantine disputed intervals. Resolve restored queued jobs against downstream evidence and product outboxes. A missing post-snapshot admission or reused cursor position can cause a duplicate or skipped event.
4. Rebuild projections in isolation. If the original sequence cannot be recovered, require a new feed generation and explicit subscriber reconciliation before reopening. The current cursor format does not implement this disaster recovery feature. Reconcile external provider receipts without invoking dispatch.
5. Record the observable gap between restored and independently confirmed writes and the elapsed time to safe service. Compare with M0 thresholds. If evidence is incomplete, preserve the freeze. Verify exactly one writer and no unfenced old worker.
6. After second review, reopen reads, feedback, then one non-critical canary and finally eligible new admissions. Watch independent alarms. Pause again on mismatch. Record actual timings, lost records, unknowns and corrective work.

**Closeout.** Preserve a redacted timeline and impact per app, confirm subscriber catch-up and rollback ownership, document any permitted risk explicitly and add regression tests to the responsible [phase](../roadmap/README.md).
