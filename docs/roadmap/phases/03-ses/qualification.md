# M3-01 through M3-05 · SES qualification evidence

22 December 2026 · Platform, backend and operations · Development baseline `72cd86a`. [Phase](README.md) · [Decision](../../../decisions/0008-ses-qualification.md) · [Acceptance](../../acceptance.md) · [Release notes](../../../../CHANGELOG.md)

## M3-01, M3-02 and M3-05 · T10, T11, T14, T15

[Plan](../../../../scripts/ses/plan.ts), [check](../../../../scripts/ses/review.ts), [synthetic example](../../../../scripts/ses/example.ts) and [operator CLI](../../../../scripts/ses/cli.ts). Run the [walkthrough](../../../runbooks/ses.md) and [tests](../../../../test/ses-review.test.ts). The fixture rebinds synthetic M2c content to staging in memory. No private registry, provider call, deployment, database migration or change to product HTTP requests. The planning tools run outside the service. The release build includes their TypeScript sources for compilation and excludes the tools from the runtime archive.

**Local verification.** macOS arm64, Node 22.23.1, pnpm 12.18, Python 3.12 and disposable PostgreSQL 16.15. `pnpm verify` passed all 116 tests, including four offline review tests. The example yielded a maximum of 2,280 micro-USD. Changing the staff MX priority stopped the check. Both paths left sending unauthorized.

Review round 1 · Verified `186bdab` from a clean source archive. Added default event routing, forwarding, DNS length, TLS, queue consumer and all five monthly ceiling checks.

Review round 2 · Bound observations and DMARC policy to the approved plan, added safe section diagnostics and distinguished one-attempt commissioning from renewal. No commissioning grant was issued.

- M3-01 · Infrastructure still needs regional identity, authoritative DNS, recorded staff MX before and after, and reply routing evidence.
- M3-02 · Platform still needs effective role, subscription, key, tracking, redrive and publisher denial checks in the isolated account.
- M3-05 · The account owner must attest actual limits, synthetic-only recipient sources, tariff, spend cap and production-access decision. An independent reviewer must confirm those records. Keep real traffic disabled even if the account has production access.

## M3-03 and M3-04 · T08, T14, T15, T16

The [simulator cases](../../../integrations/ses.md) require tagged provider evidence, independent alerts and measured containment and recovery. Existing HTTP and PostgreSQL tests exercise local boundaries. Provider evidence remains blocked.

**Rollback.** Stop using the offline plan on drift, freeze affected routes and retain late intake, controls and ledger history. Follow the [operator procedure](../../../runbooks/ses.md). No production or provider qualification has been granted.
