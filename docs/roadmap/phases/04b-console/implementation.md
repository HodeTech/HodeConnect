# M4b-01 through M4b-04 · Disposable staff experience

23 December 2026 · Development change `feat(M4b-01)`. Product, platform, finance, UX and security. [Decision 0013](../../../decisions/0013-controlled-release.md) and [operator guide](../../../runbooks/staff.md). The [phase](README.md) tracks field evidence. The application API and private controls remain independently usable.

**24 December 2026 · M4b-01…04.** [PR #3 merge evidence](../../acceptance.md#pr-3-merge) covers the implementation and both review rounds. The final column lists the evidence still required for each task.

| Task | Local scope | Evidence still required |
| --- | --- | --- |
| M4b-01 · T09 | [Login and session grants](../../../../scripts/staff/access.ts), [HTTP boundary](../../../../scripts/staff/server.ts) and [role actions and journal](../../../../scripts/staff/backend.ts). One disposable scope, four roles, one-use TOTP, password, scoped confirmation, issue and operation ID. | Independent identity and factor custody, role owner, audit retention and rotation on target infrastructure. |
| M4b-02 · T13 | [Occurrence and receipt migration](../../../../db/010.sql), [feedback writer](../../../../src/storage/feedback.ts) and [cohort and currency reports](../../../../scripts/staff/report.ts). Recompute on read under repeatable read. Historical missing timestamps remain unknown. | Complete provider receipts, invoices, correction policy, real retention and query cost at approved volume. |
| M4b-03 · T09, T13 | [Turkish and English views](../../../../scripts/staff/app.js), [responsive layout](../../../../scripts/staff/style.css), empty results, error handling and [browser rehearsal](../../../../scripts/staff-check.mjs). | Human keyboard, assistive technology and independent on-call exercise. |
| M4b-04 · T03, T09, T37 | [Template editor](../../../../scripts/staff/editor.js) uses the [existing management API](../../../integrations/template-library.md), current revision preconditions, two locales, synthetic preview and explicit destructive actions. | Product copy, real brand approvals and independent publication review. Development sink only. |

## Verification and recovery

Node 22, pnpm 12, disposable PostgreSQL and Chromium. `pnpm verify` includes [role, scope and ledger tests](../../../../test/staff.test.ts). `pnpm test:staff` exercises login, lookup, empty and aggregate states, editor lifecycle, 422 validation and 412 conflict at 320, 390 and 1440 pixels. A reserved SQL alias initially broke the receipt timeline and was corrected. The reporting fixture needed its own scope to avoid crossing independent key domains. Synthetic browser checks cannot establish actual usability or hosted MFA. No provider traffic or external fees.

Apply 010 after 009 with writers stopped and recheck grants. The additive migration can stay in place during rollback. A previous writer omits occurrence, so preserve those gaps. Close the staff listener, investigate incomplete journal entries and retain the database, decisions and previous contracts. Follow the [headless controls](../../../runbooks/access.md) and [release notes](../../../../CHANGELOG.md).

## First review · 23 December 2026

Reviewed `13f6f93` across role boundaries, operator workflow and ledger semantics. M4b-01 distinguishes rejected stale controls from uncertain writes. M4b-02 retains [first eligibility](../../../../src/storage/admission.ts), separates retry time, rejects ambiguous invoice revisions and renders the selected UTC interval. M4b-03 and M4b-04 retain edits through conflicts and require a fresh version for lifecycle changes. Confirmed with `pnpm verify` (168 tests plus receiver) and `pnpm test:staff`, including stale control then successful pause. The initial [010](../../../engineering/delivery.md#schema-010--m4b-02) at `13f6f93` included two timestamps. `73397f5` added a third and `ab1fa7a` a fourth.

## Second review · 23 December 2026

Three new reviewers assessed `73397f5`. M4b-01 and M4b-03 now match lookup results to the requested ID, show when the newest 50 events are partial, warn before session expiry and record roles. [Browser checks](../../../../scripts/staff-check.mjs) force a journal failure, verify later writes remain closed and independently fetch the message through the service API. M4b-04 separates API variables from body placeholders, associates localized field errors and distinguishes a saved change from a failed refresh. The retry button only reads.

M4b-02 uses [the direct acknowledgement time](../../../../src/storage/transaction.ts) from 010 and the separate [worker column grant](../../../../db/roles.sql). Reapply roles after 010 and follow the [downgrade conditions](../../../engineering/delivery.md#schema-010--m4b-02) before any rollback. A late feedback debit remains billable without becoming a transport latency sample. Submitted messages awaiting evidence have counts and ages. [Ledger fixtures](../../../../test/staff.test.ts) distinguish a valid subsequent complaint from conflicting terminal evidence. Disputed counts remain visible with rates withheld. An unreadable invoice file no longer hides ledger totals. No public response shape changed.

Local verification on Node 22.23.1, pnpm 12.18, PostgreSQL 16.15 and Chromium. `pnpm verify` passed 170 tests plus the receiver. Both browser suites passed, including Turkish and English preview frames, stale lookups, a simulated refresh failure and journal I/O denial. `pnpm drill:restore` kept dispatch frozen. The synthetic SES suite passed 15 tests. `pnpm catalog:preview` and `pnpm catalog:archive` passed. No external service was accessed by the drills.

## Amazon test reporting

23 December 2026 · M4b-01, M4b-02 · Operations · T09, T13 · [Procedure](../../../runbooks/amazon.md). [Staff startup](../../../../scripts/staff/main.ts) issues temporary operations, support and finance access for one test scope on port 3202. The [backend](../../../../scripts/staff/backend.ts) denies editor calls and the [report](../../../../scripts/staff/report.ts) checks the route heartbeat. [Synthetic verification](../../../../scripts/amazon/check.mjs) on macOS arm64 and PostgreSQL 16 covers scoped operations, redacted finance results and denied template access. Stop the local process to remove these logins. Retain the ledger and audit. Independent staff authentication, provider evidence and invoice approval remain open.

## PR 3 staff review

24 December 2026 · M4b-01…04. [Backend](../../../../scripts/staff/backend.ts), [reports](../../../../scripts/staff/report.ts), [session handling](../../../../scripts/staff/app.js) and [editor](../../../../scripts/staff/editor.js) separate incomplete outcomes and preserve uncertain writes across staging startup. [Report tests](../../../../test/staff.test.ts) use restricted grants. [Browser tests](../../../../scripts/staff-check.mjs) verify late requests, errors, keyboard focus and small screens. [Local evidence](../../acceptance.md#pr-3-local-review) excludes live operator custody, invoices and assistive technology acceptance. On rollback stop the panel, reconcile pending changes and retain its journal. Follow the [staff runbook](../../../runbooks/staff.md).

## Credential scope and reporting

24 December 2026 · [PR #3 checks](../../acceptance.md#pr-3-follow-up-on-38453d9) · M4b-01, M4b-02 · T09, T13. The [launcher](../../../../scripts/amazon/setup.mjs) replaces its application token at each start. Use a [scope pause](../../../runbooks/staff.md) to stop across restarts. The [report test](../../../../test/staff.test.ts) checks one billable attempt and an unchanged delivery rate before and after a late acknowledgement. Retain column-level intake grants during [rollback](../../../engineering/delivery.md#schema-010--m4b-02). External invoice reconciliation remains open.
