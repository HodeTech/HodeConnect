# M0 · Deployment decisions

**23 December 2026.** [UptimeFinch](review.md) and [Relavium](relavium.md) evidence uses the historical filenames at the pinned revisions. Owner decisions remain open.

**Product requirements** · [Identity and billing inventory](../../relavium.md) · [Monitoring candidate](../../uptimefinch.md) · [Common application standard](../../../integrations/README.md).

**Entry.** HodeTech products first. Three to four projects are expected. Monthly traffic, outage tolerance and the first signed-up owner are unknown. Synthetic work can proceed. Do not turn examples into policy.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M0-01 | active | Product owner signs a notification inventory with a recovery path per producer. Review the Relavium contract candidates offline. | T01, T03, T17, T29, T30, T31 | [Relavium inventory review](relavium.md) |
| M0-02 | active | Platform and finance approve peak rates, cost caps, service objectives and alerts | T11, T16 | [Review and measurements](review.md) |
| M0-03 | active | Security and data owners decide permitted content, hosting, provider and storage lifetimes with evidence tied to a revision | T09, T12 | [Decision record](decisions.md) |
| M0-04 | active | Operations assigns primary, backup, incident channel and recovery objectives | T15, T17 | [Decision record](decisions.md) |
| M0-05 | local | Review six product responsibilities and define a repeatable onboarding path | T03, T05, T09, T32 | [Boundary review](product-boundaries.md) |

[M2c ürün hazırlığı](../02c-catalog/README.md) için ilk adayın içerik sahibini, marka ve alan adı sorumlusunu, dil desteğini ve geri alma yetkisini kaydet.

The [delegated review](review.md) covers M0-01 through M0-04. UptimeFinch is on hold for integration. Keep only synthetic examples. The [UptimeFinch candidate and two-step evidence](decisions.md) supplement the M0-01 Relavium inventory. The two implementation steps are locally verified. Owner decisions remain active.

The [channel decision](../../../decisions/0012-message-channels.md) keeps today's product boundary at email. Require a separate scope and cost decision before adding SMS.

## Decision form

Copy this table to a dated record for each candidate. Keep named people and sensitive infrastructure references in an access-controlled register. Link its reference, decision date, reviewer and renewal date here.

| Decision | Starting point | Evidence needed |
| --- | --- | --- |
| First customer and use case | Internal, non-critical, opted-in notification. Select an eligible [candidate](../../../integrations/README.md). Keep the recorded renewal exclusion for the first M4 test. The product owner qualifies the workflow independently. | Named product owner verifies eligibility, source of truth, localization, duplicate prevention, manual fallback and prior sender. |
| Sending authority | SES first. [Regional access granted on the existing test account](../03-ses/qualification.md#production-access-granted). No production binding. | Region, data flows, verified subdomain owner, reply mailbox, configuration scope, provider limits and cost plan. Identify independent paging path and any required account separation. |
| Workload | Initial owner estimate 50–100 messages/day across both products. No measured peak. | Per service, typical and launch requests/second, concurrent writers, delay tolerance, daily recipients, bytes, budget currency and monthly cap. Include retries and campaign overlap. |
| Data | Synthetic only | Jurisdictions, processors, purposes, consent records, challenge handling, key custody, backup retention, deletion and incident escalation. |
| Continuity | No agreed SLA | Choose maximum service interruption and tolerable data loss separately. Sign duration and error thresholds for the pilot. Record who can stop and reopen a route. |
| Build or buy | Campaigns, support mail and SMTP deferred | Identify incumbent mailbox or CRM, vendor restrictions, need for inbound routing and switch criteria. |

**Exit.** All four records have owners, approvals and no unresolved production input. **Stop.** Unresolved data handling or budget keeps real traffic closed. Scope changes return to this form before a new traffic class is introduced.

[Phase tracker](../../README.md)

**25 Aralık 2026 · M4d-13.** [Ürünlerden önce yönetim kurulumu ve üretim geçişi](../04d-application-access/production.md). Sahada etkinleştirme açık.
