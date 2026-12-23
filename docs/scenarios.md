# Product scope and use cases

HodeConnect gives product backends a consistent delivery API and gives operators evidence of what happened across projects. The initial workload assumes three or four HodeTech applications with unknown traffic. Internal products come first. The local pilot implements S01–S03 and the offline part of S19. Broader release controls below are proposals. See the [rollout and evidence plan](roadmap.md).

## Ownership

- Products own user identity, challenge creation, event truth, the decision to contact someone, business eligibility and language. They keep durable event IDs, issue single-use credentials and enforce expiry when links or codes are redeemed. HodeConnect never grants account access, sends a payment or marks an invoice paid.
- HodeConnect owns admission, rendering approved templates, sender authority, category enforcement, deadlines, deduplication, routing, transport, feedback, reporting and centralized delivery restrictions. It can refuse an otherwise authorized request.
- Providers own transport and remote delivery attempts. An acceptance, click or open cannot prove identity or perform a business operation. A customer mailbox or support system owns normal human conversations.
- Separate a project from a customer of that project. The caller cannot choose a new organization or expand its own permissions. Any future customer-supplied sender requires a new trust model and approval.

## Scenario register

| ID and release | Trigger and owner | HodeConnect behavior | Important exception |
| --- | --- | --- | --- |
| S01 · Pilot | Relavium requests a sign-in code | Immediate priority, short deadline, fixed sender, no tracking, exact challenge binding | Expired jobs stop. New user requests invalidate the old challenge in the product. |
| S02 · Pilot | Billing schedules a renewal reminder | Approved account link, exact locale and cancellable schedule | Subscription changed or merchant already sent it. Suppress redundant mail. |
| S03 · Pilot | Monitoring records degradation or recovery | App-scoped deduplication and an alert lane | Superseded alerts expire. Emergency paging must work without HodeConnect. |
| S04 · Extension | Registration, password reset, address verification or device approval | Single-use, product-owned link reference, separate template and sender | Mail scanners can follow links. Require explicit confirmation in the product before a sensitive change. |
| S05 · Extension | Invitation, member removal, permission change or new device | Scoped localized templates with safe product routes | Expired invites and revoked roles confer no permissions. |
| S06 · Extension | Invoice, receipt, refund, failed payment, trial or cancellation | Stable business event key, minimal summary, authenticated document link | No card data or embedded invoice file by default. Corrections are separate intents. |
| S07 · Extension | Order confirmation, shipment, booking or appointment change | Single-recipient confirmation with date, timezone and current detail page | Cancel old reminders and reconcile events arriving out of order. |
| S08 · Extension | Report, export, job completion, quota alert or digest | Preference-aware notification, expiring authorized link, quiet hours where appropriate | No attachment containing a data export. Reauthorize downloads. |
| S09 · Extension | Contact form, demo request or support acknowledgement | Deliver to a configured staff destination and acknowledge the requester separately | Never use arbitrary form input as From or turn a web form into an open relay. |
| S10 · Extension | A product needs PDFs, inline assets, calendar invites or batch recipients | Private asset references, file policy and independent per-recipient results | Enforce size after encoding, scan files and prevent cross-project asset reuse. |
| S11 · Campaigns | Newsletter, launch, waiting-list updates and feature announcements | Consent by brand and topic, confirmed signup, frequency caps and visible unsubscribe | A signup for one product never enrolls a contact in another. |
| S12 · Campaigns | Onboarding series, reactivation, promotional offers or experiments | Approved audience, scheduled waves, stop rule, budget, language and experiment holdout | Commercial content always follows marketing rules, even inside a service template. |
| S13 · Inbound | A recipient replies to a ticket or forwards evidence | Route a scoped conversation alias to the responsible helpdesk | Untrusted input. Never treat From, subject, quoted text or an attachment as authority. |
| S14 · Mailboxes | Staff send and receive one-to-one mail | Keep an existing mailbox service, for example Zoho Mail. Integrate controlled Reply-To profiles. | Shared aliases need explicit staff access. Preserve mailbox DNS and retention. |
| S15 · Sales | A prospect requests information or an approved follow-up | CRM records the request and owner. Send an expected reply through a permitted channel. | No scraped, bought or guessed lists. No general cold-outreach automation. Evaluate jurisdiction and provider policy separately. |
| S16 · Portability | A provider is replaced, degraded or loses authorization | Versioned switch for new work. Retain old event intake. | Hold ambiguous delivery. Never send the same intent through both providers. |
| S17 · Operations | A key leaks or one application suddenly sends too much | Stop that app, revoke keys, preserve evidence, maintain isolated capacity | Investigate queued items before resuming. |
| S18 · Later evaluation | External organizations request independent projects or white-label sending | Revisit onboarding, brand ownership, contracts, billing, isolation and abuse reviews | No public self-service or shared production accounts without a separate decision. |
| S19 · Development | Local previews, integration tests and staging | Offline sink by default, deterministic events, synthetic contacts | Disallow production credentials and real recipient routing. Vendor tests require separate approval. |
| S20 · Legacy | A tool only supports SMTP or needs CC and BCC | Evaluate a constrained authenticated gateway and thread semantics | Clients cannot submit raw MIME or arbitrary headers. [Scoped alert copies](decisions/0010-scoped-submission.md) create independent deliveries. |

