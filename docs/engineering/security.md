# Security architecture and review

**Catalog trust boundary.** [M2c](catalog.md) requires server-owned copy, allowed variables, exact sender domain and explicit locale grants. The API cannot override a brand. A worker checks the durable generation and original content before the irrevocable handoff. The [revision ledger](../../db/005.sql) permits runtime SELECT and INSERT only. Protect registry writes as deployment authority. An operator with a valid newer bundle can activate it at startup. Independent content review, artifact custody, monitored rollout, DNS proof and restore testing are still required. [Revocation procedure](../runbooks/catalog.md).

**Scope.** Internal service-to-service traffic. Local HTTP is loopback only. The existing controls reduce risk for trusted development. Enabling an externally reachable server, a production mail route or customer-controlled content requires the later gates below.

```mermaid
flowchart TD
    Client[Untrusted device] --> Backend[Product identity and business policy]
    Backend -->|Server credential| API[Private API]
    API --> Static[Registry, grant, request validation]
    Static --> Scoped[Scope and online policy in DB]
    Scoped -->|Allowed| Msg[Message or event projection]
    Scoped -->|Denied| Error[Redacted 401, 403 or 503]
    Operator[Separate operator login] -->|Expected revision and ticket| Control[Append-only controls]
    Control --> Scoped
    Control --> Gate[Claim gate]
    Msg --> Gate
    Gate -->|One committed attempt| Worker[Send worker]
    Worker -->|Restricted identity| Provider[SES simulator]
    Provider --> Queue[Restricted SNS and SQS]
    Queue --> Verify[Validate source and correlate]
    Verify -->|Committed proof| Msg
    Verify -->|Unmatched| Review[Redrive and restricted review]
```

## Trust and escalation

| Actor | Present authority | Excluded authority | Production evidence |
| --- | --- | --- | --- |
| Product server | One registry scope, permitted template profiles and explicit grants | Provider settings, other applications, operator controls | Isolated workload credential, verified network client, per-key and per-origin limits. |
| API and worker | Currently share runtime DB grants and a master secret. API does not need AWS credentials in split mode. | Runtime cannot append control entries. | Separate send, intake, admission and read roles, KMS policy, deny-by-default egress and role-level integration tests. |
| Operator | List key IDs, pause service, resume it or deny a key under the selected scope | No message table access or control history edits with documented grants | Individual short-lived authentication with MFA, ticket approval, scope authorization, audited break-glass and second-person restoration. |
| Database owner | Migration, backup and recovery boundary | Never a service login | Separate controlled custody, audited access, restore test, independent copy of denials and restrictions. |
| Provider | One rendered recipient per attempt | No product login authority or control writes | Approved account, region, sender, encryption and authenticated delivery source. |

A single scoped key may have multiple rights. Deny absent rights. An authorized writer with the exact original request and intent key can recover that receipt. Use an opaque identifier in `reference`. Even readers never need a recipient search. [RLS](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) uses a transaction-local setting provided by trusted service code. It protects against accidental cross-scope reads. A holder of the DB credential can set that context and requires privileged incident handling.

## Review by failure mode

| Exposure | Local response | Open proof and owner |
| --- | --- | --- |
| Credential disclosure or reuse | Random 32-byte server token, stored verifier, fixed scope, expiry and [online revocation](../runbooks/access.md). No capability to re-enable the same key. | M2-05 platform provisions automatic rotation, workload authentication, failed-auth limits and alerting. M9 reviews external ownership. |
| Cross-service data leakage | Scope from registry, transaction-local RLS, scoped IDs, foreign 404, scoped cursor validation and 400 for invalid cursors. | M2-05 security verifies all role combinations, backup and telemetry access. |
| Excess traffic and spend | Strict single-recipient JSON, 32 KiB before parsing, no arbitrary headers or provider routing, rolling limits and worker isolation by app. | M2-03 shared cost and quota controls. M2-05 bound unauthenticated traffic, connection count, slow requests and per-client concurrency. |
| Content and link misuse | Closed versioned templates, controlled origins, escaped HTML and no raw subject or HTML. Treat monitor and plan labels as trusted product inputs only. | [M2c](../roadmap/phases/02c-catalog/README.md) must verify brand, sender and template grants at discovery, admission and handoff. Review URL policy, visible text, localization, scanner behavior, asset access, attachment quarantine and abuse reporting. |
| Duplicate delivery | Transactional intent and event, one committed attempt, no replay on uncertainty. | M2-08 crash and process fencing evidence, including a stale worker resuming after a long pause. |
| False or delayed feedback | Private queue path plus expected topic, account, configuration, recipient, attempt and receipt checks. | M3 prove producer and queue policies, DLQ access and feedback silence stop. M5 validate second-provider signed callbacks independently. |
| Sensitive payloads in diagnostics | Redacted errors, no request-body logging, encrypted job payload. Metadata, references, SQL diagnostics, backup and provider copies still need controls. | M2-06 inspect redacted test traces, access entitlements, restore behavior and deletion records. |

## Production request and change flow

1. Platform terminates verified TLS at a controlled private ingress, authenticates the workload and limits source traffic before parsing. Only the intended service can reach the listener. Define trusted proxy metadata explicitly. Require verified TLS to a remote database and a managed secret source. Deny direct provider traffic from the API.
2. Bind the authenticated workload to the registered app and environment. Apply current rights, profile and domain authority on each request. Reject any inconsistent binding. On access-store outage fail closed, preserve the caller's original intent and keep independent status reporting available.
3. At dispatch recheck route verification, restrictions, budget, deadline and health immediately before committing. Use separate least-privilege credentials per account. Authenticated provider intake never grants permission to send. If the restriction feed is stale, stop that route.
4. Require a second reviewer for sensitive role expansion, release of a safety hold, post-incident resume, new provider and production activation. Record actor, scope, reason, decision and effective revision in an independently protected audit stream. This workflow is a release criterion. The local CLI records a ticket without verifying approval.

Use the [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) when reviewing ingress and telemetry. No compliance or independent security assessment is claimed.
