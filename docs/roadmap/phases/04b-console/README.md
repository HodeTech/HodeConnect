# M4b · Operator experience and reporting

**Entry.** M4 provides a real ledger, authorization boundaries and reporting requirements. Retain headless operating controls.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M4b-01 | planned | Design redacted project, sender, application, provider and message views with scoped staff login, MFA, least privilege and reasoned actions. Verify role denials and rotation. | T09 | [Access matrix](../../../operations.md) |
| M4b-02 | planned | Analytics derives idempotent cohorts from the ledger. Distinguish UTC event time, receipt time, missing data, zero denominators and corrections. Reconcile costs by currency to provider invoices. | T13 | [Metric rules](../../../operations.md) |
| M4b-03 | planned | UX and operations test keyboard flow, localizations, mobile layout, empty, stale and denied states, explicit app confirmation and independent console failure. | T09, T13 | [Usability tests](../../../engineering/experience.md) |

**Exit.** A scoped operator explains delayed delivery and cost without revealing content. Totals match ledger fixtures including later complaints. Audit records identify each change.

**Stop and recovery.** Disable writes and roll back the read model. Keep the API, subscriber cursors and private operational controls independent.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
