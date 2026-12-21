# Delivery plan and decision record

**REST pilot · 21 December 2026**. [The local implementation](pilot.md) covers admission through simulated feedback. HodeTech backends come first. An external tenant is a future release decision. This document does not authorize application integration, spending, DNS changes, vendor sign-up or live email. Milestones describe evidence to collect before expanding access. One owner can fill several engineering roles. Production reviews that need independent approval must have a second named reviewer.

## Decisions and assumptions

| ID | Status | Direction and reason | Revisit when |
| --- | --- | --- | --- |
| D01 | Confirmed | Prioritize a single REST API, documented parameters, event consumption, security and replaceable providers. Build UI and usage reports later. | A separate product must run independently. |
| D02 | Confirmed | HodeTech internal product backends first, with an organization boundary for possible future customers. | External customer, sender ownership or billing requirements appear. |
| D03 | Pilot choice | SES v2 first, Zoho second. Keep an offline fake for all deterministic tests. | Regional approval, data location, policy or support prevents use. |
| D04 | Implemented locally | One recipient per durable intent. A request key survives credential rotation. | Batch cost or thread semantics justify a separate API. |
| D05 | Implemented locally | PostgreSQL coordinates jobs and an ordered pull feed. Each subscriber owns a checkpoint. API and workers can run separately. | Measured queue lag, contention or recovery needs justify extra infrastructure. |
| D06 | Implemented locally | No automatic replay after an ambiguous handoff. Keep original bindings until evidence resolves. | A provider supplies an enforceable, independently tested guarantee covering the complete retry window. |
| D07 | Proposed | Separate campaign, reply routing and mailbox responsibilities. | Consent, content and abuse controls are independently qualified. |

## Build order

| Milestone | Depends on | Deliverables and owner | Exit evidence |
| --- | --- | --- | --- |
| M0 · Confirm deployment inputs | Internal scope agreed | Product and platform name initial apps, people, countries and traffic classes. Inventory existing mailbox ownership, templates, DNS and volume peaks. | Approve or amend D02–D07, risk owners and initial service targets. No billable resources. |
| M1 · Working local REST pilot | Synthetic fixtures | Five endpoints, protected payloads, templates, worker, sink, scoped cursors, static registry, SES simulator mapping. | [Tests](../test/api.test.ts) cover the core of T01–T10. Cost holds, real process termination, production expiry and provider evidence remain partial. |
| M2 · Service hardening | M0 and M1 | Backend and platform add private TLS ingress, live grant revocation, separate roles, audit, budget holds, cross-service suppression, protected key rotation, queue health and emergency stops. | Close T01–T12 with real failures and operational evidence. No console dependency. |
| M3 · SES qualification | M2 and explicit external testing authority | Infrastructure runs the [SES checklist](providers.md) on a dedicated test identity, configures event capture and measures burst behavior. | T14–T16. Evidence includes rejection, complaint, feedback lag, verified DNS and rollback. No production consumers yet. |
| M4 · Limited use | M3 and separate production approval | First connect one non-critical notification from an opted-in pilot app. Retain the previous path for new work during rollback. Add critical authentication after timing and recovery drills. | Compare costs to the invoice, document on-call escalation, observe an agreed traffic window and complete T17. Enable one application at a time. |
| M4b · Console and reporting | After functional pilot M4 | Build the [operator views](operations.md), application inventory, project usage, costs, delivery metrics and scoped administration. | T13 and role checks over actual records. |
| M5 · Portability | M2 for fake mappings, M4 before live migration | Implement Zoho CPaaS and run the same checks. Perform an authorized route change on a test audience. | T18–T19. The same caller payload works on both routes. Existing jobs and delayed evidence stay correlated. |
| M6 · Service mail | M4 | Template and product owners add S04–S10, secure asset processing, optional signed outbound notifications and subscriber recovery. | Validate each schema and negative fixture. Revoke access after delivery and prove an old link cannot authorize a download. |
| M7 · Consent and campaigns | M4 plus separate legal, policy and sender review | Marketing and data owners design S11–S12, a permitted provider, imports, opt-outs, segments, pacing and suppression sync. | T20. Operator stops a campaign mid-wave. Demonstrate low-priority work cannot starve codes. |
| M8 · Conversations | M4 plus inbound data approval | Support team designs S13–S15 and evaluates S20 with an existing mailbox or helpdesk. | T21. Loops stop, access is scoped and normal mailbox delivery survives rollback. |
| M9 · External service decision | M5 and measured operations | Product and security evaluate S18, contracts, abuse detection, customer billing, tenant export/deletion and support requirements. | Explicit decision before public sign-up, customer credentials or an availability promise. |

