# HodeConnect change history

## Unreleased

- 2 January 2027 · M4g-09 · [Stage both Grafana boards before first installation](docs/roadmap/phases/04g-production/2027-01-02-m4g-09.md). An incompatible existing dashboard directory stops provisioning. Added a Linux failure test and a repeatable query benchmark that uses the system Git executable and forwards termination to the test container.

- 2 January 2027 · M4g-10 · [Start the signed two-host installer without waiting on its own CLI module](docs/roadmap/phases/04g-production/2027-01-02-m4g-10-cli.md). Rebuild and sign the new controller after checking both ledgers. No REST or database schema changes.

- 2 January 2027 · M4g-09 · [Split the private Grafana view into a platform summary and diagnostics](docs/roadmap/phases/04g-production/2027-01-02-m4g-09.md). Existing links keep their time range. Install both dashboard files together on B. No new data source, permissions or delivery API changes.

- 2 January 2027 · M4g-10 · The [roadmap validator](checks/roadmap.py) checks each linked record when a task gains [additional evidence](docs/engineering/change-template.md). Include the task, record and release notes in each push that changes shipping code or verification tools.

- 2 January 2027 · T123 and T127 · [Allow the signed empty inventory at management startup](docs/roadmap/phases/04g-production/2027-01-02-m4g-10.md). The alarm profile still rejects product wiring and leaves the REST v2 contract unchanged.

### 2 January 2027 · M4g-06 and M4g-09 independent paging

