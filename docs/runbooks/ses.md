# SES qualification · operator guide

Local work uses the [synthetic console](amazon.md). For REST v2 use the [onboarding checks](../integrations/onboarding.md), [route approval](rollout.md#continuous-production) and [proof boundary](ses-qualification.md#m4e-v2-proof-boundary). Only `sink` and independently approved `ses-production` support product messages. No simulator or mailbox rehearsal below qualifies this release.

[M3](../roadmap/phases/03-ses/README.md) is blocked. All commands below run locally without AWS clients or DNS access. Every successful check still reports `authorized: false`. Never pass a production registry, AWS keys, raw mail, access tokens or SQS bodies. Run from the repository root with [pinned dependencies](../engineering/delivery.md). Use a private directory outside source control for observations.

## Try the workflow

Install `jq` for the shell examples. [The synthetic observation](../../contracts/examples/ses-observation.json) pins a reviewed plan digest and independent expected values. The example adjusts demonstration times only. Never use it as evidence of an AWS setting. After a policy change, review the new requirements and capture fresh, independent observations. Do not regenerate expected values from the planner during verification.

```sh
set -eu
umask 077
work=$(mktemp -d)
pnpm build
pnpm --silent ses:example > "$work/demo.json"
jq '.target' "$work/demo.json" | pnpm --silent ses:plan > "$work/plan.json"
pnpm --silent ses:check "$(jq -er .digest "$work/plan.json")" < "$work/demo.json"
```

The example fabricates a two-language profile, identity and observations. It has no customer connection. It should return `consistent-offline`. Change a staff MX priority in the copy and rerun with the original digest. Expect exit 1, `blocked` and `domain-or-staff-mx`. Invalid input is also blocked. Only the failed section is reported. Inputs are strict UTF-8 JSON up to 512 KiB with unique keys. Keep the plan private because it contains resource identifiers. Remove the temporary files after the exercise.

## Tracking permission

All SES routes explicitly disable open and click tracking on each message. [AWS authorizes this override separately](https://docs.aws.amazon.com/ses/latest/dg/configuration-overrides.html). In the worker role and any restrictive session policy, keep `ses:SendEmail` scoped to its identities and configuration set. Add the [separate statement](../../scripts/ses/permissions.ts) below for Stockholm, substituting the approved region on other routes. Only this action requires `Resource: "*"` because it has no resource ARN.

```json
{
  "Effect": "Allow",
  "Action": "ses:ApplyTrackingConfigurationOverrides",
  "Resource": "*",
  "Condition": {
    "StringEquals": {
      "aws:RequestedRegion": "eu-north-1",
      "ses:OpenTrackingEnabled": "DISABLED",
      "ses:ClickTrackingEnabled": "DISABLED"
    },
    "Bool": { "aws:SecureTransport": "true" }
  }
}
```

Apply test expiry to both actions. For the [sandbox console](amazon.md) enforce expiry separately, for example with an independently verified permissions boundary. The two checked statements must match the approved policy exactly. Confirm the override is denied with either setting enabled, either setting missing, a different region, insecure transport or an expired grant. Reissue the temporary session after the role update. Review the new simulator plan digest and obtain independent observations. Preserve the original queue, ledger and holds. To roll back, close dispatch, remove both grants and retire the session. Never remove the privacy override to make a send succeed.

## Named mailbox tests

The named mailbox route is retired. Its example and historical IAM review remain fixtures. Do not issue credentials or send through it. Use the [product procedure](rollout.md#continuous-production).

## Local rehearsal

Run `pnpm ses:drill` with the [local prerequisites](../engineering/delivery.md). The command creates a disposable database and loopback TLS certificates. SES and SQS calls use local fixtures. It needs no provider credentials or cloud configuration. Expect passing tests, the count of synthetic handoffs and acknowledgements, the largest encoded size bound and a timed three-message drain. Timing varies with local load. The test checks the actual database reservation intervals. A failed test exits nonzero.

For a separately authorized rehearsal retain a private record per scenario with UTC observation and expiry, independent reviewer, approved plan, route and epoch, content and locale, opaque message and attempt references, predicted and actual state, encoded size, quota, queue lag and ledger outcome. Record detection, outside alert receipt, enforced stop, last in-flight attempt, backlog before and after recovery, and drain duration. Reconcile discrepancies before proceeding. Never export credentials, mail bodies or private recipient details.

## Independent review

Require an empty identity `Policies` map, required TLS, engagement metrics disabled, an enabled topic key bound to the source account and topic, a confirmed subscription and the reviewed DLQ policy including insecure transport denial. The key entry represents publication permissions only. Audit administrators and other grants separately. Compare normalized observations to the reviewed plan exactly. An additional policy, even a restrictive one, requires a fresh review. The comparison cannot establish effective permissions.

On the API and worker supply each enabled SES profile digest exactly once in `HC_SES_PROFILES`, comma-separated with no spaces. Order is immaterial. An extra entry, duplicate or missing digest stops startup. Omit the setting for a sink-only registry. The separate local sandbox also pins intake and requires its own supervisor.

Give each worker and intake process a registry with exactly one SES route, including disabled profiles in the count. API processes may serve multiple reviewed profiles. For named tests, revoke the old lease before changing the allowlist or catalog. Increase the catalog generation and deployment epoch, review a new profile digest and obtain a new lease. Restoring a former list never reinstates approval. Keep the intake path stable for late events.

**DNS preflight.** The current plan requires a sending subdomain below `parent`, ordinary parent MX hosts and the explicit DMARC alignment tags below. A verified apex with [null MX](https://www.rfc-editor.org/rfc/rfc7505.html#section-4.2) cannot receive replies and may cause rejection by receivers. The custom MAIL FROM MX handles bounces only. Keep the route disabled in this case. Record the original values and obtain an explicit profile and reply-routing decision. Never invent a parent, normalize away a null MX or add missing tags to observations.

**Policy updates.** Preserve the unique statement IDs in the generated SNS and SQS resource policies. Reissue the plan and independently review its digest after changes. An enabled SES configuration set or confirmed subscription cannot establish publish or consume access.

1. **Platform and account owner.** Record approval of the M3 prerequisites, exact account, region, epoch, isolated workloads, synthetic transfer, rate, budget and expiry in the restricted register. Use two distinct review identities. Preserve immutable references in `authorization`. Compare these with the current register outside the checker. The tool cannot authenticate the reviewer.
2. **Prepare the target.** Use the example as a format reference. Supply the staging registry entry with `credentials` removed and every other field preserved. Include the workload fingerprint, enabled profiles on one subdomain, capacity, tariff, M2c grants, reply policy, staff parent domain, approved `dmarcPolicy` (`none`, `quarantine` or `reject`), two role names, SNS customer-managed key ID, maximum recipient attempts and budget in USD micro-units. Limit this profile to standard AWS partition, Easy DKIM, one standard queue and one unfiltered SNS subscription. Run `pnpm --silent ses:plan < target.json`. Have a separate reviewer retain its digest, the [startup profile fingerprint](private.md#simulator-startup), the runtime route digest, approved epoch and deployment revision before collecting observations. Record the plan identifier from that review in `observed.planDigest` when collecting each new set of evidence. Discard observations for superseded plans. Never compute the trusted digest from an incoming review file.
3. **Identity owner.** Record the complete parent MX set (order is immaterial) before and after the change. Inspect [regional identity](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_GetEmailIdentity.html) and all three DNS selectors, using the returned [SigningHostedZone](https://docs.aws.amazon.com/ses/latest/dg/regions.html). Require the reviewed configuration set as the identity default, no address-level overrides or additional notification destinations, and [email forwarding](https://docs.aws.amazon.com/ses/latest/dg/monitor-sending-activity-using-notifications-email.html) disabled. Independently verify the active bounce and complaint destination configuration before any probe. Record lowercase absolute names without trailing dots. For `bounce.<sender domain>` require the single regional [MAIL FROM MX and SPF](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html), with rejection on MX failure. Record the sole DMARC policy at `_dmarc.<sender domain>`. This narrow profile uses strict DKIM and relaxed SPF alignment. Check selection of the organizational domain and reply routing independently. Do not change staff MX. Inbox headers and actual replies require separate M4 evidence.
4. **Platform.** Compare the expected [SES to SNS](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-add-event-destination-sns.html) and [SNS to SQS](https://docs.aws.amazon.com/sns/latest/dg/subscribe-sqs-queue-to-sns-topic.html) policy documents with actual exports. Normalize names, convert queue attribute strings to the types in the example and order arrays as shown. Retain every permission, destination and filter. Never copy `expected` into observations. Verify the KMS key permits encrypted publication, TLS is required, the subscription is confirmed, tracking is off, and only the named intake can receive and delete. Check [queue policy denials](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-least-privilege-policy.html) and effective denials for insecure transport, direct publishers, sibling roles, foreign destinations and queue reads. The API has no AWS role. Check the private DLQ, five receives, 120 s visibility and one/four-day retention against approved data limits. The DLQ outlives the [source queue](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html). No automatic redrive or replay from the DLQ.
5. **Finance and operations.** Read [regional account status and quotas](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_GetAccount.html). Record the account decision even if pending or denied. Never request production access with these tools. Set a hard independent stop for the approved attempt count and spend, accounting for existing holds, other workloads, data, logs, KMS, SNS and SQS. The estimated maximum uses the conservative 128 KiB application bound per recipient and the configured tariff. The checker compares the estimate with configured ceilings. Before any authorization subtract prior debits, opening balances and outstanding holds from each applicable bucket. Require room for the whole exercise in the smallest remaining balance and document how other workloads are bounded. The budget must also fit the provider ceiling and available account funds. Compare the configured daily ceiling with the declared quota as a conservative guard. [Simulator traffic](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html) is billed and rate limited but excluded from daily sending quota.
6. **Independent observer.** Match a recent correlated event, oldest pending age, DLQ count and worker health. No evidence means no renewal. The first provider probe needs independent, explicitly approved commissioning under the [private procedure](private.md) with its own stop and budget. Neither this command nor an empty poll bootstraps that approval. Record observation time and grant expiry in UTC. The check rejects future data, observations or correlated events five minutes old or older, pending age above 60 seconds and nonempty DLQ.
7. Supply `{"target": …, "observed": …}` in the example shape on stdin to `pnpm --silent ses:check "$approved_digest"`. The plan hash includes the configuration, reviewed catalog and policy reference. This comparison cannot attest the source of the observations, grant a lease or prove an inbox result. Bind independent evidence to the same plan and account. The reported `evidenceExpiresAt` is the earlier of the approval cutoff and the correlated event’s five-minute limit. Never extend a lease beyond that or any earlier independent expiry.

## Commissioning

For simulator qualification, a first or long-idle route has no fresh correlated event. Leave regular authorization blocked. Never fabricate an event. A separate commissioning approval may cover **one** synthetic simulator attempt. The independent controller and account owner must review steps 1–5, a working intake, zero backlog and DLQ, the outside alarm and an enforced one-attempt and spend stop. Isolate the one probe from every other producer and worker, including retries. Without these controls stop here.

Bind that exceptional grant to the reviewed plan, deployment, route, a fresh epoch and a hard UTC expiry under the [private lease procedure](private.md#authorize-a-route). Revoke immediately after the attempt, disable sending and retain intake. Never renew the commissioning grant. Verify the actual correlated event and reconcile the ledger before the normal checks under a higher epoch. Uncertain results require incident review.

## Stop and recovery

On mismatch, loss of a sender identity or missing feedback, pause the affected service and revoke its [exact active lease](private.md) before the next claim. Stop worker send permission independently and notify operations outside HodeConnect. Maintain intake for late evidence with one consumer generation per queue. Quarantine disputed receipts and reconcile holds before reopening. Compare parent and reply records with the baseline before reverting only the isolated DNS changes. Require a fresh review, higher epoch, fresh intake and controlled drain before resuming. The controller must compare both observation and last correlation against the latest incident cutoff. Require a healthy poll from the replacement intake on the higher epoch before granting its lease. Reject evidence from before the stop even inside the five-minute window. Use the provider event’s occurrence time for `lastCorrelatedAt`. Receiving an older event again cannot refresh that time. Without a new correlated event return to independent commissioning. [Incident runbook](recovery.md) · [Simulator matrix](ses-qualification.md)
