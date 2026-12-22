# M2-05, M2-06, M2-07, M2-09 · Private execution and recovery

22 December 2026 · Step 2 on 9ec8dde · Backend, platform and operations. [Decision 0007](../../../decisions/0007-qualification.md) · [Acceptance](../../acceptance.md) · [Changes](../../../../CHANGELOG.md). All evidence is local and synthetic. Node 22.23.1, pnpm 12.18.0, Python 3.12, OpenSSL, disposable PostgreSQL 16.15 in Docker on Darwin ARM64.

## M2-05 · T03, T09, T15

The previous combined database identity remains available to the disposable sink. Private processes use [007](../../../../db/007.sql), [separate grants](../../../../db/roles.sql) and [startup checks](../../../../src/access/database.ts). [API traffic](../../../../src/api/traffic.ts) is bounded before parsing, with [mTLS](../../../../src/access/tls.ts) and a workload fingerprint per application. [Process startup](../../../../src/main.ts) separates API, transport and evidence consumption. A platform-issued [lease](../../../../src/storage/gate.ts) and fresh intake heartbeat order authorization against dispatch. The [worker](../../../../src/delivery/worker.ts) rechecks immediately before calling transport. Missing proof does not authorize another attempt.

[Role tests](../../../../test/private.test.ts) exercise independent processes, role grants, TLS client identity, expired and stale epochs, pause and cancellation boundaries, intake loss, late proof under the intake login and shared lookup drift. During integration a generic reconciliation update attempted to read encrypted payload under the intake login. A narrow update now quarantines the retry and clears the payload. Tightening startup checks also exposed an unnecessary suppression read grant, removed from intake. [Onboarding](../../../integrations/onboarding.md) and [SES prerequisites](../../../integrations/ses.md) describe client impact. HTTP operation schemas stay stable. Independent network policy, identity issuance, suspended host fencing and authenticated provider health remain platform and M3 gates.

## M2-06 · T09, T12, T17

[Protected inputs](../../../../src/access/keys.ts), [payload versions](../../../../src/access/vault.ts) and [rotation](../../../../src/storage/keys.ts) keep lookup continuity, verify required readers and bound re-encryption to 50 eligible jobs. A 52-message exercise expired one job, rotated 50, then one. Wrong material, stale workers and an hour of clock drift failed closed. The migration adds bounded rate cleanup. [Lifecycle](../../../engineering/data.md) lists records intentionally preserved. Live column erasure is distinct from physical backup, WAL or provider deletion. The independent local signed [recovery snapshot](../../../../scripts/restore.mjs) contains protected evidence outside PostgreSQL. Managed key custody, independent audit storage and deletion approvals require the data owner.

## M2-07 · T04, T11, T16

[Load driver](../../../../scripts/load.mjs) and [measurements](../../../engineering/performance.md) compare metrics off and on across four scopes. Exercise admission, exact retry, status, event reconciliation, scheduled delivery, contention, throttle and drain. [M2b](../02b-observability/implementation.md) owns signal budget and outage evidence. Initial quick baseline on 9ec8dde reconciled 84 deliveries and 12 releases in each mode. Long-term sizing requires the 24-hour soak, independent infrastructure and the signed M0 workload.

## M2-09 · T12, T15, T17

[Delivery checks](../../../engineering/delivery.md) include `pnpm verify`, `pnpm docs:change --base HEAD`, `pnpm drill:restore` and `pnpm release:check`. [Upgrade](../../../../scripts/upgrade-check.mjs) uses an ordinary owner for 006 and 007. The first integrated suite passed 80 tests. The [restore](../../../runbooks/recovery.md) used pg_dump and pg_restore in a separate database with service connections denied. One run reached isolated reads in 2,193 ms with a 953 ms observation window. The backup lacked one intent, six events, two attempts, one debit, one open reservation, one restriction, one evidence row, two control decisions, a generation and a payload version. One apparently queued job was unsafe. Dispatch remained frozen. No recovery time for sending is inferred.

[Release rehearsal](../../../../scripts/release.mjs) checked 86 lock entries and rejected nine invalid cases. The two ephemeral signers simulate roles on one machine. [CI](../../../../.github/workflows/verify.yml) is configured in source. Hosted runner execution, branch protection, independent review, long-term custody and real release authorization remain open.

## Deployment and rollback

Follow [private startup](../../../runbooks/private.md), [operator controls](../../../runbooks/access.md) and [recovery](../../../runbooks/recovery.md). Stop old processes before migration. Start the API first with transport denied. Compare restrictions, versions, ledger, health and the original digest before releasing a canary. On mismatches, revoke transport and leases, pause producers, preserve evidence, retain old readers and repair forward. Never restore an older unguarded binary or infer a safe send from an isolated read.
