# Operating the API pilot

The [quick start](../README.md) uses disposable PostgreSQL, a local-only credential file and synthetic delivery. Use [the integration guide](integrations/README.md) to call it. This document describes the implemented service. [Architecture](architecture.md) and [operations](operations.md) describe the production target.

## Durable development instance

For [v2](integrations/v2.md), the managed content option requires a separate single-right management identity. Private deployments require an approved binding, matching workload, scoped plan and independent authorization. Synthetic trial requires a development sink. Real provider qualification remains open.

1. Use Node 22.18 or newer with pnpm 12.18. Install with `pnpm install --frozen-lockfile` and run `pnpm build`. Deploy the complete packaged contracts directory beside `dist`. Use [the REST v2 contract](../contracts/v2.openapi.json) for product integrations.
2. Create a private PostgreSQL 16 database. For an **empty database** run [001.sql](../db/001.sql), [002.sql](../db/002.sql), [003.sql](../db/003.sql), [004.sql](../db/004.sql), [005.sql](../db/005.sql), [006.sql](../db/006.sql), [007.sql](../db/007.sql), [008.sql](../db/008.sql), [009.sql](../db/009.sql), [010.sql](../db/010.sql), [011.sql](../db/011.sql), [012.sql](../db/012.sql), [013.sql](../db/013.sql), [014.sql](../db/014.sql) and [015.sql](../db/015.sql) in order **once each** as the migration owner in the public schema. For retained data follow [the upgrade path](engineering/delivery.md#deployment-order-through-schema-010). Use the matching release through 008, including reconciliation under the actual policy immediately after 006. Switch at 009 and [complete 010](engineering/delivery.md#schema-010--m4b-02) followed by the [ordered upgrade to 011](engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade), [service 012](engineering/delivery.md#m4e-17--upgrade-from-service-011-and-staff-004) then [013](engineering/delivery.md#m4f--service-013-and-staff-004), [014](engineering/delivery.md#m5--service-014-and-staff-004) and [015](engineering/delivery.md#m5--service-015-and-staff-004) before startup. Refresh the full grants below using the existing combined login name where applicable. Provision a separate non-owner login `hodeconnect` without administrative privileges, role inheritance, schema creation or RLS bypass. Create a separate non-owner control login with the restrictions in the [operator runbook](runbooks/access.md). Grant database connection and schema usage, then apply the following grants as the owner. The [demo harness](../scripts/local.mjs) performs the equivalent setup in its disposable database.

```sql
REVOKE UPDATE ON hm_stream FROM hodeconnect;
GRANT SELECT, INSERT, UPDATE(sequence,floor,catalog_generation,catalog_digest,payload_version,messaging_revision,messaging_pin,last_api_at,last_feed_at) ON hm_stream TO hodeconnect;
GRANT SELECT, INSERT, UPDATE, DELETE ON hm_message TO hodeconnect;
GRANT SELECT, INSERT, DELETE ON hm_event TO hodeconnect;
GRANT SELECT, INSERT ON hm_design, hm_rules TO hodeconnect;
GRANT SELECT ON hm_route, hm_route_health TO hodeconnect;
GRANT SELECT, INSERT, DELETE ON hm_webhook TO hodeconnect;
GRANT SELECT, INSERT, DELETE ON hm_submission, hm_asset TO hodeconnect;
GRANT UPDATE(state) ON hm_asset TO hodeconnect;
GRANT SELECT, INSERT ON hm_evidence, hm_suppression, hm_catalog_revision, hm_template_version, hm_template_change TO hodeconnect;
 grant select,update(opened,completed) on hm_probe to hodeconnect;
GRANT SELECT ON hm_binding, hm_control, hm_ledger, hm_delivery, hm_gate, hm_intake TO hodeconnect;
GRANT SELECT, INSERT ON hm_key TO hodeconnect;
GRANT EXECUTE ON FUNCTION hm_check, hm_trust, hm_budget,hm_publish, hm_policies, hm_window, hm_prune_usage, hm_prune_webhooks, hm_record_tls TO hodeconnect;
GRANT SELECT, INSERT ON hm_review, hm_attempt_receipt TO hodeconnect;
GRANT EXECUTE ON FUNCTION hm_safety, hm_lock_limits, hm_reserve, hm_resolve TO hodeconnect;
```

3. Prepare the application registry described below. Inject `HC_DB` (runtime PostgreSQL URI), `HC_MASTER` (stable, secret, 32 random bytes encoded as base64url) and `HC_REGISTRY` (absolute path to a protected JSON file) via the process supervisor. Keep credentials and plaintext out of the repository and console history. Use a private database connection with verified TLS for any remote test database.
4. Run `HC_MODE=api pnpm start` and `HC_MODE=worker pnpm start` with the same registry and master key. `HC_MODE=all` is the combined local sink default. The API binds to `127.0.0.1` on `HC_PORT` or 3100. No external listener, public sign-up or production route is supplied.
5. Send Authorization and X-HodeConnect-Expected-Scope. Verify the binding with `GET /v2/capabilities` before enabling a test producer. Exercise a small synthetic notification, wait for the feed and verify the receipt. Stop both processes before changing the registry. Changes take effect at startup.

## Isolated process mode

The grants above are for the combined development identity. For separate identities use the [private service runbook](runbooks/private.md) with [role grants](../db/roles.sql), one protected database file per process, versioned payload keys, mTLS, an epoch and a short route lease. The [v2 HTTP operations](application-api.md) share the same application scope checks. Client certificates and bearer tokens must identify the same registered application.

## Registry

One item defines one stable service environment. The example uses a placeholder verifier. Generate the actual token from 32 random bytes in a trusted provisioner, encode as unpadded base64url and put only the lowercase SHA-256 hex digest of **that string** in the registry. Deliver the token separately to its authorized backend. [Settings](../src/access/registry.ts) validates the file and [local setup](../scripts/local.mjs) shows generation using the built-in cryptography library.

```json
[
  {
    "organization":"hodetech","project":"relavium","app":"identity",
    "environment":"development","enabled":true,
    "messaging":{"revision":1,"managed":false,"copies":false,"schedule":false,
      "validitySeconds":600,"senders":[{"profile":"service","address":"accounts@example.org",
      "transport":"accounts","class":"identity"}]},
    "route":{"type":"sink"},
    "from":{"accounts":"accounts@example.org"},
    "credentials":[
      {"apiVersion":2,"sha256":"0000000000000000000000000000000000000000000000000000000000000000",
       "scopes":["messages.write","messages.read","events.read"],"expiresAt":"2027-03-01T00:00:00Z"}
    ]
  }
]
```


Use distinct credentials for each right on a private deployment. The combined token above is local only. Replace the expiry with a future instant and verify each workload before rotation. Follow [the access runbook](runbooks/private.md).

## Delivery and data boundaries

- [REST v2](integrations/v2.md) accepts a JSON body up to 32 KiB (544 KiB for the template library). Supply either direct content or a published template. Check sender selection, recipient visibility and timing before submission.
- Keep the intent key and serialized body together. Store each message ID from the receipt. Follow the [recovery rules](integrations/operations.md) for a lost response or cancellation. Retention is finite.
- [Admission](../src/messaging/submission.ts), recipient jobs and events share a transaction. Application quotas are optional. Provider capacity and dispatch controls still apply.
- Keep payloads, credentials and addresses out of telemetry. Use [scoped delivery and event recovery](integrations/events.md) with separate read rights.

## SES staging tests

Use [the offline provider drill](runbooks/ses.md#local-rehearsal) for transport checks. The interactive environment uses a synthetic sink. Only a qualified and authorized [production route](runbooks/private.md#m4e-17--product-activation) can send real product mail.

## Evidence and limits

`pnpm test` compiles the code and runs [integration tests](../test/messaging.test.ts) on disposable PostgreSQL with the runtime grants. The suite exercises real loopback HTTP, concurrent requests, service isolation, cancellation, deadlines, throttling, replay, crash-state recovery, event ordering, cursor expiry and local AWS fixtures. Recovery tests also kill actual child processes. Run `pnpm drill:restore` separately for [isolated restore](runbooks/recovery.md). [Mixed synthetic load](engineering/performance.md) exercises the sink. AWS access, DNS, inbox delivery and real capacity remain unqualified.

For independent schema checks use `python3 checks/contract.py` with PyYAML, openapi-spec-validator, jsonschema[format] and markdown-it-py. The optional [console check](../checks/console.py) uses Python Playwright and Chromium separately. The offline prototype has no access to the service.

Before first real traffic complete the prerequisites in [M2–M4](roadmap/README.md), including private authenticated transport, auditable revocation, secret lifecycle, budget and quota enforcement, reliable alarms, backup recovery, real feedback tests and explicit release approval. The development pilot cannot authorize production. Only the separately reviewed [isolated canary](runbooks/rollout.md) accepts a constrained production profile. That release remains closed.

**Optional local diagnostics.** See [the observability runbook](runbooks/observability.md) for the private health listener, protected scrape endpoint and synthetic lab. No telemetry route is part of `/v2`.
