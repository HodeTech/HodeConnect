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

## Reproduce the mixed workload · M2-07 and M2b-09

Use the [local toolchain](delivery.md) and the [disposable PostgreSQL harness](../../scripts/local.mjs). The [load driver](../../scripts/load.mjs) runs the [HTTP service](../../src/api/http.ts), four writers and four [dispatch loops](../../src/delivery/worker.ts) in one Node process on loopback. They share ten database connections. All recipients use synthetic example domains and all transport calls use the local sink. A per-run nonce binds the driver to the disposable PostgreSQL server. The harness removes the database at exit. Interrupt with Ctrl+C if resources run low. An interrupted check must return a nonzero exit status and is incomplete.

| Command | Normal, peak and overload windows **per mode** | Intended use |
| --- | --- | --- |
| `pnpm bench:load` | 3 s, 3 s, 3 s | Quick check of the mix, reconciliation and output |
| `pnpm bench:load --full` | 10 min, 60 s, 30 s | Warm baseline and bounded bursts |
| `pnpm bench:load --burst 1` or `pnpm bench:load --burst 4` | Only 30 s at 16 intents/s, with one or four authentication slots | Evaluate an alternative reserve and the extra drain for optional traffic |
| `pnpm bench:load --soak` | 11 h 58 min 30 s, 60 s, 30 s | 24 hours of offered traffic across the two modes, plus drains. Budget for 346,800 messages and their events, indexes and WAL. |

Each run starts with metrics off and repeats with application metrics on. Each window uses four fresh scopes in two projects sharing senders and a provider pool. The second project uses more alerts and fewer renewals. Writers aim for [1, 2 and 4 new intents/s per scope](../roadmap/phases/00-scope/decisions.md), synchronized across scopes. Every writer rotates sign-in, incident and scheduled renewal fixtures. It submits each intent twice with one key, reads status and consumes the scoped event feed. The next iteration waits for the previous one to finish. Inspect producer lag alongside throughput to detect a slow generator.

The synthetic provider allows 12 attempts per rolling second across the four scopes, reserving one slot for authentication by default. A merged, ordered series of attempt times checks the rolling window and headroom across both projects. Millisecond ties place ordinary calls first to check that a feasible order exists. Overload must reach the unreserved limit. A dedicated burst must also occupy at least one protected slot with authentication traffic. This puts 16 new intents/s above the configured ceiling. Every sixteenth intent starting with the second receives one proven throttle. Every tenth call per scope adds 100 ms. The driver matches the admission, replay and status projections against their respective event revisions. It checks contiguous per-message revisions, delivery of every admitted ID, distinct debits by class, tariff arithmetic, release counts, an empty review queue and zero unresolved attempts against the [ledger](../decisions/0006-handoff.md). The final instrumented sample must match replay and delivery counts, per-class queue observations, UTC monthly estimates and outstanding holds. Instrumentation errors, missing counters or more than 6,000 samples fail the exercise. A producer lag of five seconds, over 256 pending IDs per writer, an unexpected status or state, a discrepancy or a drain beyond 60 seconds fails the run.

Read the JSON lines as follows.

- Each latency array gives sample count, p50, p95 and p99 in milliseconds. Admission includes the loopback reply. Queue time runs from the current due time to dispatch commit acknowledgement, including a separate sample for each retry. The driver keeps fixed histograms and discards completed IDs.
- Rates aggregate the four scopes. Admission uses the longer of the planned window and time to the last new reply. Delivery includes any extra time to the last delivery commit. `maxPending` includes scheduled jobs and events still waiting for the client to read them.
- CPU covers the Node process through final sampling. RSS and queue maxima are samples. Database size accumulates across windows. Metrics mode collects [scoped snapshots](../../src/observability/diagnostics.ts) and serializes the local registry at roughly one-second intervals for the quick check and five seconds for longer runs. `peakSeries` counts sample lines and `peakBytes` measures one uncompressed exposition. Process collectors, OTLP, external scraping, long-term storage and billing are outside this comparison.

### Local baseline · 22 December 2026

One quick run used an uncommitted step 2 working tree based on `9ec8dde` with the initial load driver, telemetry and [007 migration](../../db/007.sql), Node 22.23.1 on Apple M5 Max ARM64 with 36 GiB and PostgreSQL 16.15 in Docker. Each metrics mode admitted 84 intents, consumed 84 deliveries and reconciled 84 debits totaling 9,240 synthetic USD micro-units plus 12 releases. All six windows met the offered admission rate. The table groups queue p95 by accounts, alerts and billing in that order.

