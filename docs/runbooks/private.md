# Private service rehearsal

**Boundary.** [Decision 0007](../decisions/0007-qualification.md) permits synthetic local verification. Use `pnpm test` with OpenSSL and Docker for the [separate API and worker exercise](../../test/private.test.ts). The [signed route test](../../test/provider-fixture.ts) also starts both processes with `HC_BINDING_DIR`. Mount a private copy of `ca.pem` for the worker with the same bytes as the API trust CA. The rehearsal issues temporary certificates, uses a disposable database and confirms delivery through the local sink. No external network, identity provider, domain, cloud grant, long-term secret storage or provider is qualified here.

**Product integration.** The [REST v2 connection guide](../integrations/network.md) defines the client files, required scope header, capability discovery and two-step check. The [messaging registry](../../src/messaging/settings.ts) accepts only `sink` and `ses-production` routes for this API. Simulator evidence below does not qualify a product route. A management-only installation has no product listener. Verify the signed binding, active rights and separate delivery approval before admitting traffic.

## Provision and start

1. Freeze ingress and outbound mail. Follow the [migration order](../engineering/delivery.md). Create four distinct non-owner logins without inheritance, role memberships, administrative privileges, schema creation or RLS bypass. Grant database connection and public schema usage. Apply [roles.sql](../../db/roles.sql) once under the migration owner. Keep the [operator](access.md) separate. Remove the combined development login from a private installation. Verify role isolation, forced policies and rollback with no active transport.
2. Supply a reviewed [registry](../pilot.md) and one protected directory per process. Set `HC_PRIVATE=yes`, `HC_REGISTRY`, `HC_SECRETS_DIR`, `HC_MODE` and a positive integer `HC_EPOCH` up to 2147483647. Omit `HC_DB` and `HC_MASTER`. Put a PostgreSQL URI with the role's login in `database`. Use `sslmode=verify-full` for remote connections with a trusted CA. Only that option and `sslrootcert` are supported. A parameter-free numeric loopback URI permits plaintext in the fixture. Any URI options require `verify-full`. Protect the registry (at most 1 MiB), secrets and keys with mode 0600 or 0400. Require regular files owned by the service user or root, a trusted mount path, a real immediate parent directory and no group or other writes. Use no symlinks. Public CA and leaf certificates may be readable. Use a managed mount, never a checked-in file.
3. For the API and worker put one stable 32-byte random secret encoded as unpadded base64url in `lookup`. Use the original master for an upgrade. Shared safety domains require the same lookup across participating services. Initialize existing scopes before adding siblings. Supply `payload.json` only to API and worker. Its shape is `{"current":1,"keys":{"1":"<unique 32-byte base64url value>"}}`. Never reuse a value. At most eight versions may be mounted. Restrict access to logs, registry verifiers, database backups and all mounts.
4. For API set `HC_API_TLS_DIR` containing the client trust CA `ca.pem`, server chain `cert.pem` and protected `key.pem`. The API terminates mTLS. Forward TLS unchanged through any ingress and configure clients with the server trust CA. Use an authenticated local probe with a client certificate for private TLS health endpoints. Configure each application with a unique `workload` equal to its client certificate SHA-256 fingerprint in lowercase hex without separators. Require TLS 1.3, a CA-issued client certificate with a lifetime at most 24 hours and the application's existing bearer. The server listens on loopback. Keep certificate verification end to end. For a client overlap, pin the successor in `nextWorkload` and sign the new credential pairs before draining and retiring the old ones. Each activation requires fresh probes for every current pair. Server leaf renewal has [separate checks](#m4f-06--kapsama-katılma-ve-yenileme). For simulator apps an updated client certificate requires a new workload fingerprint, reviewed plan, fresh evidence and coordinated replacement of both API and worker profile pins. Rotating only the bearer credential leaves pins unchanged. For [diagnostics](observability.md) use a separate CA, certificate and scrape token. Private plaintext OTLP is refused.
5. Start the API first to publish capacity bindings and key version. The TLS context is constructed before publication. Scope changes commit individually. If a later scope or port binding fails, inspect every published generation and version and keep dispatch frozen until the fleet agrees. Check discovery and perform a canary only within an approved scope. Start any required intake before authorizing the worker. Review the route lease below. Keep all sessions on the same primary with synchronized clocks. Private operations reject observed differences over two seconds. Within that tolerance, primary time governs deadline checks and cleanup. The worker charges time since its last clock read against the remaining transport timeout. Check `/readyz` on the optional diagnostics port and confirm the actual lease and recent evidence separately.

