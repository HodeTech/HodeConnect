# Private service rehearsal

**Boundary.** [Decision 0007](../decisions/0007-qualification.md) permits synthetic local verification. Use `pnpm test` with OpenSSL and Docker for the [separate API and worker exercise](../../test/private.test.ts). It issues temporary certificates, uses a disposable database and confirms delivery through the local sink. No external network, identity provider, domain, cloud grant, long-term secret storage or provider is qualified here.

## Provision and start

1. Freeze ingress and outbound mail. Follow the [migration order](../engineering/delivery.md). Create four distinct non-owner logins without inheritance, role memberships, administrative privileges, schema creation or RLS bypass. Grant database connection and public schema usage. Apply [roles.sql](../../db/roles.sql) once under the migration owner. Keep the [operator](access.md) separate. Remove the combined development login from a private installation. Verify role isolation, forced policies and rollback with no active transport.
2. Supply a reviewed [registry](../pilot.md) and one protected directory per process. Set `HC_PRIVATE=yes`, `HC_REGISTRY`, `HC_SECRETS_DIR`, `HC_MODE` and a positive integer `HC_EPOCH` up to 2147483647. Omit `HC_DB` and `HC_MASTER`. Put a PostgreSQL URI with the role's login in `database`. Use `sslmode=verify-full` for remote connections with a trusted CA. Only that option and `sslrootcert` are supported. A parameter-free numeric loopback URI permits plaintext in the fixture. Any URI options require `verify-full`. Protect the registry (at most 1 MiB), secrets and keys with mode 0600 or 0400. Require regular files owned by the service user or root, a trusted mount path, a real immediate parent directory and no group or other writes. Use no symlinks. Public CA and leaf certificates may be readable. Use a managed mount, never a checked-in file.
3. For the API and worker put one stable 32-byte random secret encoded as unpadded base64url in `lookup`. Use the original master for an upgrade. Shared safety domains require the same lookup across participating services. Initialize existing scopes before adding siblings. Supply `payload.json` only to API and worker. Its shape is `{"current":1,"keys":{"1":"<unique 32-byte base64url value>"}}`. Never reuse a value. At most eight versions may be mounted. Restrict access to logs, registry verifiers, database backups and all mounts.
4. For API set `HC_API_TLS_DIR` containing the client trust CA `ca.pem`, server chain `cert.pem` and protected `key.pem`. The API terminates mTLS. Forward TLS unchanged through any ingress and configure clients with the server trust CA. Use an authenticated local probe with a client certificate for private TLS health endpoints. Configure each application with a unique `workload` equal to its client certificate SHA-256 fingerprint in lowercase hex without separators. Require TLS 1.3, a CA-issued client certificate with a lifetime at most 24 hours and the application's existing bearer. The server listens on loopback. Keep certificate verification end to end. Replace the fingerprint and restart under controlled drain before expiry. For simulator apps an updated client certificate requires a new workload fingerprint, reviewed plan, fresh evidence and coordinated replacement of both API and worker profile pins. Rotating only the bearer credential leaves pins unchanged. For [diagnostics](observability.md) use a separate CA, certificate and scrape token. Private plaintext OTLP is refused.
5. Start the API first to publish the catalog, capacity bindings and key version. The TLS context is constructed before publication. Scope changes commit individually. If a later scope or port binding fails, inspect every published generation and version and keep dispatch frozen until the fleet agrees. Check discovery and perform a canary only within an approved scope. Start any required intake before authorizing the worker. Review the route lease below. Keep all sessions on the same primary with synchronized clocks. Private operations reject observed differences over two seconds. Within that tolerance, primary time governs deadline checks and cleanup. The worker charges time since its last clock read against the remaining transport timeout. Check `/readyz` on the optional diagnostics port and confirm the actual lease and recent evidence separately.

