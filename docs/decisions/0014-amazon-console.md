# 0014 · Operator-confirmed SES mailbox tests from the local console

23 December 2026 · M3-02, M3-03, M4b-01, M4b-02 · Extends [0009](0009-test-recipients.md) and preserves the [rollout gates](0013-controlled-release.md).

## Decision

Use `pnpm dev` for a private single-user Stockholm test installation. Keep the offline commands and CI independent of AWS. Startup failures stop the installation. An automatic fallback to a sink could mislead an operator about actual delivery. A shared background worker could dispatch older jobs without fresh confirmation.

The [supervisor](../../scripts/amazon/start.mjs) validates the private configuration against its local digest, checks the existing AWS deployment and obtains two temporary sessions with restrictive session policies. A local digest detects changes and cannot establish human approval. Recheck account and deployment before renewing a short database lease. The API and staff process receive no AWS credentials. The browser receives a temporary console capability. The loopback proxy holds the workload certificate and application token and only exposes the six application operations. There is no browser-selected endpoint, role or provider.

Bind one private PostgreSQL installation to the reviewed configuration and container. Keep the ledger, holds, suppression and controls across runs. The console presents the final recipient after request preparation. Only a confirmed submission for the approved mailbox may nominate its returned message ID to the worker. An old queue, a restarted service or a status read cannot nominate a message. Retain the existing database checks at claim and immediately before handoff. The UI confirmation protects against accidental use. The local account, browser and Docker host must be trusted.

## Limits and recovery

One non-login alert template, one source, one exact recipient, one in-flight attempt and at most ten attempts in a rolling day. No copies, autonomous retries, production profiles or template management. An expired lease, missing intake heartbeat, outstanding handoff, review or adverse delivery blocks further sends. Keep the original intake path and database for late feedback. Stop the test and revoke the cloud grant for a durable stop. See the [runbook](../runbooks/amazon.md).

The supervisor owns both application startup and local lease renewal. Passwords and TOTP seeds for local staff are issued together. These controls do not supply independent production authorization. Cloud deployment changes, subscriber qualification, real invoices, external staff identity and rollout decisions remain separately reviewed.
