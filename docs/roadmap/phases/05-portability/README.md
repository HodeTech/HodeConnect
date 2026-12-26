# M5 · Provider portability

**Entry.** Adapter fixtures may start after M2. A live change requires M4 evidence, budget, eligible recipient audience and approval for the new processor.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M5-01 | planned | Implement Zoho CPaaS behind ProviderPort. Check regional settings, consent, content retention, declared capability, error classification and supported categories. | T19 | [Provider comparison](../../../providers.md) |
| M5-02 | planned | Verify original webhook representation, signing identity, time window, bounded batch parsing, replay detection, credential overlap and destination isolation. Run the common fake-provider suite. | T08, T10 | [Intake policy](../../../engineering/security.md) |
| M5-03 | planned | Qualify the [M4d-08 versioned route and mapping history](../04d-application-access/providers.md) against the second real provider. Preflight holds and templates, migrate only new intents, compare small independent cohorts and ingest late evidence from the old route. | T18, T19 | [Binding contract](../../../runbooks/ses-qualification.md) |

**Exit.** Record a planned cutover and reversal on an approved test audience, a late former-provider bounce, evidence continuity and zero duplicate handoffs.

**Stop and recovery.** Return future admissions to the last eligible binding. Preserve old credentials for intake only and drain or adjudicate all pinned work.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
