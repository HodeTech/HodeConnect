# Data ownership and retention

**Staff data.** [M4c-03…05](../roadmap/phases/04c-platform/access.md) separates personnel records, scoped memberships, sessions and approval history from delivery data. M0-03 must settle retention, deletion, backup and data residency before real enrollment.

The [current schema](../../db/001.sql), [control migration](../../db/002.sql), [job context](../../db/003.sql), [cascade index](../../db/004.sql), [catalog](../../db/005.sql), [accounting](../../db/006.sql), [private mode](../../db/007.sql), [template library](../../db/008.sql) [scope transition](../../db/009.sql) [reporting timestamps](../../db/010.sql) and [access bindings](../../db/011.sql) belong to one primary. Every operational lookup includes the complete scope. Product databases and provider systems have their own owners. The following is a technical lifecycle, pending data-owner review in M0.

| Data | Purpose and access | Current lifecycle | Production action |
| --- | --- | --- | --- |
| Product outbox, challenge and eligibility | Producer owns user identity, source event and authorization | Outside HodeConnect. Preserve original key and deadline. | Limit retries and encrypted outbox retention. Recheck redemption and invalidate replaced challenges. |
| Registry and key IDs | Trusted deployment and operator configure scope, verifier and template grants | File read at startup, denial records persist. Operator can see derived credential IDs, scopes and expiry. | Managed secret delivery and independently reviewed identity changes. Never reuse key material. |
| hm_binding | Ordered signed policy and identity digests, credential and peer identifiers, budget, route, stop fence and expiration | Keep every generation for continuity. Expiry ends authority, not retention. | Platform inserts after review. API and worker read. Operator sees recovery identifiers. |
| hm_probe | Scope, generation, opaque check ID, credential and certificate IDs, issue, open and completion times | Valid two minutes. No automatic deletion. Preserve for recovery and audit. | Operator opens, API records progress, publisher verifies recovery. |
| hm_stream | Scoped key check, event sequence, retention floor, catalog generation and bundle digest | Persists for the scope lifetime | Keep stable on restart. Reject key drift and scope reuse. |
| hm_catalog_revision | Scope, artifact kind, revision and content digest. Runtime can only read and insert within the active scope. | No automated pruning. Reusing a name for changed content is refused. | Retain approved source bundles separately through [recovery](../runbooks/catalog.md). Restrict registry publication and archive deletion. |
| hm_template_version, hm_template_change | Scoped plaintext source, schema, engine, policy reference, actor identifier, time and publication decisions. The API can append both, the worker can read versions. Intake and operator have no access. | Delete hides content and permanently reserves its id. No automatic purge. Preview inputs stay in memory. | Keep recipient data and secrets out of copy. Restrict backups. Set retention, audit and destruction policy with the data owner before rollout. Reconcile withdrawals before reopening. |
| hm_message | Encrypted variables and recipient, keyed intent and fingerprint, protected destination, state, times, reference and provider mapping | Clear payload on terminal outcome, acceptance or unknown. Keep eligible retry payload until expiry. Sweep resolved metadata after 30 days from admission. Dispatching, unknown, submitted and delayed records remain available for evidence or review. Initial eligibility, direct acknowledgement, optional server trace parent, catalog content digest and transport digest follow the message lifetime. | Versioned envelope keys, review queue for unresolved holds, explicit upper bounds for sensitive metadata and backup recovery. |
| hm_event | Authorized consumers receive a redacted projection per revision | Seven-day retained prefix policy, scoped cursor floor. No payload or mailbox. | Measure pruning lag, backfill impact and old-cursor recovery. Protect reference values as recipient-adjacent metadata. |
| hm_evidence | Deduplicate event key by route. Associate with the message and kind. | Cascades on message deletion. Retain provider occurrence if known and database receipt time from 010 onward. Never store the raw envelope here. | Confirm retention and audit access. Flag missing historical times and disputed attempts before reporting rates. |
| hm_suppression | Keyed recipient, reason, scope, creation time | Persists beyond message deletion. No automatic release. | Govern project and sender domains, appeals, source evidence, lifetime, export and exceptional release review. |
| hm_control | Service pause or resume, scoped revocation, revision, session user, ticket and DB time | No automatic deletion or reversal of denial. CLI displays latest ten records. | Govern audit access and vault retention separately from current restrictions. Never lose a live restriction through audit cleanup. |
| Provider queue and logs | Provider and infrastructure can hold addresses or headers | No external queue created. Encrypted payload deletion in PostgreSQL does not clear downstream copies. | Approve residency, operators, event fields, provider retention, quarantine expiration and independent deletion evidence. |

