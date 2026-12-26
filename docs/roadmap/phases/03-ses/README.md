# M3 · Amazon SES qualification

**25 December 2026 · M3-01, M3-05.** [New read-only regional check](qualification.md#production-access-granted) confirms Stockholm production access granted. The owner provided the AWS notice listing 50,000 recipients per rolling 24 hours and 14 recipients/s. Recheck actual quotas before release. Both sending identities verified. Qualification, reply handling, isolated account selection and application release remain open.

**24 December 2026 · [PR #3 merged](qualification.md#pr-3-merge).** M3-02, M3-03 and M3-05 · The sandbox console, delivery diagnostics and regional request record are complete on `main`. The five tasks below track provider qualification.

**24 December 2026.** M3-02 · [Sandbox follow-up](qualification.md#sandbox-follow-up) covers recipient selection, AWS refresh timing and interrupted Docker setup.

**24 December 2026.** M3-02, M3-03 · [Offline sandbox review](qualification.md#pr-3-sandbox-review) covers explicit domain scope and interrupted local installation. Live requalification remains open.

**23 December 2026 · M3-02, M3-03, M3-05.** [Stockholm access review](qualification.md#stockholm-access-review) records the console refusal, redacted diagnostics, shutdown and subsequent regional access review. The owner-approved response to AWS Support is on file. The separately approved [timed sandbox test](qualification.md#timed-sandbox-test) also returned a permission denial. After correcting the [tracking override permission](qualification.md#tracking-override), a fresh test reached delivery. Keep dispatch off outside the approved window. Regional production access remains open for review.

**23 December 2026 · M3-02, M3-03.** [Operator-confirmed local console](qualification.md#local-amazon-console) connects the API, worker, intake and staff reporting under a single staging setup. Local verification uses synthetic AWS responses. [Sandbox console](qualification.md#sandbox-console) records the separate live startup. Qualification remains open.

**23 December 2026 · [PR #2 merged](../../acceptance.md#pr-2-merge).** [Offline implementation and local tests](qualification.md#pr-2-merge) are complete for M3-01 through M3-05. The table tracks provider acceptance. All five tasks remain `blocked`. The previous sandbox exercise did not clear the entry gates or authorize another send.

**22 December 2026 · M3-01, M3-02, M3-03, M3-05.** [Stockholm staging](qualification.md#stockholm-staging) has two verified domain identities and separate encrypted feedback paths. The selected root domains fall outside the approved subdomain profile. The [initial mailbox attempt](qualification.md#named-mailbox-exercise) remains unknown. After two confirmed permission denials, a separately approved mailbox test reached delivered with matched Send and Delivery events and recipient confirmation. Both refusals released their reservations. The lease and worker permission are revoked. Preserve the first hold for reconciliation. All five qualification tasks still need independent evidence.

**Entry.** M2, [M2b](../02b-observability/README.md) and [M2c](../02c-catalog/README.md) accepted, including independent paging without HodeConnect. Explicitly authorize an isolated AWS test account, budget, region and simulator data transfer. [Decision 0009](../../../decisions/0009-test-recipients.md) separates a named staging mailbox test under M3-02 and M3-03 from simulator qualification and product rollout.

[Decision 0008](../../../decisions/0008-ses-qualification.md) permits offline preparation. [Offline checks](qualification.md) cover the reviewed plan, DMARC, identity defaults, delivery permissions and shared budgets. The [local rehearsal](qualification.md) runs the API, delivery, first-error stop and recovery with fresh correlated evidence with synthetic transport. The status below tracks the actual provider exercises. [Infrastructure checklist](../../../providers.md) · [Runbook](../../../runbooks/ses.md) · [Simulator cases](../../../runbooks/ses-qualification.md) · [Recovery](../../../runbooks/recovery.md)

| ID | Provider qualification | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M3-01 | blocked | Infrastructure verifies one sending subdomain, DKIM, MAIL FROM, DMARC alignment, existing MX and reply routing without disturbing staff mail. Capture per-region DNS evidence. | T14 | [Qualification record](qualification.md) |
| M3-02 | blocked | Platform binds separate restricted sender and intake roles, configuration set, SNS topic, SQS queue and DLQ. Verify exact profile approvals, allowed publisher, queue consumer, redrive limits, encryption, event freshness and tracking disabled. | T10, T15 | [Qualification record](qualification.md) |
| M3-03 | blocked | Backend verifies M2c sender, approved content, versions, locale, reply profile and encoded size in the simulator, then sends synthetic success, bounce, suppression, complaint and rejection cases. Match account, recipient, attempt and receipt. Verify a duplicate and reordering have no extra effects. Check the separate private mailbox allowlist and revocation. Verify per-recipient simulator copy envelopes independently. | T08, T14, T36 | [Qualification record](qualification.md) |
| M3-04 | blocked | Operations drills queue outage and sender verification loss. Verify pause before a new claim, restore access, replay proof and record measured backlog drain at the authorized rate. | T15, T16 | [Qualification record](qualification.md) |
| M3-05 | blocked | Account owner verifies approved quota and documented recipient sources. Record regional production-access decision and independent review. | T11, T14 | [Qualification record](qualification.md) |

**Exit.** Trace each simulator intent from API to evidence or a justified hold. Retain sanitized IDs, rates, DNS status, lag and review date. Authorize a production implementation separately.

**Stop and recovery.** Stop dispatch and remove worker send privileges. Keep the original event path alive for in-flight attempts. Roll back only owned DNS changes after verifying dependencies.

[Local test results and review commits](qualification.md#final-local-result) · [Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)

**25 December 2026 · M3-02, M3-05.** [PR 4 sandbox checks](../04d-application-access/pr4-review.md) require a pinned sender role trust decision and recipient conditions. The regional production decision came from AWS. No role change or new delivery was made.
