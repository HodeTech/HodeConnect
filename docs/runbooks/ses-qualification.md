# Amazon SES · Integration qualification

**Stockholm update · 25 December 2026.** [Production access granted](../roadmap/phases/03-ses/qualification.md#production-access-granted) on the existing account. Its sandbox console is now ineligible. Preserve the guard and keep external delivery closed pending the [account and route decision](../roadmap/phases/04d-application-access/providers.md).

**Product API.** Use [synthetic delivery](amazon.md) locally. Provider adapter and historical staging drills below are separate from the product API. Only the approved production route supports real application traffic.

**State.** [Decision 0008](../decisions/0008-ses-qualification.md) separates offline checks from AWS evidence. [M3](../roadmap/phases/03-ses/README.md) requires a separately approved test environment. [Pilot setup](../pilot.md) requires an explicit account policy, capacity tariff and shared safety controls before enabling a simulator. These are deployment prerequisites. [Provider setup](../providers.md) owns DNS, region, cost and identity prerequisites.

**Alert copies.** The [adapter](../../src/delivery/ses/send.ts) accepts visible alert copies on `ses-simulator` and `ses-production` when the catalog and applicable policy explicitly authorize them. Each command carries one allowed envelope destination. Keep real delivery closed until separately approved. A server-built [raw MIME](https://docs.aws.amazon.com/ses/latest/dg/send-email-raw.html) body carries only visible To/Cc headers. Distinct calls have separate receipts and feedback. Verify actual envelope behavior and authorization independently before qualification. Named tests, sandbox and canary routes reject copies. Reissue profile approvals after [the owner migration](../runbooks/catalog.md).

**Process boundary.** [Private mode](../runbooks/private.md) separates API, sender and queue intake. Require a platform lease of at most five minutes for the exact route and epoch plus a healthy intake poll within 30 seconds. Polling success alone cannot establish end-to-end feedback or authorize a simulator run. Keep authenticated intake for delayed evidence on each distinct queue. If reusing a queue, retire the old consumers before starting the replacement under a higher epoch. Preserve recipient lookup keys and require a fresh heartbeat. Rehearse a stop, fresh epoch and retained evidence with egress blocked first.

[Operator checklist and CLI](../runbooks/ses.md) · [Local proof and open tasks](../roadmap/phases/03-ses/qualification.md) · [Stockholm staging](../roadmap/phases/03-ses/qualification.md#stockholm-staging)

Use a separate configuration set, topic and queue per application. Pin each permitted From address in the application and sender permission. Domain verification alone does not enforce a mailbox restriction. Reissue the offline plan after the resource policy statement IDs change. Product requests and the runtime profile fingerprint are unchanged.

**Local verification.** [Run the offline drill](../runbooks/ses.md#local-rehearsal). For enabled staging SES routes both API and worker (also intake for the local sandbox) must pin the reviewed [profile fingerprints](../runbooks/private.md#simulator-startup). This has no impact on product request formats. A failed or stale heartbeat requires a higher epoch. Intake may still persist and acknowledge late evidence.

## Interface mapping

Use a single SES route per worker and per intake process. The API can validate multiple profiles. Named test leases bind the allowlist and catalog generation. The [operator procedure](../runbooks/ses.md#independent-review) requires new approvals on changes.

For both simple and raw [SendEmail](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html) calls the envelope uses plain sender and recipient addresses. The request explicitly disables [open and click tracking](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_TrackingConfigurationOverrides.html). The worker role and any limiting session policy need the [separate permission to disable both tracking features](../runbooks/ses.md#tracking-permission). Older simulator plan digests must be reviewed again. Simulator copy headers are separate from the envelope. SES [assigns Date and Message-ID](https://docs.aws.amazon.com/ses/latest/APIReference/API_SendRawEmail.html). Verify the delivered headers, tracking and feedback independently before qualification.

Only recognized client exceptions matching the expected HTTP status, a request ID and one SDK attempt can establish immediate refusal. A typed 429 throttle releases the attempt for bounded retry. Recognized policy or permission denials close without retry. Missing metadata, a lost response, additional SDK attempts or inconsistent codes leave an unknown hold. Obtain correlated evidence and follow [recovery](../runbooks/recovery.md) before settlement. Never resend to investigate an unknown result.

A console submission can receive `202` and later reach `failed` when SES denies the worker. A confirmed single-attempt permission refusal releases the reservation. For named and sandbox tests only, the worker may append a fixed resource category or [IAM denial hint](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied.html) to the operator diagnostic. Quoted resource names, including SES backtick and apostrophe delimiters, must match the expected ARN exactly to produce a resource hint. Unrecognized text adds no detail. No raw provider text, mailbox or ARN is logged. The [recovery steps](../runbooks/amazon.md#sorun-ve-geri-dönüş) require operator review. The message response and retry policy are unchanged.

For [named mailbox tests](../runbooks/ses.md#named-mailbox-tests) the operator supplies a private [route](../../contracts/examples/ses-test-route.json). Use one non-login sender and one active template grant. For an alerts profile use the [alert example](../../contracts/examples/incident.json) with the approved scoped sender and an approved `to.address`, a fresh `Idempotency-Key` for the new intent and `expiresAt` ten minutes ahead in UTC with whole seconds. Keep the same body and key for retries of that intent. Matching is exact, including case and plus suffix. A well-formed unlisted recipient returns `403 forbidden` without queuing or redirecting it. Existing identical requests retain their original idempotent result. For the [Stockholm test](../roadmap/phases/03-ses/qualification.md#named-mailbox-exercise), the sender role also needed the sandbox mailbox identity ARN with both sender and recipient restrictions. Keep it out of product configuration and requests. The allowlist is never a request field. SES simulator addresses remain exclusive to the simulator route among SES transports.

| HodeConnect | AWS | Evidence |
| --- | --- | --- |
| Registered From and optional support | FromEmailAddress, ReplyToAddresses | Match approved route, verify outbound identity and reply destination. |
| One rendered recipient | Destination.ToAddresses | Admission, claim and adapter enforce exact mailbox lists for `ses-test` and `ses-canary` or fixed simulator addresses. For `ses-production`, the authenticated product selects an authorized sender profile and real recipient. The [production checks](../runbooks/rollout.md#continuous-production) keep the provider and role configuration server-side. For `ses-sandbox`, `allowedRecipient` checks mailbox syntax and excludes simulator destinations. The console proxy separately checks verified identities before forwarding submissions. Temporary IAM grants restrict delivery. Never mix recipients. |
| Subject, text and HTML | Simple message with UTF-8 content | Review localized rendering and absence of open or click tracking. |
| Attempt ID and pinned binding | hm_attempt tag and ConfigurationSetName | Inspect mocked command. Confirm tags survive on actual events. |
| Provider acceptance | SES MessageId | Persist submitted. A response timeout remains unknown, never a fallback trigger. Named tests report bounded diagnostics on the worker. They cannot establish acceptance or authorize another attempt. |
| Event destination | Non-raw SNS envelope through SQS | Authenticate transport, constrain publisher and queue, compare topic, account, configuration set, recipient, attempt and receipt. |

## Qualification matrix

| Stimulus | Required observation |
| --- | --- |
| Successful simulation | One submitted or directly delivered projection. A late Send cannot undo delivery. |
| Bounce or suppression | Permanent bounce records a local hold. A transient final bounce ends delivery without a permanent local hold. Provider suppression has its own projection. |
| Complaint after delivery | Complaint wins. Further same-scope admissions for that destination are suppressed. |
| [SES event bodies](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-contents.html) | Require an empty Send object, a documented Reject reason or a Rendering Failure with template and error. Keep malformed events unacknowledged. Map permanent EmailValidationSuppressed bounces and account or tenant suppression subtypes (including Complaint events) to provider suppression. Quarantine unknown or contradictory bounce type and subtype pairs. |
| Delay or rejection | Delay does not initiate a new attempt. An asynchronous Reject after acceptance ends as failed with a debit. An explicit MessageRejected 400 before acceptance releases the reservation. |
| Synchronous permission denial | A typed SES [AccessDeniedException](https://docs.aws.amazon.com/ses/latest/APIReference-V2/CommonErrors.html) with HTTP 403, a request ID and one SDK attempt maps to `not_accepted / permission`. Release once without retry. The message becomes `failed` before its deadline and `expired` at or after it. An unclassified 403 remains unknown. |
| Duplicate or early event | A committed fact is safe to acknowledge again. A matching early event can resolve dispatching or unknown before the SDK returns. |
| Wrong source, unsupported event, mixed recipient or mismatched receipt | No projection change. No delete. Verify protected redrive after the configured threshold. |
| Intake loss between commit and queue delete | Redelivery produces no additional transition. Compare provider evidence count and application revisions. |
| Queue unavailable or sender verification lost | Independent alarm and route containment must be demonstrated before production. These automatic controls remain open. |

The [AWS simulator scenarios](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html) have no rejection mailbox. Use separate offline fixtures for synchronous refusal and asynchronous Reject. Without approved provider evidence, keep the latter case open. OOTO is a transient auto-reply. Never substitute it for rejection or a real reply test.

Retain only a sanitized evidence sheet per case with route revision, test time, opaque message and attempt, expected and actual state, latency, reviewer and unresolved discrepancy. Confirm account, sender, tracking, queue and role configuration independently. Never commit queue payloads or raw email. Use the [incident procedure](../runbooks/recovery.md) to stop dispatch without losing late evidence.

[Simulator plan](../../scripts/ses/plan.ts) sender order is locale-independent because it contributes to the reviewed digest. Compare the same approved input and build before using a plan.

[Integration index](../integrations/README.md)

## Registered alternate senders

M4d-13 · Only `sink` and `ses-production` with approved v2 messaging settings accept `route.aliases`. For instance, the synthetic route may include `"aliases":{"alerts":["notify@example.org"]}` next to an application primary of `"from":{"alerts":"alerts@example.org"}`. Add up to 15 unique alternatives per configured profile on that same approved brand domain. Primary and alternate addresses must meet the public mailbox constraints, including the 64-character local part limit. Check existing registry entries before upgrading. Automatic address generation is prohibited. Require control of each address and explicit IAM authorization of every production From value. Keep the provider configuration, domain proof, workload, signed registry and sender authorizations current. Changes require a reviewed messaging revision, route review and reconciliation of pending jobs. Use capabilities for effective sender choices. [The client selects the mailbox](../integrations/email.md#aynı-profilden-birden-çok-adres). Sender capacity uses the selected address. Shared account limits still apply. Sender-specific suppression uses the actual selected sender, project and provider. A sender-specific hold on the first is scoped to that address. Shared safety controls still apply to both. Never switch addresses to bypass a hold. Preserve the prior registry and freeze affected delivery before reverting.

**Production session rotation.** Mount each role’s protected directory read-only so renamed files are visible to the workload. Follow the [role-specific rotation procedure](../runbooks/rollout.md#continuous-production). The adapter requires a valid future deadline before sending. Missing, invalid and expired deadlines stop handoff. No product request format changes. A failed session refresh occurs before a reservation. The original message remains eligible until its deadline and no rolling quota is spent. Do not submit a replacement. After handoff an ambiguous response still requires reconciliation.

## M4e v2 proof boundary

The registry permits v2 with `sink` or approved `ses-production`. The sandbox and canary routes cannot qualify v2. Keep real activation blocked pending a separately approved controlled production window, verified sender capacity, event path, duplicate suppression and rollback. Validate one Reply-To on the delivered raw MIME path, the approved sender and per-recipient copies with the provider. Local fixtures cannot prove delivery. Before changing any pinned messaging setting drain or cancel outstanding work, reconcile provider evidence and retain the previous reader.