| Process or controller | DB principal | Extra outbound allowance beyond protected database |
| --- | --- | --- |
| `api` | `hm_api` | None |
| `worker` | `hm_worker` | None for sink. Only approved regional SES send for a separately authorized simulator, [named mailbox exercise](ses.md#named-mailbox-tests) or [local sandbox](amazon.md). For the separate production candidate follow [M4 isolation](rollout.md) |
| `intake` | `hm_inbox` | Only the assigned SQS receive and delete operations during that exercise |
| Independent lease controller | `hm_platform` | Independently checked identity, sender, route, DLQ and feedback health |
| Emergency operator | Separate control login | Independent ticket and audit systems |

Apply deny-by-default network policy at the host or orchestrator. The process split ensures that the API starts neither provider loop and each provider process starts only its own loop. It cannot enforce the host firewall. Record deployment policy and test each identity under platform supervision before qualification. The local sink needs no intake or AWS credentials.

## Intake provisioning

Use a trusted, isolated provisioning host with the reviewed API registry and key mount. After `pnpm build`, set `HC_REGISTRY`, `HC_SECRETS_DIR` and `HC_INTAKE_FILE` to protected paths. The destination must be a new file outside the source tree. Provision all scopes in the intake registry, including disabled routes still collecting evidence.

```sh
node --input-type=module <<'JS'
import {writeFileSync} from 'node:fs'
import {mountedVault} from './dist/src/access/keys.js'
import {protectedFile} from './dist/src/access/tls.js'
import {registry,scope} from './dist/src/access/registry.js'
import {decode} from './dist/src/shared/json.js'
const v = mountedVault(process.env.HC_SECRETS_DIR)
const apps = registry(decode(protectedFile(process.env.HC_REGISTRY,1048576)))
const keys = Object.fromEntries(apps.map(scope).map(s => [s,v.intakeMaterial(s)]))
writeFileSync(process.env.HC_INTAKE_FILE,JSON.stringify(keys),{mode:0o600,flag:'wx'})
JS
```

The generated bundle binds each recipient key to its scope check. A mismatch fails intake startup. Mount the result as `intake.json` beside the inbox `database` file. Never place `lookup` or `payload.json` in that mount. Verify correlation before renewal. Revoke any historical inbox access to the lookup and assess prior exposure separately. A changed mount cannot invalidate a copied key.

## Simulator startup

For staging only, before starting private API and worker processes, pin `HC_SES_PROFILES` from the independently approved [plans](ses.md). Use the `profile` value of each enabled SES application, separated by commas without spaces. Each digest binds the credential-free registry profile, workload, catalog and renderer. Never derive these pins from the running process. Mismatch or missing pins stop startup. Remove stale pins when disabling an entry or moving it to the sink. Simulator and named test intake do not use these pins. Production uses the separate [canary review and session pins](rollout.md). The separate [local sandbox](amazon.md) pins all three processes with `HC_ALLOW_SES_SANDBOX=yes` and only permits on-demand worker dispatch. Use `HC_ALLOW_SIMULATOR=yes` for simulator routes and `HC_ALLOW_SES_TEST=yes` for named test routes. Each flag enables only its own type.

## Authorize a route

For a named test, use the separate [one-attempt mailbox procedure](ses.md#named-mailbox-tests). For a first or long-idle simulator route without a recent correlated event, the only commissioning path is the [independent one-attempt procedure](ses.md#commissioning). Its separate approval must bind the same scope, route, budget, epoch and absolute cutoff. Never renew this lease. Use the SQL below only with the independently enforced one-attempt stop in place.

For regular SES authorization, compare the [offline plan and observed controls](ses.md) first. The platform controller must independently validate the exact reviewed [route digest](../../src/messages/render.ts), account, sender, budget, intake health and approval expiry. An empty queue alone cannot prove that the provider publishes evidence. Keep the lease absent whenever proof is unavailable. There is no public management API or automatic approval loop. For grants and revocations bind the scope, epoch and `leaseRoute(app)` digest as parameters under `hm_platform`. Use `psql` variables `approved_scope`, `approved_epoch`, `route_digest` and `approved_until` supplied by the controller. Use an absolute UTC cutoff no later than the earliest independent evidence expiry, including the SES check’s `evidenceExpiresAt` for regular grants. Stop if the cutoff has passed. Use one transaction and check the affected row before commit.

```sql
BEGIN;
SELECT set_config('hodeconnect.scope', :'approved_scope', true);
SELECT epoch, valid_until, enabled
FROM hm_lease(:'approved_epoch'::integer, :'route_digest', LEAST(clock_timestamp() + interval '2 minutes', :'approved_until'::timestamptz), true);
COMMIT;
```

Renew only a still-valid authorization under the same epoch and route after fresh checks. Maximum lifetime is five minutes. Stop renewal on uncertainty. To revoke immediately call `SELECT * FROM hm_lease(:'approved_epoch'::integer, :'route_digest', NULL, false)` with the exact epoch and digest under the same transaction-local scope. Both paths acquire the scope lock before changing the row. Verify the disabled result after commit. On a conflict keep transport blocked, inspect the current lease and repeat the stop for the active epoch. Disable network access and [pause](access.md) as well. Fix any failed authorization and start a higher epoch before resuming. A simulator worker needs a healthy intake poll for that route and epoch within 30 seconds. Heartbeats on an original route remain separate after cutover. Retire superseded intakes on the same route. Malformed or unmatched messages, polling errors and interrupted acknowledgements mark the route unhealthy. A recorded failure or a gap over 30 seconds prevents a healthy heartbeat on the same epoch, even after restart. Intake continues to process valid proof. If PostgreSQL cannot record a stop, the old heartbeat may remain usable until expiry. The running intake retries the outstanding stop before another long receive. Revoke independently and deny transport immediately. For recovery retire superseded instances, obtain a new approval and start intake and workers under a higher epoch. Keep the old event path during a route change. Plan an explicit drain, revocation and a higher epoch for intake replacement too. Interrupting an in-flight receive may record an unhealthy cycle. Monitor actual feedback lag and redrive independently.

The worker verifies the route before interpreting a queued job and again after capacity locks. The final transaction serializes with evidence and activation. It rechecks pause, recipient holds, settlement disputes, route, generation, expiry and attempt before the call. A private claim over ten seconds old cannot pass the final check. A last check cannot recall a network call or fence a process paused **after** that check. Stop the process and revoke transport credentials before replacing it. If the final check rejects before transport starts, the dispatch loop releases that reservation and returns an eligible message to `retry_wait` in one transaction. A crash or failed cleanup can leave a hold. After 60 seconds or deadline the sweep moves a stranded handoff to unknown. Reconcile the original attempt. Never assume the message is safe to resend.

## Rotate and recover

- Stop new work, pause dispatch and drain in-flight attempts. Back up the approved readers separately. Add a fresh higher version, retain every live reader and publish via API startup. Start matching workers. A stale process cannot publish an older version, admit new work or claim the next message. Exact replay still recovers an authorized receipt.
- Each worker pass expires old jobs first and rewrites at most 50 eligible waiting payloads per scope. A corrupt ciphertext stays in place. Healthy rows in its batch can commit and the sweep reports an incomplete rotation. Freeze and investigate before retiring readers. Check outstanding versions using scoped counts grouped by `payload_version` and state. Verify live payload removal after settlement or expiry. Keep the reader until waiting and dispatching counts reach zero and backup obligations are satisfied. Legacy version zero derives from the stable lookup. Replacing that lookup requires a separate migration of intent, recipient, suppression and cursor state.
- On drift or missing readers, leave dispatch frozen, restore the original reader set and publish any rollback as a newer writer version. Preserve the stream, leases, denials, ledger and restrictions. Follow [isolated recovery](recovery.md) and compare independent audit evidence before any resume. Neither a restored backup nor a matching key check authorizes sending.

## M4d-01…03

Stop staff writes, sync and deployments. Verify recovery and retain the first twelve ledger entries. Append [staff 003](../../db/staff/003.sql) at position 13 once as owner. Refresh grants. Use schema.staff 3 and verify a new signed plan. For each directory refresh supply creators as a list of objects with sub, source admin scope, membership revision (defaults to 1) and UTC until within 24 hours. Omission removes the grant. Recovery requires a new generation and fresh eligibility. Keep writes off on mismatch.

Refresh hm_reports using [the new grants](../../db/reports.sql) before restarting. Template metadata exposes identifiers and active versions only. Hold on missing grants.

## M4d-04…06

Install [011](../../db/011.sql) only after staff 003 on the private ledger (entry 14, service 11). On a service-only database append 011 after 010. Reapply split grants and report grants. Force RLS and retain every binding generation. Stop any old API and worker before publishing the first binding. Use separate read-only mounts for the deployment controller, API and worker. HC_BINDING_DIR holds binding.json plus independent root.pem and issuer.pem, with the reviewed client CA file ca.pem for the worker. API uses its TLS directory CA. Set HC_PUBLISH_DIR on the [controller](../../scripts/publish-binding.mjs) with the same evidence, registry, platform database and decision containing epoch, digest, host and database. A mismatch or expired head blocks service. Never drop the head to recover.

For a new database first initialize the stream with access, provider egress and producers physically closed, before the first signed generation. Once a binding exists, every API and worker must match it before changing local catalog or quota state. A staged candidate can start only after publication. Stop old processes in a closed maintenance window. Keep intake separate. On the single VM run API and staff in the host network namespace with the TCP relay, loopback only and distinct users. Pin approved external names through private DNS to a restricted relay that passes TLS through by SNI on port 443. Direct port 8200 and a generic environment proxy are incompatible with this profile.

## M4d-07…09

Yayın girdisinde active için policy.request içine operation, generation ve aynı spec alınır. Portalın requested sürümünü ve özeti karşılaştır. Arşiv aktarımı ve güncel dizin eşitlemesi olmadan yayımlama. Her uygulamanın korumalı personel dizinindeki providers/<kapsam> dosyası salt okunur ön izleme içindir. [Ölçüm şeması](../../src/access/provider.ts) ve [sentetik örnek](../../test/provider.test.ts) ile kontrol et. Sondaki noktaları kaldır, adları küçük harfe çevir. Alan sahibi tüm kayıtları ve çakışmaları, en düşük TTL’yi, yanıt denemesini, yetkili sunucularla bağımsız çözümleyicinin eşleşmesini doğrular. DKIM seçicileri ilgili hesabın SES çıktısından gelir. Kayıp ve çakışmaları ayrı incele. Otomatik DNS yazımı yoktur.

Onaylı SES ölçümünü policy.provider içinde imzala. Tek merkez tüm veritabanlarına ayrılan payları aynı kayıt üzerinden uzlaştırır. Başka ortama pay devretme. Hız ve günlük kullanım için tampon bırak. Ölçümden itibaren en kısa TTL veya 300 saniyeden önce bağı yenile. Bu korumalı yol ayrı SES kabulü de gerektirir. Süre veya onay kaybında dur. Geçiş öncesi birikmiş eski sürümsüz işleri tüket ya da iptal et. Geri bildirim yolunu açık tut.

Release controller · hm_platform oturumunda tek işlemde `select set_config('hc.anchor',$1,true)` ile onaylı kapsamı bağla. `select scope,revision,spec,generation,operation,digest from staff.requested where scope=$1` çıktısını yalnız korumalı ortamda işle. İmzalayan bağımsız taraf içeriği ve üst sınırları doğrular. Talep olmadan üretim kontrol kaydı oluşturma. İlk kayıt için gerçek talebi kontrol kipinde kullan. Aynı revizyonda farklı özet kabul edilmez. Operasyon gözleminde sendingEnabled, productionAccessEnabled ve [leaseRoute](../../src/messages/render.ts) değerini ilgili kurulum ve gerçek sağlayıcı olay yolundan doğrula.

## M4d-10…12

**Bağlantı.** Uygulamalar içinde Bağlantı bölümünde kayıtlı kimliği seç. Kapsamı ve iş kaydını doğrula. Ürünün mTLS ortamında `pnpm mail:check --probe` çalıştır. İki dakika içinde aynı nesille alınan makbuzu yenilenmiş ekranda karşılaştır. İşlem okuma ve yazma kimliklerini ayırır. Kontrol kimliği ve UTC zamanı tek başına teslimat yetkisi vermez. Otomatik ürün yardımcısı kurulmadığında komutu ürün sunucusundan çalıştırmak gerekir.

**Müdahale.** Ayrı operatör rolüyle `pnpm control status <kapsam>` çalıştır. Aynı kapsam, sıra ve kayıtla `pnpm control stop <kapsam> <sıra> <iş-kaydı>` erişimi kapatır. Sadece sertifika için `pnpm control certificate <kapsam> <sıra> <iş-kaydı> <sertifika-kimliği>` kullan. Anahtar iptali için revoke, geçici gönderim duraklatması için pause geçerlidir. Özet kimlikler doğrulayıcı değildir. Personel dizini kaybında aynı bağımsız operatör yolu gereklidir. İptali ayrıca kasaya, CA ve VPN'e uygula. Yeni devirleri ve sürmekte olanları ayır, gecikmiş kanıtları almaya devam et. Arşive ve dış alarma durumu ilet.

**Kurtarma.** Stop sonrasında resume yasaktır. Yetkili kişi son arşivlenmiş politikayı ve olay nedenini inceler. Yeni anahtar, yeni sertifika ve daha yüksek güven nesli ile imzalı check bağını yayımla. Daha önce durdurulan nesillerin kimliklerini taşıma. Önce denetim, sonra ayrı active kararı gerekir. Tam yedek dönüşünde eski denetim kayıtlarına güvenme. Dış arşivle karşılaştırıp yeni kimlik ve nesil olmadan giriş açma. Dönüş paketi 011 ve personel 003 ile uyumlu olmalıdır.

Her tam durdurmadan sonra imzalı politikaya son stop satırının revision değerini ondalık metin olarak afterStop alanında koy. Sonraki yenilemelerde de taşı. Yeni nesil check işletime alınmadan önce eski kimliklerin geçersiz olduğunu doğrula. Check bağındaki her geçerli kimlik aynı nesilde son on dakikada ürün denetimini tamamlamalı. İlk active için kayıt özeti, talep, güven nesli ve kimlikler aynı kalır. Kapsamda tek açık işlem, aynı anahtarda iki dakikada bir denetim, tamamlanan denemeden sonra başka anahtar için en az beş saniye bekleme uygulanır. Durdurma teyitsiz kaldığında aynı komutu tekrarlamadan bağımsız müdahale yolunu kullan.
