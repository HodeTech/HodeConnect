# Provider selection and changeover

**29 December 2026 · [Commercial transport](runbooks/commercial.md).** A dedicated commercial binding requires a separately qualified SES production route. The local sink is synthetic. Do not switch commercial traffic to a service profile, a second provider or a test route.

**27 December 2026 · [M5 implementation](roadmap/phases/05-portability/README.md).** The platform owns provider selection for each approved binding. Products choose an authorized sender and supply direct content or their scoped template. The product owns business eligibility and recipient permission. The adapter never asks for a product-specific template ID or preference store. An administrator links approved accounts under **Applications → Providers**. The most specific choice wins, from the address within its profile to the profile to the application default. Provider tests have their own restricted identity. Production keeps the signed SES binding and adds an optional scoped Zoho Agent. Only qualified sender capabilities are eligible. See [setup and rollback](runbooks/zoho.md). The second live route remains unqualified.

**25 December 2026 · [M4d proposal](roadmap/phases/04d-application-access/providers.md).** Keep sending identity records distinct from application routing. Qualify both providers before selecting between them without DNS edits. [M5](roadmap/phases/05-portability/README.md) owns the second live adapter.

**Recommendation, 21 December 2026.** Use Amazon SES v2 over HTTPS as the first live adapter after qualification. Prove portability with a local fake first and Zoho CPaaS as the second independent implementation. An operator may assign a different qualified route without changing the product API.