- T123 and T126 · [Restrict the alarm service to approved HTTPS destinations](docs/roadmap/phases/04g-production/hosts.md#t123--alarm-çıkışı). [Detect missing signals independently](docs/roadmap/phases/04g-production/operations.md#t126--bağımsız-alarm) and deliver minimal incident and recovery notices. Off by default. Host activation, inbox placement, alternate paging and release acceptance require separate verification. No REST, provider delivery or database changes.
- T126 · [Follow-up verification](docs/roadmap/phases/04g-production/implementation.md#m4g-06-ve-m4g-09--bağımsız-alarm) covers late incident updates, concurrent failures and bounded streaming reads. Disabling the receiver requires only the off mode. A closed group retains its transition for 48 hours.

### 1 January 2027 · M4g-10 installation package verification

- T127 · [Exercise the two-host build and archive export twice in CI](docs/roadmap/phases/04g-production/qualification.md#ci-ve-imza-sınırı) with the Docker layer cache disabled on the second pass. Run each check build in its own pinned BuildKit container on the disposable GitHub runner, normalize pair image timestamps, exclude pnpm install clocks from runtime images and run the short synthetic fleet workload. Signing, server installation and product access remain separate. No API or schema changes.

### 1 January 2027 · M4g-09 production dashboards

- T126 · [Keep Grafana within the existing task limit](docs/roadmap/phases/04g-production/operations.md#t126--grafana-görev-bütçesi) by disabling unused bundled data sources and retaining Prometheus. No application API or client changes.

### 1 January 2027 · M4g-06 internal TLS

- T123 · Pause all seven managed signing policies before changing roles. Keep them paused if a role write fails. [Maintenance and recovery](docs/roadmap/phases/04g-production/hosts.md#t123--sunucu-sertifikalarının-süresi) require separate control of other signing paths.
- T123 · Include the 30-second start offset in the [seven-day certificate limit](docs/roadmap/phases/04g-production/hosts.md#t123--sunucu-sertifikalarının-süresi) for the seven internal server roles. Applying the role settings requires separate authorization. Product credentials and REST v2 are unchanged.

### 1 January 2027 · M4g-06 restricted network rehearsal

- T123 · Declare separate OpenBao file and syslog audit devices in the host configuration. [Validate both sinks](docs/roadmap/phases/04g-production/hosts.md#t123--kasa-denetimi) before issuing certificates. Existing hosts require a separately approved configuration change.
- T123 · Check IPv6 DNS and clock routes against the expected service, interface and source before loading the firewall. Fresh IPv4-only hosts require IPv4 destinations. Test route replies are isolated from host settings.
- T123 · Validate machine identities separately from firewall rendering and test cross-host key collisions.
- T123 · Pin DNS and time destinations for both IP families. A setup plan with an explicit null relay excludes outbound HTTPS and product wiring. [Rehearsal and rollback](docs/roadmap/phases/04g-production/hosts.md#t123--kısıtlı-çıkış-provası) require restoring the previous rules. No API or client changes.

### 1 January 2027 · PR 11 quality gate

- M4g-02…05, M4g-10, M4g-12 · Restrict OpenTofu downloads and redirects to HTTPS, share the inventory stage order across checks, and reject missing or malformed trial deadlines. [Verification and rollback](docs/roadmap/phases/04g-production/review.md#sonarcloud--c3234d9) include the separate main branch maintenance review.
- M2-09, M4e-17 · Separate binding, quota, template and staff controls while retaining REST v2, keyboard access and historical migration checksums.

### 1 January 2027 · PR 11 deployment review

- M4g-01…12, M4d-14 · [Two review reports](docs/roadmap/phases/04g-production/review.md) cover the pair firewall rollback, private access, PostgreSQL archiving, isolated backups, supervision, atomic session renewal, release provenance and independent acceptance evidence. Install both control SQL files in the [documented order](docs/roadmap/phases/04g-production/qualification.md) on fresh hosts.
- M4g-10 · Use the [dedicated local candidate build](docs/roadmap/phases/04g-production/qualification.md) for an exact AMD64 image comparison before signing. The hosted image and attestation flow is unchanged.
- Staff 1.7.0 now reports server time and full draft counts. Install the matching collector, inventory marker, server and dashboard. Product REST v2 remains at 2.2.0. No infrastructure, provider or delivery approval.
- [SonarCloud](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&pullRequest=11) recorded 37 fixed issues for `ac2270d`. The main branch had 63 open maintenance items at review time. A new analysis is required for subsequent revisions.

### 1 January 2027 · M4g PR review

- M4g-02, M4g-04…10 · [Review follow-up](docs/roadmap/phases/04g-production/implementation.md#pr-11) fixes Keycloak import paths, isolates the privileged local test, and checks exact release observations. SIGTERM cancels the supervisor’s pending delay and prevents new starts. Use the [updated realm staging procedure](docs/roadmap/phases/04g-production/hosts.md) on a fresh pair. Those initial follow-up commits alone did not change either contract.

### 1 January 2027 · M4g local implementation

- M4g-01…04 · [Signed inventories and role supervisors](docs/roadmap/phases/04g-production/runtime.md) support an explicitly empty platform and isolated scope changes. Staff 1.7.0 exposes platform health to administrators. REST v2 remains at 2.2.0.
- M4g-05…07, M4d-14 · [Two dedicated hosts](docs/roadmap/phases/04g-production/hosts.md) have a separate OpenTofu root, guarded plans for existing resources, private service configurations and encrypted peer archives.
- M4g-08…10 · [Renewal and monitoring](docs/roadmap/phases/04g-production/operations.md) use independent checks. A signed archive, separate observer and VPN measurements govern the [release process](docs/roadmap/phases/04g-production/qualification.md). Application units check the selected build on restart.
- M4g-11…12 · [Local tests](docs/roadmap/phases/04g-production/implementation.md) cover inventory changes, interruption, synthetic delivery and delayed feedback. A one-use SES trial requires its own signed decision, expiring credentials, one message and receipt reconciliation. The separate 24-hour rehearsal was cancelled. Production capacity, recovery time, deployment and provider approval remain open.

### 31 December 2026 · Independent production operation planned

- M4g-01…12 · [Four delivery steps](docs/roadmap/phases/04g-production/README.md) and [T118–129](docs/roadmap/acceptance.md#m4g) separate the two-host platform, first provider verification and later product onboarding. [Decision 0026](docs/decisions/0026-independent-operation.md) proposes scoped processes and signed configuration changes on a fixed image. No runtime, contract, deployment or access change.

### 31 December 2026 · Dedicated production plan

- M4d-14 · [Two new CX23 servers](docs/decisions/0025-two-cx23.md) for a clean installation with dedicated identity, secrets, monitoring and backup services. [T117](docs/roadmap/acceptance.md#iki-özel-cx23) covers recovery and service isolation. Planning only. No deployment or contract changes.

### 30 December 2026 · PR #10 merged

- M7-01…03 · [All three commercial email tasks](docs/roadmap/acceptance.md#pr-10-merge) merged into `main` at `5d57c66`. [Verified digests](docs/roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) cover REST v2 2.2.0, staff 1.6.0, source, package, SQL and local images. Service schema 015 and staff schema 004 remain unchanged. Keep commercial sending disabled pending field approval.
- M4f-03, M4f-15, M4f-16 · [Two consumer rehearsals](docs/roadmap/phases/04f-fleet/step6.md#pr-10-uyumluluğu) passed in temporary copies. Each product still needs to pin and test the selected release in its own CI.

### 30 December 2026 · M7 PR review

- M7-02, M7-03 · A detected primary change stops concurrent commercial settlement, including at the final commit check. Count the first commercial 503 after a baseline scrape for each operation, including validation.

- M7-01…03 · Split provider evidence checks, original claim tracking and portal error navigation into focused helpers. The restore rehearsal now checks each paused commercial signal explicitly. No protocol change.

- M7-01…03 · [Second review](docs/roadmap/phases/07-campaigns/implementation.md#pr-10-ikinci-inceleme) binds settlement across a control change to the original worker claim, refreshes post-quota admission time, checks shared SES capacity, separates commercial API and worker alerts and verifies signed recovery. The portal distinguishes installed rights from current access and preserves edits on publication holds. Regenerate both contract pins. [Drain in-flight results before planned restart](docs/runbooks/commercial.md#tanığı-uzlaştırma). No live activation.

### 29 December 2026 · M7 local implementation

- M7-02 · Record the result of a commercial handoff that was already in flight when the operator paused the scope or revoked a credential. The worker still rejects new claims until reconciliation. No API or schema changes.

- M7-01…03 · Recheck the selected adapter on every handoff and reject invalid database timestamps. Clarify the distinction between a request retry and a provider retry. [Candidate checks](docs/roadmap/phases/07-campaigns/implementation.md#aday-doğrulaması) preserve both generated OpenAPI files from the 29 December PR review fix.

- M7-01…03 · [PR #10 review](docs/roadmap/phases/07-campaigns/implementation.md#pr-10-incelemesi) covers primary-clock delivery expiry, warm connection checks, commercial recovery, SES throttling, joint DKIM evidence, pool allocation and publication holds. Re-pin both contracts. Reconcile before reactivation. No commercial stream may return to an incompatible binary.

- M7-01…03 second review · Protect active renewal records from draft saves, reconcile rolling provider usage, recheck authorization after quota evaluation and verify a paused certificate change. Commercial setup now distinguishes installed credentials from active grants and shows SES-specific instructions.
- M7-01…03 first review · Pin the traffic family and client certificate lifetime, check provider headroom before handoff, and rehearse cancellation after a signed control change.

- M7-01 · [Explicit commercial scope](docs/decisions/0024-commercial.md), profile discovery, staff setup and template class. REST v2 2.2.0 and staff 1.6.0. No schema migration.
- M7-02 · [One recipient and one-click headers](docs/integrations/subscriptions.md) per intent, including batch items. Products own consent, withdrawal and cancellation.
- M7-03 · [Separate traffic and spend](docs/runbooks/commercial.md) with scoped pause, shared safety and provider ceilings. Synthetic tests only. No live grant or provider qualification.

### 29 December 2026 · PR #9 merged

- M6-01…04, M6-06 · [All five email tasks](docs/roadmap/acceptance.md#pr-9-merge) merged into `main` at `b8dcfdb`. [Source, contracts and package digests](docs/roadmap/phases/06-service-mail/implementation.md#birleşmiş-sürüm) identify the tested build. Service schema 015 and staff schema 004 are unchanged. SMS stays outside this delivery.
- M4f-03, M4f-15, M4f-16 · [Consumer rehearsals](docs/roadmap/phases/04f-fleet/step6.md#pr-9-uyumluluğu) use temporary copies. Each product must pin and validate the deployment revision in its own CI. Production rollout and sending remain separate decisions.

### 29 December 2026 · M6 review

Local synthetic qualification only. No production or provider approval.

- M6-03/04 · Separate batch error mapping, client probe checks, console failure handling and worker heartbeat scheduling.

- M6-03 · Refresh both traffic windows, align batch schemas and expose original-key lookup after an incomplete response. The console also restores all lookups when returning to a batch after a network failure without resubmitting it. Retest consumer pins against the revised 2.1.0 candidate.
- M6-04 · Require a [HEAD response](docs/integrations/notifications.md) confirming the destination accepted the client certificate. Package the signature vector. Stop on a failed hold checkpoint and distinguish oversized source responses from TLS failures. Add [external monitoring rules](observability/prometheus/notifications.rules.yml).

- M6-03 · Coordinate batch traffic limits and access checks. Preserve unresolved submissions in the console and clarify item and request metrics.
- M6-04 · Bind checkpoints to endpoints, check target TLS before startup and distinguish worker identities. Use the [runbook](docs/runbooks/notifications.md) to reconcile older trial checkpoints before switching generations.
- M6-04 · Verify signed discovery, relay delivery and revocation together against an isolated PostgreSQL and mTLS fixture.
- Refresh both contract pins and the [consumer checks](docs/integrations/compatibility.md). No SQL change.

### 28 December 2026 · M6 email

- REST v2 contract 2.1.0 and private staff contract 1.5.0. Both new delivery features require explicit configuration. No schema migration or SMS support.
- M6-04 · Distinguish notification credentials in the portal and staff contract. Require active approval and pause on repeated or inconsistent feed positions.
- M6-04 · Reserve a signed reader slot, distinguish product activity from relay polling, reconcile rejected cursors and stop new deliveries on shutdown.
- M6-04 · [Signed product notifications](docs/integrations/notifications.md) with separate approval, private mTLS, a durable relay cursor, bounded retries and independent event recovery.
- M6-03 · Keep batch keys stable across console retries, reject truncated responses and distinguish rate and quota refusals.
- M6-03 · Preserve independent receipts on root validation errors and count per-item quota refusals in the rejection alert.
- M6-01, M6-02, M6-03, M6-06 · [Independent batch admission](docs/integrations/batch.md), optional discovery, per-item recovery, delivery deadline and cancellation tests. Existing single-message operations remain available.

### 28 December 2026 · PR #8 merged

- M5-01…03 · [Merge evidence](docs/roadmap/acceptance.md#pr-8-merge) records `c628fbf`, local qualification of all three tasks and the [open provider checks](docs/roadmap/phases/05-portability/README.md#saha-kabulü). The merge did not deploy the service or authorize sending.
- M4f-15, M4f-16 · [Paired offline checks](docs/roadmap/phases/04f-fleet/step6.md#pr-8-uyumluluğu) confirmed the unchanged product REST v2 contract. Update source pins, any full source archive digest and disposable database fixtures for schema 015 before repeating product CI.

### 28 December 2026 · Staff portal

- M5-01…03 · [PR 8 follow-up](docs/roadmap/phases/05-portability/implementation.md#pr-8) fixes sender holds, provider probe recovery, synthetic settlement, staff search and stale UI decisions. Capacity validation reads each numeric limit once per pool. Exact sender search includes every registered profile sharing the address. Refresh the unreleased 015 and grant bundle together in an isolated installation. No product API changes or live qualification.

- M5-03 · [Administrator dashboard and workflows](docs/runbooks/staff.md#genel-görünüm-ve-mesaj-arama) add scoped delivery trends, exact sender and optional recipient search, template duplication and sample editing, application setup guidance, usage filters and filtered financial exports. [Staff 1.4.0](docs/engineering/delivery.md#staff-140-upgrade) requires refreshed reporting grants. Product REST v2 is unchanged. No live activation.

- M5-03 · The [portal rehearsal](scripts/portal-check.mjs) now waits for the console to complete v2 discovery before using the example request.

### 27 December 2026 · M5 portability

- M5-01…03 · [Provider management](docs/runbooks/zoho.md) adds a signed optional Zoho connection, application defaults, profile and address rules, a fixed-recipient test before cutover, separate usage and estimated spend, holds and reviewed rollback. [Service 015](docs/engineering/delivery.md#m5--service-015-and-staff-004) requires a stopped upgrade and refreshed grants. The [staff API](contracts/staff.openapi.json) adds four provider commands alongside two rehearsal commands, overview and trace (35 to 43 actions in total). REST v2 is unchanged. No live activation or delivery approval.

- M5-01 · Pin Zoho email requests to the approved EU or US endpoint, with no cross-region retries. The [runbook](docs/runbooks/zoho.md) covers DNS verification and recovery. No live route or product API change.

- M5-01, M5-02 · [Zoho CPaaS transport and dedicated signed webhook](docs/roadmap/phases/05-portability/implementation.md) with synthetic fixtures, shared tariff validation, bounded cancellation and strict result checks. No production activation or REST v2 change.

- M5-01…03 · [Profile rehearsal](docs/runbooks/zoho.md) adds signed batch receipts, per-profile switching, holds and rollback for new intents, reconciliation and two admin actions. [Service 014](docs/engineering/delivery.md#m5--service-014-and-staff-004) is an intermediate checkpoint. Apply 015 before refreshing grants and release metadata. REST v2 and live SES selection are unchanged. Review fixes cover wire size, mixed receipt conflicts, dispute reporting, stale tariffs and recovery after a lost response. The original profile comparison checks a signed sample offline. Registry changes wait for outstanding work to settle.

### 27 December 2026 · M5–M8 planning review

- M5-01…03, M6-01…04, M6-06, M6-08, M7-01…03 and M8-01…03 · [Decision 0021](docs/decisions/0021-transport-boundary.md) assigns content, eligibility, campaigns and conversations to the integrating product. [Updated plans](docs/roadmap/README.md#fazlar) cover transport and routing with [15 planned checks](docs/roadmap/acceptance.md#ortak-taşıma-kabulü). M7 depends on M4 and the cancellation evidence in M6-06. No API, runtime, permission or deployment change.

### 27 December 2026 · PR #7 merged

- M4e-01…17 and M4f-01…16 · [Merged into main](docs/roadmap/acceptance.md#pr-7-merge) at `ca590d1`. [Two product clients and the Linux image](docs/roadmap/phases/04f-fleet/review-7.md#birleşmiş-sürüm) passed isolated checks. Refresh the client revision and any source archive digest. The product OpenAPI digest matches the file at commit `5380b20`. [Installation and live sending](docs/runbooks/product-release.md) remain pending.

### 27 December 2026 · M4f

- M4f-05, 15, 16 · [Verify Linux host templates and two pinned consumers](docs/roadmap/phases/04f-fleet/review-7.md#komutlar-ve-istemci-kabulü). Document all 35 private command responses, check serialized results and record the directory generation for initial staff grants. Product REST v2 is unchanged by this follow-up.

- M4f-06, M4f-16 · Exercise live local TLS rotation and verify console metadata, template permissions and intent reuse in [the PR 7 checks](docs/roadmap/phases/04f-fleet/review-7.md).

- M4f-01…16 · [PR 7 follow-up](docs/roadmap/phases/04f-fleet/review-7.md) verifies signed v2 admission and renewal, tightens publication, delivery and recovery checks, aligns REST and staff contracts, supports larger studio designs and preserves edits on conflicts. Review the pre-release 012/013 and network plan changes before applying. No production activation.

- M4f-06, M4f-07, M4f-13 · Report the generation and expiry of the signed provider binding on each process. Alert on the earliest expiry across replicas and check both validity boundaries for readiness.

- M4f-06, M4f-07 · API and worker processes can follow consecutive, independently approved SES renewals without restarting. Check publication time, access decisions and continuity of identities and permissions.

- M4f-15, 16 · Check retained receipts after an eight-day feed gap, keep historical lab migrations current and exercise strict multi-profile clients.

- M4f-15, 16 · Verify REST v2 cursor recovery, evidence for selected console recipients, activation probes and per-credential discovery.

- M4f-15, 16 · Add [paired acceptance](docs/integrations/compatibility.md), [one-click handling](docs/integrations/subscriptions.md), strict REST v2 examples, concurrent isolation tests and cross-generation recovery guidance.

- M4f-04, 05, 14 · Align installation inventory sizes, validate the TCP configuration with HAProxy and restore outstanding cancellation requests.

- M4f-04, 05, 07, 14 · Revalidate observation pins and recovery scope, test the CLI and shared egress network, and align the private upgrade and reply-policy guidance.

- M4f-04, 05, 07, 14 · Require an independent owner signature for paused product installation, pin peer routes and per-scope receipts, verify sender evidence and rehearse restored classification and cancellation history. See [release and recovery](docs/runbooks/product-release.md).

- M4f-12 / 13 · Panelde tür, sürüm ve kota, kapsam sağlığı, örneklenmiş API ve olay erişimi. Ortak teknik kapasiteyi kurulumda doğrula.

- M4f-08–11 · Sınıflandırma, tek alıcılı abonelik başlıkları, kalıcı iptal isteği ve ayrı teslimat kanıtı. Servis 013 gerektirir.

- M4f-03 / 06 · İkinci incelemede kurulum hakları, üyelik ve çift otoriteli TLS geçişi denetlendi.

- M4f-03 · Audit owner enrollment during the read-only phase and reload qualified server leaves without replacing client trust.
- M4f-03, M4f-06 · [Multi-profile setup and scoped identity checks](docs/roadmap/phases/04f-fleet/step2.md). Owner publication and production access stay separate.
- M4f-02 · Verify priority against an existing backlog and distinguish shared certificates from revoked keys.
- M4f-01 · Keep catalog discovery and revocation labels consistent with profile selection.
- M4f-01, M4f-02 · Optional writer profiles, per-role pool limits and a [fleet benchmark](docs/roadmap/phases/04f-fleet/step1.md).
- [Product fleet scope and acceptance](docs/roadmap/phases/04f-fleet/README.md) track seven deliveries including provider renewal. No deployment or provider approval.

### 27 December 2026 · M4e-16 · Integration documentation

- Aligned the [REST v2 guides](docs/integrations/README.md) and linked operating procedures with effective permissions, discovery output, publication checks, receipt retention, recovery and alert scope. The example keeps the public reference separate from the private idempotency key.
- [OpenAPI](contracts/v2.openapi.json) exposes required permissions in standard descriptions, response request IDs, the authentication challenge and the event page default. [Offline checks](docs/roadmap/phases/04e-messaging/qualification.md#rehber-ve-bağlantı-incelemesi) exercise the use cases, catalog and documentation links. No service protocol or database change.

### 27 December 2026 · M4e · Breaking product API change

- [M4e-01, 08, 13, 16, 17](docs/roadmap/phases/04e-messaging/qualification.md#tek-ürün-apisi) retire the first product API. Use [REST v2](docs/integrations/README.md) throughout. Provision scoped credentials explicitly. No redirects, implicit retries or automatic conversion of previous work.
- The console, portal proposals, integration client and local delivery exercises use [one contract](contracts/v2.openapi.json). The old interactive SES sandbox launcher is disabled. Production activation still requires separate approval.

### 27 December 2026 · M4e · PR 7 verification

- **M4e-17 · [Follow-up quality review](docs/roadmap/phases/04e-messaging/review-7.md#sonar-ab09902).** Simplified message checks, role checks, quota previews and operation recovery. The generated v2 address pattern now expresses domain labels directly. The accepted mailbox format and database schema are unchanged by this follow-up.
- **M4e-17 · [Review of the single API](docs/roadmap/phases/04e-messaging/review-7.md#review-67f8de0).** Revised the unreleased 012 migration, reporting privileges, queue compatibility checks and retention. Stop writers and follow the [upgrade procedure](docs/engineering/delivery.md). Reconcile old admissions before cutover. Private clients require new v2 identities. No automatic conversion or redirect.
- Scoped asset status is available for the combined development sink. Portal changes protect invoice reconciliation, check live trial access, preserve drafts during conflicts and distinguish synthetic usage. The console and [contract](contracts/v2.openapi.json) identify the message used for tracking and document retry delays.

- **M4e-16 · [Integration review](docs/roadmap/phases/04e-messaging/qualification.md#entegrasyon-rehberlerinin-doğrulanması).** Exercise the published multilingual template and shared-recipient examples against OpenAPI and local mTLS. Clarify probe, retention, cancellation and recovery behavior.

- **M4e-08, M4e-17 · [PR 7 quality review](docs/roadmap/phases/04e-messaging/review-7.md#sonar-91).** Make the [v2 expiry requirement](docs/integrations/v2.md) explicit in validation and admission. Simplify rendering, routing, quota checks and staff reports. No new default lifetime, migration or role grant.

### 26 December 2026 · M4e · Shared email delivery

- **M4e-01–17 · [PR 7 follow-up](docs/roadmap/phases/04e-messaging/review-7.md).** Enforce a 90-day v2 scheduling horizon, 128 envelopes and 2 MiB aggregate input per admission. Recheck timing after locks, normalize new recipient accounting, keep v1 retention and prune v2 groups together. Distinguish published content from drafts, audit template history, isolate synthetic trial, retain operation receipts and restrict finance access. Compare the exact portal asset set, keep trial intents stable across JSON formatting and use a verified absolute pnpm executable for the release build. Refresh [integration guidance](docs/integrations/v2.md), schemas, image checks, monitoring, [012 upgrade and manual signing](docs/engineering/delivery.md). Review mixed-scope tag reconciliation and changed pre-release 012 checksum before upgrading.

- **M4e-01–03, M4e-08–11.** Applications can discover their [v2 capabilities](docs/integrations/v2.md), submit their own text or HTML, select an authorized sender, schedule delivery and reconcile each recipient after a lost response.
- **M4e-04–07.** The optional [template library](docs/integrations/template-library.md) supports scoped versions, language variants, parameters, preview, publication and withdrawal. Uploaded files require independent scanning. SES file delivery remains disabled.
- **M4e-12–15.** [Staff](docs/runbooks/staff.md#m4e) can compare application and template usage over time, distinguish direct mail and configure optional warnings and quotas. Each product has its own private connection plan.
- **M4e-16, M4e-17.** [Local qualification](docs/roadmap/phases/04e-messaging/qualification.md#yerel-sonuçlar) covers two clients, isolated recovery and a mixed reporting workload. For the [upgrade](docs/engineering/delivery.md#m4e-17--upgrade-from-service-011-and-staff-004), apply service 012 after staff 004 at position 16, reapply all grants and retain keys for unexpired assets. Production activation and provider qualification remain open.

- **26 December 2026 · M4d-10, M2c-09** · The [application integration standard](docs/integrations/README.md) uses a shared synthetic catalog. [Template creation](docs/integrations/template-library.md), [failure handling](docs/integrations/operations.md) and [observability](docs/integrations/observability.md) cover selection, recovery, alerts and handoff. Product inventories moved to the roadmap and provider qualification to [operations](docs/runbooks/ses-qualification.md). The [contract test](test/integration.test.ts) checks the guide examples. No protocol or deployment changes.

- **26 December 2026 · M4d-10** · [Product onboarding](docs/integrations/product.md) and [private connectivity](docs/integrations/network.md) document the backend workflow, signed access, synthetic checks and recovery. The [handoff form](docs/integrations/template.md) separates local verification from product activation. No API, infrastructure or delivery changes.

- **26 December 2026 · M4d-13** · [Owner-signed management publication](docs/engineering/delivery.md#manual-management-publication) checks the merge, CI, SonarCloud, tested image, machine, backup and release signature without changing hosted settings. [Field evidence](docs/roadmap/phases/04d-application-access/production.md#imzalı-yönetim-yayını) covers the separate private installation. Product activation remains closed.

- **26 December 2026 · M2-09** · [Main quality gate](docs/roadmap/phases/02-hardening/operations.md#pr-5-quality-gate) passed after the isolated HTTP lab finding was accepted. Production TLS requirements are unchanged.

- **26 December 2026 · M4d-04, M4d-05, M4d-13** · [Single-host management](docs/runbooks/private.md#management-network) requires separate admin and service peer entries, routes identity TLS by SNI and reserves product access for a later approval. [Field checks](docs/roadmap/phases/04d-application-access/production.md#saha-geçişi) cover private DNS, certificate delivery and a synthetic point-in-time database restore. Host checks reject unrecognized peer names.

- **26 December 2026 · M4d-13** · [Management setup](docs/roadmap/phases/04d-application-access/production.md#ilk-kurulumda-bütçe-ve-ağ) now shows all three proposed limits with the fixed SES route. The full firewall template documents its required product peer.

- **26 December 2026 · M2-09** · [Restore rehearsal](docs/roadmap/phases/02-hardening/operations.md#scoped-restore-fixture) checks the original sender scope in the decrypted queue before backup and after restore.

- **26 December 2026 · M2-09, M2-11** · [Main comparison](docs/roadmap/phases/02-hardening/operations.md#main-comparison-for-pr-5) preserves the event cleanup guard and adds signed recovery timing cases.

- **26 December 2026 · M4d-13, M2-09** · [SonarCloud follow-up](docs/roadmap/phases/04d-application-access/production.md#sonarcloud--130524b) simplifies worker and demo diagnostics, uses native section semantics and clarifies read-only setup records.

- **26 December 2026 · M4d-13, M4c-03, M4-01, M2-09** · [PR 5 review](docs/roadmap/phases/04d-application-access/production.md#pr-5-review) moves SES renewal ahead of quota reservation, binds releases to the protected environment and check providers, and invalidates sessions on directory changes. Private deployments must append staff 004, refresh grants and sign service 11 / staff 4. Includes alternate sender examples, read-only setup history and keyboard access in the offline console.

- **25 December 2026 · M4d-05, M4d-13** · [Recovery guidance](docs/runbooks/recovery.md#vault-and-certificate-recovery) separates vault reopening, backup restoration and HTTPS trust checks. No application or deployment changes.

- **25 December 2026 · M4d-13** · [Mount a dedicated directory per role](docs/runbooks/rollout.md#continuous-production) to make rotated sessions visible. The local Keycloak rehearsal honors cancellation before container startup.

- **25 December 2026 · M4d-13, M4c-08** · [Panel image verification](docs/engineering/delivery.md#reproducible-checks) covers restricted build permissions and loading the Keycloak reader as the runtime user.

- **25 December 2026 · M4d-13, M2-09** · [PR 5 maintenance review](docs/roadmap/phases/04d-application-access/production.md#pr-5-kalite-incelemesi) separates panel startup from staff jobs and covers invalid SES deadlines. No deployment or schema changes.

- **25 December 2026 · M4d-13, M4-01** · [Production session renewal](docs/runbooks/rollout.md#continuous-production) runs before handoff. Failed refresh leaves unsent work retryable. Validate existing [sender addresses](docs/runbooks/ses-qualification.md#registered-alternate-senders) before updating.

- **25 December 2026 · M4d-13, M4c-03** · An optional [Keycloak directory reader](docs/runbooks/staff.md#keycloak-dizin-bağlantısı) checks approved staff identities and enrolled authenticators before updating the panel. It requires a separate read-only client. Run `pnpm test:keycloak` for an isolated WebAuthn login and revocation rehearsal. No schema or product API change.

- **25 December 2026 · M4d-04, M4d-13** · [First private connectivity check](docs/roadmap/phases/04d-application-access/production.md#özel-ağ-deneyi) records the scope of the WireGuard and synthetic backup tests and remaining network work before applying the production inventory. No application or client contract changes.

- **25 December 2026 · M4d-13, M4c-10** · [Single-owner staff recovery](docs/runbooks/recovery.md#single-owner-recovery) requires the separate offline key, a fresh directory and evidence of an active permanent administrator suspended by this restore. Use the new recovery transaction. No schema migration or runtime grant change.

- **25 December 2026 · M4d-13, M4c-08** · [Product-selected From addresses](docs/integrations/email.md#aynı-profilden-birden-çok-adres) use `sender.address` when discovery advertises multiple choices. Existing single-address requests are unchanged. Refresh the OpenAPI catalog pin. An optional [single-owner plan](docs/roadmap/phases/04d-application-access/production.md#kurulum-kimlikleri) pins the release key and the GitHub and directory identities. It requires both synthetic and SonarCloud branch checks.

- **25 December 2026 · M4d-13, M4-01** · [Management before onboarding and continuous SES](docs/decisions/0017-production-onboarding.md). `pnpm dev` now opens the offline portal and API console. The old sandbox commands move to `pnpm sandbox` and `pnpm sandbox:check`, `:login` and `:logout`. Production installation, role renewal and product authorization require separate evidence.

- **25 December 2026 · M2-09, M2-07, M2-10** · [Main branch review](docs/roadmap/phases/02-hardening/operations.md#main-094b3a2) covers demo input and output, load cancellation, reproducible SES plans, service and template validation, and the offline console assets. Keep the prototype files together. Git comparison references remain ASCII-only.

- **25 December 2026 · M2-09, M2-10, M4c-01…10, M4d-01…12** · [PR #4 merged](docs/roadmap/acceptance.md#pr-4-merge). All 22 local implementations are on `main`. The [main branch quality gate](docs/roadmap/phases/02-hardening/operations.md#pr-4-merge), field acceptance and production approval remain open.

- **25 December 2026 · M4d-12** · [Template management](docs/integrations/template-library.md) requires the current scope header even for local unbound clients. The portal keeps connection details available across application tabs.

- **25 December 2026 · M4d-12** · [Follow-up checks](docs/roadmap/phases/04d-application-access/pr4-review.md) validate the staff OpenAPI examples and clarify access changes, the last permanent admin and sending pauses.

- **25 December 2026 · M4d-12, M4c-02…10** · [PR 4 review](docs/roadmap/phases/04d-application-access/pr4-review.md). Pair the single-host TLS listener with HAProxy PROXY v2, reapply role grants, review the new state binding and supply a directory sequence floor for recovery. Staff edits survive transient profile errors. A missing operation can be closed explicitly. [Account status](docs/runbooks/amazon.md) now requires `HC_EXPECTED_AWS_ACCOUNT`. Probe documentation changes the offline catalog lock. Preserve the previous release and lock together.

- **25 December 2026 · PR 4 follow-up** · [Full analysis](docs/roadmap/phases/04d-application-access/pr4-review.md). Restricted local tool paths, checked single-host peer boundaries, clarified staff recovery and preserved the staff 002 migration digest. Rehearse recovery with the owner and stop all panel and sync processes first.

- **25 December 2026 · PR 4** · [Review and remaining gates](docs/roadmap/phases/04d-application-access/pr4-review.md). Production now requires independent root and control pins. Review the [ordered private upgrade](docs/engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade), operator grants and sandbox role requirements. The portal distinguishes confirmed, pending and conflicting writes. Updated the catalog reference for the clarified expected-scope description. Added separate process checks for signed access, conflict focus and isolated session policy tests. Documented first installation before the control stream exists and split role decisions, binding checks and audit fields for review. Isolated the local database bootstrap file and separated portal forms, access checks and diagnostics.

- **25 December 2026 · M4d-02** · The [Applications workspace](docs/roadmap/phases/04d-application-access/portal.md) separates installed applications from drafts, shows the selected environment and access state, and supports three-step registration, four-step settings and exact USD input. [Staff guide](docs/runbooks/staff.md). No API or migration change.

- **25 December 2026 · M4d-01…12** · [Four implementation steps and eight local review rounds](docs/roadmap/phases/04d-application-access/README.md). Apply the [staff 003 and service 011 upgrade](docs/engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) before starting the new binaries. Production requires [signed access bindings](docs/runbooks/private.md). [Field acceptance](docs/roadmap/phases/04d-application-access/qualification.md) and product rollout remain open.

- **M4d-10…12** · [Kapsama bağlı bağlantı denetimi, sertifika iptali ve kalıcı durdurma](docs/roadmap/phases/04d-application-access/qualification.md)

- **M4d-07…09** · [İmzalı uygulama talebi, iki sentetik rota, DNS ve tahsis denetimi](docs/roadmap/phases/04d-application-access/providers.md)

- **M4d-04…06** · [Protected single-node profile, gated access generations and staged workload certificates](docs/roadmap/phases/04d-application-access/infrastructure.md)

- **M4d-01…03** · [Scoped application drafts, immutable requests and the bilingual setup flow](docs/roadmap/phases/04d-application-access/portal.md)

- **25 December 2026 · M4d-04, M4d-12** · [Plan one CX23 for the first low-volume production workload](docs/roadmap/phases/04d-application-access/infrastructure.md), including off-host recovery, budget and CX33 rescale criteria. The existing four-node OpenTofu module remains unchanged.

- **25 December 2026 · M4d-01…12** · [Proposed application identity, private connectivity and routing plan](docs/roadmap/phases/04d-application-access/README.md) and [new acceptance criteria](docs/roadmap/acceptance.md#m4d-plan). This entry covers the original planning revision.
- **M3-01, M3-05** · [Stockholm SES access granted](docs/roadmap/phases/03-ses/qualification.md#production-access-granted). The existing sandbox launcher rejects this account. Application dispatch remains closed.

- **M4c-03, M4c-05, M4c-08, M4c-09** · [Staff 002 upgrade required](docs/engineering/delivery.md#staff-schema-002). Administrators inherit all permitted application tasks. Direct grants, invitations with recipient acceptance and independent employee role reviews use separate flows.
- **M4c-06, M4c-07** · [Product switcher, user directory, branded template library, delivery queues, message history and finance reconciliation with scoped CSV](docs/roadmap/phases/04c-platform/experience.md).

- **M4c-07** · [Keep an existing demo running when a local port is occupied and use the actual loopback callback](docs/roadmap/phases/04c-platform/experience.md).

- **25 December 2026 · M4c-06…08, M4b-03…04** · [Shared task screens](docs/roadmap/phases/04c-platform/experience.md), one-command synthetic portal and API console, message timeline, delivery and cost drilldown, application status and template search. Private authentication remains separate.
- **M4c-02, M4c-08, M3-01, M3-05** · [Private inventory handoff](docs/roadmap/phases/04c-platform/delivery.md), [backend integration guide and working client](docs/integrations/email.md), `pnpm mail:check`, `pnpm test:integration` and [read-only account check](docs/runbooks/amazon.md). Public API and schema unchanged. No production activation.

- **25 December 2026 · M4c-01…10** · [Four implementation steps and eight review rounds](docs/roadmap/phases/04c-platform/README.md) on `development`. [Local results and outstanding approvals](docs/roadmap/acceptance.md#m4c-local-results). The product API and existing local launchers retain their contracts.
- **M4c-01…05** · [Scoped personnel and OIDC](docs/roadmap/phases/04c-platform/access.md), persistent sessions, timed invitations, separate approvals, audit export and locked recovery. [Apply the staff schema](docs/runbooks/staff.md#m4c-özel-kurulum) after 010 with separate roles. Keep the original history and revocations on rollback.
- **M4c-06, M4c-07** · [Bilingual role-based panel](docs/roadmap/phases/04c-platform/experience.md), keyboard flows, protected outcomes after a connection loss and smaller layout shifts. Use `pnpm demo:portal` with temporary synthetic accounts.
- **M4c-02, M4c-08…10** · [Private infrastructure plan, guarded OCI publication, serialized migration and recovery rehearsals](docs/roadmap/phases/04c-platform/delivery.md). Independent provider, identity, usability and environment approvals remain open. Publication, production writes and outbound delivery stay separate.

- **24 December 2026 · M2-10, M3-02…03, M3-05, M4-01…05, M4b-01…04** · [PR #3 merged](docs/roadmap/acceptance.md#pr-3-merge). All nine rollout and staff tasks have completed local implementations. The [tracker](docs/roadmap/README.md) keeps provider qualification, product rollout and staff acceptance open. No deployment or production access change.

- **M3-02, M4-02, M4b-01…02** · [PR #3 follow-up](docs/roadmap/acceptance.md#pr-3-follow-up-on-38453d9). Select individual sandbox addresses per launch, paginate SES and SNS correctly and renew from the previous check’s start. Preserve interrupted database setup markers on cleanup failure. Block unrelated submissions and downstream effects during unresolved admissions. [Rollback to 009](docs/engineering/delivery.md#schema-010--m4b-02) requires compatible intake grants.

- **M1-05, M2-09, M3-02, M4-01, M4b-01** · [Console and startup review](docs/roadmap/phases/02-hardening/operations.md#sonarcloud-review-of-f0f15a3) covers keyboard access, OpenAPI example verification, proxy forwarding and recovery checks. Existing plan digests remain stable.

- **M2-09, M3-02, M4-01, M4b-01…04** · [Second SonarCloud review](docs/roadmap/phases/02-hardening/operations.md#sonarcloud-review-of-55478e9) separates delivery and operator checks, preserves shutdown ordering and improves console status announcements. No further API or migration changes.

- **M1-05, M2-09, M2-10, M3-02…03, M4-01…05, M4b-01…04** · [PR #3 corrections](docs/roadmap/phases/02-hardening/operations.md#pr-3-review). The isolated `production` profile requires the current `X-HodeConnect-Expected-Scope` header. Retryable throttles preserve the bounded retry. Product recovery preserves review holds. Reports withhold incomplete delivery rates. Apply [010 once and refresh grants](docs/engineering/delivery.md#schema-010--m4b-02). The [sandbox](docs/runbooks/amazon.md) now requires explicit domain and companion queue approval. Recheck AWS configuration and pending staff operations before restart.

- **M3-02, M3-03** · [SES worker permission fix](docs/roadmap/phases/03-ses/qualification.md#tracking-override). Apply the [disable-only tracking grant](docs/runbooks/ses.md#tracking-permission) to both the worker role and session before startup. Renew the simulator plan digest. One correlated Stockholm sandbox delivery event was observed. Inbox placement and qualification remain unverified. No API, schema, recipient or retry changes.

- **M3-02, M3-03** · [Timed sandbox investigation](docs/roadmap/phases/03-ses/qualification.md#timed-sandbox-test) covers region-aware IAM simulation and additional SES quoting formats for redacted test diagnostics. Delivery and retry rules are unchanged.

- **M3-02, M3-03, M3-05** · [Stockholm access review](docs/roadmap/phases/03-ses/qualification.md#stockholm-access-review) records a refused test, dispatch shutdown and subsequent response to the AWS Support request for details. Production access remains disabled. Future confirmed test refusals can include redacted resource and policy hints. No API or retry changes.

- **M3-02, M3-03** · [Stockholm sandbox](docs/runbooks/amazon.md#yeni-alıcı) now uses verified SES identities with a temporary recipient policy and the regional sandbox quota. Live startup verified. The standalone named mailbox profile keeps its fixed list. The startup checks did not send a message or file a production request.

- **M3-02, M3-03, M4b-01, M4b-02** · [Local Amazon console](docs/runbooks/amazon.md) with a private staging profile, temporary AWS sessions, mTLS, one confirmed recipient and targeted dispatch. Persistent local PostgreSQL and restricted staff reports require schema 010 and refreshed role grants. No new public fields, AWS provisioning, automatic sending or production authorization. Offline demos and CI stay synthetic.

- **M4b-01…04** · [Disposable staff panel](docs/runbooks/staff.md) with role checks, cost and event reports and bilingual editor. [Migration 010](db/010.sql) adds receipt, occurrence, first eligibility and direct acceptance times. Reapply [worker grants](db/roles.sql). Disputed evidence suppresses rates. Missing invoice data leaves the ledger available. Reports exclude retry waits from handoff and reject conflicting invoice revisions. Recheck stale editor and control decisions. Apply before startup.

- **M4-01…05** · [Isolated alert candidate and offline rollout](docs/roadmap/phases/04-rollout/implementation.md), encrypted restore, synthetic outbox and separate identity qualification. Admission uncertainty freezes cancellation recovery. Dedicated temporary sessions replace ambient provider lookup for this candidate. The new production scope requires explicit review and an independent deployment. No live approval.

**23 December 2026 · M2-09, M2-10.** [PR #2](https://github.com/HodeTech/HodeConnect/pull/2) merged the 0.7.0 implementation into `main` at [b84e67c](https://github.com/HodeTech/HodeConnect/commit/b84e67c6027e957ea5db4ab29a04a7a78d056301). [Merge evidence](docs/roadmap/acceptance.md#pr-2-merge) covers the API, catalog, console, hardening and offline SES work. Hosted SonarCloud analysis remains open. No deployment, production authorization or renewed mailbox permission.

- **0.7.0 · M2-09** · [SonarCloud review](docs/roadmap/phases/02-hardening/operations.md#sonarcloud-review-of-439d995) simplifies template changes, authentication, SES profile checks and console behavior. Improved line number contrast, added keyboard, origin and migration equivalence checks and constrained local probe destinations. No schema or wire format change.

- **0.7.0 · PR 2 review** · [Upgrade and recovery checks](docs/roadmap/phases/02-hardening/operations.md#pr-2-review), narrower runtime grants, scoped version history and bounded withdrawal batches, independent SES review fixtures, API availability and throttling alerts, console retry protection and browser checks. Reapply grants and update all environment variables before startup. Renew any named test approval separately. No live traffic approved.

- **0.7.0 · M1-05** · HodeConnect is now the application, repository and package identity. [Email submissions](docs/integration.md) accept an optional `channel` equal to `email`. Existing intents retain their identities. Unsupported channels return 422. The [coordinated upgrade](docs/engineering/delivery.md#hodeconnect-07) requires schema 009, `HC_*` configuration, updated observability rules and the new scope header. Existing database keys and queue history stay valid. [M6-08](docs/roadmap/phases/06-service-mail/README.md) records the conditional SMS assessment.

- **0.6.0 · M2c-09** · [Versioned PostgreSQL template library](docs/integrations/template-library.md) with a separate development editor credential, preview, publication, rollback, disable and tombstones. [Apply 008 and refresh grants](docs/runbooks/catalog.md) before startup. Application discovery now returns the content selector for catalog entries. Existing submissions keep using the active default. [M4b-04](docs/roadmap/phases/04b-console/README.md) tracks the editor UI. No live delivery approval.

- **0.5.0 · M1-01, M2c-03, M3-03** · [Scoped sender, template discovery and optional alert copies](docs/integration.md#uygulama-ve-kopyalar). Six console operations, active variable schemas and a separate receipt per delivery. Older single-recipient clients remain compatible. Registry owners must [add template ownership and refresh profile approvals](docs/runbooks/catalog.md) before startup. No SQL migration or live copy approval.

- **M1-01, M1-02, M1-03** · `pnpm demo:ui` serves a [local API console](docs/integration.md#api-konsolu) for the six sample sink operations, with [OpenAPI-managed guides and presets](contracts/openapi.console.overlay.yaml), editable requests and optional [JSON checks](docs/integration.md#api-konsolu). The service contract and delivery routes are unchanged.

- **M3-03** · [SES handoffs](docs/runbooks/ses-qualification.md) fail and release the reservation on a confirmed single-attempt permission denial. Uncertain responses still hold their reservations.

- **M2c-08** · The [offline archive rehearsal](docs/roadmap/phases/02c-catalog/qualification.md) uses one test clock for admission and immediate dispatch across host and container clock differences. Runtime checks are unchanged.

- **M3-02 and M3-03** · [Named mailbox tests](docs/runbooks/ses.md#named-mailbox-tests) add a private staging `ses-test` route with an exact recipient allowlist, separate opt-in and reviewed profile. Named tests require one non-login sender and one active template grant. Workers and intakes isolate one test binding each. A new test catalog generation invalidates older queued jobs. An uncertain test handoff logs only a bounded error category and available HTTP status. Existing simulator and sink deployments keep their behavior. No public request or schema change. The [Stockholm mailbox exercise](docs/roadmap/phases/03-ses/qualification.md#named-mailbox-exercise) recorded one recipient-confirmed delivery after adding the verified recipient identity ARN to the restricted sandbox policy. The first attempt remains unresolved. Dispatch is disabled.

- **M3-01, M3-02 and M3-05** · [Stockholm staging](docs/roadmap/phases/03-ses/qualification.md#stockholm-staging) now has verified SES domains and encrypted feedback resources. Generated SNS and SQS resource policies include distinct statement IDs. Reissue offline plan digests. Application dispatch remains disabled.

- **M3-03 and M3-04** · [Local simulator rehearsal](docs/runbooks/ses.md#local-rehearsal) covers English and Turkish, replay, rejection and recovery. Enabled simulator API and worker deployments require new `HC_SES_PROFILES` pins from reissued plans. The first invalid item stops dispatch while intake continues. Recognize account and tenant suppression in complaint events and quarantine contradictory bounce pairs. Recorded intake failure or expiry requires a higher epoch. Preserve late intake and independent send denial during recovery.

- **M3-01, M3-02 and M3-05** · [Offline SES preparation](docs/runbooks/ses.md) compares a reviewed staging profile with plan-specific DNS, DMARC, IAM, event routing, quota, five budget ceilings and decision records. No provisioning, customer contract change or AWS authorization.

[PR #1](https://github.com/HodeTech/HodeConnect/pull/1) merged into `main` on 22 December 2026. [Merge verification](docs/roadmap/acceptance.md#pr-1-merge) records local completion of M1, M2 and M2b and the remaining hosted checks. No version, deployment or provider authorization changed.

- **M1** · [REST contract and examples](docs/roadmap/phases/01-rest/implementation.md) preserve JSON errors on long-lived connections, define retry handling, validate recipient cases and distinguish private mTLS access. Reconcile expired cursors. After loss of feed order, [reset each subscriber’s revision baseline](docs/integrations/events.md) in a new feed generation before reopening. Reconcile pending effects independently of message revisions and deduplicate by product operation and action type across generations.
- **M2** · [Delivery and accounting](docs/roadmap/phases/02-hardening/handoff.md) check all five capacity ceilings, imported spend, dispatch eligibility and estimated costs at reservation. Rejected pre-send checks release the hold without consuming a provider retry. Verified legacy complaints preserve suppression. The final check covers combined workers. Local sink delivery settles atomically. Older disputed evidence can still race a call after that check.
- **M2** · Use the current [migration sequence](docs/engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) and [role and mount procedure](docs/runbooks/private.md). Reconcile safety and prior spend as owner. Provision intake with scoped material. API publication reconciles the active sender set without deleting historical spend. [Restore, load and release rehearsals](docs/roadmap/phases/02-hardening/operations.md) verify the target lab, recovery evidence, exact Git revision and migration inventory. Schema 007 guards state-only updates. Run the restore drill within one UTC month. Evidence checks include the root commit on a fresh history. Rebuild disposable development snapshots. Retained installations need an approved forward path.
- **M2b** · [Monitoring](docs/roadmap/phases/02b-observability/implementation.md) checks each sender binding, includes imported spend in utilization, requires both API and worker coverage, alerts on empty worker discovery, corrects the server error denominator, tests counter resets and waits for the expected scrape targets between independent outage drills. Replace receiver read and write credentials under the updated lab procedure.
- **M2c** · [Catalog verification](docs/roadmap/phases/02c-catalog/qualification.md) binds the UptimeFinch candidate to the revised contract. Grant withdrawal is irreversible for pending jobs. The service processes withdrawals in bounded pages.
- **M0** · [Product review](docs/roadmap/phases/00-scope/review.md) retains the UptimeFinch migration hold and [Relavium inventory](docs/roadmap/phases/00-scope/relavium.md). [Local evidence](docs/roadmap/phases/00-scope/decisions.md) leaves product, provider and production approvals open.

## 0.4.0 · 22 December 2026 · Local

- **M2c-01, M2c-02, M2c-03, M2c-04 and M2c-06** add [localized templates, brand profiles and scoped product copy](docs/roadmap/phases/02c-catalog/implementation.md). Discovery follows active grants. A queued job retains its edition or stops on revocation. The five v1 operations stay compatible. [Preview and exercise three synthetic products](docs/integrations/catalog.md).
- Apply [005](db/005.sql) and [new grants](docs/runbooks/catalog.md) with older processes stopped. An activated catalog cannot be removed to roll back. Publish the previous approved assets at a higher generation.
- [M2c](docs/roadmap/phases/02c-catalog/README.md) now precedes M3 and M4. [Queue and worker](docs/engineering/queue-worker.md) documents the three flows, contention and recovery. Provider and production approval remain open.

## 0.3.0 · 22 December 2026 · Local

- **M2-11 to M2-13** [Review corrections and measurements](docs/roadmap/phases/02-hardening/review.md) preserve expiry events, bound retention, separate status reads, isolate content and transport bindings, and split provider, policy and storage code. [003](db/003.sql) and [004](db/004.sql) are required. Follow the [deployment order](docs/engineering/delivery.md).
- **M2b-01 to M2b-05** [Optional telemetry and local incident lab](docs/roadmap/phases/02b-observability/implementation.md) add protected metrics, safe logs, traces, health probes, a dashboard and tested local alerts. No new product HTTP surface.
- **M0-05** [Product boundaries](docs/engineering/product-architecture.md) and [onboarding](docs/integrations/onboarding.md) define ownership and future brand and revision grants. Existing v1 templates and requests remain compatible.

## 0.2.0 · 22 December 2026 · Local

- **M2-01** [Scoped online controls](docs/roadmap/phases/02-hardening/access-controls.md) require [migration 002](db/002.sql) and separate [operator access](docs/runbooks/access.md). A revoked key now fails immediately on protected operations. New submissions to a paused service receive 503 with a retry hint. Discovery also needs database availability.
- **M2-02** [Admission quotas](docs/roadmap/phases/02-hardening/quota.md) use time-window indexes and return the remaining wait for 429 responses.
- **M2-10** [Documentation checks and client examples](docs/roadmap/phases/02-hardening/documentation.md) connect each phase to acceptance cases and detailed implementation evidence. [Three local examples](docs/integrations/README.md) exercise the v1 API. No real provider or product connection.

## 0.1.0 · 21 December 2026 · Local

- **M1-01 through M1-04** [Initial REST implementation](docs/roadmap/phases/01-rest/implementation.md) delivered the scoped API, worker, three template families, offline sink, simulator adapter, ordered feed and PostgreSQL schema. The earlier operator prototype remains independent of the service.
