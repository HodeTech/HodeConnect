# M2-02 · Quota query and retry timing

**22 December 2026 · local evidence · T02, T11 and T16.** The previous admission query counted a whole hour of service traffic while holding the application's stream lock. A throttled client always waited 60 or 3600 seconds, even when the window would reopen sooner.

## Implementation

[limits.ts](../../../../src/storage/limits.ts) asks for the Nth newest admission in each active window using the existing `hm_admitted` and `hm_recipient` indexes. A missing row indicates available capacity. If the limit has been reached, the Nth newest row must expire before another admission can fit. Taking the later reopening time handles both limits, including a policy reduction. Round up to whole seconds with a minimum of one. The instant exactly on the older boundary falls outside the rolling window.

[Admission](../../../../src/storage/store.ts) checks replay first and serializes the quota read and insert under the same scope lock. Suppressed and subsequently cancelled admissions still count. No extra schema, cache or reset scheduler. Clients keep honoring `Retry-After` in seconds within the original deadline. Concurrent requests can consume capacity before a retry.

## Reproduction

`pnpm bench:quota` builds the service and starts a disposable PostgreSQL database with [the local harness](../../../../scripts/local.mjs). [The benchmark](../../../../scripts/quota.mjs) uses the restricted runtime role, a single transaction, one application, 60,000 synthetic admissions spaced 60 ms apart, 1,000 distinct recipient keys and one selected recipient with 60 hits. PostgreSQL statistics are refreshed. It alternates the query order, discards ten warm-ups per path, checks the expected decision and measures 100 round trips per path. Percentiles use nearest rank.

| PostgreSQL 16.15 on Docker, Node 22.23.1 | Prior p50 | New p50 | Prior p95 | New p95 |
| --- | ---: | ---: | ---: | ---: |
| 30/min, 5/recipient/hour, deny | 5.144 ms | 0.358 ms | 5.702 ms | 0.504 ms |
| 2,000/min, 100/recipient/hour, allow | 5.097 ms | 0.426 ms | 5.636 ms | 0.659 ms |

One local run, warm data, sequential queries, no competing writers. These values describe the SQL round trip only. They establish neither API throughput nor an SLA. Queue age, database lock time, a large table with dead tuples and multi-service saturation still need [M2-07](../../../engineering/performance.md).

**Verification.** [M2-02 tests](../../../../test/api.test.ts) check the last fractional second, overlap of both windows, a matching replay, exact reopening at 60 and 3600 seconds and six concurrent requests competing for one slot.

**Rollback.** Restore the previous counting query in the current access-controlled binary. Keep replay order, transaction boundaries and the 429 response contract. No data conversion or replay is necessary.

[Phase](README.md)
