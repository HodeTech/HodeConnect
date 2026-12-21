# Performance, reliability and cost

**Planning constraints.** There is no production traffic baseline or approved SLA. These are test hypotheses for three to four products. [M0](../roadmap/phases/00-scope/README.md) owns peak, budget, availability, recovery and residency decisions. The [measured query](../roadmap/phases/02-hardening/quota.md) covers one part of admission.

## Service objectives to qualify

| Indicator | Provisional target and measurement | Response |
| --- | --- | --- |
| Availability | Candidate 99.9% over 30 days for valid in-policy requests. Count unexpected 5xx, timeouts and capacity refusals below contract. Measure synthetics separately. | Around 43 minutes of monthly error budget. Stop expansion when spent. Treat unobserved intervals as unknown. |
| Admission | p95 ≤ 250 ms, p99 ≤ 750 ms from private ingress to committed reply under agreed peak. Report separately by operation, status family and service. | Break down parsing, pool acquisition, lock wait, quota and commit. Investigate p99 before increasing concurrency. |
| Authentication queue | p95 ≤ 2 seconds from ready time to dispatch commit. Alert at oldest ready age over 10 seconds or any expired queued code. | Isolate long-running classes, stop optional volume, inspect provider rate and worker capacity. |
| Feedback | p95 ≤ 60 seconds from provider event time to local commit, with a separate ingestion clock. Alert on sustained unexplained lag over five minutes. | Confirm clocks and queue source, compare accepted volume to evidence. Halt affected route if safety decisions are stale. |
| Integrity | Zero duplicate handoffs from ambiguous retries, cross-scope reads or unauthorized releases. Investigate every unresolved handoff older than two minutes. | Incident handling takes precedence over availability. A zero observation requires a valid denominator. |
| Restore | Recovery time and data-loss limits await explicit owner selection. Measure to safe read and safe dispatch separately. | Never reopen solely because servers are up. Use the [restore drill](../runbooks/recovery.md). |

Provider acceptance, receiving-server acceptance and inbox placement are distinct. Keep these separate from service uptime. Metrics above are design goals. The [local signal lab](observability.md) exercises measurements. Operational SLOs and permanent backends remain open.

## Load protocol for M2-07

1. Record revision, runtime versions, hardware, database size and indexes, pool settings, concurrent consumers, configured rates, fixture seed and injection schedule. Use the offline provider and synthetic mailboxes. Do not send an uncontrolled load to an external service.
2. Collect a cold start and ten-minute warm baseline. Run four isolated service scopes with admission, exact retries, status reads and event consumers. Compare one busy scope to four equal scopes for stream-lock contention. Record achieved rates alongside offered rates.
3. Increase to the M0 peak, then twice that peak for a bounded window. Include scheduled work becoming due at once, simultaneous login bursts, a throttled sender, slow network response and duplicate events. Verify other services' tail latency and bounded backlog. Stop if isolation, time or memory limits fail.
4. Repeat with a process killed before and after dispatch commit, interrupted feedback and database connection loss. Verify conservation of admitted IDs, hold counts, restriction ordering, cursor replay and no unintended second send. Run a 24-hour soak before committing to capacity. Include a retention boundary with an injected test clock.
5. Publish p50/p95/p99 latency, offered and achieved throughput, queue depth and oldest age, expiration, retries, pool wait, lock time, rows examined, CPU, memory, DB I/O and DLQ growth. Compare counts per class with the independent product ledger. Preserve query plans without raw recipient data.

**Sizing example.** A burst of 200 codes in 20 seconds requires at least 10 dispatches/second before retries. Sustainable capacity is bounded by the minimum of provider quota, available worker throughput, database commit throughput and approved budget rate. For a backlog of 300 jobs with capacity 15/s and arrivals 10/s, theoretical drain time is 60 seconds. If arrival rate is at least capacity, adding queue storage does not solve the delay.

**Optimization order.** Inspect the query plan, lock and connection waits before changing persistence. The current worker handles one command per app per loop, the stream lock orders event reads and bounded sweeps. Status and discovery use read-only transactions. See [measurements](../roadmap/phases/02-hardening/review.md). Measure idle polling, table churn and maintenance costs. Test bounded pruning, independent read snapshots and weighted scheduling before adding a broker. A broker must carry only job references with a recoverable ledger and a fenced handoff.

## Operational telemetry contract

Use operation, environment, bounded application identifier, traffic class, provider and result family as approved dimensions. Keep message IDs in restricted diagnostic records only. Never use address, code, reference, key, full URL or cursor as a label. Retain counts for admission, refusal, replay, attempts, outcomes, holds, feedback and cleanup lag. Each alert needs a sample size, freshness signal, owner, independent delivery path and a [runbook](../runbooks/recovery.md). Attribute total cost to provider recipients, data transfer, optional services, worker and DB capacity, storage, monitoring and support. Compare estimated versus invoiced spend by currency before raising the limit.
