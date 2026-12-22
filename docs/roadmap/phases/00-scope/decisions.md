# M0-01, M0-02, M0-03, M0-04 · UptimeFinch decision record

22 December 2026 · Local development criteria on 2de3f3e and the changes implementing [0006](../../../decisions/0006-handoff.md) and [0007](../../../decisions/0007-qualification.md). Reopen before a different class, provider, destination or environment and review on 22 January 2027. No signed register, budget, domain or human rota was supplied. The responsible roles below must record those references separately before acceptance.

| Task | Local decision and verification | Required release evidence |
| --- | --- | --- |
| M0-01 | [UptimeFinch notifier](../../../integrations/monitoring.md) owns opt-in, state, language and one outbox intent per transition and recipient. Optional internal status update only, 15 minutes maximum, no schedule or replies. Prior sender remains authoritative until explicit cutover. Use status page and independent incident channel during failure. [Relavium](relavium.md) and sample billing are test clients. | Product and content owners sign the inventory, cancellation and manual fallback, previous sender stop, TR/EN copy and approved brand. Platform verifies domain and rollback authority. |
| M0-02 | Four synthetic scopes, one writer each, normal 1/s, peak 2/s per scope, overload 4/s per scope, bounded bursts then drain. Authentication p95 ready to dispatch ≤2 s, admission p95 ≤250 ms and p99 ≤750 ms. Candidate availability 99.9%, feedback p95 ≤60 s. Warn at 80% utilization. No paid calls. Exercise integer USD fixture caps, one recipient and 128 KiB encoded ceiling. | Platform and finance approve measured daily volume, tariff, currency, monthly cap, peak including retries, delay tolerance, error budget and monitoring cost. |
| M0-03 | Local Docker and sink only. No cloud, real addresses, payment data, commercial copy or inbound mail. Synthetic variables encrypted until settlement or expiry cleanup. Seven days feed, 30 days resolved metadata, restricted unresolved evidence. Destroy lab storage after exercise. | Security and data owners approve region, sender domain control, processors, permission lifecycle, key custody, incident response, backup deletion and unresolved exceptions. |
| M0-04 | Platform on call leads, operations backup. Local independent receiver for rehearsal. Freeze on any duplicate or unaccounted gap. Test objective ≤15 minutes to safe isolated read, zero unaccounted intents before dispatch. Reconcile every gap before reopening. | Named primary and backup, independent channel and escalation, RTO and RPO by service, exercise time, second-person recovery authorization. |

[Updated decisions for all seven tasks](review.md) limit the UptimeFinch candidate to synthetic exercises while its owner holds migration.

## Implementation and verification plan

1. M0 and M1 alignment, M2-03/04/08 and M2c. Test exact replay, last-slot races, holds across cutover, abort and process loss, review conflicts, restore content at a higher generation and verify client output. Keep the five REST operations stable. Freeze on disagreement.
2. M2-05/06/07/09 and M2b. Separate roles, enforce runtime constraints, rotate keys, rehearse isolated recovery and release checks. Exercise signals, dashboards, load, interruption and independent notification. Preserve the original ledger on rollback.

Each group runs [the delivery checks](../../../engineering/delivery.md) and two fresh review rounds against the committed changes. [T01–T19 and T22–T35](../../acceptance.md) distinguish applicable local evidence from future release exercises. Reject any real route until the owning gates close. [Release notes](../../../../CHANGELOG.md).

## Evidence after the two implementation steps

22 December 2026 · `development` from `2de3f3e`. The two code steps each received two fresh, independent agent review rounds. Engineering review does not authorize a release. The [acceptance record](../../acceptance.md) links the exercised cases.

| Step | Implementation | First review corrections | Second review corrections | Main evidence |
| --- | --- | --- | --- | --- |
| Product contract, accounting, process interruption and catalog | `362f33b` | `07cd74d` | `9ec8dde` | [Process and client](../01-rest/implementation.md), [handoff](../02-hardening/handoff.md), [content and rollback](../02c-catalog/qualification.md) |
| Private execution, observability, load, recovery and release | `7a5e8c3` | `b3eddc8` | `5bb9c45` | [Operations](../02-hardening/operations.md), [incident exercise](../02b-observability/implementation.md), [load data](../../../engineering/performance.md) |

- **M0-01.** The local UptimeFinch and Relavium examples delivered to the sink. The sample renewal was cancelled. Six bilingual previews at 320, 375 and 1024 pixels passed the horizontal overflow check in offline Chromium 161.0.8219.4. This was a temporary manual browser exercise. Its runner and artifacts are outside this checkout. Product, sender, brand and client approval remain required.
- **M0-02.** Four synthetic scopes met the proposed peak in the pre-review full run. At twice the peak, protecting authentication reduced throughput for other classes. The later paired trial measured the tradeoff in two projects. Keep real rates and cost ceilings unset until the target workload and tariff are verified. The short cold-start exception and the 24-hour soak remain open qualification items.
- **M0-03.** Role separation, key migration, trace checks and isolated recovery used generated values. The historical step 2 build at `5bb9c45` passed 89 tests and local release verification of 86 lock records with nine rejected cases. Package SHA-256 was `38a550bfa2943a0d1578ca86bf71601c875def45a4cc005d44a399f60c69f47f`. Both keys were temporary. The later PR baseline `8fe8da5` passed 92 tests. Use [the PR follow-up](../02-hardening/operations.md) for subsequent changes. The historical digest does not identify those builds. No real customer data, provider delivery or hosted release occurred.
- **M0-04.** The outage run preserved process liveness, closed readiness and recovered after database restart. Monitoring detected the simultaneous monitoring-server outage through an independent local process. The restore met the synthetic safe-read target and stayed frozen for dispatch. No real human response, off-host failover, safe dispatch time or operational authorization is inferred.

Keep the prior sender authoritative, with provider traffic blocked. Revisit the [decision form](README.md) and review the release-specific archive, keys, backup retention, operators, on-call escalation and limits before opening M3. A release must use the [migration sequence](../../../engineering/delivery.md) and a compatible forward repair on rollback.