[Copy-enabled alerts](../decisions/0010-scoped-submission.md) share a request fingerprint and business reference. Each job protects its own destination and the visible To and CC names and addresses. A blind address appears only in its own encrypted job. Clearing one row does not remove visible headers from sibling rows, downstream mail or backups. Handle access and erasure across all associated message IDs. Events and status never include the address lists. The product must protect the mapping from IDs to original list positions.

## Operational handling

- [Vault](../../src/access/vault.ts) derives purpose-specific keys per scope and authenticates the record ID with the payload. Combined development uses one master. Private deployments separate payload material from the stable lookup secret. The lookup remains a shared failure boundary for API and worker, including legacy version zero. Intake receives only per-scope key-check and recipient material. A privileged restore reader can change the scope setting and must be trusted for the entire backup. The setting orders scoped access within the service and cannot authenticate an arbitrary database client. Store it separately, keep access auditable and prevent unsupervised replacement. Never log SQL parameter values, authorization headers, request bodies, message bodies, cursors, challenge codes or mailbox data. Restrict access to protected identifiers.
- Sweeping is asynchronous. A stopped worker, an overloaded scope or a long transaction may delay deletion. The current process handles up to 100 overdue or abandoned jobs per pass. A second transaction deletes at most 100 old contiguous event rows and 100 resolved message rows. Observability exports only approved metadata with [separate lifetimes](observability.md). Measure time from logical expiry to physical cleanup. Database WAL, replicas, snapshots, dead letters and tracing systems require their own retention tests.
- Use the [rotation procedure](../runbooks/private.md). Each private sweep migrates up to 50 live waiting jobs after expiry and metadata cleanup. Stream and version verifiers prevent rollback or drift. Keep stable lookup continuity across versions for existing intent keys, recipient holds and cursors. Verify recovery and resolve retained unknowns before retiring any key. Removing the live column cannot erase a key or a copy in a retained backup.
- For an access or deletion request, the owning product verifies identity and supplies scoped opaque references. The privacy owner records applicable retention decisions. Remove eligible payload and downstream copies, restrict necessary safety evidence, reconcile deletion markers after backup restoration and return an audited disposition. Do not expose cross-product address discovery or automatically lift restrictions.

[Recovery](../runbooks/recovery.md) · [Operational retention proposals](../operations.md) · [Open decisions](../roadmap/phases/00-scope/README.md)

## Accounting and safety metadata

[006](../../db/006.sql) separates private shared counters from scoped data. The runtime receives no private table grants. Restricted functions compare keyed tags and maintain per-bucket usage, outstanding reserves and UTC monthly estimates. The scoped ledger projects attempt IDs, message IDs, category, times, tariff, size and outcomes. It carries no address or body. Review reasons contain only scope, attempt, reason and time. The first worker scope requests bounded cleanup every five seconds for up to 2,000 raw rate entries older than 48 hours and 100 hourly counters older than 49 hours. Attempt history, hashed receipts, review records, key verifiers, monthly totals and shared restrictions persist. A route lease is overwritten per scope. Intake health is keyed by scope and route to preserve old-route feedback during cutover. Imported spend is stored separately from in-service debits. The trusted publisher maps profile to approved capacity buckets. Never delete a financial hold to satisfy a retention timer. Treat all identifiers as sensitive. Retention, deletion and backup actions require independent review before real traffic. [Operational rules](workflows.md).

## Template source retention

Schema 008 stores complete, **plaintext** template definitions and actor identifiers in PostgreSQL. Database copies and backups retain superseded versions and tombstones. Payload key rotation does not erase them. Use synthetic copy only. Limit reads and backup access, monitor storage and approve disposal before durable use. See [recovery](../runbooks/recovery.md).

**M4c-03** · [Staff records](../../db/staff/001.sql) and [role requests](../../db/staff/002.sql) live in a separate schema. Mutable labels are removed on departure. Identity keys, scoped decisions, revisions and pseudonymous audit history remain for reconciliation pending M0-03. Expired challenges and sessions are rejected on use and pruned on new logins. No provider tokens are retained. [Recovery lock](../../db/staff/recover.sql).

**M4d-01, M4d-11.** [Staff 003](../../db/staff/003.sql) stores creation authorizations, application names, teams, backup contacts, purpose and immutable proposal versions with grant references, operation IDs and ceilings. Synchronization replaces creation grants. Expired access cannot authorize edits. Proposals and emergency decisions persist under scoped access and require owner review before erasure. Use team identifiers, never secrets or addresses in free text. Restrict the primary, archives and encrypted backups to their designated custodians. Pending actions survive restore and require an explicit [reconciliation](../runbooks/staff.md). Login throttles store a digest of the socket peer for the minute bucket. Subsequent login attempts prune old buckets and expired challenges. Message lookup audit records identify the actor, scope and opaque message ID without content.

