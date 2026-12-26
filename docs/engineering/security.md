# Security architecture and review

**Private staff access.** [M4c-03…05](../roadmap/phases/04c-platform/access.md) defines the identity, session, revocation, employee role review, direct scoped administration and audit boundary. [Decision 0015](../decisions/0015-staff-platform.md) awaits independent review.

**Staff rehearsal.** [Separate loopback server](../runbooks/staff.md) with ephemeral sessions, independent operator and column-limited reporting connections and a server-side editor credential. The demo and [Amazon launcher](../runbooks/amazon.md) generate local staff logins. Anyone controlling the OS account can read all generated passwords and TOTP seeds and may also control Docker, the database and local AWS sessions. A staging pause survives restart. A revocation remains recorded against the named credential only. The launcher issues a different credential each time. This does not establish independent MFA or privileged audit custody. Do not forward the port or share the machine.

**Private mailbox tests.** [Decision 0009](../decisions/0009-test-recipients.md) requires a dedicated staging route, explicit startup flag, independently pinned profile and matching recipient restrictions in IAM. Treat the entire profile and AWS policies as private. The [revocation procedure](../runbooks/ses.md#named-mailbox-tests) invalidates worker authority while keeping historical delivery evidence usable.

**Application and copies.** [Decision 0010](../decisions/0010-scoped-submission.md) adds optional caller assertions. Compare the expected scope against independently provisioned configuration. `messages.write` can inspect active variable contracts through discovery. A copy-enabled edition needs independent owner review of To and CC visibility, the purpose of every blind recipient and the expansion in costs. Never copy challenges or billing data. Every recipient gets independent checks, accounting and evidence. The service cannot recall headers already delivered or prevent recipients from disclosing their copy in a reply. No live copy approval exists.

**V1 template editor.** [Decision 0011](../decisions/0011-template-library.md) limits `templates.manage` to a separate development sink credential. The caller must confirm its full scope, and existing records require a current revision to change. The API can append source and audit rows under forced RLS. The worker reads pinned source without the actor or publication history. The editor cannot add sender, variable or copy privileges. Keep sample values synthetic, protect the database and its backups, and sandbox any preview rendering. The demo proxy exposes no management calls. Independent access, retention and release review remain open.

**V2 management.** [Decision 0019](../decisions/0019-common-messaging.md) permits a dedicated `templates.manage` identity when managed content is enabled. For a private environment bind exactly one right per token to a matching workload and approved plan. Do not distribute this identity to message producers. It cannot send or select senders. The synthetic trial credential is separate, restricted to development and cannot promote files. Keep identity-provider account protection and the existing one-use login challenge controls enabled. Callback failures before successful verification cannot reliably identify a user.

**V1 catalog trust boundary.** [M2c](catalog.md) requires server-owned copy, allowed variables, exact sender domain and explicit locale grants. The API cannot override a brand. A worker checks the durable generation and original content before the irrevocable handoff. The [revision ledger](../../db/005.sql) permits runtime SELECT and INSERT only. Protect registry writes as deployment authority. An operator with a valid newer bundle can activate it at startup. Independent content review, artifact custody, monitored rollout, DNS proof and restore testing are still required. [Revocation procedure](../runbooks/catalog.md).

**SES simulator.** [Decision 0008](../decisions/0008-ses-qualification.md) adds a deployment check to the trust model below. The [review tool](../runbooks/ses.md) has no authority over a service, queue, identity or lease. API and worker compare the enabled simulator set against approved [profile fingerprints](../runbooks/private.md#simulator-startup). Assign the reviewed pins independently of the registry. Anyone who controls both can replace both. The private intake retains the old route for late proof. A failed intake or expired heartbeat blocks dispatch for that epoch. The external identity owner, alarm path and stop controller still require separate qualification.

**Local API console.** [The optional harness](../integration.md#api-konsolu) exposes six synthetic operations to local users on loopback port 3101 (3141 with `pnpm demo:portal`) for at most one demo session. Any local process can use it. Use a trusted single-user host with no port forwarding. The [proxy](../../scripts/explorer/server.ts) checks host and browser origin, requires a custom header, injects the temporary sample credential server-side and fixes the upstream to the local API. Optional [request rules](../../scripts/explorer/steps.ts) accept bounded JSON data and use only listed fields and page-local variables. The browser never evaluates user code. No remote scripts, selectable targets or real mail routes. Close the process to discard the demo. The service artifact excludes the console.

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
    Platform[Independent platform controller] -->|Short lease or explicit stop| Gate
    Verify -->|Route and epoch health| Gate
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
| Private API, worker and intake | [Distinct grants](../../db/roles.sql) and mounts. API and intake cannot read ciphertext. Only the worker reserves. Only intake records provider evidence. The disposable sink can still use one combined role. | Runtime cannot append controls or authorize a route. | Independent platform identity, KMS, network enforcement and access audit. |
| Operator | List key IDs, pause or resume delivery, deny a key or certificate, request a probe or stop the selected scope durably | No message table access or control history edits with documented grants | Individual short-lived authentication with MFA, ticket approval, scope authorization, audited break-glass and second-person restoration. |
| Database owner | Migration, backup and recovery boundary | Never a service login | Separate controlled custody, audited access, restore test, independent copy of denials and restrictions. |
| Provider | One rendered recipient per attempt | No product login authority or control writes | Approved account, region, sender, encryption and authenticated delivery source. |

A single scoped key may have multiple rights. Deny absent rights. An authorized writer with the exact original request and intent key can recover that receipt. Use an opaque identifier in `reference`. Even readers never need a recipient search. [RLS](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) uses a transaction-local setting provided by trusted service code. It protects against accidental cross-scope reads. A holder of the DB credential can set that context and requires privileged incident handling.

## Review by failure mode

| Exposure | Local response | Open proof and owner |
| --- | --- | --- |
| Credential disclosure or reuse | Random 32-byte server token, stored verifier, fixed scope, expiry and [online revocation](../runbooks/access.md). No capability to re-enable the same key. | Platform qualifies [workload identity](../runbooks/private.md), automated renewal, edge limits and alerting. M9 reviews external ownership. |
| Cross-service data leakage | Scope from registry, transaction-local RLS, scoped IDs, foreign 404, scoped cursor validation and 400 for invalid cursors. | M2-05 security verifies all role combinations, backup and telemetry access. |
| Excess traffic and spend | One primary recipient and up to four CC plus four BCC on permitted alerts, 32 KiB before parsing, no arbitrary headers or provider routing, rolling limits and worker isolation by app. | Qualify shared limits, traffic ceilings and private ingress under sustained load. |
| Content and link misuse | Closed versioned templates, controlled origins, escaped HTML and no raw subject or HTML. Treat monitor and plan labels as trusted product inputs only. | [M2c](../roadmap/phases/02c-catalog/README.md) must verify brand, sender and template grants at discovery, admission and handoff. Review URL policy, visible text, localization, scanner behavior, asset access, attachment quarantine and abuse reporting. |
| Duplicate delivery | Transactional intent and event, one committed attempt, no replay on uncertainty. | Prove infrastructure fencing after a final check, including a paused host. Local termination and epoch checks cover only the service boundary. |
| False or delayed feedback | Private queue path plus expected topic, account, configuration, recipient, attempt and receipt checks. | M3 prove producer and queue policies, DLQ access and feedback silence stop. M5 validate second-provider signed callbacks independently. |
| Sensitive payloads in diagnostics | Redacted errors, no request-body logging, encrypted job payload. Metadata, references, SQL diagnostics, backup and provider copies still need controls. | M2-06 inspect redacted test traces, access entitlements, restore behavior and deletion records. |

## Local ceilings

The [listener](../../src/api/http.ts) allows 256 connections, 8 KiB headers and 10/15 second header/request timeouts. Keep-alive sockets have a five-second idle timeout. Requests go through the application guard even after 200 uses of a socket so Node does not issue a bare 503 at a socket request limit. The [in-process guard](../../src/api/traffic.ts) bounds each immediate peer to 500 requests per fixed second and 64 active handlers. Each recognized credential gets 250 and 32 respectively. Maps hold at most 256 peers and 1,024 credentials. Saturation yields a 429 with a one-second retry hint. A loopback proxy shares one source allowance. Forwarded identity headers grant no extra capacity. Per-replica limits complement durable quotas. Apply fleet-wide controls and test the actual deployment separately.

## Production request and change flow

1. The private gateway limits source connections and forwards application TLS unchanged to the host-local listener. The [API terminates mTLS](../runbooks/private.md) and authenticates the workload with its bound credential. Forwarded headers cannot establish identity. See the [proposed network controls](../roadmap/phases/04d-application-access/infrastructure.md). Require verified TLS to a remote database and a managed secret source. Deny direct provider traffic from the API.
2. Bind the authenticated workload to the registered app and environment. Apply current rights, profile and domain authority on each request. Reject any inconsistent binding. On access-store outage fail closed, preserve the caller's original intent and keep independent status reporting available.
3. At dispatch recheck route verification, restrictions, budget, deadline and health immediately before committing. Use separate least-privilege credentials per account. Authenticated provider intake never grants permission to send. If the restriction feed is stale, stop that route.
4. Require independent review for employee-initiated role changes, release of a safety hold, post-incident resume, new provider and production activation. Record actor, scope, reason, decision and effective revision in an independently protected audit stream. An administrator may assign access directly within an authorized application under [0015](../decisions/0015-staff-platform.md). Self-assignment remains disabled. This workflow is a release criterion. The local CLI records a ticket without verifying approval.

Use the [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) when reviewing ingress and telemetry. No compliance or independent security assessment is claimed.

[Offline checks](delivery.md) use the same local Docker command as the sandbox for the Amazon exercise. A successful test does not verify cloud identity or effective IAM permissions.

## M4d access recovery

Production checks an independently provisioned Ed25519 root fingerprint, the root-approved issuer and policy, an archived request even in check mode, the short-lived signed leaf and an independent [access checkpoint](../runbooks/private.md). The publisher inserts `hm_binding` generations. A stop records the registry and all published identity pairs including overlap slots. It survives resume. Recovery pins the latest stop in `after_stop`, advances the epoch, replaces the affected identities and requires a fresh `hm_probe` for each pair. The API compares the presented certificate and credential with the live scope controls on requests. Replace trust material through a coordinated restart. No automated CRL, OCSP or hot reload is assumed.

Staff HTTPS uses HSTS. Login starts are counted per socket peer and globally across panel replicas. A TCP relay shares its source quota, so keep the gateway connection controls and independent operator available. Forwarded HTTP headers confer no identity. Expired claims remain invalid. A five-second allowance covers clock skew for future issue and authentication times. Audit failures during login and message lookups without putting tokens, authorization codes, mailboxes or content into logs.
