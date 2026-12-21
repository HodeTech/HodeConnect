# 0001 · Serialize scope restrictions with business transactions

**Status** Implemented for the internal pilot on 22 December 2026. Applies to [M2-01](../roadmap/phases/02-hardening/access-controls.md).

**Context.** Restart-only configuration leaves staggered processes with different answers. A separate HTTP control API would also require another exposed identity boundary. The current primary database already orders jobs.

**Decision.** Append scoped instructions with an expected revision, incident reference, database identity and timestamp. Take a shared PostgreSQL transaction advisory lock on the scope before protected runtime work. Operator transactions acquire its exclusive counterpart. Use a separate policy query after lock acquisition under READ COMMITTED so a waiter sees the previous committed change. Dispatch and cancellation also use the existing stream row to serialize business mutations. All network operations happen after commit.

**Alternatives.** Polling a file is cheap but introduces an uncontrolled stale window. Caching policy revision would require invalidation and outage semantics. A remote policy service adds another availability dependency for the current four-project scale. Revisit when measured lock time or multi-region operation warrants it.

**Consequences.** Transactions begun before the operator acquires exclusivity may complete. After a successful stop no participating process can commit a new claim until a later resume. Queued jobs retain deadlines. A committed attempt may still reach the provider. Advisory hash collisions can serialize unrelated transactions, while actual authorization and all table filters compare the full scope. These locks are cooperative. A stale binary or a compromised DB administrator sits outside this guarantee.

**Operational cost.** Discovery and all successful reads require the primary. Operator status briefly holds the exclusive lock. Long transactions can time out a stop. Keep the out-of-band containment path and avoid polling the operator command for health.

**References.** PostgreSQL describes [transaction-level advisory locks](https://www.postgresql.org/docs/16/explicit-locking.html) and [read-committed snapshots](https://www.postgresql.org/docs/16/transaction-iso.html). [Recovery procedure](../runbooks/access.md) documents the actual response and limitations.
