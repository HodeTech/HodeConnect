# M2-01 · Stop one service and revoke one credential online

**22 December 2026 · local evidence · T05 and T09.** A registry change previously depended on restarting every process. A leaked key could remain usable on an old instance. The new control ledger makes restrictions visible to all upgraded instances sharing the primary database.

## Change

- [002.sql](../../../../db/002.sql) adds a forced-RLS, append-only control history for ordinary runtime and operator roles. The revision is scoped. The trigger stamps database session user and time, serializes changes and rejects unexpected revisions. Only one revocation is stored for a given scoped identifier.
- [Operator entry point](../../../../src/operator.ts) loads the trusted registry and a dedicated connection. [Control commands](../../../../src/access/control.ts) match the existing scope and credential, require the current revision and a ticket for changes, and return the effective pause, key states and last ten actions. The credential identifier is derived from the verifier. It is not a login token. Role grants and examples are in the [runbook](../../../runbooks/access.md).
- [HTTP authorization](../../../../src/api/http.ts) passes an authenticated caller to [Store](../../../../src/storage/store.ts). Every public operation checks current policy in its scoped DB transaction. The key is checked again after waiting for locks. An expired or revoked key returns 401 even for a known message. A paused service permits reads, cancellation and an exact replay. A new admission returns 503 with a 30-second retry hint. A matching key with different content still returns 409.
- The worker checks the pause before committing a new attempt. Expiry, reconciliation and feedback remain available. A previously committed claim can still transmit. Independent active senders must be fenced for emergency containment. See [decision 0001](../../../decisions/0001-online-controls.md).

## Evidence and release impact

`pnpm test` runs [M2-01 cases](../../../../test/api.test.ts) with a disposable PostgreSQL 16 database, separate roles and loopback HTTP. Simultaneous writers using the same expected revision produce one success. The operator cannot read messages or edit history. Runtime cannot delete control entries. Tests recreate a store while paused, settle pre-pause evidence, cancel held work and reject a stale resume. All five HTTP operations deny the revoked key. The replacement retains the intent and the sibling app continues independently. A separate CLI process runs with only the registry and operator connection, inspects the key ID, pauses, revokes and resumes the service. Its output is checked for verifier and token exposure.

**Upgrade.** Apply 002 after 001, provision least-privilege logins and follow the [deployment order](../../../engineering/delivery.md). Capability discovery now depends on PostgreSQL. There is a further policy read and shared lock per protected operation. Export control history to independently protected storage before production.

**Rollback and gaps.** Retain the table and freeze traffic on a downgrade. A pre-M2 binary ignores this policy. There is no revoke reversal. Issue a fresh key and never recycle a verifier across scopes. The separate DB operator is trusted across configured services. MFA, independent approval, protected audit export and non-cooperating worker isolation remain M2-05 and M2-06. No public administration route was introduced.

[Phase](README.md)

**M2-01 · Follow-up review.** The [CLI regression](../../../../test/api.test.ts) confirms a broad registry file mode is rejected before the same operator succeeds with a protected file. The REST contract is unchanged. Recheck [operator access](../../../runbooks/access.md) before resuming.
