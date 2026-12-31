# Operations and console

**[Independent operation](roadmap/phases/04g-production/README.md) · locally verified.** Staff 1.7.0 adds a management-only overview. [Record operational changes](../CONTRIBUTING.md#operations-record). Capacity and recovery objectives remain unmeasured. Prove a signed empty inventory, all three service supervisors, external paging and restore before the first provider trial. Attach products separately after [field acceptance](roadmap/phases/04g-production/qualification.md).

**[Two dedicated CX23 servers](decisions/0025-two-cx23.md) · field acceptance pending.** Follow the [first installation plan](roadmap/phases/04d-application-access/two-host.md) before publishing. Verify the application database, identity database, vault and off-host recovery separately. No shared server is part of this deployment.

**[PR #10 merged](roadmap/acceptance.md#pr-10-merge) · [M7 deployment procedure](engineering/delivery.md#m7--rest-v2-220-and-staff-160).** Service schema 015, staff schema 004, REST v2 2.2.0 and staff API 1.6.0. Confirm the installed ledger, match the source and package digests to the exact approved revision and follow the [commercial runbook](runbooks/commercial.md). [PR #9](roadmap/acceptance.md#pr-9-merge) is the earlier M6 baseline. [Merged revision checks](roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) use synthetic delivery. Keep access and sending closed until separately approved.

For the running API see [pilot operations](pilot.md). Launch [the local staff panel](runbooks/staff.md) with `pnpm demo:staff` to inspect the current disposable database. The [interactive Turkish prototype](../prototype/index.html) is a local design exercise with 30 days of deterministic sample data. Keep `console.css` and `console.js` next to the HTML file and open it in a browser. Switch between all apps and one project, select 1, 7 or 30 UTC days, inspect daily bars and open the application, provider and review views. Both providers are simulated. The prototype makes no network requests and performs no administrative actions.

## What operators need to decide

| Screen | Question | Data and actions in the planned service |
| --- | --- | --- |
| Overview | Can people sign in and receive notices? | Time, environment, project and class filters. Trend, queue age, expiry, feedback lag, anomalies, sample size and comparison period. Show freshness and missing feeds. |
| Applications | Who can send and how much? | Owner, domains, approved purposes, key metadata, last use, traffic, burst and rolling limits, daily and monthly budgets. Onboard, rotate, pause, revoke with explicit scope. |
| Providers | Where is mail going? | Route revision, region, verified identity, event heartbeat, remaining quota, throttles, credit expiry and unit prices. Inspect candidates, require approval to activate. |
| Activity and review | Did a specific message leave? | Search by opaque ID, app or reference. Show redacted timeline, original route, evidence gaps, quarantine and conflict reasons. No general-purpose resend button. |
| Domains and templates | Can the next message be trusted? | DNS status and last check, locale coverage, variable requirements, synthetic previews, approvals, history and rollback. Display no past message content. |
| Delivery restrictions | Why was mail held? | Scope, reason, originating event, effective time and review path. Use exact, audited protected lookup only when necessary. The product owns consent and preference history. |
| Costs and audit | What changed and who approved it? | Forecast, reserves, usage, invoice differences, credit purchases, export with approved fields, expiring access and a separately retained audit trail. |

The first internal release needs service health signals, independent alerts and an authenticated, audited way to pause and revoke. Operations can use private commands before the console and reporting phase. [The disposable staff demo](runbooks/staff.md) covers a single development scope, role-based actions, aggregates, exact lookup and editing. The wider hosted screens above remain release targets. Empty, permission-denied, stale, partial and service-down states must be distinguishable. Display dates in UTC by default with accessible tables, keyboard navigation and non-color labels. Require confirmation that names the affected app and environment for changes.

## Counting rules

A cohort is the set of distinct message IDs admitted in the selected UTC interval, evaluated at a visible as-of time. Delivery and complaint facts can arrive late. Recompute affected buckets while preserving the original event times. A separate operations timeline groups events by arrival. Never add the two.

| Metric | Definition |
| --- | --- |
| Admitted | New durable intents, including ones suppressed at admission. Excludes matching HTTP retries and pre-admission rejects. |
| Provider accepted | Distinct messages with verified acceptance or downstream proof of acceptance. Keep accepted attempts as a separate billable count. |
| Delivery rate | Unique receiving-server deliveries divided by provider-accepted messages in the cohort. Count a later complaint separately. Pending, rejected and bounced messages cannot be silently removed from the denominator. |
| Hard bounce rate / complaint rate | Distinct permanent bounces or complaints respectively divided by accepted messages. Display event counts. Provider reputation dashboards may use different windows and denominators. |
| Queue time / handoff time | p50, p95, p99 from ready time to first dispatch and from dispatch to provider acknowledgement. Exclude scheduled wait. Track unresolved age separately. |
| Unknown / delayed / expired | Unresolved provider handoffs, accepted mail awaiting delivery feedback, and work expiring before handoff. Break down by class and oldest age. |
| Cost | Use integer micro-units and ISO currency with the effective route tariff. Show confirmed attempt estimates, unresolved reserves and invoiced adjustments separately. Deduplicate webhooks. Round totals only for display. |

[Local reports](roadmap/phases/04b-console/implementation.md) separate queued work, submitted messages awaiting feedback, explicit delays and unknown outcomes. Use original dispatch eligibility for the queue sample. A debit inferred from later evidence without a direct acknowledgement has no handoff sample. A valid delivery followed by a complaint contributes to both totals. A disputed attempt flags the cohort and withholds rates. Invoice periods use attempt creation time, independently of the admission cohort.

Show an unavailable rate for zero denominators. Distinguish zero events from lost ingestion. Do not sum different currencies. Daily limits count rolling 24-hour reservations at dispatch even if charts use calendar days. The mock application cards illustrate an admission cap for the most recent UTC day, separate from provider quotas.

**Worked check.** In the prototype's default seven days, 6,300 admissions include 42 blocked and two unresolved. Of 6,256 provider acceptances, 6,203 have delivery evidence, 27 bounced and 26 await confirmation. A subsequent complaint can overlap delivery. At the sample rates the total rounds to $1.131. Credits, tax and unresolved reservations are excluded from that display.

## Access and data handling

| Principal | Allowed operations | Guardrail |
| --- | --- | --- |
| App backend | Submit and read its own scoped messages, cancel eligible work, consume its feed | A key never grants console, cross-app or route management access. |
| Project owner | Bind approved profiles, request keys, view own redacted data and lower caps | Cannot approve own production provider change, increase organization budget or lift a complaint. |
| Support | Scoped opaque-ID lookup and redacted status | No payload, API key, general export, free-text recipient search or replay. |
| Operations | Pause a scoped route, inspect aggregates and run evidence reconciliation | An emergency pause is immediate. Resumption after a serious incident needs a second reviewer. |
| Security and account owner | Verify identity, approve elevated roles, rotate trust and authorize release | Require MFA, expiring elevation and independent audit. No shared staff passwords. |
| Finance | Aggregated cost and adjustment export | No recipient-level data. |

The grant check applies at every read, write, export and job execution. Suppress details of unknown scopes. Separate machine credentials from staff sessions. Verify established identity-library tokens, session expiry and revocation server-side. Use restrictive policies for private APIs. Rate-limit by app, profile and protected recipient key. Rotate through a short overlap, verify new use, revoke the old key and recheck pending work. Use separate service principals for each provider account. An exposed credential triggers immediate suspension, review and rotation.

**Initial retention proposals, subject to data-owner and jurisdiction review**

- Store the minimum encrypted content needed to render. Purge code and body data on provider acceptance or terminal disposition, and no later than deadline for ambiguous work. Remove any remaining payload by the earlier applicable deadline. Do not persist rendered bodies in general logs, traces, backups of analytics, exports or operator tools. Use a separate ephemeral key lifecycle and test recovery without resurrecting expired material.
- Maintain status, protected correlation and idempotency metadata for 30 days. Offer a 7-day consumer feed. Remove recipient linkage when no longer needed. Strip provider envelope data as early as possible. Encrypted quarantine is limited to 24 hours with restricted access. Treat queue and backup retention as separate reviewed controls.
- Keep minimal keyed suppression evidence while needed to prevent further unwanted sends. Separate its secret from data encryption keys. Treat hashes and pseudonymous identifiers as sensitive. Plan key rotation, erasure handling and retention exceptions with the data owner. Expiring a message must never silently re-enable delivery.
- Propose 90 days of operational aggregates and 12 months of administrative audit, with no message bodies. Review vendor-side logging, processing locations, subprocessors, retention, support access and deletion separately. A region label alone cannot establish residency. Keep test fixtures synthetic.

## Pilot alarms and drills

Targets are hypotheses for load tests, with no promised uptime or inbox delivery.

| Signal | First response | Recovery proof |
| --- | --- | --- |
| Oldest ready code over 10 seconds or any code expires in queue | Reduce lower-priority work, check credentials, provider quota and worker saturation | Burst tests pass with p95 ready-to-dispatch under 2 seconds at the approved load. No expired sends. |
| Unknown handoff older than 2 minutes | Freeze affected retries and inspect the original attempt | Evidence or documented unresolved hold with an owner. No fallback send. |
| Complaint or bounce surge | Review every pilot complaint. Pause a suspicious sender or acquisition source. | Apply restrictions, investigate list origin and inspect reputation before reopening. |
| DNS verification lost, signature mismatch burst or feedback backlog over 5 minutes | Pause affected route when restrictions cannot be trusted. Isolate suspect events. | Recheck DNS and source, replay safe evidence and compare counters. |
| 80% of budget or quota | Alert owner, reserve authentication capacity, postpone optional work | A new authorized ceiling or a measured drop. Hard cap denies unreserved work. |
| Sender or database outage | Stop dispatch, page through a separate service and fence old workers | One current writer, consistent idempotency, complete suppression and feedback history, reviewed unresolved interval. |

**Recovery drill.** Use encrypted backups and point-in-time recovery to a clean environment. Keep all transport credentials disabled during restoration. Compare the recovered journal against independent provider evidence and revocations. Ask the product to reconcile newer opt-outs with queued intents and cancellation records before resuming. Freeze any uncertain interval. Never rerun a restored outbox blindly. Rebuild read models, verify tenant isolation and inspect late events. Record actual recovery time and data loss. Seek approval before reopening a single canary route. If missing evidence cannot establish a safe boundary, keep the affected scope closed.

Keep status alerts independent of HodeConnect and its sender account. For UptimeFinch, avoid any dependency cycle in which the only notification of a HodeConnect outage must pass through HodeConnect. A restoration rehearsal and an isolated project pause are release evidence.
