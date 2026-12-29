# Product scope and use cases

[REST v2](integrations/v2.md) provides email transport for product backends. These scenarios describe possible uses of the same service. They do not register message types, define required templates or authorize live traffic. The [phase tracker](roadmap/README.md) records actual delivery and qualification.

## Ownership

- Products decide **who, why, when and what**. They verify user identity, eligibility, business values, links and language. They record permission and withdrawal, keep the original intent and enforce expiry on redemption.
- HodeConnect authenticates the application, authorizes senders, accepts direct content or renders an optional scoped publication, enforces technical restrictions and deadlines, and reports evidence by recipient. A product-specific field can be stored in a template definition. Its business meaning stays in the product.
- Providers attempt transport. Verified provider feedback is distinct from an inbound message written by a person. Neither authorizes an account action.
- A caller cannot assign itself a scope, route or new sender authority. Customer-controlled identities require a separate trust decision. See [decision 0021](decisions/0021-transport-boundary.md).

## Scenario register

| ID | Product or external owner | HodeConnect responsibility | Important boundary |
| --- | --- | --- | --- |
| S01 | Identity service issues a challenge and binds it to a session | Respect the authorized class and supplied expiry | The product invalidates replaced codes even if an old email arrives late. |
| S02 | Billing decides amount, currency, calendar, eligibility and overlap with merchant mail | Schedule when permitted and record cancellation outcomes | No product ledger lookup or required currency. |
| S03 | Monitoring decides when an incident changes | Deduplicate the intent and report delivery | The product owns ordering and independent emergency paging. |
| S04 | Product authorizes registration, recovery, verification or device approval | Carry product content or a published template | The product guards against link prefetch and enforces single use. |
| S05 | Product handles invitations, membership and permissions | Carry each independent notice through an authorized sender | Expired invitations and revoked permissions are checked by the product. |
| S06 | Merchant decides invoice, receipt, refund, payment, trial or cancellation notices | Preserve the authorized envelope and stable request key | Product controls document access and any correction. |
| S07 | Product determines booking, order, shipment or reminder timing | Apply supplied time bounds and cancellation | The product handles local time, supersession and changed destinations. |
| S08 | Product schedules reports, digests and exports | Deliver content and report outcomes | Product checks quiet hours, preferences and download authorization. |
| S09 | Product selects staff destination and any separate acknowledgement | Enforce sender and reply profile permissions | Product validates form input and prevents abuse. |
| S10 | Product chooses private links, assets or personalized content | Check advertised capabilities and isolate recipients | [M6-03](roadmap/phases/06-service-mail/README.md) plans independent batch items. Files currently require the development sink. |
| S11 | Product manages opt-in, topic, frequency, body link and withdrawal | [M7](roadmap/phases/07-campaigns/README.md) requires a separate commercial scope and explicit profiles | One-click headers alone do not grant that permission. |
| S12 | Campaign system chooses audience, waves, experiments and stop conditions | Isolate approved commercial traffic and report costs | No segmentation, campaign scheduling or offer validation in HodeConnect. |
| S13 | Helpdesk authenticates participants and selects a thread | [M8](roadmap/phases/08-conversations/README.md) plans scoped inbound handoff | Sender text and attachments confer no authority. |
| S14 | Mailbox operator owns staff mail and retention | Map permitted reply addresses on outbound mail | Keep the existing mailbox and MX records. |
| S15 | CRM owns inquiries, reply approval, follow-up and permission | Transport an authorized reply as a new intent | No contact acquisition or sales automation. |
| S16 | Operator selects an eligible provider and approves cutover | [M5](roadmap/phases/05-portability/README.md) plans new-intent routing and late feedback | Never transfer an uncertain handoff. |
| S17 | Operations responds to excessive use or revoked authority | Stop the affected scope, preserve evidence and account for outstanding work | Review queued items before resuming. |
| S18 | Organization considers an external service | [M9](roadmap/phases/09-external/README.md) assesses tenant isolation | No public onboarding. |
| S19 | Teams exercise local previews and recovery | Synthetic data and offline sink by default | A provider sandbox requires separate approval. |
| S20 | An existing application can only submit through SMTP | Evaluate a separate compatibility decision in M8-03 | CC and BCC already use REST v2. No general relay. |

## Eligibility and unsubscribe order

1. The product classifies the purpose, checks permission and decides whether to send. Its data owner reviews jurisdiction, transfers, provider terms and any applicable obligations, including [İYS guidance](https://iys.org.tr/iys/sss) where relevant. Keep brand, topic, collection evidence and withdrawal history with that owner.
2. For time-sensitive preferences, select each recipient close to submission and stop when the source is unavailable. Retain long-running schedules in the product. A frozen audience does not preserve permission.
3. HodeConnect checks the authorized profile, supported transport, envelope, applicable restrictions, technical capacity and configured quotas. Verified complaints, hard bounces and provider restrictions follow their own [enforcement scopes](engineering/workflows.md). A product opt-in cannot release them.
4. The product owns the [one-click endpoint](integrations/subscriptions.md). Record withdrawal and cancellation work durably, prevent new sends and reconcile outstanding intents. An unsubscribe from one list does not imply a general mailbox block. No recall is guaranteed after handoff.
5. Before activating any eligible route, verify the required headers in a signed controlled message. The [M7 checks](roadmap/acceptance.md#ortak-taşıma-kabulü) include concurrent withdrawal and interrupted delivery. Commercial transport stays off until [field qualification](runbooks/commercial.md).

## Inbound and human communication

An existing mailbox can receive replies through a configured reply address. The proposed inbound path separately verifies provider evidence, routes by scoped alias, isolates untrusted material and identifies redeliveries. The receiving product owns thread state, internal notes, user and staff authorization, local retention and auto-response policy. A failed handoff must preserve mailbox continuity.

## Channel boundaries

Email is the only active channel. [M6-08](roadmap/phases/06-service-mail/README.md) evaluates SMS if needed. An email failure cannot trigger another channel automatically.