| Metrics | Admitted/s | Delivered/s including drain | Admission p95 / p99 (ms) | Queue p95 by class (ms) | Drain (ms) | Node CPU (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 4 | 2.99 | 29.8 / 34.0 | 224 / 499 / 194 | 1,018 | 285 |
| Off | 8 | 6.26 | 14.0 / 14.2 | 292 / 151 / 745 | 834 | 270 |
| Off | 16 | 9.79 | 12.7 / 13.7 | 688 / 1,579 / 2,083 | 1,902 | 469 |
| On | 4 | 3.01 | 14.3 / 15.9 | 223 / 460 / 454 | 992 | 161 |
| On | 8 | 5.15 | 11.0 / 11.3 | 297 / 206 / 888 | 1,657 | 411 |
| On | 16 | 9.87 | 13.5 / 15.2 | 318 / 1,965 / 2,004 | 1,863 | 513 |

At peak with metrics, individual scopes had admission p95 of 10.1–11.3 ms and queue p95 of 691–1,071 ms across classes. Overload pushed billing waits to about two seconds in both modes. The largest exposition had 532 series and 72,550 bytes. Sampled RSS reached 142.23 MiB. The database ended at 10.69 MiB. CPU varied in both directions. Fixed order, cold caches, retry jitter and only 12–48 admissions per window prevent assigning an overhead percentage or qualifying a sustained rate. Recheck after integration, repeat in alternating order and complete the longer runs below before setting capacity or monitoring budgets.

### Extended run and review · 22 December 2026

The initial `pnpm bench:load --full` ran during step 2 integration on the same host. That working tree contained the pre-review single-project driver later committed in `7a5e8c3`. It ran both ten-minute baselines, both one-minute peaks and both 30-second overloads. Other tests including Docker started during the run. Shared host load and fixed order confound any comparison of instrumentation cost. Results characterize that build only. Queue columns list accounts, alerts and billing.

| Metrics | Offered/s | Admitted | Releases | Delivered/s | Admission p95 / p99 (ms) | Queue p95 by class (ms) | Drain (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 4 | 2400 | 152 | 4 | 204.7 / 334.1 | 583 / 582 / 1054 | 683 |
| Off | 8 | 480 | 32 | 7.8 | 196.5 / 279.0 | 439 / 882 / 1086 | 1551 |
| Off | 16 | 480 | 32 | 9.85 | 37.1 / 79.7 | 1138 / 12239 / 30556 | 18727 |
| On | 4 | 2400 | 152 | 4 | 28.2 / 58.6 | 503 / 744 / 291 | 427 |
| On | 8 | 480 | 32 | 7.87 | 25.6 / 218.5 | 463 / 847 / 844 | 989 |
| On | 16 | 480 | 32 | 9.84 | 37.6 / 58.6 | 2546 / 10781 / 29000 | 18757 |

Each mode reconciled 3,360 debits for 369,600 synthetic USD micro-units and 216 releases. The provisional test peak had authentication p95 below 0.5 s. At twice peak one window exceeded the provisional two-second objective at 2.55 s. Billing p95 reached 30.56 s. A permanently overloaded provider cannot drain this mix. Keep non-critical work bounded and review traffic reservations before setting production rates.

After review, the two-project driver checked every rolling provider window and the exported counters in a short rerun. Peak occupancy reached 12 in each overload, with 84 deliveries and 12 releases per mode. In a historical concurrent cold run without a retained raw artifact the 12-intent metrics-on normal window reached 281 ms admission p95. This misses the 250 ms candidate goal and is too small to estimate steady-state latency. A sustained run on an isolated target, alternating order, is still required. There is no production qualification or 24-hour soak result.

### Paired overload exercise after review

Using the same two-project driver, four active writers and 12 shared attempts per rolling second, offer 16 new intents/s for 30 seconds. Exercise four reserved authentication slots first, then one. Both use the same profile mix and throttle pattern. Each row reconciled 480 delivered IDs, 32 releases and 52,800 USD micro-units. The maximum observed rolling count was 12 in all four runs. The last short rerun of the normal, peak and overload windows recorded admission p95 from 13 to 34 ms. The earlier cold-start exception remains relevant.

| Reserved slots | Metrics | Delivered/s | Admission p95 (ms) | Accounts queue wait p95 (ms) | Alerts queue wait p95 (ms) | Billing queue wait p95 (ms) | Drain (s) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Off | 9.9 | 83.0 | 1084.4 | 11157.5 | 29900.8 | 18.47 |
| 1 | On | 9.81 | 24.5 | 2057.2 | 16498.7 | 35815.4 | 18.92 |
| 4 | Off | 7.24 | 21.2 | 368.1 | 33980.4 | 45744.1 | 36.3 |
| 4 | On | 7.36 | 34.9 | 386.0 | 38600.7 | 50266.1 | 35.18 |

Four slots preserved more authentication headroom and increased the drain for other traffic. No production reserve has been selected. Keep the synthetic ceiling, bound optional traffic at the producer and size against accepted traffic classes in M0. Recheck with the approved workload on isolated hardware. These two trials use the same application code but do not control for cache state, other local tasks or retry jitter.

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

## 0.7.0 · PR 2 smoke check · 23 December 2026

M2-07 · Darwin arm64, Apple M5 Max, 36 GiB, Node 22.23.1 and disposable Docker PostgreSQL 16.15. [Load harness](../../scripts/load.mjs), four scopes, one authentication slot, three seconds per step, synthetic sink. Earlier measurements belong to their dated revisions.

| Admissions/s | Count per run | p95 / p99 ms without metrics | p95 / p99 ms with metrics |
| --- | ---: | ---: | ---: |
| 4 | 12 | 30.74 / 34.46 | 22.99 / 25.28 |
| 8 | 24 | 20.62 / 20.66 | 15.47 / 15.68 |
| 16 | 48 | 19.46 / 22.90 | 16.06 / 22.72 |

[Quota check](../../scripts/quota.mjs) measured bounded p95 at 0.549 and 0.616 ms for the two fixtures with 100 observations each. These short sequential runs catch regressions. They cannot establish a telemetry benefit, burst capacity, production latency or a sustained service level.