## Eligibility and unsubscribe order

1. Require a live application, authorized template and sender, permitted delivery class, environment, route, country and budget. Block revoked or unknown authority. Check again immediately before handoff.
2. Apply verified abuse holds, hard bounces and complaints at their recorded scope. Protect shared sender reputation without revealing another project's recipients. A verified hard bounce blocks that mailbox in the responsible project. A complaint blocks the affected sender and project until review. Respect stricter provider-wide restrictions. Alert product owners through a separate channel if essential mail is blocked.
3. Map optional service notifications to their own preferences. Keep marketing permission separate from necessary authentication or billing. A newsletter opt-out must not silently prevent a user-requested code. A complaint or unsafe address still blocks delivery.
4. Marketing requires reliable evidence of recipient, brand, purpose, channel, notice version, collection method, effective time and withdrawal history. Record double opt-in when applicable. Recheck current consent and frequency at send time, even for an audience frozen days ago. Any unresolved opt-out holds affected sends.
5. For approved campaign routes, include a body link and signed one-click unsubscribe headers following [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058) and [sender guidance](https://support.google.com/a/answer/81126?hl=en). Use an opaque token limited to opt-out. GET displays options. POST performs an idempotent opt-out without login. Apply promptly, record propagation to providers and cancel pending matching jobs. Never infer renewed consent from opens.
6. Review recipient countries, data transfers, provider terms and applicable requirements before campaigns. For Türkiye include [İYS guidance](https://iys.org.tr/iys/sss) in legal review. Product policy may be stricter. A provider account or a CRM record never establishes legal permission.

## Inbound and human communication

Initially the sender profile can route replies to an existing mailbox. Later, allocate a separate inbound subdomain. Map an opaque reply alias plus signed provider evidence to a thread, authenticate the source, check message size and MIME depth, sanitize rendering and isolate attachments. Handle auto-responders, vacation replies, bounces and loops separately. Deduplicate inbound events and keep per-thread staff authorization, retention and deletion rules. A helpdesk acknowledgement must not trigger another automatic acknowledgement. Do not move existing staff MX records during the outbound pilot.

## Channel boundaries

In the first phase, an approved campaign tool can be operated separately by the marketing team. Its opt-outs must reach the authoritative preference store before HodeConnect sends any marketing. Mailbox management, an integrated CRM, list acquisition, general-purpose workflow execution and SMS are outside the pilot. Future channels deserve their own contracts. Do not overload an email field to support them.