| Process or controller | DB principal | Extra outbound allowance beyond protected database |
| --- | --- | --- |
| `api` | `hm_api` | None |
| `worker` | `hm_worker` | None for sink. Only approved regional SES send for a separately authorized simulator, [named mailbox exercise](ses.md#named-mailbox-tests) or [local sandbox](amazon.md). For production follow [M4 isolation](rollout.md). Only a separately approved [Zoho](zoho.md) binding adds HTTPS to its single regional cpaas.zoho.eu or cpaas.zoho.com endpoint |
| `intake` | `hm_inbox` | Assigned SQS receive and delete. Optional Zoho intake listens on loopback TLS behind a dedicated gateway for POST /events. No provider send authority |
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

The simulator and named mailbox launchers are retired. Use [synthetic verification](../integrations/email.md) and [per-identity probes](../integrations/network.md).

## Authorize a route

Use the [signed production review](rollout.md#production-review-file) and the [product installation](#m4f--ürün-kurulumu). Verify the archived request, one fresh probe for each active identity and matching provider observations before publishing an active generation. A standalone lease cannot replace the signed binding. On uncertainty keep dispatch stopped and reconcile the recorded head and external witness.

## Rotate and recover

- Stop new work, pause dispatch and drain in-flight attempts. Back up the approved readers separately. Add a fresh higher version, retain every live reader and publish via API startup. Start matching workers. A stale process cannot publish an older version, admit new work or claim the next message. Exact replay still recovers an authorized receipt.
- Each worker pass expires old jobs first and rewrites at most 50 eligible waiting payloads per scope. A corrupt ciphertext stays in place. Healthy rows in its batch can commit and the sweep reports an incomplete rotation. Freeze and investigate before retiring readers. Check outstanding versions using scoped counts grouped by `payload_version` and state. Also count unexpired `hm_asset` rows per scope, version and state. [Rotation](../../src/storage/keys.ts) rewrites waiting messages only. Retain readers for every unexpired asset, even if quarantined or revoked. The [isolated rehearsal](../../scripts/restore.mjs) checks a synthetic upload’s quarantine state, expiration, reader version and encrypted and decrypted contents alongside the v2 receipt, waiting envelope, draft and rule history. Verify live payload removal after settlement or expiry. Keep the reader until waiting and dispatching counts reach zero and backup obligations are satisfied. Legacy version zero derives from the stable lookup. Replacing that lookup requires a separate migration of intent, recipient, suppression and cursor state.
- On drift or missing readers, leave dispatch frozen, restore the original reader set and publish any rollback as a newer writer version. Preserve the stream, leases, denials, ledger and restrictions. Follow [isolated recovery](recovery.md) and compare independent audit evidence before any resume. Neither a restored backup nor a matching key check authorizes sending.

## M4d-01…03

Stop staff writes, sync and deployments. Verify recovery and retain the first twelve ledger entries. Append [staff 003](../../db/staff/003.sql) at position 13 once as owner. Keep every writer stopped. Complete service 011 at position 14, append [staff 004](../../db/staff/004.sql) at position 15, then [service 012](../../db/012.sql) at position 16, [service 013](../../db/013.sql) at position 17, [service 014](../../db/014.sql) at position 18 and [service 015](../../db/015.sql) at position 19. Reapply all grants before signing the new plan for service 15 and staff 4. Never edit earlier ledger entries. There is no intermediate launch. Use a complete directory snapshot at most 30 seconds old. Readiness expires after 60 seconds. For each directory refresh supply creators as a list of objects with sub, source admin scope, membership revision (defaults to 1) and UTC until within 24 hours. Omission removes the grant. Recovery requires a new generation and fresh eligibility. Keep writes off on mismatch.

Refresh hm_reports using [the new grants](../../db/reports.sql) before restarting. Review scoped access to rule history, template identifiers, versions and v2 reporting dimensions. Do not grant the reporter message bodies, design definitions, asset bytes or recipient tags. Hold on missing grants.

## M4d-04…06

Install [011](../../db/011.sql) only after staff 003 on the private ledger (entry 14, service 11), then append staff 004 (entry 15), service 012 (entry 16), service 013 (entry 17), service 014 (entry 18) and service 015 (entry 19). On a service-only database append 011 through 015 after 010. Reapply split grants, [operator grants](../../db/operator.sql), report grants and, for private installations, staff grants. Force RLS and retain every binding generation. Stop any old API and worker before publishing the first binding. Use separate read-only mounts for the deployment controller, API and worker. HC_BINDING_DIR holds binding.json plus independent root.pem and issuer.pem, with the reviewed client CA file ca.pem for the worker. API uses its TLS directory CA. Set HC_PUBLISH_DIR on the [controller](../../scripts/publish-binding.mjs) with the same evidence, registry, platform database and decision containing epoch, digest, host and database. A mismatch or expired head blocks service. Never drop the head to recover.

For a new database first initialize the stream with access, provider egress and producers physically closed, before the first signed generation. Once a binding exists, every API and worker must match it before changing local catalog or quota state. A staged candidate can start only after publication. Stop old processes in a closed maintenance window. Keep intake separate. On the single VM run API and staff in the host network namespace with the TCP relay, loopback only and distinct users. Pin approved external names through private DNS to a restricted relay that passes TLS through by SNI on port 443. Direct port 8200 and a generic environment proxy are incompatible with this profile.

## M4d-07…09

Yayın girdisinde active için policy.request içine operation, generation ve aynı spec alınır. Portalın requested sürümünü ve özeti karşılaştır. Arşiv aktarımı ve güncel dizin eşitlemesi olmadan yayımlama. Her uygulamanın korumalı personel dizinindeki providers/<kapsam> dosyası salt okunur ön izleme içindir. [Ölçüm şeması](../../src/access/provider.ts) ve [sentetik örnek](../../test/provider.test.ts) ile kontrol et. Sondaki noktaları kaldır, adları küçük harfe çevir. Alan sahibi tüm kayıtları ve çakışmaları, en düşük TTL’yi, yanıt denemesini, yetkili sunucularla bağımsız çözümleyicinin eşleşmesini doğrular. DKIM seçicileri ilgili hesabın SES çıktısından gelir. Kayıp ve çakışmaları ayrı incele. Otomatik DNS yazımı yoktur.

Onaylı SES ölçümünü policy.provider içinde imzala. Tek merkez tüm veritabanlarına ayrılan payları aynı kayıt üzerinden uzlaştırır. Başka ortama pay devretme. Hız ve günlük kullanım için tampon bırak. Ölçümden itibaren en kısa TTL veya 300 saniyeden önce bağı yenile. Bu korumalı yol ayrı SES kabulü de gerektirir. Süre veya onay kaybında dur. Geçiş öncesi birikmiş eski sürümsüz işleri tüket ya da iptal et. Geri bildirim yolunu açık tut.

Release controller · hm_platform oturumunda tek işlemde `select set_config('hc.anchor',$1,true)` ile onaylı kapsamı bağla. `select scope,revision,spec,generation,operation,digest from staff.requested where scope=$1` çıktısını yalnız korumalı ortamda işle. İmzalayan bağımsız taraf içeriği ve üst sınırları doğrular. Talep olmadan üretim kontrol kaydı oluşturma. İlk kayıt için gerçek talebi kontrol kipinde kullan. Aynı revizyonda farklı özet kabul edilmez. Operasyon gözleminde sendingEnabled, productionAccessEnabled ve [leaseRoute](../../src/messages/render.ts) değerini ilgili kurulum ve gerçek sağlayıcı olay yolundan doğrula.

## M4d-10…12

**Bağlantı.** Uygulamalar içinde Bağlantı bölümünde kayıtlı kimliği seç. Kapsamı ve iş kaydını doğrula. Denetimi başlat. Ürünün mTLS ortamında [bağlantı denetimini](../integrations/network.md) `pnpm mail:check --probe` ile çalıştır. İki dakika içinde aynı nesille alınan makbuzu yenilenmiş ekranda karşılaştır. İşlemi her güncel eşleşme için tekrarla. Etkinleştirme sırasında son on dakikadaki tamamlanan denetimler aranır. Okuma ve yazma kimliklerini ayır. Kontrol kimliği ve UTC zamanı tek başına teslimat yetkisi vermez. Otomatik ürün yardımcısı kurulmadığında komutu ürün sunucusundan çalıştırmak gerekir.

**Müdahale.** Ayrı operatör rolüyle `pnpm control status <kapsam>` çalıştır. Aynı kapsam, sıra ve kayıtla `pnpm control stop <kapsam> <sıra> <iş-kaydı>` erişimi kapatır. Sadece sertifika için `pnpm control certificate <kapsam> <sıra> <iş-kaydı> <sertifika-kimliği>` kullan. Anahtar iptali için revoke, geçici gönderim duraklatması için pause geçerlidir. Özet kimlikler doğrulayıcı değildir. Personel dizini kaybında aynı bağımsız operatör yolu gereklidir. İptali ayrıca kasaya, CA ve VPN'e uygula. Yeni devirleri ve sürmekte olanları ayır, gecikmiş kanıtları almaya devam et. Arşive ve dış alarma durumu ilet.

**Kurtarma.** Stop sonrasında resume yasaktır. Yetkili kişi son arşivlenmiş politikayı ve olay nedenini inceler. Yeni anahtar, yeni sertifika ve daha yüksek güven nesli ile imzalı check bağını yayımla. Daha önce durdurulan nesillerin kimliklerini taşıma. Önce denetim, sonra ayrı active kararı gerekir. Tam yedek dönüşünde eski denetim kayıtlarına güvenme. Dış arşivle karşılaştırıp yeni kimlik ve nesil olmadan giriş açma. M5 sonrasında dönüş paketi servis 015, personel 004, etkin yetki nesli ve kalıcı v2 kayıtlarıyla uyumlu olmalıdır.

Her tam durdurmadan sonra imzalı politikaya son stop satırının revision değerini ondalık metin olarak afterStop alanında koy. Sonraki yenilemelerde de taşı. Yeni nesil check işletime alınmadan önce eski kimliklerin geçersiz olduğunu doğrula. Check bağındaki her geçerli kimlik aynı nesilde son on dakikada ürün denetimini tamamlamalı. İlk active için kayıt özeti, talep, güven nesli ve kimlikler aynı kalır. Kapsamda tek açık işlem, aynı anahtarda iki dakikada bir denetim, tamamlanan denemeden sonra başka anahtar için en az beş saniye bekleme uygulanır. Durdurma teyitsiz kaldığında aynı komutu tekrarlamadan bağımsız müdahale yolunu kullan.

**İlk kurulum.** Üretimde API ve işçi için `HC_BINDING_DIR` zorunludur. Yeni kapsam için de boş durumun bağımsız `HC_ACCESS_WITNESS` değerini hazırla. Önceden `hm_stream` satırı oluşturulduysa başlatmayı tekrarlama. İlk boş kapsamda yalnız yalıtılmış API’yi `HC_INITIALIZE_ONLY=yes` ile bağ dizini vermeden bir kez çalıştır. Akışı ve kataloğu hazırlayıp port açmadan çıkar. Mevcut imzalı kapsamı bu yolla geriye döndüremezsin. Kurulum ve gözlem sırasında personel tabloları salt okunurdur. Bu sırada imzalı talep yayımlanamaz veya yenilenemez. Süreleri önceden kontrol et. Dış giriş kapalıyken kurulum kapısını bitir. Ayrı dizin ve arşiv kontrollerinden sonra yetkili yönetim yazmalarını aç, talebi kaydet ve arşivle. İmzalı kontrol bağını yayımla. İlk kurulum değişkenini kaldır ve imzalı dosyalarla API ve işçiyi başlat. Ürün ağına yalnız kontrol erişimi ver. Bağ doğrulaması ve onay sonrası etkin bağla yeniden başlat. Süre aşımında veya kısmi aktivasyonda kapalı kal.

**Gözlem.** Sertifika tarihi göstermek için yalnız açık X.509 yaprağını `HC_STAFF_DIR/certificates/<kapsam>/<sertifika-kimliği>.pem` altında korumalı dosya olarak ver. Kimlik, kontrol durumundaki tam sertifika tanıtıcısıdır. [Aracı](../../scripts/machine.mjs) ile aynı yarı ömür hedefi gösterilir. Özel anahtar ve oturum bilgilerini panele taşıma. İşlem geçmişindeki kısa kimlikleri tam operatör kaydıyla eşleştir.

### M4d-06 ve M4d-11 · Bağımsız doğrulama

Üretim için `HC_BINDING_ROOT` değerini dağıtım sorumlusu, yayın klasörünü yazan süreçten ayrı bir kaynaktan sağlar. Değer [fingerprint](../../src/platform/plan.ts) fonksiyonunun Ed25519 kökünün SPKI DER baytlarının standart base64 metnine uygulanmasıyla hesaplanır. Kök, veren ve güven paketi değişikliklerinde imzalı kararı ve süreçleri birlikte yenile. Hem `check` hem `active` için güncel arşivlenmiş `policy.request` zorunludur.

1. Üretimde her kapsamın `pnpm control status <scope>` çıktısındaki `witness` değerini bağımsız ve geri alınamayan dış kayıtta doğrula. Değer kapsamı, son bağın neslini, özetini, `after_stop` değerini, en büyük kontrol revizyonunu ve son durdurmayı kapsar. İlk kurulumda `hm_stream` henüz yoksa `control status` kullanılamaz. Yalnız daha önce hiç kurulmadığı bağımsız envanterde doğrulanan kapsam için `fingerprint({scope,head:null,revision:null,stopped:null})` ile boş durumun onayını kaydet. `scope` tam dört parçalı kapsamdır. Aşağıdaki hesap, derlenmiş paketin bulunduğu güvenilir ortamda yapılır. Geri yüklemede boş değer üretme.

   ```sh
   node --input-type=module -e 'import {fingerprint,fullScope} from "./dist/src/platform/plan.js"; const scope=fullScope.parse(process.argv[1]); console.log(fingerprint({scope,head:null,revision:null,stopped:null}))' "${SCOPE:?}"
   ```

2. Yayıncıya işlem öncesi, API ve işçiye açılış öncesi o kapsamın son onaylı değerini `HC_ACCESS_WITNESS` olarak ver. Her kontrol ve yayın sonrasında dış kaydı güncelle. Ani durdurma dış kayıt yazımını beklemez. Dış kayda iletim başarısızsa yeniden başlatmayı ve terfiyi kapalı tut.
3. Kurtarmada yedekten hesaplanan değeri onay yerine kullanma. Önce eski birincili ayır. Dışarıdaki tüm kararları, ek iptalleri, revizyonları ve bağları doğrula. Kayıp kararları sahip denetiminde sırayla uzlaştır. Fark, eksik geçmiş veya kanıt yokluğunda kapalı kal. [Yerel prova](../../scripts/restore.mjs) arşivi süreç belleğinde taklit eder. Bağımsız saklama, kesinti ve geri dönüş saha kanıtı gerektirir.

## M4d-12 · Birincil sunucu değişikliği

Her yeni üretim API ve işçi bağlantısı, birincil sunucunun açılış zamanı ve veritabanı kimliği ile bağımsız `HC_ACCESS_WITNESS` değerini karşılaştırır. Yalnız [ardışık etkin SES yenilemesinde](product-release.md#etkin-kaydı-yenileme) bağımsız ilk tanık ve imzalı yeni nesilden türetilen tanık bellekte ilerleyebilir. Birincil değişiminde veya denetim kararı uyuşmazlığında işlemleri durdur ve uzlaştır. Planlı kontrol değişikliğinde bağımsız defteri yenile, eski havuzları boşalt ve doğrulanmış değerlerle yeniden başlat. Yedekten dönüşte eski birincili dışarıdan yalıt. [Kurtarma](recovery.md) adımlarını tamamlamadan yeni tanık üretme. Saha provası ayrı bir kabul koşuludur.

İmzalı sağlayıcı rotasında her işlem kimliği incelenmiş `workload` veya `nextWorkload` sertifikasıyla eşleşmelidir. Aynı kapsamda farklı işlem anahtarları aynı onaylı sertifikayı paylaşabilir. SES üretiminde `previous` yalnız `check` aşamasında, imzalı eski ve yeni kimliklerle en fazla 15 dakika ve yaprak süresi içinde kullanılabilir. Etkin nesilde eski kimliklere yer verme. SES değişikliğinde gönderimi durdur, yeni sertifikayı ayrı incelet, mevcut durumu uzlaştır ve daha yüksek nesille başlat. Aynı kanıtı ikinci bir sertifika için kullanma. Personel kontrolü için arşivlenen panel işlemini kullan. Bağımsız operatör denetiminde görevli, iş kaydı ve dönen kontrol kimliğini dış denetim defterinde birlikte sakla. `hm_probe` bu kimlikleri tek başına tutmaz.

## Management network

For a single host, update the [inventory](../../infra/single/main.tf) and [preflight](../../src/platform/plan.ts) together. Pin the approved public IPv4 /32 for each of `staff`, `admin`, `link` and the outbound relay `egress`. Supply `product: null` for management. Old inventories need explicit review. Never use sample addresses as defaults.

| Interface on application host | UDP entry | Inner traffic |
| --- | --- | --- |
| [Staff](../../infra/host/hc-staff.conf.example) | 51820 | Private DNS on TCP/UDP 53 and TLS on 443 |
| [Administration](../../infra/host/hc-admin.conf.example) | 51823 | SSH from the management peer only |
| [Service link](../../infra/host/hc-link.conf.example) | 51822 | Outbound identity, encrypted archive and two public certificates on TCP 18443–18445 |
| [Product](../../infra/host/hc-product.conf.example) | 51821 | Application TLS only after a separate product approval |

1. Preserve a tested independent console and schedule rollback. Validate each peer and use distinct keys even behind one NAT. Check both IP families, host and cloud rules, private interfaces and the permitted egress path. Reconcile the live network, labels, protection and IPv6 before adopting a host. Block replacement, broad egress or a second plan with changes.
2. Generate both management files with [management.sh](../../infra/host/management.sh). Define the addresses named in [hc.nft](../../infra/host/hc.nft). Omit only `product_peer` for management. Run [host checks](../../checks/host.sh) and validate the rendered deployment files under their actual runtime versions before changing listeners. Preserve unrelated host rules.
3. [HAProxy](../../infra/host/haproxy.cfg) accepts only the two configured staff SNI names. Forward the panel connection with PROXY v2. Keep the identity connection as TLS through the service tunnel. Restrict the directory bridge to the required user and credential reads. Reject other hosts. Check the staff issuer and the panel callback separately. Verify browser trust without exceptions. A successful discovery response does not prove a browser can enroll a passkey.
4. Verify the certificate chain, SAN, lifetime, public key and serial served after each reload. Keep private keys on their originating host. Test a new management connection before releasing rollback. On failure restore the last valid chain and reviewed configuration for the affected service, recheck its listener and leave product ingress closed. Never reset the shared host firewall.
5. Follow [recovery](recovery.md) with dispatch stopped. Verify base backups and replay archived WAL in an isolated instance. Confirm both pre-backup and later records. Check disk limits and the last recoverable transaction before resuming. Preserve prior encrypted snapshots through rollback.

### Management publication and certificate checks

Use the [owner-signed transfer](../engineering/delivery.md#manual-management-publication) only with an empty product registry. Keep the one-shot bootstrap configuration out of routine restarts. Enable the panel, directory sync and audit archive after observation. Directory sync and the append-only event archive cannot restore a database. For a manual backup take a physical PostgreSQL base backup with WAL, check the manifest, encrypt it on transfer to separate storage, restore into an empty isolated directory and check the manifest again. Record the snapshot ID privately. On any mismatch hold writes and retain the previous verified snapshot.

After a panel certificate change, restart the unit to refresh its systemd credentials. Compare the approved chain, systemd certificate, service copy and listener owner. Verify the leaf and HTTPS response separately from a real staff VPN client, including HAProxy and the expected host name. The host address is outside the allowed client range. Never extend the trusted peer range to perform a health check. For a database reload verify the actual leaf on the PostgreSQL TLS connection. If checks fail, restore the last valid chain, restart or reload the affected unit and repeat verification.

## M4e-17 · Product activation

A management-only plan cannot onboard a live product. Use a separately approved product deployment and the [v2 integration guide](../integrations/v2.md). Configure the [messaging policy](../../src/messaging/settings.ts) and issue distinct [v2 credentials](../../src/access/registry.ts) with `apiVersion: 2` and only the necessary rights. Check the authorized sender, transport and reply mapping for each profile. For `ses-production` match the messaging revision to the approved route version and leave assets disabled. Only the isolated sink supports uploads. Keep real delivery closed until the route, capacity, feedback and required approvals have been independently verified.

For each scope with a `templates.manage` credential, provision [the staff editor mount](../../src/staff/main.ts) under `HC_STAFF_DIR/editor/<scope>` with `ca.pem`, `cert.pem`, protected `key.pem` and protected `token`. Verify that the client certificate matches the registered workload and the panel service can reach `https://api.<plan.domain>` over mTLS. For the studio enable managed templates and use the dedicated v2 management credential. Test a draft and preview in the intended scope before publication.

### Synthetic trial identity

Optionally provide `HC_STAFF_DIR/trial/<scope>` with the same four mount names as the editor, a matching workload certificate and a separate unexpired v2 `messages.write` token. Studio trials require a development sink. The combined offline portability rehearsal uses the local fixture without a workload certificate and cannot start through this split launcher. For a separately approved production [fixed provider test](zoho.md), the same mount convention accepts only the designated deliveryTest writer with its matching workload. No arbitrary production Studio trial is enabled. A missing mount disables the test. A mismatched binding must prevent startup. Check the active credential, pauses, revocation and stop status before relying on the UI. Trial does not enable file scanning in split deployments. Do not mount production provider credentials in the lab.

## M4f-01 · Profile and capacity checks

A v2 write-only credential can set `"profiles":["accounts","news"]` to a nonempty subset of its configured profiles. Keep an individual workload identity per scope and use explicit sender selection. Reconcile pending work before changing registry pins. A profile restriction does not isolate access to the shared feed. Use a separate scope for readers with different trust.

Run `pnpm bench:fleet` with local Docker. The fleet plan's maximum includes diagnostics but excludes staff, maintenance and emergency connections. Budget those separately against PostgreSQL's actual settings. Reject expansion when projected peak RAM or connections exceed 75% of available capacity, sustained CPU exceeds 70%, free disk falls below 25% or identity latency exceeds the agreed objective. Measure on the target under mixed load and recovery before resizing. Restore the previous signed registry and assignments with dispatch paused if a workload loses its binding.

## M4f-06 · Kapsama katılma ve yenileme

1. Aynı dizin neslinde yönetim kapsamını ve önceden onaylanmış tüm ürün kapsamlarını tam liste olarak eşitle. Kilidi açık, salt okunur ve güncel dizinde [kurulum denetleyicisi](../../scripts/deploy.mjs) yalnız imzalı listedeki henüz üyesiz kapsam için sabitlenmiş mevcut yöneticiye üyelik oluşturur. Önceden kaldırılmış veya askıda üyeliği açmaz. Dizin okuyucusunun yetkileri değişmez. Olayı arşivde kontrol et.
2. Panelin kurulu ürün stüdyosu yerel API bağlantı noktasını kullanır. TLS sunucu adı ürün için onaylı ad olarak kalır. Yönetim ve ürün istemci dosyalarını ayır. Stüdyo denemeleri yalnız geliştirme ortamındadır.
3. [Sertifika ajanı](../../scripts/machine.mjs) istemci ve sunucu adaylarını ayrı dizinlere yazar. Kasa rolünü tek DNS adına ve amaca bağla. Yalnız gerekli imzalama yoluna izin ver. Adayın seri numarasını, amacı, son kullanma tarihini ve kayıt özetini doğrula. Sunucuda korumalı API TLS dizininde anahtar ve sertifikayı doğruladıktan sonra atomik dosya değişimi ile sun. Aynı veren, istemci güveni ve SAN ile daha geç sona eren uygun sertifika en geç 60 saniyede sonraki bağlantılar için yüklenir. Geçersiz adayda mevcut bağlam korunur. Günlükte `TLS server renewal held` varsa önceki eşleşen dosyaları geri getir ve mevcut yaprağın süresini izle.
4. İstemcide geçişi gönderim duraklatılmışken yap. İmzalı kayda yeni sertifika parmak izini `nextWorkload` ve yeni işlem doğrulayıcılarını ekle. Her iki nesilde aynı haklar için geçerli ve ayrı kimlikler kullan. Geçişi yalnız denetim modunda tut. Önceki eşin süresini uzatma. Yeni neslin her güncel çifti için iki aşamalı denetimi bitir. Denetimler en fazla on dakika yaşında, önceki bağ hâlâ geçerli olmalı. Eski eşi dahil etmeden aynı yeni çiftleri, istek, nesil bağlamı ve dönemi doğrulayarak etkinleştir. Tekrar deneme için aynı anahtar ve gövde korunur. Eski kimliği iptal et, doğrula ve sonraki kayıttan çıkar. Kuyruğu temizleme. Yeni etkin bağa geçmeden önce sağlayıcı kanıtını yenile.

## M4f-12 / 13 · Paylaşılan teknik kapasite

Aynı hesap, kuruluş, proje veya göndericiye bağlanan kapsamların teknik paylarını saniye, gün, eşzamanlı deneme ve aylık maliyet için birlikte doğrula. Uygulama payları ortak tavanı aşamaz. Kimlik bildirimlerine ayrılan boşluğu koru. Yalnız birden çok profil aynı adresi kullanıyorsa bu adres için uygulamayı bir kez say. Sağlayıcının gerçek kullanılabilir kotasını ve dış kullanımı ayrıca doğrula. Personel kuralı dışında bir işletme kotası açma. Ürün devri öncesinde bağımsız bildirim kanalına bir prova alarmı ulaştığını ve geri alındığını dışarıdan doğrula.

Kimlik trafiği de aynı sayaçtan düşer. Birden fazla sınıf taşıyan uygulama teknik payının tamamını kimlik iletileri için kullanabilir. Son normal gönderime yer ayırırken yalnız gerçekten boş kalacak yuvaları say. Örneğin iki karma iş yükü saniyede 500'er deneme ve üçer kimlik yuvası alırsa, ortak sınır 1.000 ve ortak kimlik payı beş iken iki normal pay aynı anda garanti edilemez. Kurulum doğrulayıcısı bu dağılımı reddeder.

## M4f · Ürün kurulumu

[Ürün kararı, bağlantı ve durdurulmuş kurulum](product-release.md) için bağımsız yetki gerekir. Yönetim paketini değiştirme.