**Historical status on 22 December 2026.** For the subsequent regional approval see [25 December evidence](roadmap/phases/03-ses/qualification.md#production-access-granted). [Stockholm staging](roadmap/phases/03-ses/qualification.md#stockholm-staging) has two verified SES domains and separate feedback resources. Runtime access, an approved tariff, reply handling and delivery tests remain open.

## Why start with SES?

For one small application a dashboard, trial credit and one API token can make Zoho attractive. With four projects the shared service can perform sender verification, feedback processing, retry control and per-project reporting once. The [existing Stockholm account now has production access](roadmap/phases/03-ses/qualification.md#production-access-granted). Recheck approval for the actual isolated account and region, plus reputation and quotas. The engineering cost of HodeConnect can exceed the transport savings. Central access control and a stable contract are the reasons to build it.

| Combined monthly recipients | SES Essentials | SES à la carte, send only | Zoho paid credits consumed |
| ---: | ---: | ---: | ---: |
| 10,000 | $1.60 | $1.00 | $2.50 |
| 50,000 | $8.00 | $5.00 | $12.50 |
| 100,000 | $16.00 | $10.00 | $25.00 |
| 500,000 | $80.00 | $50.00 | $125.00 |

USD planning figures exclude tax, credits, attachments, data transfer, queueing, logs, hosting, staffing and optional features. [SES pricing](https://aws.amazon.com/ses/pricing/) lists $0.16 per thousand in the first Essentials tier, with SES deliverability tooling, and $0.10 for basic outbound à la carte. Confirm the effective plan per account and region. At 10,000, switching to send-only saves $0.60 before optional monitoring. [Zoho CPaaS](https://www.zoho.com/cpaas/pricing.html) uses 10,000-recipient credits at a reference US price of $2.50, with a free first credit and six-month credit lifetime. Cash purchases and consumption belong to separate reports. For 1,000 recipients a month, a paid credit can expire before full use. Recheck checkout terms before spending.

## One internal port

[ProviderPort](../contracts/provider.ts) is implemented by the [offline sink](../src/delivery/sink.ts), [SES adapter](../src/delivery/ses/send.ts) and [Zoho candidate](../src/delivery/zoho/send.ts). [M5 qualification](runbooks/zoho.md) remains offline. The [pilot guide](pilot.md) distinguishes tested behavior from the deployment plan below. A provider factory binds one adapter to an immutable route revision and obtains a short-lived or rotated credential from an authorized secret store. Keep credentials out of jobs. The route maps application, environment, verified sender and purpose to an account, region, optional tenant, event configuration and transport policy.

| Step | Amazon SES | Zoho CPaaS |
| --- | --- | --- |
| Identity | Verified regional domain, scoped sender, configuration set, optional SES tenant | Verified domain assigned to a project Agent with its own email key |
| Submit | [SendEmail](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html) v2 with Simple body, FromEmailAddress, Destination.ToAddresses, ReplyToAddresses and ConfigurationSetName | [Send Email](https://www.zoho.com/cpaas/help/api/email-sending.html) with from, to, reply_to, subject, textbody and htmlbody |
| Correlate | EmailTags carrying opaque attempt ID, MessageId receipt | client_reference carrying opaque attempt ID, request_id receipt |
| Feedback | Private event destination through SNS and an authorized SQS queue | Authenticated public HTTPS endpoint dedicated to that Agent |
| Pilot scope | Transactional, authentication and opted-in service alerts after review | Transactional only, separately verify each use case |
| Missing outcome | Correlate verified events and available provider evidence | Same rule, independent of the provider |
| Test | [SES mailbox simulator](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html) | [Separate sandbox Agent](https://www.zoho.com/cpaas/help/agent-sandbox.html) |

A tag, client reference or message ID identifies an attempt. Never infer server-side deduplication or authoritative lookup from its existence. Default provider deduplication to null and lookup to unsupported until conformance evidence exists. Map provider errors to the narrow reasons in the port. Any uncaught exception after ownership of a handoff is ambiguous. Never expose vendor types, raw messages or tokens to product code.

Discovery maintains a signed-off capability record per route revision. Check permitted transport class, supported formats, size, region, tracking controls, feedback authentication, privacy, rate limits and available budget. Reject or hold a route that lacks a required feature. Never drop an attachment or unsubscribe header to make a route fit. Leave provider-managed templates disabled in the pilot. The same localized snapshot should render identically before transport. No features outside the declared port until a reviewed extension.

## First installation on Amazon SES

| Step | Work | Required evidence |
| --- | --- | --- |
| 1. Scope | Pick a permitted region, for example [Frankfurt](https://docs.aws.amazon.com/general/latest/gr/ses.html) for an approved EU workload. Establish separate test and production accounts or demonstrably isolated roles, budgets and resources. Check data processing terms and external destinations. | Account owner, effective tariff, deployment and data-flow approval, daily and burst quota. |
| 2. Verify | Add one controlled subdomain such as notify.example.com as a [regional identity](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html). Publish the supplied Easy DKIM records. Use a distinct [custom MAIL FROM](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html) label for its MX and SPF records. Preserve staff mailbox MX and maintain one SPF policy per hostname. | M3 compares regional verification, DNS and [DMARC alignment](https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dmarc.html) prerequisites against the approved route. Preserve reply routing. M4 needs actual header and mailbox evidence. |
| 3. Authorize | Grant the dispatch identity the minimum [SES permissions](https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html) for the intended From identity, route and configuration. Include the [separate tracking override grant](runbooks/ses.md#tracking-permission) in both the role and any session policy. Use the official SDK credential chain with short-lived roles where available. Deploy the send worker behind the permitted outbound path. | A sibling sender and management actions fail. Rotation works. No keys in clients or operator pages. |
| 4. Collect evidence | Create [configuration sets and event destinations](https://docs.aws.amazon.com/ses/latest/dg/monitor-using-event-publishing.html) for sends, delivery, delays, bounces, complaints, rejects and rendering failures. Use a restricted [SNS to SQS subscription](https://docs.aws.amazon.com/sns/latest/dg/subscribe-sqs-queue-to-sns-topic.html) with a dead-letter queue. Restrict the topic publisher and queue source to the intended accounts and resources. | Authenticated consumer polls the expected queue, checks expected topic and region, commits before deletion and verifies redelivery. Disable tracking both in [VDM](https://docs.aws.amazon.com/ses/latest/dg/vdm-settings.html) and [event destinations](https://docs.aws.amazon.com/ses/latest/dg/event-destinations-manage.html). |
| 5. Qualify | Exercise simulator success, bounce and complaint in an approved test environment. Check [provider suppressions](https://docs.aws.amazon.com/ses/latest/dg/sending-email-suppression-list.html). Reconcile into HodeConnect. Simulated bounces do not establish actual provider list behavior. | A duplicate event causes one restriction. Malformed or foreign events have no effect. Confirm independent alert coverage. |
| 6. Obtain permission | The regional [sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) starts with verified recipients or simulator, 200 messages per 24 hours and one per second. Submit the true use case, site, source of recipients and feedback process to AWS. Verify the granted limits separately. | Record the regional decision, actual rate and daily limits. Pending or denied access keeps real recipients closed. The [mailbox simulator](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html) is billed and rate limited even in the sandbox. It does not consume the rolling daily sending quota. |
| 7. Launch in M4 | Send to approved test recipients at low volume. Examine actual authentication headers, correct From and Reply-To, event delays and sender complaints. Rehearse pause and return to the previous route. | Release owner approves one app and a measured ceiling. Review quotas, costs and reputation regularly. |

**Isolation.** Configuration sets separate policy and reporting. They do not remove shared account limits. Evaluate [SES tenants](https://docs.aws.amazon.com/ses/latest/dg/tenants.html) for separate reputation monitoring and suppression scopes, with additional pricing where applicable. Move critical traffic to separate accounts if independent quotas or administrative boundaries are required. Never provision extra accounts to work around provider decisions.

## Qualifying Zoho

Complete [business validation and domain verification](https://www.zoho.com/cpaas/help/getting-started.html). Bind one [Agent](https://www.zoho.com/cpaas/help/agents.html) per isolated workload and the correct regional endpoint. Use separate [email credentials](https://www.zoho.com/cpaas/help/api/api-authentication.html). Confirm the current API version with the account. Keep SMTP as a future legacy integration. Verify costs, credit expiry, vendor content retention and the ability to disable tracking and saved content before admitting authentication messages.

Require the [webhook authentication key and producer signature](https://www.zoho.com/cpaas/help/webhooks.html). Verify the prescribed signed representation against the original request using maintained libraries, check timestamp tolerance, reject replay, bound the envelope and split batches deterministically. Track webhook_request_id separately from the email receipt. Validate agent ownership and each item before applying facts. Test rotation with a bounded key overlap. Use fake events until the actual signature and correlation fixtures have passed.

## Switching without duplicate mail

The [offline rehearsal](runbooks/zoho.md#yerel-prova) persists one revision per development scope for the default, profiles and individual sender addresses. In that lab both adapters use the same synthetic rate and shared reservation limits. The following checklist applies to a future authorized live switch.

1. Create a disabled candidate binding. Re-verify each domain, sender, permission, quota, privacy rule, encoded message size and feedback endpoint. Reconcile applicable suppressions. Products recheck recipient eligibility before submission and cancel affected queued intents. Keep consent records in the product. Do not transfer content from past mail.
2. Render and map synthetic examples on both adapters with network disabled. Compare text, visible links, locale, recipient and headers. Never mirror a real recipient to two providers.
3. Approve a route revision with an effective time and rollback reference. Pilot on an approved test audience, then a bounded share of **new** intents. Keep one sticky route per admitted message. Compare acceptance, hard bounces, complaints, missing events, latency, cost and sample sizes by cohort.
4. Stop on unexpected recipients, authentication failure, tracking changes, missing feedback or excessive delays. Restore the prior verified route for new work. Pause both if safety is uncertain. Keep old ingestion active through the late-event window.
5. Drain existing jobs on their frozen binding if still safe. Otherwise stop and reconcile those jobs. Preserve the original deadlines, IDs and complete attempt history. Never rebind existing work on cutover or reversal.
6. Reconcile old reservations, late suppressions and invoices. Disable outbound access first. Retire event credentials only when the provider's feedback window and internal retention allow. Keep provider-neutral restrictions across migration.

No automatic cross-provider fallback. Only new intents can use a changed binding. Revisit [the transport decision](decisions/0021-transport-boundary.md) before proposing any exception.
