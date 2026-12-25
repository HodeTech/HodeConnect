# 0014 · Operator-confirmed SES mailbox tests from the local console

23 December 2026 · M3-02, M3-03, M4b-01, M4b-02 · Extends [0009](0009-test-recipients.md) and preserves the [rollout gates](0013-controlled-release.md).

**Owner.** The platform operator maintains the profile and verifies shutdown with the AWS account owner. Reopen this decision on changes to recipient scope, subscription topology, account status, credential custody or deployment beyond a trusted local machine.

## Decision

Use `pnpm dev` for a private single-user Stockholm test installation. Keep the offline commands and CI independent of AWS. Startup failures stop the installation. An automatic fallback to a sink could mislead an operator about actual delivery. A shared background worker could dispatch older jobs without fresh confirmation.

The [supervisor](../../scripts/amazon/start.mjs) validates the private configuration against its local digest, checks the existing AWS deployment and obtains two temporary sessions with restrictive session policies. A local digest detects changes and cannot establish human approval. Recheck account and deployment before renewing a short database lease. The API and staff process receive no AWS credentials. The browser receives a temporary console capability. The loopback proxy holds the workload certificate and application token and only exposes the six application operations. There is no browser-selected endpoint, role or provider.

Bind one private PostgreSQL installation to the reviewed configuration and container. Keep the ledger, holds, suppression and controls across runs. The console presents the final recipient after request preparation. Only a confirmed submission for a verified sandbox recipient may nominate its returned message ID to the worker. An old queue, a restarted service or a status read cannot nominate a message. Retain the existing database checks at claim and immediately before handoff. The UI confirmation protects against accidental use. The local account, browser and Docker host must be trusted.

## Limits and recovery

The local operator requested different recipients without a fixed list. Use the dedicated `ses-sandbox` profile in Stockholm. The separate `ses-test` workflow in [0009](0009-test-recipients.md) keeps exact matches. Persistent state is bound to the profile, not an inventory of private mailboxes. Never reset a previous installation to change profiles.

The trusted operator can assume a sender role bound to the account, region, From address, TLS and SES SendEmail action. The [worker role and its session](../runbooks/ses.md#tracking-permission) separately permit disabling both tracking features over TLS in this region. Inheriting defaults could expose engagement data if those settings drift. The base role covers regional identity resources for sandbox recipient authorization. The short session restricts recipients to exact verified email addresses and only those verified domains explicitly approved for this session. The operator can narrow the individual addresses per launch without changing the reviewed database binding. Any separately approved domain remains additive. Domain approval covers all mailboxes on that domain. Keep that inventory out of the browser. The proxy checks the original snapshot and the last refresh. A newly verified identity requires a fresh session. Stop and disable the base grant before requesting production access. A sandbox status change stops renewal and blocks subsequent startup. It does not revoke the underlying role.

One non-login alert template, one source, one recipient per confirmation, one in-flight attempt and up to 200 attempts in a rolling day within the account and cost limits. No copies, autonomous retries, production profiles or template management. An expired lease, missing intake heartbeat, outstanding handoff, review or adverse delivery blocks further sends. Keep the original intake path and database for late feedback. Stop the test and revoke the cloud grant for a durable stop. See the [runbook](../runbooks/amazon.md).

The supervisor owns both application startup and local lease renewal. Passwords and TOTP seeds for local staff are issued together. These controls do not supply independent production authorization. Cloud deployment changes, subscriber qualification, real invoices, external staff identity and rollout decisions remain separately reviewed.


**24 December 2026 · PR #3.** An additional test subscriber receives the same events and must be explicitly bound for each run. Verify its custody independently. A stale preflight, an unowned session, pending audit outcome or mismatched database stops reuse. Keep the original database, archive reconciled operator decisions and review effective AWS grants separately from the temporary session. [Startup and recovery](../runbooks/amazon.md).

25 Aralık 2026 · [0017](0017-production-onboarding.md) sonrasında buradaki tarihsel `pnpm dev` komutları yalnız ayrı test hesabı için `pnpm sandbox` adını kullanır. Yerel `pnpm dev` sentetik çalışır.