If [event cleanup](../../src/storage/retention.ts) reports a noncontiguous prefix, the transaction must roll back. Keep the cursor floor unchanged and reconcile the missing sequence against the recovery copy before resuming cleanup.

## M4e-03 · Forward upgrade

Stop all writers and verify a recoverable encrypted snapshot. Append [012](../../db/012.sql) after staff 004 as migration owner. Reapply service, operator and report grants, check isolated logins and compare existing job counts and held balances. Old rows retain a null v2 marker. Deploy readers together before granting version 2 credentials. During rollback disable admissions and retain readers, cancellation barriers and the ledger. Never start an 011 worker on this schema. The signed management package remains management only.

M4e-02 · [İlk inceleme turunda kapsam, varsayılan adres ve geri yükleme düzeltmeleri uygulandı](../roadmap/phases/04e-messaging/foundation.md)

M4e-03 · [İkinci turda ek karantina, yetki ve istemci kontrolleri eklendi](../roadmap/phases/04e-messaging/foundation.md)

## M4e-06 · Assets and designs

Keep only reusable, non-personal design text and synthetic examples in hm_design. Use encrypted, expiring hm_asset payloads with explicit scope. The API cannot promote a file. Require an independent content-type check and scan before promotion. If the scanner is unavailable leave assets disabled. Retain payload keys while unexpired assets depend on them. Never issue credentials to end-user browsers.

M4e-06 · [İlk turda alan bağları ve çıktı boyutu ile çok sürümlü sayfalama düzeltildi](../roadmap/phases/04e-messaging/content.md)

M4e-07 · [İkinci turda dosya toplamı, tarama ve dil seçimi düzeltildi](../roadmap/phases/04e-messaging/content.md)

## M4e-08 · Versioned admission

Use the same stream lock for both API versions. Keep the v2 receipt or cancellation barrier for at least 30 days and retain receipt evidence while any envelope remains. Backup restores must reconcile newer barriers before enabling dispatch. The encrypted envelope holds the frozen content. Report fields omit bodies, header text and user labels. See [recovery](../integrations/v2.md).

M4e-09 · [İlk turda karma kapsam, aylık dönem ve istemci kurtarması düzeltildi](../roadmap/phases/04e-messaging/delivery.md)

For schema 012, `hm_binding.flexible` distinguishes a reviewed v2-only proposal from a legacy check row with no monthly approval. A null legacy balance alone never reopens a stopped identity. Calendar-month accounting retains resolved v2 and mixed-scope metadata for 32 days from the last transition and at least through v2 expiry, including delayed jobs. Remove receipts only when no child remains. The independent v1-only retention schedule remains unchanged. Obtain data-owner approval before live use.

M4e-11 · [İkinci turda bloke işlerin ardında ilerleme, etkin saatler ve v2 gönderici uygunluğu düzeltildi](../roadmap/phases/04e-messaging/usage.md)

Use scoped report and control roles for usage. Report rows contain dimensions, counts and estimated µUSD. The aggregate-only function returns peak per-recipient occupancy without exposing recipient tags. Scope controls serialize new policy revisions with submission and dispatch. Store audit operations and policy history separately from the encrypted message payload. Keep production directories separate from development-only previews.

M4e-13 · [İlk inceleme sonrasında çeviri düzenleme, rol denetimi ve saat dilimi ayrımı güçlendirildi](../roadmap/phases/04e-messaging/experience.md)

M4e-15 · [İkinci inceleme sonucunda ürün bağlantısı, alıcı takibi ve dönem raporu düzeltildi](../roadmap/phases/04e-messaging/experience.md)

**M4e-16 · Isolated recovery.** [The drill](../../scripts/restore.mjs) records v2 before the accounting digest and checks the restored scope under read-only API and worker roles. Compare the encrypted queue, version, draft, rule, receipt, fingerprint and cancellation barrier before reconciliation. Never replay a restored queue into a real adapter. [Reopening conditions](../roadmap/phases/04e-messaging/qualification.md#geri-dönüş-sırası).

M4e-16 · [İlk incelemede 15 entegrasyon belgesi güncellendi ve yayın, geri yükleme, alarm ile yük sınamaları güçlendirildi](../roadmap/phases/04e-messaging/qualification.md)
