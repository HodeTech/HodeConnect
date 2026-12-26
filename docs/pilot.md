# Operating the API pilot

The [quick start](../README.md) uses disposable PostgreSQL, a local-only credential file and synthetic delivery. Use [the integration guide](integration.md) to call it. This document describes the implemented service. [Architecture](architecture.md) and [operations](operations.md) describe the production target.

For v1 [template administration](integrations/template-library.md), configure a separate expiring credential with only `templates.manage` on a development sink with a catalog. The regular application credential cannot edit content. Import and verify the reviewed registry before enabling writes.

## Durable development instance

For [v2](integrations/v2.md), the managed content option requires a separate single-right management identity. Private deployments require an approved binding, matching workload, scoped plan and independent authorization. Synthetic trial requires a development sink. Real provider qualification remains open.

1. Use Node 22.18 or newer with pnpm 12.18. Install with `pnpm install --frozen-lockfile` and run `pnpm build`. Keep `package.json`, `contracts/openapi.yaml` and `contracts/templates.openapi.yaml` beside the `dist` directory. The two OpenAPI files supply the request validators.
2. Create a private PostgreSQL 16 database. For an **empty database** run [001.sql](../db/001.sql), [002.sql](../db/002.sql), [003.sql](../db/003.sql), [004.sql](../db/004.sql), [005.sql](../db/005.sql), [006.sql](../db/006.sql), [007.sql](../db/007.sql), [008.sql](../db/008.sql), [009.sql](../db/009.sql), [010.sql](../db/010.sql), [011.sql](../db/011.sql) and [012.sql](../db/012.sql) in order **once each** as the migration owner in the public schema. For retained data follow [the upgrade path](engineering/delivery.md#deployment-order-through-schema-010). Use the matching release through 008, including reconciliation under the actual policy immediately after 006. Switch at 009 and [complete 010](engineering/delivery.md#schema-010--m4b-02) followed by the [ordered upgrade to 011](engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) and [service 012](engineering/delivery.md#m4e-17--upgrade-from-service-011-and-staff-004) before startup. Refresh the full grants below using the existing combined login name where applicable. Provision a separate non-owner login `hodeconnect` without administrative privileges, role inheritance, schema creation or RLS bypass. Create a separate non-owner control login with the restrictions in the [operator runbook](runbooks/access.md). Grant database connection and schema usage, then apply the following grants as the owner. The [demo harness](../scripts/local.mjs) performs the equivalent setup in its disposable database.

```sql
REVOKE UPDATE ON hm_stream FROM hodeconnect;
GRANT SELECT, INSERT, UPDATE(sequence,floor,catalog_generation,catalog_digest,payload_version) ON hm_stream TO hodeconnect;
GRANT SELECT, INSERT, UPDATE, DELETE ON hm_message TO hodeconnect;
GRANT SELECT, INSERT, DELETE ON hm_event TO hodeconnect;
GRANT SELECT, INSERT ON hm_design, hm_rules TO hodeconnect;
GRANT SELECT, INSERT, DELETE ON hm_submission, hm_asset TO hodeconnect;
GRANT UPDATE(state) ON hm_asset TO hodeconnect;
GRANT SELECT, INSERT ON hm_evidence, hm_suppression, hm_catalog_revision, hm_template_version, hm_template_change TO hodeconnect;
 grant select,update(opened,completed) on hm_probe to hodeconnect;
GRANT SELECT ON hm_binding, hm_control, hm_ledger, hm_gate, hm_intake TO hodeconnect;
GRANT SELECT, INSERT ON hm_key TO hodeconnect;
GRANT EXECUTE ON FUNCTION hm_check, hm_trust, hm_budget,hm_publish, hm_policies, hm_window, hm_prune_usage TO hodeconnect;
GRANT SELECT, INSERT ON hm_review, hm_attempt_receipt TO hodeconnect;
GRANT EXECUTE ON FUNCTION hm_safety, hm_lock_limits, hm_reserve, hm_resolve TO hodeconnect;
```

3. Prepare the application registry described below. Inject `HC_DB` (runtime PostgreSQL URI), `HC_MASTER` (stable, secret, 32 random bytes encoded as base64url) and `HC_REGISTRY` (absolute path to a protected JSON file) via the process supervisor. Keep credentials and plaintext out of the repository and console history. Use a private database connection with verified TLS for any remote test database.
4. Run `HC_MODE=api pnpm start` and `HC_MODE=worker pnpm start` with the same registry and master key. `HC_MODE=all` is the combined local sink default. The API binds to `127.0.0.1` on `HC_PORT` or 3100. No external listener, public sign-up or production route is supplied.
5. Verify the binding with `GET /v1/capabilities` before enabling a test producer. Exercise a small synthetic notification, wait for the feed and verify the receipt. Stop both processes before changing the registry. Changes take effect at startup.

## Isolated process mode

The grants above are for the combined development identity. For separate identities use the [private service runbook](runbooks/private.md) with [role grants](../db/roles.sql), one protected database file per process, versioned payload keys, mTLS, an epoch and a short route lease. The six [HTTP operations](application-api.md) share the same application scope checks. Client certificates and bearer tokens must identify the same registered application.

## Registry

The optional per-application `catalog` follows the [server schema](engineering/catalog.md). [Example profiles](../contracts/catalog/examples.json) omit credentials. Use the [activation procedure](runbooks/catalog.md) before adding one. Stop old binaries and drain pending pilot jobs first. Once activated, use a higher generation to change the bundle or restore approved content. Deleting the field cannot disable the catalog.

One item defines one stable service environment. The example uses a placeholder verifier. Generate the actual token from 32 random bytes in a trusted provisioner, encode as unpadded base64url and put only the lowercase SHA-256 hex digest of **that string** in the registry. Deliver the token separately to its authorized backend. [Settings](../src/access/registry.ts) validates the file and [local setup](../scripts/local.mjs) shows generation using the built-in cryptography library.

```json
[
  {
    "organization":"hodetech","project":"relavium","app":"identity",
    "environment":"development","enabled":true,
    "limitPerMinute":30,"recipientLimitPerHour":5,
    "route":{"type":"sink"},
    "from":{"accounts":"accounts@example.org"},
    "credentials":[
      {"sha256":"0000000000000000000000000000000000000000000000000000000000000000",
       "scopes":["messages.write","messages.read","events.read"],"expiresAt":"2027-03-01T00:00:00Z"}
    ]
  }
]
```

- Add a second entry for billing with a distinct credential, `app=billing`, `from.billing` and `accountOrigin` set to an approved HTTPS origin without a trailing slash. Optional `support` specifies a fixed reply mailbox. The only link produced is `/billing` at that origin. Monitoring uses `from.alerts`. Each profile grants exactly one template family. Use separate apps for different sending permissions.
- Rotate by introducing another expiring credential under the same item, restarting, testing the new key and removing the old verifier with another restart. Use [online revocation](runbooks/access.md) before removing the old verifier. Only upgraded processes enforce this control. Set `enabled=false` to disable the app, restart API and workers, then verify the stop. Jobs already handed off may still deliver. Disabled entries continue cleanup and feedback intake. Never reassign a scope to another owner or remove a registry entry with outstanding work.
- New dispatches bind the used sender, template, locale, route and applicable reply or billing origin. Changes affecting that job stop dispatch. Feedback uses the separate route digest after 003. Legacy rows still require the complete old configuration. Keep the original configuration until its work and feedback have drained. Multi-revision cutover is a [later feature](providers.md). Never rotate `HC_MASTER` in place. Each initialized scope pins a key check. Loss of the secret prevents decryption, suppression lookups, intent matching and cursor validation.

## Delivery and data boundaries

- [HTTP](../src/api/http.ts) admits 32 KiB of UTF-8 JSON, no request compression, a closed schema, one primary mailbox and [optional alert copies](integration.md#uygulama-ve-kopyalar). Scope follows the verified token. Status and events omit payloads. Keep correlation identifiers opaque. Anyone with read rights can see `reference`. Public login forms must avoid revealing membership and enforce their own abuse limits. See the [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).
- [PostgreSQL row policies](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) are forced on all twenty application tables. [Store](../src/storage/store.ts) sets the scope transaction-locally, also filters queries and locks the scope stream row for mutations and event pages. Status and capabilities use read-only transactions. V1 template discovery locks the stream. V2 discovery and validation read a consistent snapshot. All enforce operator and credential checks. Mis-scoped reads are blocked under the expected runtime role. The service itself sets the scope, so a compromised database credential is a privileged incident. This model assumes trusted HodeTech backend operators. Separate identity and tenant threat reviews precede external access.
- Admission, key lookup, rolling 60-second service and 3600-second recipient limits, queue state and event append share one commit. A stream serializes work within an application. [Online controls](decisions/0001-online-controls.md) serialize operator changes against protected transactions. [Quota queries](roadmap/phases/02-hardening/quota.md) read scoped time windows. Network calls happen outside transactions. The database row doubles as the job. A due reminder can go straight from scheduled to dispatching. Each process dispatches one job at a time per service, ordered by class and due date. Load limits require measurement.
- [Vault](../src/access/vault.ts) derives separate keys by scope and purpose, protects payloads with AES-256-GCM using the message ID as associated data and uses keyed digests for the request, intent, recipient and cursor. Redacted status, reference and timestamps are plaintext. Cancellation, terminal results, unknown handoffs and acceptance clear the live payload column. A five-second sweep handles up to 100 overdue or abandoned jobs per pass. It marks abandoned dispatches unknown after 60 seconds or at deadline. Deletion can lag if workers stop. Database backups and WAL need separate expiry controls.
- Requeue a locally aborted pre-send check only after releasing its reservation. After a provider call, retry only proven throttles using bounded backoff. Allow two total attempts for authentication and three for the other templates. A crash after the dispatch commit can produce an unknown even before the network call. No automatic replay. Late correlated evidence can resolve it. A complaint overrides delivery. Hard bounces, complaints and provider suppression create service-environment holds. There is no administrative release API. Opt in at scope creation with `sharedSafety: true` for the [shared domains and caps](engineering/workflows.md). Real recipient sharing requires explicit data-owner approval.
- The sweep trims the event prefix at seven days and resolved message records at 30 days from admission. Pruning deletes at most 100 events and 100 messages per pass. Unknown, dispatching, submitted and delayed rows remain available for review. Suppression entries outlive message deletion. Define manual review, maximum retention and a deletion workflow before real data. The local sink is synthetic and can leave a submitted record if interrupted between acceptance and simulated feedback.

## SES staging tests

The [Stockholm setup record](roadmap/phases/03-ses/qualification.md#stockholm-staging) covers AWS and DNS resources. The [named mailbox route](runbooks/ses.md#named-mailbox-tests) separately requires a signed-off test address and scoped role. Keep simulator entries disabled and the local sink in use until the [operator checks](runbooks/ses.md#independent-review) and commissioning requirements are met.

The [provider adapter](../src/delivery/ses/send.ts) uses the [SES v2 SendEmail API](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html) with one SDK attempt, UTF-8 text and HTML, an opaque attempt tag and a configuration set. The simulator route accepts only the enumerated [simulator addresses](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html). A simulator run transmits data to AWS. No such run is part of the local tests.

Run [the offline rehearsal](runbooks/ses.md#local-rehearsal) with `pnpm ses:drill`. The [plan](runbooks/ses.md) supplies the separate `profile` fingerprint. Set `HC_SES_PROFILES` on private API and worker processes to the exact comma-separated set of reviewed fingerprints for all enabled SES apps. For a named test use the fingerprint from `pnpm --silent ses:test-profile` with the approved credential-free profile on standard input. Require a workload and active M2c catalog grants for each sender. This startup check preserves original intake access across profile changes.

An authorized test requires `environment=staging`, [private](runbooks/private.md) API, worker and intake processes, explicit `HC_ALLOW_SIMULATOR=yes` for simulators or `HC_ALLOW_SES_TEST=yes` for named tests in all three, a verified sender and an isolated route. Enabled SES profiles must also set `sharedSafety: true` and supply all five limits and an explicit tariff under [capacity](engineering/workflows.md). Do not enable sharing on an existing service by editing the registry. A new trust boundary requires independent data approval and migration. The following shape illustrates resource names only.

```json
{"type":"ses-simulator","region":"eu-central-1","account":"123456789012",
 "configurationSet":"test-identity","topic":"test-identity-events","queue":"test-identity-feedback"}
```

Use separate short-lived AWS roles for worker and intake. Restrict the worker to the approved sender and the intake to its queue. Keep the API free of provider credentials. Never supply AWS credentials to the product. Configure tracking off, subscribe only to approved SES events and keep SNS raw delivery disabled. Restrict the topic to the SES source and the [SQS queue policy](https://docs.aws.amazon.com/sns/latest/dg/subscribe-sqs-queue-to-sns-topic.html) to the intended topic, with a protected dead-letter queue and bounded retention. Confirm no other principal can publish directly. The consumer trusts the authenticated SQS connection and these access policies. Envelope fields alone cannot establish authenticity. There is no public SNS HTTP endpoint.

Check [SES event fields](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-contents.html) against the [documented examples](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-examples.html). The consumer checks queue, topic, account, configuration set, single destination, attempt and receipt before applying evidence. An event kind per attempt and receipt is idempotent. Acknowledgement follows persistence. Invalid or unmatched messages are left for SQS redrive. Test actual IAM, event shape, redrive and delayed feedback separately. The worker requires a current platform lease and recent healthy polling. M3 still needs independent policy, producer silence and route health evidence.

## Evidence and limits

`pnpm test` compiles the code and runs [integration tests](../test/api.test.ts) on disposable PostgreSQL with the runtime grants. The suite exercises real loopback HTTP, concurrent requests, service isolation, cancellation, deadlines, throttling, replay, crash-state recovery, event ordering, cursor expiry and local AWS fixtures. Recovery tests also kill actual child processes. Run `pnpm drill:restore` separately for [isolated restore](runbooks/recovery.md). [Mixed synthetic load](engineering/performance.md) exercises the sink. AWS access, DNS, inbox delivery and real capacity remain unqualified.

For independent schema checks use `python3 checks/contract.py` with PyYAML, openapi-spec-validator, jsonschema[format] and markdown-it-py. The optional [console check](../checks/console.py) uses Python Playwright and Chromium separately. The offline prototype has no access to the service.

Before first real traffic complete the prerequisites in [M2–M4](roadmap/README.md), including private authenticated transport, auditable revocation, secret lifecycle, budget and quota enforcement, reliable alarms, backup recovery, real feedback tests and explicit release approval. The development pilot cannot authorize production. Only the separately reviewed [isolated canary](runbooks/rollout.md) accepts a constrained production profile. That release remains closed.

**Optional local diagnostics.** See [the observability runbook](runbooks/observability.md) for the private health listener, protected scrape endpoint and synthetic lab. No telemetry route is part of `/v1`.
