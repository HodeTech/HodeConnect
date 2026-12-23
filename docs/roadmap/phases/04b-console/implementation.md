# M4b-01 through M4b-04 · Disposable staff experience

23 December 2026 · Development change `feat(M4b-01)`. Product, platform, finance, UX and security. [Decision 0013](../../../decisions/0013-controlled-release.md) and [operator guide](../../../runbooks/staff.md). The [phase](README.md) tracks field evidence. The application API and private controls remain independently usable.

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

Reviewed `13f6f93` across role boundaries, operator workflow and ledger semantics. M4b-01 distinguishes rejected stale controls from uncertain writes. M4b-02 retains [first eligibility](../../../../src/storage/admission.ts), separates retry time, rejects ambiguous invoice revisions and renders the selected UTC interval. M4b-03 and M4b-04 retain edits through conflicts and require a fresh version for lifecycle changes. Confirmed with `pnpm verify` (168 tests plus receiver) and `pnpm test:staff`, including stale control then successful pause. The [upgrade](../../../engineering/delivery.md#schema-010--m4b-02) includes all three nullable times.
