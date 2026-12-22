# M3-01 through M3-05 · SES qualification evidence

22 December 2026 · Platform, backend and operations · Development baseline `72cd86a`. [Phase](README.md) · [Decision](../../../decisions/0008-ses-qualification.md) · [Acceptance](../../acceptance.md) · [Release notes](../../../../CHANGELOG.md)

## M3-01, M3-02, M3-03 and M3-05 · T08, T10, T11, T14, T15

### Named mailbox exercise

22 December 2026 · M3-02 and M3-03 · Platform and backend · T08, T10, T14, T15 · Development baseline `2e07430`. [Decision 0009](../../../decisions/0009-test-recipients.md) adds a private, staging-only [test route](../../../../contracts/examples/ses-test-route.json). The earlier console message reached a user-confirmed inbox. It did not traverse HodeMail.

The [registry](../../../../src/access/registry.ts) limits each list to ten explicit mailboxes. [Startup](../../../../src/delivery/ses/profile.ts) checks opt-in and profile pins. [Admission](../../../../src/storage/admission.ts), [claim](../../../../src/storage/dispatch.ts) and [transport](../../../../src/delivery/ses/send.ts) enforce the same [recipient policy](../../../../src/delivery/routing.ts). [Late evidence](../../../../src/storage/feedback.ts) uses the original recipient tag and [stable inbound path](../../../../src/messages/render.ts). No database, REST or default sink changes. Updating the list requires renewed deployment approval.