## Acceptance scenarios

These are release criteria. [Current checks](pilot.md) exercise a subset locally. A simulated success does not qualify live traffic.

| Case | Inject | Observable result |
| --- | --- | --- |
| T01 | Concurrent same-key requests, rotated credential, API crash just after commit | One ID, one cost reservation and one dispatch attempt. |
| T02 | Same key with edited recipient or body, stale deadline, cross-environment key | Conflict, expiry or authorization error as appropriate. No new effect. |
| T03 | Wrong sender, duplicate JSON key, unexpected locale, header controls, dangerous link, oversized body | Safe field-level error before queuing. No recipient or challenge in telemetry. |
| T04 | Transaction abort, scheduler restart, two workers claiming a due message | No lost confirmed intent. Exactly one dispatch claim. |
| T05 | Cancel during lease, revoke sender or change consent just before handoff | One serialized decision. Cancel succeeds only when dispatch cannot follow. |
| T06 | Provider accepted, then connection dropped or worker crashed before receipt persisted | Unknown and held. Verified feedback resolves the original without a second send. |
| T07 | Definitive rate refusal followed by success, permanent refusal, deadline while waiting | Bounded retries only after safe refusal. The expired code is never sent. |
| T08 | Duplicate, out-of-order and pre-receipt feedback plus an expired cursor | One effective transition per fact. No downgrade. Reconcile and resume the scoped feed. |
| T09 | Foreign status, cursor, support query, route or export across every role | No existence leak or data. Revoked privileges take effect. |
| T10 | Forged, delayed, replayed, mismatched and mixed-recipient events | Invalid data cannot change state. Quarantined evidence is bounded and auditable. |
| T11 | One project consumes all of its quota during another project's sign-in burst | Fair service, explicit throttling, no overspend or duplicate reservations. |
| T12 | Query or restore expired code content, inspect traces and raw dead letters | Protected information unavailable after deadline. Sanitized operational evidence remains. |
| T13 | No traffic, missing feed, late complaint and duplicated cost event | Distinguish stale, zero and unknown. Dashboard totals reconcile to the ledger. |
| T14 | Provider sandbox success, rejection, bounce and complaint with test identities | Real adapter maps documented fixtures. Synthetic tests do not imply inbox placement. |
| T15 | Lose the feedback queue and disable DKIM verification | Affected route stops, alert reaches an independent destination, evidence replays safely. |
| T16 | Synthetic burst at projected peak and twice that peak, then terminate a worker | Measure latency and drain time by class. Record capacity below the largest safe rate. |
| T17 | Restore a previous database snapshot with late opt-outs, reservations and provider receipts | No blind sends. Reconcile against independent evidence. Report time and gap to the owner. |
| T18 | Move new mail to another provider, receive a delayed old bounce, then revert | No duplicate message. Restriction applies to the new route and rollback. |
| T19 | Candidate lacks required regional or content capability, or a secret expires | Route stays closed. No feature removed, data relocated or credential shared. |
| T20 | Unsubscribe after audience freeze, repeat one-click POST, invalidate contact source | Stop the intended promotion, record withdrawal and preserve eligible account notices. |
| T21 | Spoofed reply, malicious attachment, repeated inbound ID, auto-reply loop | No staff authorization, safe quarantine and one thread event at most. |

## Open owner decisions

- Which product can be the first non-critical pilot? Who owns the domain, incident response and second review? Is there an existing AWS organization or a mailbox service to reuse?
- Which countries, processors, retention windows and evidence requirements are acceptable for identity, billing, support and marketing? Are short-lived code bodies permissible outside the product boundary?
- What peak login burst, upper monthly spend, maximum delivery delay, tolerated downtime and data-loss window should guide capacity? Set these before ordering infrastructure.
- Does any alert need a separate account or provider for independence? What separate alert path will report a HodeMail failure?
- Should campaign management remain in a third-party tool? Is direct inbound processing necessary or are verified support mailboxes sufficient?

**Next engineering task.** Complete M2 before a vendor test. Start with revocable service grants and a controlled pause, then enforce the shared sender budget and suppression policy. Exercise the stop during an active dispatch. Record the redacted trace through restart and reconcile the resulting hold. Keep application integration and live access behind M3 and M4.