On macOS arm64, Node 22 and disposable PostgreSQL 16, [mailbox tests](../../../../test/ses-mailbox.test.ts) cover unlisted recipient rejection over authenticated mTLS, invalid sender and region profiles, no outbound call to other addresses, a captured SES command, removal and reinstatement while queued, role isolation, stale worker rejection and delayed feedback through the replacement intake. The [operator procedure](../../../runbooks/ses.md#named-mailbox-tests) covers preflight and rollback. Independent incident exercises, sender alignment, reply handling, financial controls and production approval remain open.

**Single authorized Stockholm attempt · 22 December 2026 · M3-02 and M3-03 · revision `145f1cb`.** Separate temporary sender and intake sessions, a new encrypted test queue and DLQ on the existing encrypted topic, a private local API and an isolated PostgreSQL database were used. The API refused an unlisted address with 403 and zero queued messages. After a healthy SQS poll, it admitted one approved test over mTLS at 19:24:28 UTC. A one-shot [worker](../../../../src/delivery/worker.ts) ran with a limit of one SDK attempt. An outbound request reaching SES could not be established. The lease was revoked at 19:24:29 UTC. The result was `unknown` with one attempt, no receipt, cleared payload and one unresolved reservation. No retry. The original adapter did not retain an error class or distinguish a missing receipt from an exception. A follow-up adds bounded [diagnostics](../../../../src/delivery/ses/send.ts) and [offline tests](../../../../test/ses-mailbox.test.ts) without changing settlement.

**Reconciliation · 19:30 UTC.** Attempt digest prefix `cb3fb57aa2bf`. The recipient reported no new message. The second, intake-only check confirmed a healthy poll and no correlated evidence. Through 19:30:32 UTC the 24-hour SES count stayed at one, CloudWatch had no new send or delivery samples and both test queues reported zero messages. The existing queue still reported three. No process received or deleted its messages. The [policy simulation](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html) allowed the regional request with the intended conditions before the grant was removed. These observations cannot prove the cause, acceptance or rejection.

**Stop and recovery.** The application is disabled. The cloud stack update removed only the worker permission. The operator cleared the local setup login. The isolated database is stopped with the original binding and hold retained. Preserve the queue, receipt lookup material and attempt history. For late feedback restart only the restricted intake with a higher epoch. The test queue retains messages for one day, its DLQ for four. Check the original evidence before expiry. Keep dispatch frozen under [unknown handoff recovery](../../../runbooks/recovery.md). A further test requires separate authorization.

**Verification.** On `development`, `be8a727` added the route. Two review rounds produced `8d956c4` and `145f1cb` for approval rotation, intake ownership, session isolation and template restrictions. The diagnostic follow-up `e24e8a2` and `63ce104` received two further rounds covering redaction, timeout handling and the distinction between a local attempt and provider acceptance. The second diagnostic review found no additional changes. The offline suite passed 126 tests including 14 focused SES checks. No live retry was performed.

### Stockholm staging

22 December 2026 · Platform and infrastructure · Development baseline `e2ca8e7` · T10, T11, T14, T15. The account owner approved setup in `eu-north-1`, the encrypted event path and additive DNS records for two product domains. This initial setup preceded the console send and [named test](#named-mailbox-exercise). It included no runtime credentials, simulator transfer, production request or mail delivery. Private resource identifiers and the disabled local profiles stay outside the repository.

- **M3-01.** Both SES domain identities are verified with RSA 2048 Easy DKIM signing enabled. The two authoritative servers per domain returned all three SES CNAME targets and the single regional MX and SPF TXT under each `bounce` label after propagation. Both original root MX sets (`0 .`) and DMARC policies (`v=DMARC1; p=reject`) matched their baselines. SES reported successful custom MAIL FROM verification for both domains with rejection on MX failure.
- **M3-02.** Each identity defaults to its own TLS-required configuration set with a seven-event SNS destination. Both SQS subscriptions were confirmed. One active customer-managed key protects the two topics. Four queues including two dead-letter queues showed SSE-SQS. The first stack rolled back after SNS rejected the policy. Its key is pending deletion. The replacement reached `CREATE_COMPLETE` with distinct statement IDs in each topic and queue policy. The deployment role is separate from workload access. Effective denials, encrypted publication, consumer access, redrive and external stop controls remain untested.
- **M3-05.** The SES console showed sandbox access, 200 recipients per 24 hours and one per second. The plan was unchanged. These account limits do not authorize a trial or establish a budget.

**Local checks.** [Policy generation](../../../../scripts/ses/plan.ts) now supplies stable `Sid` values. [Regression coverage](../../../../test/ses-review.test.ts) checks their syntax and uniqueness. On macOS arm64 with Node 22, pnpm 12 and disposable PostgreSQL 16, `pnpm verify` passed 123 tests with no skips. Two additional offline command captures checked sender and configuration-set selection, queue URLs and rejection of non-simulator recipients. No AWS transport ran. Regenerate reviewed plan digests. Runtime pins, schema, API and grants are unchanged.

**Review of `84c1daa` · 22 December 2026.** Two separate rounds reviewed policy generation, CLI compatibility, redaction, operational limits and rollback. No additional defects were identified. The deployed template passed regional CloudFormation lint. These reviews covered tracked code and guidance and do not constitute independent provider approval.

**Hold and rollback.** The requested apex identities, null MX and existing DMARC text do not meet the [review profile](../../../runbooks/ses.md#independent-review). Preserve these DNS settings until the owners review sender isolation, alignment and reply routing. Do not substitute invented observations. Require scoped worker and intake identities, approved catalog, independent paging and [commissioning](../../../runbooks/ses.md#commissioning) before any simulator probe. On drift block dispatch, retain evidence and intake, verify there are no dependent senders or pending messages and roll back only owned additions. Review the two separately created configuration sets, DNS and deployment permissions independently of the stack. Never remove a shared key while a topic still needs it.

### Original offline preparation

[Plan](../../../../scripts/ses/plan.ts), [check](../../../../scripts/ses/review.ts), [synthetic example](../../../../scripts/ses/example.ts) and [operator CLI](../../../../scripts/ses/cli.ts). Run the [walkthrough](../../../runbooks/ses.md) and [tests](../../../../test/ses-review.test.ts). The fixture rebinds synthetic M2c content to staging in memory. No private registry, provider call, deployment, database migration or change to product HTTP requests. The planning tools run outside the service. The release build includes their TypeScript sources for compilation and excludes the tools from the runtime archive.

**Local verification.** macOS arm64, Node 22.23.1, pnpm 12.18, Python 3.12 and disposable PostgreSQL 16.15. `pnpm verify` passed all 116 tests, including four offline review tests. The example yielded a maximum of 2,280 micro-USD. Changing the staff MX priority stopped the check. Both paths left sending unauthorized.

Review round 1 · Verified `186bdab` from a clean source archive. Added default event routing, forwarding, DNS length, TLS, queue consumer and all five monthly ceiling checks.

Review round 2 · Bound observations and DMARC policy to the approved plan, added safe section diagnostics and distinguished one-attempt commissioning from renewal. No commissioning grant was issued.

- M3-01 · Infrastructure still needs regional identity, authoritative DNS, recorded staff MX before and after, and reply routing evidence.
- M3-02 · Platform still needs effective role, subscription, key, tracking, redrive and publisher denial checks in the isolated account.
- M3-05 · The account owner must attest actual limits, synthetic-only recipient sources, tariff, spend cap and production-access decision. An independent reviewer must confirm those records. Keep real traffic disabled even if the account has production access.

## M3-03 and M3-04 · T08, T14, T15, T16

22 December 2026 · Same local environment as above. [Rehearsal](../../../../test/ses-drill.test.ts) and [synthetic queue and transport](../../../../test/ses-fixture.ts) run with `pnpm ses:drill`. The initial nine tests passed. The [profile](../../../../src/delivery/ses/profile.ts) check in [startup](../../../../src/main.ts) requires new configuration on enabled API and worker deployments. Reissue any earlier plan using the current format. No public API, role grant or schema change.

- M3-03 · Eight loopback mTLS admissions through API, PostgreSQL, worker and [SDK command creation](../../../../src/delivery/ses/send.ts). English and Turkish active catalog editions. Maximum encoded bound 13,283 bytes. Twenty acknowledgements across duplicate and reordered synthetic events. Compared projections and one settlement per attempt, including rejection before and after acceptance. Separate billing reply/profile check, invalid proof quarantine and provider suppression. [Event normalization](../../../../src/delivery/ses/events.ts) checks Send, Reject and Rendering Failure bodies.
- M3-04 · [Polling](../../../../src/delivery/ses/poller.ts) and [dispatch control](../../../../src/storage/gate.ts) kept the queue stopped through a simulated outage, restart and interrupted delete while still processing valid late evidence. Simulated identity loss was followed by explicit platform revocation. Fresh intake and a higher epoch enabled three queued deliveries in 3,243 ms at a synthetic limit of one reservation per second. Verified spacing from ledger timestamps. This small sample is not a capacity benchmark.

Review round 1 · Verified clean source build `7b87d84`. Persist the first detected batch failure before handling later items. Distinguish ordinary complaints from provider suppression and require post-stop evidence in the simulated controller. Reject stale profile pins on removal and document workload rotation. All ten focused tests passed after adding the first-error check.

Review round 2 · Require documented bounce pairs, retry an outstanding database stop before the next long receive and distinguish original sending time from event occurrence. The simulated controller checks the replacement intake’s stored heartbeat before granting a lease. A late Send predating the stop fails the freshness check. New delivery evidence from an in-flight attempt permits the recovery exercise. A separate local test at `19ebbed` waited 30.5 seconds without polling. The old epoch remained blocked after restart and a higher epoch with fresh intake recovered.

- Still required · Run the [simulator cases](../../../integrations/ses.md) under external approval. Capture actual tagged events, DNS and identity loss, independent paging and revocation timing, queue access and redrive, backlog drain and lag at the authorized rate. No claim about an AWS receipt, invoice, DNS change, IAM enforcement or mailbox placement.

## Final local result

| Work | Implementation | Review 1 fixes | Review 2 fixes |
| --- | --- | --- | --- |
| M3-01, M3-02, M3-05 | `186bdab` | `18a1f96` | `532810c` |
| M3-03, M3-04 | `7b87d84` | `19ebbed` | `5fc30d6` |

Each step had two separate agent review rounds covering policy, correctness, failure handling and operation. The findings above were checked against the local implementation. These reviews provide no account, independent paging or production approval.

- `pnpm verify` passed 123 tests with no skips. `pnpm ses:drill` passed all 11 focused tests. The final focused run drained three messages in 2,997 ms. The full suite measured 3,220 ms. Both verified at least one second between reservations.
- Earlier rehearsal failures exposed a FIFO assumption in the queue fixture, an immediate retry during an occupied rate window and timestamp truncation in test evidence. Delete now matches the receipt handle, the drain waits for capacity and synthetic provider events retain millisecond timestamps. The rate and freshness checks remain strict.
- The original simulator changes applied to enabled staging simulators. The [later named test](#named-mailbox-exercise) has separate startup requirements. Keep the [reviewed access boundaries](../../../engineering/security.md), current schema 007 and [existing application contract](../../../application-api.md). The measurements do not establish sustained throughput or external cost. The five provider tasks stay blocked until evidence is independently recorded.

**Rollback.** Keep simulator workers disabled while reverting code. Older binaries do not enforce the fingerprint or the persistent stop. Recheck the deployment under a higher epoch before resuming. Stop using the offline plan on drift, freeze affected routes and retain late intake, controls and ledger history. Follow the [operator procedure](../../../runbooks/ses.md). No production or provider qualification has been granted.
