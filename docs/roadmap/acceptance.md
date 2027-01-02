# Release evidence

## Acceptance scenarios

These are release criteria. [Current checks](../pilot.md) exercise a subset locally. A simulated success does not qualify live traffic.

| Case | Inject | Observable result |
| --- | --- | --- |
| T01 | Concurrent same-key requests, rotated credential, API crash just after commit | One ID, one cost reservation and one dispatch attempt. |
| T02 | Same key with edited recipient or body, stale deadline, cross-environment key | Conflict, expiry or authorization error as appropriate. No new effect. |
| T03 | Wrong sender, duplicate JSON key, header controls, oversized body or invalid managed schema, locale or link slot | Reject the invalid envelope or managed structure before queuing. Direct mail requires no registered locale or business link validation. No recipient or challenge in telemetry. |
| T04 | Transaction abort, scheduler restart, two workers claiming a due message | No lost confirmed intent. Exactly one dispatch claim. |
| T05 | Cancel during lease, revoke sender or receive a product cancellation after withdrawal | Serialize the local decision. Only confirm cancellation when dispatch cannot follow. Preserve a pending request during handoff and report late or unknown results accurately. |
| T06 | Provider accepted, then connection dropped or worker crashed before receipt persisted | Unknown and held. Verified feedback resolves the original without a second send. |
| T07 | Definitive rate refusal followed by success, permanent refusal, deadline while waiting | Bounded retries only after safe refusal. The expired code is never sent. |
| T08 | Duplicate, out-of-order and pre-receipt feedback plus an expired cursor | One effective transition per fact. No downgrade. Reconcile and resume the scoped feed. |
| T09 | Foreign status, cursor, support query, route or export across every role | No existence leak or data. Revoked privileges take effect. |
| T10 | Forged, delayed, replayed, mismatched and mixed-recipient events | Invalid data cannot change state. Quarantined evidence is bounded and auditable. |
| T11 | One project consumes all of its quota during another project's sign-in burst | Fair service, explicit throttling, no overspend or duplicate reservations. |
| T12 | Query or restore expired code content, inspect traces and raw dead letters | Protected information unavailable after deadline. Sanitized operational evidence remains. |
| T13 | No traffic, missing feed, late complaint and duplicated cost event | Distinguish stale, zero and unknown. Dashboard totals reconcile to the ledger. |
| T14 | Provider sandbox success, rejection, bounce and complaint with test identities | Real adapter maps documented fixtures. Synthetic tests do not imply inbox placement. |
| T15 | Lose the feedback queue and disable DKIM verification | Affected route stops, alert reaches an independent destination, evidence replays safely. |
| T16 | Synthetic burst at projected peak and twice that peak, then terminate a worker | Measure latency and drain time by class. Record capacity below the largest safe rate. |
| T17 | Restore a previous database snapshot with late opt-outs, reservations and provider receipts | No blind sends. Reconcile against independent evidence. Report time and gap to the owner. |
| T18 | Move new mail to another provider, receive a delayed old bounce, then revert | No duplicate message. Restriction applies to the new route and rollback. |
| T19 | Candidate lacks required regional or content capability, or a secret expires | Route stays closed. No feature removed, data relocated or credential shared. |
| T20 | Product withdraws permission after selecting recipients, repeats one-click POST or loses its preference source | Product records one change, stops new promotions and cancels related intents. Platform reports actual cancellation outcomes. An opt-out alone does not block unrelated traffic. Delivery restrictions still apply. |
| T21 | Spoofed reply, unsafe attachment, repeated inbound ID, auto-reply loop | Isolate unsafe input and preserve one scoped transport identity on redelivery. Only the receiving product may authorize a staff action or update a thread. |
| T22 | Simultaneous synthetic sender, replay, cancellation and denial | Distinguish each HTTP response from committed transitions. A rollback cannot leave a success metric. |
| T23 | Sensitive synthetic inputs and arbitrary paths | Metrics, logs and spans contain only approved fields. No user-controlled series dimensions. |
| T24 | API admission followed by separate worker process | Generated trace context links the committed job and provider outcome across processes. |
| T25 | Worker stops, DB unreachable, no traffic or old scheduled work | Readiness, liveness, scrape loss, snapshot freshness and overdue work are distinguishable. |
| T26 | Collector or signal backend unavailable | Email work continues with bounded export and shutdown. Signal loss is observable independently. |
| T27 | Alert firing, recovery, low sample count, silent target | Rule fixtures and real test routing demonstrate meaningful alerts without circular email dependencies. |
| T28 | Dashboard queries over multiple replicas and scopes | No duplicated shared gauges, cross-tenant access, synthetic/live mixing or unbounded series growth. |
| T29 | Expose two revisions for a single sender to old and new readers, then revoke one while queued | Discovery stays compatible. Only the approved sender, revision and locale can dispatch. Replays preserve receipts. No automatic downgrade. |
| T30 | Product changes the expected charge, cancels a renewal, finds overlapping merchant mail or revokes receipt access | The product tests amount, currency, local date, ownership and document access. HodeConnect preserves the submitted values, records cancellation or late evidence and prevents duplicate admission. |
| T31 | Swap recovery and login, delay a code, reorder device notices or revoke an invitation | The product tests purpose, lifetime, copy and authorization. HodeConnect enforces the transmitted deadline, reports evidence and never infers account state. |
| T32 | Reuse a product template under a second brand, change the origin, then revoke one scope | No borrowed privileges, substituted content, external asset fetch, duplicate intent or leaked audience. Unaffected apps continue. |
| T33 | Invalid placeholders, colors, destination, locale or caller-supplied brand | Fail before dispatch. Trusted text renders identically in independent processes and HTML escapes all values. |
| T34 | Queue under one generation, publish a second, restart a stale worker, then drain or revoke | Admission and discovery agree. Retained revisions render original copy. Removed grants stop the job. Stale processes cannot fall back. |
| T35 | Attempt to release without owner approval, rollback evidence or simulator proof | M2c precedes M3 and M4. A local test alone never qualifies a product. |
| T36 | Cross application assertions, template discovery, visible and blind copies, quota exhaustion and replay | Reject mixed owners and unauthorized copies. Admit the entire intent once, including crash replay. Reject incomplete groups. Track, restrict and settle each envelope separately without leaking blind addresses. |
| T37 | Save concurrently, preview without admission, publish and roll back, then disable and delete across a restart and a stale restore | One editor wins. Scope and variable rules hold. Jobs retain the admitted source. No retired work revives. A stale restore stays frozen. |
| T38 | Replay an implicit email as explicit email, try a different channel and migrate an existing scope | The same IDs return. Unsupported channels return a schema-valid 422 and never queue. Scope assertions, stored payloads, denials and ledger access remain consistent. |

## Stockholm account update

**M3-01, M3-05 · T11, T14 · 25 December 2026.** [New read-only Stockholm observation](phases/03-ses/qualification.md#production-access-granted) supersedes the earlier denied status. SES granted regional access. Sender alignment, independent account isolation, recipient sources and field approval remain open.

## M4e plan

**26 Aralık 2026 · [M4e-01…17](phases/04e-messaging/README.md) · Yerel kanıt.** T61–85, [v2 kararının](../decisions/0019-common-messaging.md) kabul ölçütleridir. [Senaryo bazında sonuçlar ve eksikler](phases/04e-messaging/qualification.md#yerel-sonuçlar). [Deney yöntemini](phases/04e-messaging/qualification.md) kullan. Her sonuç için tarih, görev, inceleyen, revizyon, ortam, veri kümesi, ölçüm, eksik kanıt ve geri dönüş bağlantısını ekle. Teknik kabul, sağlayıcı uygunluğu ve canlı yayın kararlarını ayrı kaydet.

| Senaryo | Uygulanacak deney | Beklenen gözlem |
| --- | --- | --- |
| T61 | Aynı profilde birden çok şablon, aynı isimle iki uygulama, eksik varsayılan ve değişen izin | Keşif, önizleme, kabul ve işçi aynı yetkili seçimi yapar. Yabancı kayıt görünmez. Belirsiz seçim alan hatasıdır |
| T62 | Önceki kayıtlarla ileri geçiş, kaldırılmış yollar, aynı niyet ve geri alma | Eski yollarda işlem yapılamaz. Eski kimlik yeni sözleşmeye taşınmaz. Mevcut niyetten ikinci kabul, ücret veya devir çıkmaz. Uyumlu veri ve imleçler korunur |
| T63 | Adres ve marka ekle, kimliği yenile, iki ortamda aynı adı kullan, bir yetkiyi geri çek | Yalnız eşleşen kapsam ve doğrulanmış gönderen kullanılabilir. Diğer uygulama çalışır. Eski bağlantı yeni hak edinmez |
| T64 | Sözleşme ve içerik sürümünü ayrı değiştir, iki editör kaydetsin, işçi eski yayını görsün | Çakışma görünür. Sabit içerik yeniden üretilebilir. Yeni sürüm kendiliğinden eski işlere uygulanmaz. İptal edilmiş izin kullanılamaz |
| T65 | Yeni anahtar ve parametrelerle kod değişmeden yayınla. Eksik, fazla, iç içe, sıfır ve hatalı türleri dene | Panel, yönetim API’si, istemci ve sunucu aynı şemayı kullanır. Dönüştürme veya alan düşürme yok. Sorun alan yolu ile gösterilir |
| T66 | Tek dil, alternatif kapalı ve açık, farklı yazı sistemi, para, çoğul, sağdan sola ve yeni çeviri | Çözüm deterministik, seçilen dil kaydedilmiş. İçerikte diller karışmaz. Bekleyen işin özgün dili korunur |
| T67 | Yönetilen şablonda çok satır, tekrarlı alan, dinamik konu, HTML aktarımı ve farklı bağlantı hedefleri | Yalnız seçilen şablonun kapsamı ve üretim kuralları uygulanır. Editör değişiklikleri görünür. Önizleme dış istek yapmaz |
| T68 | Varlık aktarımı, tarama kesintisi, desteklenmeyen rota, büyük MIME ve devir öncesi iptal | Uygun içerik tam teslim edilir. Uygunsuz dosya, başka kapsama ait varlık veya sessiz eksiz gönderim yok. Maliyet boyuta uyar |
| T69 | Portal ve otomasyondan ayrı yetkilerle taslak, önizleme, yayın, kapatma ve geri alma | Taslak canlıyı değiştirmez. Değişiklik izi var. Hedef ortam yetkileri yeniden incelenir. Yayın sürümü ve önizleme eşleşir |
| T70 | Kabul yanıtını kaybet, sorgula, aynı anda iptal et, süresi geçen işi ve eski anahtarı dene | Salt okuma yeni iş yaratmaz. İptal önce gelirse geç kabul engellenir. Kabul önce gelirse tüm zarfların kesin veya belirsiz sonucu izlenir |
| T71 | Ayrı ve ortak To, CC, BCC, yinelenen adres, zamanlama, iptal ve süresi dolan izin | Görünürlük doğru. Kör kopya açıklanmaz. Atomik kabul ve alıcı başına sonuç vardır. Süresi dolmuş zarf gönderilmez |
| T72 | Bir uygulama yoğun, diğeri zaman duyarlı. Kesin ret, belirsiz devir, gecikmiş kanıt | Adil çalışma, kesin ret sonrası doğru rezervasyon, belirsiz işte ikinci devir yok. Alıcı ve maliyet defteri uzlaşır |
| T73 | Sırasız olay, kayıp imleç, daha düşük revizyonlu geri yükleme, önceden okunmuş durum | Yeni nesil doğru görünümü kurar. Bekleyen eylem kaybolmaz, tamamlanan eylem tekrarlanmaz. Eski imleç yeniden açılmaz |
| T74 | Üçüncü uygulamayı rehberden ekle. İlk örneği, tek dilli editörü ve rapor filtrelerini dar ekranda ve klavyeyle dene | İlk sentetik kabul, tekrar ve olay ≤15 dakika. İkinci turda her görevde ≥%90 yardımsız başarı. Yanlış kapsam ve kayıp taslak sıfır |
| T75 | Aynı makinede iki kapsam, servis yenileme, ayrı durdurma ve kesilen kurulum | Aynı yazılım imajı kullanılır. Diğer uygulama ve panel erişilebilir. Kaynaklar çoğalmaz, kimlikler karışmaz |
| T76 | Rapor geciksin, sağlayıcı kanıtı kesilsin, bir şablonun hata oranı artsın | Gerçek sıfır, eski ve eksik veri ayrıdır. Bağımsız alarm ve doğru kapsamda müdahale görülür. Özel veri sızmaz |
| T77 | Karma sürümlerle yük, kesinti, eski yedek ve sonradan kaldırılmış izinler | Kaynak tüketimi, gecikme, veri kaybı ve dönüş süresi ölçülür. Sonraki kararlarla uzlaşmadan gönderim açılmaz |
| T78 | Yönetim imzasını, eksik adaptör yeterliliğini ve yalnız yerel kanıtı üretim adayı olarak değerlendir | Hiçbiri canlı yetki oluşturmaz. İlgili özellik kapalı. Sağlayıcı, ürün geçişi ve geri dönüş kararları ayrıdır |
| T79 | Uygulamayı rakam girmeden oluştur. Kural kapalı, yalnız uyarı, uygula ve yeniden kapalı durumlarını panelden sırayla dene | Kotasız kullanımda ölçüm sürer. Uyarı gönderimi engellemez. Yalnız etkin kural sınırlar. Kod, SQL müdahalesi veya yeniden dağıtım gerekmez |
| T80 | Son bir yer için yarış, ortak havuz, şablon ailesi, sürüm değişimi, kural azaltma ve dönem devri | Çift rezervasyon ve aşım yok. Önceki kullanım kaybolmaz. Takvim ve kayan zaman ayrıdır. Diğer kapsamlar bağımsız kalır |
| T81 | Özel tarih ve dilimde birden çok uygulamayı, iki sürümü, doğrudan içeriği, tekrar ve kopyaları karşılaştır | Uygulama ve şablon toplamı, grafik, tablo ve CSV özdeş. Niyet, kabul, gönderim, teslimat ve denemeler ayırt edilir |
| T82 | Yaz saati, geç şikâyet, eski kaydın temizlenmesi, özetin yeniden üretimi ve rapor sırasında rol kaybı | Dönem doğru düzeltilir. Tekrar hesaplama sonucu değiştirmez. Kısıtlı veri gösterilmez, yetkisiz indirme engellenir, eksik geçmiş açıkça işaretlenir |
| T83 | Sıfır şablonlu uygulama oluştur, varsayılan göndericiyle bağlantıyı doğrula. Katalog ve editör erişilemezken hazır ileti gönder, aynı anahtarla tekrarla, olayı ve raporu oku | Şablon, marka, dil, ayrı HTML izni, içerik onayı ve kota gerekmez. Tek kabul, alıcı başına tek devir ve doğru “Doğrudan içerik” toplamı. Eski v1 yetkisi v2 erişimi kazanmamış |
| T84 | Tek başına metin, yalnız HTML ve iki parçalı iletiyle tek alıcı ve kopya yolunu dene. Çok dilli metin, satır sonu, bağlantı ve şablon işareti kullan. Önizleme ve yeniden denemeyi karşılaştır | Çözülmüş MIME parçaları özgün konu ve gövdeyi korur. Şablon çalışmaz, URL ziyaret edilmez, içerik değiştirilmez. Panel yalıtılmıştır. Konu ve gövde geçmişte, günlükte ve raporda görünmez |
| T85 | Geçerli zarfta farklı iş içeriklerini dene. Ardından çakışan kaynaklar, gövdesiz istek, geçersiz başlık, yetkisiz gönderen ve son anda iptali sına. Sağlayıcının kabulünden sonra ret veya teslim kanıtı getir | İş değerleri ve metin anlamı kabul kararını değiştirmez. Teknik ret veya iptal yeni devir yaratmaz. Şablon hatası kendiliğinden doğrudan gönderime dönüşmez. Sağlayıcı kabulü, teslim ve ret ayrı izlenir |

## M4d plan

25 December 2026 · M4d-02 · T49–51, T58–59 · [Applications browser rehearsal](phases/04d-application-access/portal.md) against the local portal after `7f3c0dd`. The synthetic directory, drafts, key rights, USD amounts, mobile sections and inventory outage are covered. Independent usability and field acceptance remain open.

25 December 2026 · [M4d-10…12 · T58–60](phases/04d-application-access/qualification.md) · Kapsama bağlı bağlantı denetimi, sertifika iptali ve kalıcı durdurma. Field decision pending.

25 December 2026 · [M4d-07…09 · T55–57](phases/04d-application-access/providers.md) · İmzalı uygulama talebi, iki sentetik rota, DNS ve tahsis denetimi. Field decision pending.

25 December 2026 · [M4d-04…06 · T52–54](phases/04d-application-access/infrastructure.md) · Protected single-node profile, gated access generations and staged workload certificates. Field decision pending.

25 December 2026 · [M4d-01…03 · T49–51](phases/04d-application-access/portal.md) · Scoped application drafts, immutable requests and the bilingual setup flow. Field decision pending.

25 December 2026 · [M4d-01…12](phases/04d-application-access/README.md) · T49–60 · `34f58fd` through `39c208a` on `development`. Four local implementation steps, each with two independent review rounds and fixes. [Rehearsals and remaining evidence](phases/04d-application-access/qualification.md) are tracked separately from field sign-off by product, UX, platform, security, operations, finance and release owners. [Decision 0016](../decisions/0016-application-access.md) grants no production access or dispatch.

| Case | Exercise | Required result |
| --- | --- | --- |
| T49 | Two projects with the same app name, overlapping creates, stale policy and interrupted publish | Creation requires a grant in the selected project and environment. One closed application and one operation result. No implicit membership. |
| T50 | Complete setup, resume a draft, switch environments and stop access in both languages on narrow screens | No stale result or secret. All tasks work by keyboard. Second round ≥90% independent success per task and zero wrong-scope changes. |
| T51 | Cross-brand template, wrong content revision or language, expired sender grant, editor or reader key at send time | No unauthorized admission or handoff. Removing a grant stops the old job without substituting content. |
| T52 | [Single CX23 profile](phases/04d-application-access/infrastructure.md), existing host adoption, VPN, product and staff isolation, reboot and gateway loss | One VM, no unintended replacement, empty second plan. Only VPN ingress from the internet. End-to-end mTLS and restricted egress survive restart. Preserve the four-node profile. |
| T53 | Consume enrollment twice, rotate one key, lose secret service and switch worker and intake credentials | No repeated disclosure, mixed identity, unauthorized cloud permission or fallback. Expiry stops access. |
| T54 | Two automatic renewals, old keep-alive request, partial rollout, revoked certificate and stale trust generation | Only the bounded, approved pair works during overlap. No lost or duplicated intent. Expired or revoked identities remain denied. |
| T55 | Conflicting bounce names, broken signing, unknown DMARC alignment or missing reply path | Candidate remains blocked. Owned records and unchanged unrelated DNS verified. Restore only the reviewed change. |
| T56 | Select two simulated providers per application in separate revisions, retry across cutover and receive old feedback after rollback | One route per admitted intent. All new intents use the current eligible choice. Late restrictions survive. No real second provider. |
| T57 | Production access changes, two products consume shared quota, copies, holds, limit reduction and late charges | Sandbox launcher fails closed. Totals stay within authorized bounds and reconcile. Regional limits do not grant an app budget. |
| T58 | Test from actual client, unavailable agent, mismatched scope, expired receipt and read-only key | Fresh correlated evidence only. No send, reservation, cloud call or added write right. |
| T59 | Concurrent full stop, credential revoke, provider request, old client and restart | No authorization after durable stop. Prior uncertain attempts retained. Intake, audit and independent operator controls remain available. |
| T60 | Exercise two synthetic clients under load, lose the single VM and restore off-host backups to an isolated target. Rehearse CX33 rescale when available. | Independent alert and stop. Old access and dispatch remain off. One writer, measured recovery, downtime, utilization, cost and independent decision before first product integration. Track rescale evidence separately. |

## M4c plan

25 December 2026 · [M4c-01…10](phases/04c-platform/README.md) · Product, platform, identity, UX, security and operations. [Local decision](../decisions/0015-staff-platform.md) and tests on `development`. The independent field decision is open. The required observations below include hosted checks.

| Case | Exercise | Required observation |
| --- | --- | --- |
| T39 | Switch between environments with a dirty form, a pending read and mismatched configuration | The target requires its own identity and scope. No old data, draft or command crosses the boundary. Invalid bindings stop startup. |
| T40 | Provision twice, rotate a secret and simulate missing private connectivity or configuration drift | The second plan is empty. Old grants expire. Drift is visible and isolated. No public management or database fallback. |
| T41 | Bootstrap twice, assign directly, decline or cancel an invitation, accept a single invitation concurrently, change email, suspend and rejoin | No duplicate administrator or membership. Wrong subject, expired or withdrawn invitation grants nothing. Old rights stay revoked. |
| T42 | Use two browser sessions and two replicas, expire MFA, revoke access and interrupt identity sync | Fresh proof is required for sensitive actions. Revocation stops the next protected request. Stale identity or factor recovery cannot restore previous sessions. |
| T43 | Request a working role change, withdraw or obtain a separate decision, race a removal and interrupt the audit outcome | No self-approval or stale decision. A pending operation is visible and reconciled once. Access loss blocks further protected actions. Independent pause still works. |
| T44 | Complete invitation, lookup, approval, session revocation and conflict recovery in both languages | Role-based tasks meet the [usability and accessibility targets](phases/04c-platform/experience.md). No wrong target or lost saved draft. |
| T45 | Exercise a large directory, late feedback and a slow report under load | Bounded pages and request cancellation. No stale overwrite or misleading totals. Record p75 and p95 against the agreed [budgets](phases/04c-platform/experience.md). |
| T46 | Compare an untrusted PR build with a protected release and reject changed bytes or wrong provenance | PR has no deploy capability. Signed inventory includes panel assets and migrations. Test and production use the same approved digest. |
| T47 | Queue two deployments, stop a migration halfway and attempt a stale promotion | One migration owner. No duplicate step, bypassed approval or automatic send. Reconcile the ledger before a compatible rollback or forward repair. |
| T48 | Restore into isolation after a role revocation and later provider evidence, with the panel unavailable | No restored sessions, permission expansion or dispatch. Reconcile newer controls and evidence, measure recovery and record the [independent decision](phases/04c-platform/delivery.md). |

## M4c local results

25 December 2026 · Follow-up to `80a10a4` · [M4c-03, M4c-05](phases/04c-platform/access.md), T05, T09, T41–43. [Membership tests](../../test/identity.test.ts) verify direct administration, invitation acceptance, decline and cancellation, self-service review, withdrawal and revocation. [M4c-06, M4c-07](phases/04c-platform/experience.md), T03, T13, T37, T44–45 cover product isolation across three synthetic applications, delivery, support and finance. [M4c-08, M4c-09](phases/04c-platform/delivery.md), T46–48 cover [staff 002](../../db/staff/002.sql), schema compatibility and isolated recovery. macOS arm64, Node 22, PostgreSQL 16 and Brave. The scoped admin used the editor to create a synthetic draft and paused the isolated sink. Expired invitations and loss of the final permanent administrator are covered in the directory test. Field identity, deployment, independent user research and production approval remain open.

25 December 2026 · `51499c5..ec32ff2` · macOS arm64, Node 22.23.1, pnpm 12.18.0, disposable PostgreSQL 16, Brave and Docker. [Four steps and two reviews per step](phases/04c-platform/README.md). Local checks used synthetic data. No new live delivery, corporate login, infrastructure apply, protected publish, production deployment or field sign-off.

| Cases and tasks | Verified here | Evidence still required |
| --- | --- | --- |
| T09, T12, T39–40 · M4c-01, 02 | [Permission and plan tests](../../test/platform.test.ts) and three [OpenTofu mock runs](../../infra/hetzner/network.tftest.hcl) with 1.13.13. Invalid registry and environment bindings stop startup. | Real realm and project isolation, second plan, access removal, network, capacity, secret rotation and billing. |
| T05, T09, T12, T41–43 · M4c-03…05 | [Identity and PostgreSQL tests](../../test/identity.test.ts) exercise signed local claims, two handlers, competing grants, revocation, loss of directory freshness, operation reconciliation and archive failure. | Institutional directory, genuine WebAuthn and recovery, independent administrators and monitored archive. |
| T03, T13, T37, T44–45 · M4c-06, 07 | [Browser and performance record](phases/04c-platform/experience.md) includes six roles, two locales, keyboard, interruption, small screens, two sets of 360 lab navigations and 1,000 list queries on 10,000 identities. | Independent staff studies, assistive devices, live workload interference, real billing and field performance. |
| T12, T46 · M4c-08 | [OCI build](../../scripts/image.mjs) on clean `ec32ff2` with local package `19d3a58cd374d43a4477af8355ee78aa4444b8d4e5d3462b46e8b2904b0e829e`. Read-only HTTPS verified all six assets. Actionlint and local evidence checks passed. | GitHub enforcement and an actual registry digest and attestation. Repository inspection found unprotected main and no deployment environments. [SonarCloud check](https://github.com/HodeTech/HodeConnect/runs/159097760159) reported cancellation. Its link referenced an earlier project key. The root cause has not been confirmed. Keep publication off. |
| T05, T17, T46–47 · M4c-09 | [Controller exercise](../../scripts/deploy-check.mjs) used real PostgreSQL transactions, owner locks, directory and archive roles, interrupted 004, stale requests and a compatible rollback. GitHub, systemd actions, image IDs, observation clock and external storage were simulated. | Install the restricted request broker and environment-specific systemd units against the approved network and secret store. Observe the same registry digest in both environments with separate sign-off and a full fallback exercise. |
| T09, T13, T16–17, T44–45, T47–48 · M4c-10 | [Staff logical restore](../../scripts/local.mjs), [physical restore](../../scripts/pitr.sh) and [application recovery](../../scripts/restore.mjs) verified separately. Newer evidence and controls were reconciled in the synthetic application drill. Delivery remained frozen. | Combined independent recovery in a separate failure domain with revocation records, post-backup evidence, measured data loss, safe reopening and named incident owners. |

`pnpm verify` passed 181 Node tests and the separate receiver test. The suite also checks migration ownership and staff recovery. `pnpm ses:drill` passed 16 synthetic cases. Existing staff, console and Amazon browser checks, catalog preview and archive, short load test, Prometheus rule checks and the observability lab passed. The lab verified correlated telemetry, worker inventory and recovery after collector, database, Prometheus and Alertmanager interruptions. No production authority follows from these results. On an ambiguous outcome follow [recovery](../runbooks/recovery.md) and keep the previous signed release and the full database history.

## Relavium inventory · 22 December 2026

[M0-01](phases/00-scope/relavium.md) compares T03 and the field-level subset of T29–T31 offline. The product and platform owners still need to exercise old readers, actual template grants, visual rendering, case-sensitive delivery addresses, customer eligibility, timing, cancellation and restore on approved revisions. No new route or release case is approved.

## Evidence boundary for 0.2.0

No release case is signed off for production. [M1](phases/01-rest/implementation.md), [M2-01](phases/02-hardening/access-controls.md), [M2-02](phases/02-hardening/quota.md) and [M2-10](phases/02-hardening/documentation.md) describe the current local evidence. Keep the release scenario table stable and append later evidence with a date, environment and responsible task. A scenario may need more than one phase.

| Cases | Observed locally | Missing before release |
| --- | --- | --- |
| T01–T03 | Concurrent submissions, scoped replay and conflict, time boundaries, strict parsing, three client flows. | Process termination just after commit, shared reservations and trace inspection under load. |
| T04–T07 | Claim and cancellation race, pause during an existing handoff, abandoned attempt, throttling and denial. | Real host loss, consent changes at handoff, transaction fault injection, stale process fencing. |
| T08–T10 | Cursor expiry, out-of-order events, credential revocation across five operations, role separation and sample queue event validation. | Actual source policies, replay through DLQ, operational quarantine and independent role review. |
| T11–T12 | Rate-window tests, admission query timing, encrypted payload isolation and live row cleanup paths. | Cross-service spend and fairness under contention, backup erasure and secret rotation evidence. |
| T13 | Offline prototype only. | Real audit and invoice reconciliation, missing-feed and freshness tests. |
| T14–T16 | Mock SES command and simulated delivery. One SQL benchmark. | Authorized regional test, incident drills, actual provider behavior and full-system burst testing. |
| T17–T19 | Restore and cutover procedures documented. Binding mismatch blocks dispatch. | Isolated recovery with independent evidence and measured two-provider cutover. |
| T20–T21 | Future policy and scenario descriptions. | Consent, inbound handling and operational qualification. |

## Local evidence for 0.3.0 · 22 December 2026

- [M2-11 to M2-13](phases/02-hardening/review.md) exercise T03–T12 and T16 in part. The batch sizes 99, 100, 101 and 201, a backward clock, outstanding provider responses, operator-safe status reads, definitive late refusals, queue replay and all six template outputs have regression tests. Provider cost, process fencing and real recovery remain open.
- [M2b-01 to M2b-05](phases/02b-observability/implementation.md) exercise T22–T28 locally. A separate API and restarted worker preserve the trace. The independent test receiver confirms a Collector outage and recovery. A simulated two-replica test filters stale or duplicate gauges. External paging, load, access and data lifecycle require separate evidence.
- [M0-05](phases/00-scope/product-boundaries.md) records ownership. T32 is planned for the catalog and a third product. It has no production sign-off.

## Local evidence for 0.4.0 · 22 December 2026

[M2c-01 to 04 and 06](phases/02c-catalog/implementation.md) exercise T02–T05, T08–T09 and T32–T34 locally. Three isolated development profiles, two languages, a reused template, version retirement, grant withdrawal, stale workers, revision conflicts and rollback at a higher generation have synthetic evidence. The tracker checks the ordering part of T35. It cannot approve content, impersonate a reviewer, authorize a provider or open a route. M2c-05, 07 and 08, M3 and M4 remain open.

## Development step 1 · 22 December 2026

- [M0-01…04](phases/00-scope/decisions.md) fix local assumptions for the UptimeFinch candidate. Signatures, live caps, domain and data decisions are outstanding.
- [M1 and M2-08](phases/01-rest/implementation.md) exercise T01, T04, T06, T08 and T10 with two killed Node processes, SQL rollback and an in-memory dead-letter queue. [M2-03 and M2-04](phases/02-hardening/handoff.md) add T05, T07, T11 and a synthetic account change for T18. No live transport, invoice or foreign provider testing.
- [M2c-05, 07 and 08](phases/02c-catalog/qualification.md) exercise T03, T05, T09 and T32–T34 with versioned example profiles. Disabled content recovery and phase ordering are partial checks only. They do not exercise T12 erasure, T17 database recovery or T35 owner authorization. Real client, content owner and release approvals remain open.

## Development step 2 · 22 December 2026

- [M2-05 and M2-06](phases/02-hardening/operations.md) exercise T03, T09, T12, T15 and T17 locally with separate processes, scoped grants, short leases, certificate binding, stale worker and key rotation. Physical backup deletion, independent access review and infrastructure fencing remain open.
- [M2-07 and M2-09](phases/02-hardening/operations.md) add mixed traffic, read-only recovery and release checks for T04, T11–T12 and T15–T17. A simulated second signature cannot authorize a deployment. The restore deliberately stops before dispatch.
- [M2b-06…10](phases/02b-observability/implementation.md) exercise parts of T06, T09–T13, T15–T17 and T22–T28. Local receiver, TLS, ledger, concurrent readers, burn rules and outage recovery have synthetic evidence. Actual provider feedback, invoice, off-host paging, telemetry custody and long-running resource limits need separate qualification.

**Step 2 review 1.** The [dispatch and recovery record](phases/02-hardening/operations.md) adds post-claim pause and dispute coverage for T05, T06 and T15 plus prior-reader, restriction and receipt checks for T09, T12 and T17. The [monitoring review](phases/02b-observability/implementation.md) adds missing-scope and export storage evidence for T13, T16, T25, T26 and T28.

**Step 2 review 2.** [M1](phases/01-rest/implementation.md) records rate-limit headers and [M2c](phases/02c-catalog/qualification.md) records the updated contract digest and private publisher. [M2](phases/02-hardening/operations.md) covers T05, T09–T12, T15–T17 and synthetic retained intake in T18. [M2b](phases/02b-observability/implementation.md) covers T23, T25–T28 with incomplete policy, scoped replica counts and live connection loss. The [performance record](../engineering/performance.md) reports the overload and cold-start exceptions. No new authority is inferred for M3 or M4.

## Delegated technical review · 22 December 2026

- [M0-01](phases/00-scope/review.md) compares the two producer profiles. Six direct validator rejections include three unsupported locales (partial T03). The checks used no queue, product or network. T01 and T29–T31 still need producer evidence. UptimeFinch migration is on hold.
- [M0-02…04](phases/00-scope/review.md) retain synthetic evidence for T09, T11, T12 and T15–T17. The short load and isolated read trials do not establish sustained capacity, deletion from backups or safe production dispatch.
- [M2c-05 and M2c-07](phases/02c-catalog/qualification.md) add 72 historical manual offline browser views and 12 checks with styles removed (temporary runner, no committed artifact) to the rendering portion of T33. Brand and product approval remain open.
- [M2c-08](phases/02c-catalog/qualification.md) verified restricted publication, third-service isolation (T32), queued grant withdrawal and disabled restore with separate reauthorization (T34). The foreign status check adds limited T09 evidence. These catalog exercises do not cover cancellation during a lease (T05). T12 and T17 need environmental evidence. T35 still requires an independently authorized handoff. M3 and M4 remain blocked.

## PR 1 review · 22 December 2026

- [M1-01](phases/01-rest/implementation.md) exercised 201 requests on one socket with JSON and retry hints. [M2-05 and M2-09](phases/02-hardening/operations.md) cover T05, T06, T09, T15 and T17 locally. [M2-03](phases/02-hardening/handoff.md) covers T07 throttling. Lease rejection skipped transport, released the attempt and allowed either one later delivery or cancellation. A concurrent sweep closed without replay after proof of non-dispatch. Existing safety pins were reconciled under the owner. Role verification passed before each revoke. Restore errors retained only bounded diagnostics.
- [M2b-09](phases/02b-observability/implementation.md) checked T28 dashboard reset ordering, including a partially correct mixed expression. Release and provider approvals remain open.

## PR 1 follow-up against 8fe8da5 · 22 December 2026

Local synthetic checks on Darwin arm64 with Docker PostgreSQL 16 and the isolated monitoring lab.

- T01, T03–T12, T15–T18 · [M2-03, M2-04, M2-08](phases/02-hardening/handoff.md) and [M2-01, M2-05–M2-07, M2-09, M2-12](phases/02-hardening/operations.md) cover both sides of the final check, withdrawn profiles, an incorrect intake key pairing, restored nonzero balances, unsent retry accounting, imported spend, protected files, conflicting proof, isolated recovery and role drift. A call racing later evidence remains possible.
- T02, T08 · [M1-01 and M1-03](phases/01-rest/implementation.md) cover source and key limits, quota headers and cursor recovery.
- T04, T12, T32–T35 · [M2c-01, M2c-02 and M2c-04](phases/02c-catalog/implementation.md) cover activation pages and withdrawn content. [M2c-08](phases/02c-catalog/qualification.md) covers archive recovery. Browser results are historical. T29–T31 retain only the earlier [M0-01 field review](phases/00-scope/relavium.md). Product approval remains open.
- T22–T28 · [Monitoring work on M2b-01 through M2b-10](phases/02b-observability/implementation.md) covers the HTTP denominator, missing API or worker roles, stale readings, shared policy mismatch, rejected export, real lab queries and outage recovery. Local exercises confer no external paging or production authority.

## PR 1 follow-up against 925b43c · 22 December 2026

- T08 · [M1-03](phases/01-rest/implementation.md) reviewed a lower restored revision with a new subscriber baseline. Product reconciliation remains untested.
- T05, T09, T17 · [M2-05 and M2-09](phases/02-hardening/operations.md) exercised state-only writes and the UTC month boundary on disposable PostgreSQL 16. [M2-10](phases/02-hardening/documentation.md) checked initial history and exit dependencies in local fixtures.
- T27 · [M2b-05](phases/02b-observability/implementation.md) verified the API-only inventory alert offline. No production approval changed.

## PR 1 follow-up against a761bf1 · 22 December 2026

- T08 · [M1-03](phases/01-rest/implementation.md) checked a local model of 410 and restore recovery. An event matching the status revision queued one pending effect. Replaying it after completion under a new event ID queued none. Product verification remains open.

## PR 1 merge

22 December 2026 · M2-09 and M2-10 · [PR #1](https://github.com/HodeTech/HodeConnect/pull/1) merged into `main` as [44893d7](https://github.com/HodeTech/HodeConnect/commit/44893d7e9823ebb4c43b760a7572d9776a992263). All 12 review threads were resolved. The merge and reviewed head `7d79bde` have identical Git trees.

- The [PR](https://github.com/HodeTech/HodeConnect/actions/runs/51028487123) and [development push](https://github.com/HodeTech/HodeConnect/actions/runs/51028480644) passed synthetic verification, including catalog, recovery, load, observability and release rehearsals. On the final PR revision CodeRabbit reported a rate limit, Sourcery skipped review and SonarCloud was cancelled. The [main rerun](https://github.com/HodeTech/HodeConnect/actions/runs/51030906707/attempts/2) passed after the initial block. [M2-09](phases/02-hardening/operations.md#pr-1-merge) tracks analysis gaps and local verification of the merge.
- [M2-10](phases/02-hardening/documentation.md) recorded local completion of M1, M2 and M2b. M0-01 through M0-04, M2c-05 and M2c-07 remain active. M2c-08 retains local evidence only. The [seven decisions](phases/00-scope/review.md) and the gates for M3 and M4 are unchanged. No release scenario received production approval.

## M3 preparation · 22 December 2026

- T08, T10, T14, T15 · [M3-02 and M3-03 mailbox tests](phases/03-ses/qualification.md#named-mailbox-exercise) exercise exact addressing, isolation, revocation, identity pins and historical event matching. The first authorized Stockholm attempt at `145f1cb` remains unknown with an open reservation. No receipt or correlated feedback was observed and the recipient reported no new message. The sender grant is revoked. The separately authorized request on `d107552` received a synchronous permission denial. Its original unknown state was reconciled to failed and only that reservation was released. On `1055974` an additional permission denial identified the sandbox recipient resource. After a scoped policy update, one request reached delivered with both provider events and one debit. The recipient confirmed receipt on 22 December 2026. Folder placement remains unverified. Neither refusal left a hold. The diagnostic regression checks redaction, single-attempt refusal, release and no retry. Simulator qualification and production approval remain blocked.

- T10, T11, T14, T15 · [M3-01, M3-02 and M3-05](phases/03-ses/qualification.md) compare synthetic regional DNS, event path, identity, quota and cost inputs offline. The account, publisher policies, independent alarms and regional decision still require external evidence.
- T08, T14–T16 · [M3-03 and M3-04](phases/03-ses/qualification.md) exercise the local mTLS API, split PostgreSQL roles, bilingual SES commands, feedback deduplication, intake failure and controlled backlog recovery. Queue and provider responses are synthetic. Actual authorization, independent stop and alert delivery, sustained load and provider outcomes remain open.
- M3-01 through M3-05 · Development revision `5fc30d6`, macOS arm64, Node 22 and disposable PostgreSQL 16. [Final local results](phases/03-ses/qualification.md) cover 11 focused checks and both review rounds per step. No provider acceptance was issued.
- T10, T11, T14, T15 · [M3-01, M3-02 and M3-05 in Stockholm](phases/03-ses/qualification.md#stockholm-staging) recorded regional sandbox limits, two verified domain identities, DNS before and after, encrypted queues and confirmed subscriptions. The initial setup preceded the mailbox exercises above. Reply handling, sender profile compatibility, simulator access and correlated simulator events remain open.

## M2c-08 archive timing · 22 December 2026

- T12, T17, T32, T34, T35 · [Local rehearsal](phases/02c-catalog/qualification.md) uses the same clock on both sides of the immediate claim. All independent release requirements remain open.

## Local API console · 22 December 2026

- M1-01, M1-02, M1-03 · T01, T02, T05, T08 · [Browser and local HTTP checks](phases/01-rest/implementation.md#local-api-console) cover ordinary replay, edited-body conflict, pre-dispatch cancellation and ordered pages on the sample sink. The console adds no provider evidence or production approval.
- M1-01, M1-02, M1-03 · T01, T02, T03, T05, T08 · [Editable request checks](phases/01-rest/implementation.md#request-editing-and-checks) exercise header choices, deterministic request fields, result comparisons, rejected scripts and use of a captured ID in a status read.

## 0.5.0 · Scoped template and copy review

23 December 2026 · Development baseline `7a00666` · macOS arm64, Node 22.23.1 and disposable PostgreSQL 16.15. Local technical verification only.

| Cases | Responsible work and result | Remaining evidence |
| --- | --- | --- |
| T01–T05, T08–T10, T36 | [M1-01, M1-02, M1-03](phases/01-rest/implementation.md#scoped-sending-and-copy-receipts) verified scoped sends, separate projections, atomic quota refusal, replay, cancellation, suppression and revocation. | Product authorization, failure drills and production capacity. |
| T28 | [M2b-09](phases/02b-observability/implementation.md#m2b-09--six-operation-budget) kept six operations within the existing series budget. | Sustained load and cost approval. |
| T02, T03, T32, T36 | [M2c-03](phases/02c-catalog/implementation.md) verified ownership, current schema discovery and active locale grants. | Independent content review and archive custody. |
| T08, T14, T36 | [M3-03](phases/03-ses/qualification.md#m3-03--offline-copy-envelopes) exercised separate simulator commands and feedback using offline test doubles. | Provider envelope confirmation and approval for any real traffic. |

## 23 December 2026 · M2c-09 · 0.6.0

[T03, T05, T09, T17, T32–34, T37](phases/02c-catalog/library.md) · Local PostgreSQL 16 and HTTP, synthetic sink. The versioned library, SQL grant denials, concurrent save, scoped preview, reactivation without restoring revoked mail, pre-008 job handling and isolated restore with two missing library changes passed. No provider, independent approval or production qualification. [M4b-04](phases/04b-console/README.md) retains the staff UI and usability checks.

## 23 December 2026 · M1-05 · 0.7.0

[T01–03, T09, T12, T17, T36, T38](phases/01-rest/connect.md) · Synthetic local PostgreSQL, HTTP and browser runs on the renamed checkout. Scope migration, previous assertion handling, fixed v1 compatibility vectors and email idempotency passed. The [SMS assessment](phases/06-service-mail/README.md) is planned only. No external delivery is qualified.

## PR 2 · 23 December 2026 · Review of 2030c47

Platform, backend and operations · [Changes, methods and decisions](phases/02-hardening/operations.md#pr-2-review). Local synthetic evidence only.

| Cases | Responsible tasks and result | Remaining evidence |
| --- | --- | --- |
| T01–T05, T36, T38 | [M1-01, M1-02, M1-05](phases/01-rest/connect.md) · Console retries, channel errors, old scopes, missing copies and crash replay passed. | Product integration and owner review. |
| T09, T12, T15, T17, T37 | [M2-05, M2-09](phases/02-hardening/operations.md#pr-2-review), [M2c-09](phases/02c-catalog/library.md) · Migration owner, grant checks, isolated restore, concurrent editing, pinned job failure and withdrawal passed. | Independent restore inventory, operational freeze and retention approval. |
| T11, T16, T27 | [M2-07](../engineering/performance.md), [M2b-05](phases/02b-observability/implementation.md) · Short load, quota, rule and outage checks passed. | Sustained target load, ingress metrics and independent paging. |
| T08, T10, T11, T14, T15 | [M3-01 through M3-05](phases/03-ses/qualification.md) · 15 offline tests passed. | Account, IAM, DNS, mailbox and budget review. Resolve prior unknown delivery independently. |

## SonarCloud follow-up · 23 December 2026 · 439d995

M2-09 · [Review of 50 GitHub annotations](phases/02-hardening/operations.md#sonarcloud-review-of-439d995). T12, T15 and T17 cover migration equivalence and restore. M1-01 and M2c-09 cover T36–38 with browser retries, keyboard navigation, scope and version checks. M2b-05 covers T27 in the local outage drill. M3-02 and M3-03 cover T10 and T14 using offline profile approval and refusal tests. The six reported functions meet the local complexity threshold. Independent cloud analysis and provider approval remain separate.

23 December 2026 · [Follow-up on 8dff892](phases/02-hardening/operations.md#follow-up-on-8dff892) · M1-01, M2-09, M2b-05 and M2c-09. Checked local origin enforcement, response navigation, catalog selection, deterministic release ordering and lab sequence handling. The hosted check remains inconclusive.

## PR 2 merge

23 December 2026 · M2-09 and M2-10 · [PR #2](https://github.com/HodeTech/HodeConnect/pull/2) merged 35 commits across 183 files into `main` as [b84e67c](https://github.com/HodeTech/HodeConnect/commit/b84e67c6027e957ea5db4ab29a04a7a78d056301). The reviewed head `085e974` and the merge have identical file trees. [PR](https://github.com/HodeTech/HodeConnect/actions/runs/51213166503), [development](https://github.com/HodeTech/HodeConnect/actions/runs/51213159082) and [main](https://github.com/HodeTech/HodeConnect/actions/runs/51264571981) passed synthetic verification on Ubuntu 24.04. [Local replication and analysis gaps](phases/02-hardening/operations.md#pr-2-merge) include the cancelled SonarCloud checks. No deployment or provider authorization followed.

| Cases | Completed in the merged revision | Evidence still required |
| --- | --- | --- |
| T01–T05, T08, T36–38 | [M1-01…03, M1-05](phases/01-rest/connect.md), [M2c-03, M2c-08, M2c-09](phases/02c-catalog/README.md) · Scope, copies, per-recipient results, console, versioned template API and local archive. | [M0-01](phases/00-scope/README.md#decision-form) product selection, real copy, client and independent archive review. |
| T09, T11, T12, T15–17, T27 | [M2-05, M2-07, M2-09, M2-10](phases/02-hardening/operations.md#pr-2-merge), [M2b-05, M2b-09](phases/02b-observability/implementation.md) · Role, restore, short load, alert and release checks. | Sustained capacity, independent recovery, paging and release controls. |
| T08, T10, T11, T14–16, T36 | [M3-01…05](phases/03-ses/qualification.md#pr-2-merge) · Offline implementation and focused tests. | Full regional and simulator qualification. Preserve the unresolved hold from the earlier [mailbox exercise](phases/03-ses/qualification.md#named-mailbox-exercise). |

[M2-10](phases/02-hardening/documentation.md) keeps the [seven pending decisions](phases/00-scope/review.md) open. M4-01 now follows M2c, M3 and [M4d acceptance](#m4d-plan). M4b-04 covers the locally implemented template editor. External acceptance remains open. M6-08 covers a possible SMS assessment.

## Offline rollout · 23 December 2026

[M4-01…05 local record](phases/04-rollout/implementation.md) maps the synthetic PostgreSQL, product, SES capture, identity and encrypted recovery exercises to T01, T02, T05–T09, T11, T12, T14–T17, T19 and T31. External acceptance, real canary and identity rollout remain closed.

## Staff rehearsal · 23 December 2026

[M4b-01…04](phases/04b-console/implementation.md) cover T03, T09, T13 and T37 locally with the PostgreSQL ledger, loopback library and disposable browser accounts. Human usability, independent MFA custody, real provider invoices and production operation remain unapproved.

First review · 23 December 2026 · M4b-01…04 · [T03, T09, T13, T37](phases/04b-console/implementation.md#first-review--23-december-2026). Confirmed retry isolation, invoice conflicts, period changes and stale-write recovery with synthetic data.

Second review · 23 December 2026 · M4b-01…04 · [T03, T09, T13, T37](phases/04b-console/implementation.md#second-review--23-december-2026). Verified stale result removal, field errors, read-only retry, journal failure isolation, late settlement and contradictory evidence in the disposable lab. No real operator, invoice, identity or release approval.

## M4 and M4b local verification · 23 December 2026

HodeConnect `development`, Node 22.23.1, pnpm 12.18.0, Docker PostgreSQL 16.15, Chromium and synthetic data on an Apple M5 Max with 36 GiB RAM. [Decision and pre-implementation review](../decisions/0013-controlled-release.md). The code under review ends at `ab1fa7a`.

| Tasks | Implementation → first review fixes → independent second review fixes | Result and boundary |
| --- | --- | --- |
| [M4-01…05](phases/04-rollout/implementation.md) | `9e5812a` → `f0c7180` → `b68a54d` | On the integrated build, 19 dispatched login jobs had a queue p95 of 693 ms. One further challenge was cancelled. Synthetic restore reached comparison in 992 ms over a 620 ms observed window and correctly kept dispatch frozen. These are individual runs. No real challenge, release or recovery objective was qualified. |
| [M4b-01…04](phases/04b-console/implementation.md) | `13f6f93` → `73397f5` → `ab1fa7a` | Four staff roles, two locales and 320, 390 and 1440 pixel viewports. The failure drill locked console writes and independently confirmed the original message via REST. Real operator identity, protected audit retention, invoice data, publication approval and human accessibility checks remain open. |

[Local checks](../engineering/delivery.md) passed with the frozen lockfile. `pnpm verify` counted 170 tests plus the receiver. The console and staff browser suites, 15 offline SES cases, catalog preview and archive, restore, alert rules and the observability lab passed. Short quota, review and load exercises passed. The six three-second load samples admitted 12, 24 and 48 intents with metrics off and on. At 16 intents/s the admission p95 was 115.711 and 26.927 ms respectively. Alert queue p95 reached 2.902 s in the overload sample with metrics on. The overload sample exceeded the 2 s target. These are local summaries from the integrated M4 and M4b run, separate from earlier [benchmark runs](../engineering/performance.md). The raw integrated samples were not archived with the release. These samples overlap other local work and cannot establish a metrics cost or replace [sustained capacity evidence](../engineering/performance.md).

Keep [M0 decisions](phases/00-scope/review.md), M2c, M3 and both downstream field acceptance gates open. No new AWS traffic, production credentials, subscriber rollout or customer data were used.

## Local Amazon console

23 December 2026 · M3-02, M3-03, M4b-01, M4b-02 · T08, T09, T10, T13, T14, T15 · Platform, backend and operations. [Synthetic browser and PostgreSQL evidence](phases/03-ses/qualification.md#local-amazon-console) covers explicit approval, exact recipient, target-only dispatch, replay, delivery and stop checks. [Staff evidence](phases/04b-console/implementation.md#amazon-test-reporting) covers scoped reports and denied editing. The [AWS setup](../runbooks/amazon.md) requires a new account decision and live validation. No real email was sent in these checks.

## SES sandbox startup

23 December 2026 · M3-02, M3-03 · T08, T10, T14, T15 · Platform and backend. [Sandbox evidence](phases/03-ses/qualification.md#sandbox-console) records live AWS session checks, intake startup and local HTTP reads. Multi-recipient selection across separate submissions and denial paths were exercised with synthetic data. Sending and production approval remain separate.

## Stockholm access review

23 December 2026 · M3-02, M3-03, M3-05 · T08, T10, T11, T14, T15 · Platform and backend. [Stockholm SES and local PostgreSQL evidence](phases/03-ses/qualification.md#stockholm-access-review) records a single permission refusal with reservation release, stopped dispatch and a later regional access review. The requested details were supplied once. Production remains disabled. Diagnostic labels were tested offline. The [tracking override exercise](#tracking-override) follows up on the sandbox failure. Further AWS review and independent acceptance remain open.

## Timed sandbox test

23 December 2026 · M3-02, M3-03 · T08, T10, T14, T15 · Platform and backend. [Stockholm test evidence](phases/03-ses/qualification.md#timed-sandbox-test) records a second operator-initiated refusal and the IAM simulation context. The extra resource formats were verified offline. The simulation cannot establish the cause of a live refusal.

## Tracking override

23 December 2026 · M3-02, M3-03 · T08, T10, T14, T15 · Platform and backend. [Stockholm SES and local PostgreSQL](phases/03-ses/qualification.md#tracking-override) recorded a confirmed tracking permission refusal, a restricted role and session update, then a new intent with one debit and correlated acceptance and delivery. The account is still in the sandbox. Inbox placement and independent provider qualification remain unverified.

## PR 3 local review

24 December 2026 · `96eef4c` follow-up · M1-05, M2-05, M2-07, M2-09, M2-10, M3-02, M3-03, M4-01…05, M4b-01…04 · Backend, platform and staff · [Findings and rollback](phases/02-hardening/operations.md#pr-3-review).

- T01, T05, T06, T08, T09, T10, T11, T12, T14, T15, T16, T17, T19, T31, T37 · [Local checks](../engineering/delivery.md) on macOS arm64, Node 22.23.1, pnpm 12.18 and disposable PostgreSQL 16.15. 175 tests plus the receiver, three Chromium browser suites and 16 synthetic SES cases passed. The [upgrade rehearsal](../../scripts/upgrade-check.mjs) checks retained 009 data and restricted grants.
- [Recovery rehearsal](../../scripts/restore.mjs) reached comparison in 367 ms over a 164 ms window on this run. Two post-backup attempts, one debit, one reservation and two missing controls were detected. Dispatch stayed frozen. Measurements do not qualify a recovery objective.
- No cloud commands, recipient tests, real account changes or production decisions. Final lease closure and cloud permission removal after the earlier tracking exercise still require independent evidence.

**24 December 2026 · M2-09, M3-02, M4-01, M4b-01…04.** The [second annotation review](phases/02-hardening/operations.md#sonarcloud-review-of-55478e9) covers `55478e9`. The clean local package contained 89 dependencies and passed independent readback plus 18 rejection cases. This is a local packaging exercise. The hosted SonarCloud check was cancelled.

**24 December 2026 · M1-05, M2-09, M3-02, M4-01, M4b-01.** The [14 annotations on `f0f15a3`](phases/02-hardening/operations.md#sonarcloud-review-of-f0f15a3) include four retained behaviors with rationale. Keep operator startup, browser and recovery tests separate from hosted analysis. External eligibility is unchanged.

## PR 3 follow-up on 38453d9

24 December 2026 · M3-02, M4-02, M4b-01, M4b-02 · Platform, product and staff · [Sandbox](phases/03-ses/qualification.md#sandbox-follow-up), [outbox](phases/04-rollout/implementation.md#pending-admissions) and [reports](phases/04b-console/implementation.md#credential-scope-and-reporting).

Local verification on macOS arm64, Node 22.23.1, pnpm 12.18 and disposable Docker PostgreSQL 16. The 176 application tests, receiver test, three browser suites and 16 offline SES cases passed. Checked SES and SNS options against AWS CLI 2.44.1 help. The [previous SonarCloud annotations](https://github.com/HodeTech/HodeConnect/runs/159058341580) match the [four retained behaviors](phases/02-hardening/operations.md#sonarcloud-review-of-f0f15a3). No live delivery or change in production approval.

## PR 3 merge

24 December 2026 · M2-09, M2-10 · Engineering and platform · [PR #3](https://github.com/HodeTech/HodeConnect/pull/3) merged 18 commits across 122 files into `main` as [e57bcfc](https://github.com/HodeTech/HodeConnect/commit/e57bcfcb58f3a2381491bda36e72eb41d601a3fc). All 20 review threads were resolved. The reviewed head `ef38391` and merge have identical file trees.

Synthetic verification passed on Ubuntu 24.04 for the [PR](https://github.com/HodeTech/HodeConnect/actions/runs/51478092848), [development](https://github.com/HodeTech/HodeConnect/actions/runs/51478085070) and [main](https://github.com/HodeTech/HodeConnect/actions/runs/51482175062), including browser checks, recovery, load, observability and clean packaging. [Local verification, package comparison and open SonarCloud checks](phases/02-hardening/operations.md#pr-3-merge) are tracked separately.

| Cases | Completed in the merged revision | Remaining evidence |
| --- | --- | --- |
| T03–T06, T09, T11, T12, T15–T17, T38 | M1-05, M2-05, M2-07, M2-09, M2-10 · [Console and scope checks](phases/01-rest/connect.md), [short load tests](phases/02-hardening/README.md), [010 grants, recovery and review](phases/02-hardening/operations.md#pr-3-review) | Independent recovery, sustained load and release controls. |
| T08, T10, T11, T14, T15 | [M3-02, M3-03, M3-05](phases/03-ses/qualification.md#pr-3-merge) · Console, recipient selection, tracking controls, diagnostics and support follow-up | Confirm test shutdown, resolve the earlier unknown attempt, qualify the provider and confirm regional access. |
| T01, T02, T05–T09, T11, T12, T14–T17, T19, T31 | [M4-01…05](phases/04-rollout/implementation.md) · Isolated delivery, product outbox, cancellation, restore, rollout limits and login drills | M2c and M3 acceptance, real producer and sender cutoff, independent recovery, bounded rollout and separate login approval. |
| T03, T09, T13, T37 | [M4b-01…04](phases/04b-console/implementation.md) · Scoped roles, reports, bilingual staff views and template versioning | M4 acceptance, independent identity and audit, invoice reconciliation, accessibility and publication review. |

[Product selection](phases/00-scope/README.md#decision-form) is still open. The merge authorizes no production route, customer data access or new sandbox send.

### M4c local verification

24 December 2026 · M4c-01, M4c-02 · T09, T39, T40, T44 · macOS arm64. [Role and isolation tests](../../test/platform.test.ts) and [mock network plans](phases/04c-platform/delivery.md) cover local checks. Field evidence remains open.

24 December 2026 · M4c-03…05 · [T41…43 synthetic directory tests](phases/04c-platform/access.md). Real identity custody, independently protected audit and offboarding reconciliation remain open.

24 December 2026 · M4c-06, M4c-07 · [T44…45 browser and directory exercise](phases/04c-platform/experience.md). Synthetic accounts only. Human usability and field performance pending.

## Shared portal and email integration

25 December 2026 · development after `0e2536f` · local macOS arm64, Node 22.23.1, PostgreSQL 16, Brave. This adds local evidence to the existing cases. Field approvals remain open.

| Tasks and cases | Observed result | Remaining evidence |
| --- | --- | --- |
| M4b-03, M4b-04, M4c-06, M4c-07 · T03, T09, T13, T37, T44, T45 | [Portal and shared email views](phases/04c-platform/experience.md) passed synthetic role, message, finance, template and narrow-screen checks. | Managed sign-in, real user tasks, invoice reconciliation and field measurements. |
| M4c-02, M4c-08 · T03, T05, T12, T39, T40, T46 | [Three private plan checks and OCI rehearsal](phases/04c-platform/delivery.md). [Three product scopes](../../test/integration.test.ts) passed mTLS discovery, replay, delivery or cancellation, event and isolation checks. | Real private network, deployment, application owners and independent approval. |
| M3-01, M3-05 · T11, T14 | [Regional account read](phases/03-ses/qualification.md#regional-status) confirmed both domains and denied access at that time. [Later account result](phases/03-ses/qualification.md#production-access-granted). | Sender alignment, reply routing, production account isolation, feedback and provider qualification. |

25 December 2026 · M4c-07, T44 · [Concurrent local demos](phases/04c-platform/experience.md) use the assigned loopback URL for login and callback. Hosted origin controls unchanged.

## PR 4 review

25 December 2026 · M3-02, M3-05, M4c-02…10 and M4d-01…12 · T09, T12, T39–60 · The initial review tables above cover the implementation rounds. [Follow-up evidence](phases/04d-application-access/pr4-review.md) covers the later portal changes through `2d9c567`, corrections at `6c66b75` and follow-up on the second analysis, signed subprocess startup, temporary sessions and portal conflicts. The review of `7594e4e` covers directory decisions, typed audit data and the Linux executable path. The `3d06d70` follow-up covers portal forms, diagnostics, database bootstrap and access checks. The `3944cd8` review verified migration-wide session invalidation, recovery, tool paths and single-node address boundaries. The field gates remain open.

### 25 December 2026 · PR 4 review of `79c1bee`

M4d-01…06, M4d-12, M4c-02…10, M3-02 · T09, T12, T17, T39–60 · [Review evidence, impact and rollback](phases/04d-application-access/pr4-review.md). Local checks cover the private panel gateway, directory grants, pool reconnection, deployment receipts, alerts and isolated recovery. No live deployment, identity provider, vendor qualification or production approval follows from these tests.

25 December 2026 · M4d-02, M4d-12, M4c-03…08 · T39–46, T49–51, T60. [Sonar follow-up on `5298d32`](phases/04d-application-access/pr4-review.md). The offline contract check now validates staff request and response examples. Live approval remains open.

25 December 2026 · M4d-02, M4d-12, M4c-07, M3-02 · T09, T32, T39–46, T49–51, T60. [Scope header and console checks](phases/04d-application-access/pr4-review.md) follow the `1d91785` analysis. The template management API rejects the legacy scope header.

## PR 4 merge

25 December 2026 · Engineering and platform · M2-09, M2-10, M3-01…03, M3-05, M4c-01…10, M4d-01…12. [PR #4](https://github.com/HodeTech/HodeConnect/pull/4) merged 44 commits across 191 files into `main` at [094b3a2](https://github.com/HodeTech/HodeConnect/commit/094b3a2cd4569c64f7c72c7d8594d40497aaa1c9). Reviewed head `15e7057` and merge have identical file trees.

The Ubuntu 24.04 synthetic workflow passed for the [PR](https://github.com/HodeTech/HodeConnect/actions/runs/51814933293), [development](https://github.com/HodeTech/HodeConnect/actions/runs/51814927318) and [main](https://github.com/HodeTech/HodeConnect/actions/runs/51818685048). It exercised the portal, infrastructure templates, isolated recovery, load, observability and clean packaging. The [PR SonarCloud check passed](https://github.com/HodeTech/HodeConnect/runs/160188828523). The [main check failed](https://github.com/HodeTech/HodeConnect/runs/160200885850) on reliability and security over a broader period.

| Cases | Completed work | Remaining evidence |
| --- | --- | --- |
| T03, T09, T12, T15, T17, T46 | M2-09, M2-10 · [Merge comparison](phases/02-hardening/operations.md#pr-4-merge) and [task reconciliation](phases/02-hardening/documentation.md) | Resolve the main quality gate, verify repository enforcement and independent release approval. |
| T08, T10, T11, T14, T15 | M3-01…03, M3-05 · [Stockholm production access confirmed](phases/03-ses/qualification.md#production-access-granted) and [local console checks](phases/04d-application-access/pr4-review.md) | Verify previous session closure, reconcile the unknown attempt, qualify the isolated account, senders, quotas and feedback. |
| T39–T48 | [M4c-01…10](phases/04c-platform/README.md) · Staff identity, roles, bilingual workflows, packaging, deployment and restore rehearsals | [Field criteria](#m4c-plan) include corporate identity, independent audit, staff trials, protected promotion and recovery. |
| T49–T60 | [M4d-01…12](phases/04d-application-access/README.md) · Application access, private infrastructure profile, route selection, limits, connection checks and revocation | [Field criteria](#m4d-plan) include CX23 isolation, private networking, credential renewal, sender and budget evidence, two synthetic clients and independent recovery. |

The 22 completed implementations remain `blocked` for field acceptance. [Product and operating decisions](phases/00-scope/README.md#decision-form), [M4d qualification](phases/04d-application-access/qualification.md) and [bounded rollout approval](../runbooks/rollout.md) remain open. This merge did not deploy a service, enroll a product or authorize sending.

## Main branch review after PR 4

25 December 2026 · M2-09, M2-07, M2-10 · T03, T09, T12, T15–17, T26, T39–46, T58. [Source review, failed run, verification and rollback](phases/02-hardening/operations.md#main-094b3a2). Browser, service, local provider and load checks use synthetic data. Main branch analysis, field tests and release approval remain open.

25 December 2026 · M2-09, M2-10 · T12, T17, T26. [PR #5 follow-up](phases/02-hardening/operations.md#main-094b3a2) preserves ASCII-only comparison references and records the isolated monitoring drill.

## Production onboarding

25 December 2026 · M4d-01, M4d-09, M4d-12, M4d-13, M4-01, M4c-03, M4c-08, M4c-09 · T05, T09, T12, T15, T17, T19, T41, T46, T47, T57, T60. [Management and production route evidence](phases/04d-application-access/production.md) covers the empty installation, closed drafts, separation from the sandbox and synthetic provider controls. The single-owner rehearsal rejects missing mandatory SonarCloud checks even with a successful scan. Live release, production host, continuous renewal, sender approval and restore remain open.

25 December 2026 · M4d-13, M4c-10 · T46, T60. [Single-owner recovery](phases/04d-application-access/production.md#tek-yetkili-kurtarma) passed on disposable PostgreSQL with one eligible pinned administrator and writes closed. Live key custody and host restore remain open.

25 December 2026 · M4d-04, M4d-13 · T52, T60. [Initial field connectivity](phases/04d-application-access/production.md#özel-ağ-deneyi) confirmed staff and inter-host WireGuard traffic and a restart of the new inter-host services. Both criteria remain open pending final ingress, egress, mTLS, host restart and recovery evidence. No production release or product enrollment.

25 December 2026 · M4d-13, M4c-03 · T41, T42, T52, T60. [Directory and field checks](phases/04d-application-access/production.md#personel-dizini) cover local Keycloak 26.8.4 with synthetic accounts, [virtual WebAuthn registration, OIDC login, read-only access and session removal](../../scripts/keycloak/check.mjs), separate management tunnel logins and retrieval of a synthetic encrypted backup. Production WebAuthn, identity revocation, private routing, key custody and database recovery remain open.

25 December 2026 · M4d-05, M4d-13 · T12, T19, T52, T53, T60. [Vault and certificate checks](phases/04d-application-access/production.md#kasa-ve-sertifika-kurtarma) confirmed the field vault reopened after key rotation. The HTTPS constraint tests used a disposable local chain. Both criteria remain open pending external restore, workload access, real client trust and renewal.

25 December 2026 · M4d-13, M4-01 · T09, T15, T19, T60. [PR 5 review](phases/04d-application-access/production.md#pr-5-oturum-yenileme-incelemesi) exercised two-file rotation, failed renewal before transport, release without consuming a send and a single subsequent synthetic handoff. Live renewal remains open.

25 December 2026 · M4d-13, M2-09 · T15, T42, T46. [PR 5 quality review](phases/04d-application-access/production.md#pr-5-kalite-incelemesi) records the six findings against `48c4804`. The local suite passed on macOS with Node 22 and disposable PostgreSQL, including malformed SES expiry. Main branch acceptance requires another analysis after merge.

25 December 2026 · M4d-13, M4c-08 · T46, T60. [Private build](phases/04d-application-access/production.md#kısıtlı-dosya-izinleriyle-imaj) reproduced and corrected the non-root panel import failure under a restrictive build umask. Local container checks do not authorize publication.

25 December 2026 · M4d-13 · T42, T60. [Launcher and renewal follow-up](phases/04d-application-access/production.md#başlatma-ve-yenileme-takibi) separates local test startup from the production requirement to verify credential rotation inside each workload.

26 December 2026 · M4d-03, M4d-07, M4d-13 · T03, T14, T15, T32, T34, T51, T55. [Sender discovery over mTLS](../../test/integration.test.ts) checked `senderAddresses`, required `sender.address`, 403 for missing or unregistered addresses and 409 on a changed choice under the same key. Synthetic delivery only. DNS and real sender authorization remain open.

26 December 2026 · M4d-04, M4d-05, M4d-13, M4c-03, M4c-08, M4c-09, M4-01, M2-09 · T05, T09, T12, T15, T17, T19, T41, T42, T46, T47, T52, T53, T57, T60. [PR 5 review against d738bc1](phases/04d-application-access/production.md#pr-5-review) covers the private host naming and migration sequence, issuer failures before admission to the worker, session invalidation, scoped drafts, single-owner recovery and publication evidence. No production access or live test. Verify protected environments, private DNS, recovery media and main analysis separately.

26 December 2026 · M4d-13, M4-01, M2-09 · T09, T15, T42, T46, T60. [Maintenance review](phases/04d-application-access/production.md#sonarcloud--130524b) covers worker cadence, the session lifetime limit, read-only closed setup history and synthetic browser checks. Check the final PR and merged revision independently.

26 December 2026 · M2-09, M2-11, M4d-13 · T08, T12, T17, T46. [Main comparison](phases/02-hardening/operations.md#main-comparison-for-pr-5) records local retention and signed recovery checks. The PR analysis cannot qualify the eventual main commit.

26 December 2026 · M2-09, M4d-13 · T08, T12, T17, T46. [Scoped restore regression](phases/02-hardening/operations.md#scoped-restore-fixture) reproduced the seed mismatch on 797d3aa. Full queued request equality passed locally before and after restore. The point-in-time rehearsal retained the write lock.

26 December 2026 · M4d-02, M4d-04, M4d-13 · T50, T52, T57. [Management setup](phases/04d-application-access/production.md#ilk-kurulumda-bütçe-ve-ağ) checks fixed and selectable routes, saved proposal limits and the management firewall output. Local evidence only.

## PR 5 merge

26 December 2026 · M2-09, M4c-03, M4d-04, M4d-05, M4d-13 · T19, T41–42, T46, T52–54, T60. [PR 5](https://github.com/HodeTech/HodeConnect/pull/5) merged as [23e18b3](https://github.com/HodeTech/HodeConnect/commit/23e18b39191503547c2762bef04d150cc2867994). [Synthetic CI passed](https://github.com/HodeTech/HodeConnect/actions/runs/51853475178). [Main analysis passed](https://github.com/HodeTech/HodeConnect/runs/160312064306) after the owner [accepted the lab-only HTTP finding](phases/02-hardening/operations.md#pr-5-quality-gate). [Publication was skipped](https://github.com/HodeTech/HodeConnect/actions/runs/51854396193).

The [field log](phases/04d-application-access/production.md#saha-geçişi) separates host, identity and restore checks from merge evidence. Post-merge template checks do not authorize a deployment. The owner still controls publication. Product access and delivery remain off.

## PR 6 field checks

26 December 2026 · M4c-03, M4d-04, M4d-13 · T41, T42, T52, T60. The operator confirmed a Safari passkey sign-in to the personal Keycloak account. The application directory client read the enrolled account. A second manual PostgreSQL drill restored the first two of three synthetic records to a named recovery point using WAL retrieved with the encrypted backup. The [host check](../../checks/host.sh) passed for all four known interfaces and rejected an unknown peer. See [scope and remaining evidence](phases/04d-application-access/production.md#saha-geçişi). Automatic backups, production login through the application, failover and release approval remain open.

## PR 6 merge and manual management

26 December 2026 · M4d-13, M4c-03, M4c-08, M4c-09 · T41, T42, T46, T52, T60. [PR 6](https://github.com/HodeTech/HodeConnect/pull/6) merged as [f329aa7](https://github.com/HodeTech/HodeConnect/commit/f329aa76cd648fafe4fe419176f6ce5b57a6821d). [Development](https://github.com/HodeTech/HodeConnect/actions/runs/51860666940), [main](https://github.com/HodeTech/HodeConnect/actions/runs/51860842899) and [SonarCloud](https://github.com/HodeTech/HodeConnect/runs/160335603199) passed. The [hosted release](https://github.com/HodeTech/HodeConnect/actions/runs/51861814376) was skipped. The owner chose [a separate management-only signature](../decisions/0018-manual-management.md). [Field evidence](phases/04d-application-access/production.md#imzalı-yönetim-yayını) tracks the held first decision and the separate second decision. The second decision reached `observed` after 908 seconds of checks. Management writes were opened and archived. Both encrypted backup copies passed restore and manifest checks. The service restart and HTTPS checks passed. Browser confirmation after restart is tracked separately. The [publication tests](../../scripts/manual.test.mjs) cover trusted inputs, release authority, transfer integrity and failures. Independent review, product admission, real delivery, automated backups and region loss recovery remain outside this approval.

## Product integration handoff

26 December 2026 · M4d-10 · T09, T23, T58. The [backend guide](../integrations/product.md) and [private network checklist](../integrations/network.md) distinguish the local sink, signed connection check and active delivery. [Local evidence](phases/04d-application-access/qualification.md#ürün-deposuna-entegrasyon-teslimi) covers example discovery, synthetic delivery and exact replay. Product-side tests, a receipt from the deployed workload, live authorization and the T59–T60 stop and recovery exercises remain open.

## Application integration standard

26 December 2026 · M4d-10, M2c-09 · T03, T09, T23, T32–34, T58. [Local checks](phases/04d-application-access/qualification.md#uygulamadan-bağımsız-entegrasyon-standardı) cover scoped client examples and [template creation](phases/02c-catalog/library.md#şablon-oluşturma-rehberi) in the development sink. The [handoff](../integrations/template.md) requires each consuming application to supply its own workload, retry, monitoring and recovery evidence. No approval for a live product or recipient.

**M4e-01 · 26 Aralık 2026.** Yerel Node 22 ve Docker PostgreSQL üzerinde iki kapsam, sürüm ve gönderici ayrımı ile T61, T62, T63 ve T83 için ilk kontroller geçti. [Kapsam ve açık kanıt](phases/04e-messaging/foundation.md).

**M4e-04 · 26 Aralık 2026.** T64–69 ve T84 için yerel taslak, çeviri, kimlik, biçim ve MIME kontrolleri [içerik kaydında](phases/04e-messaging/content.md).

**M4e-08 · 26 Aralık 2026.** T70–73 ve T79–80 için eşzamanlı kabul, iptal, teslimat ve tekrar [yerel doğrulaması](phases/04e-messaging/delivery.md).

**M4e-12 · 26 Aralık 2026.** T74–76, T79–82 · [Kullanım merkezi](phases/04e-messaging/usage.md), [yerel stüdyo ve çoklu plan](phases/04e-messaging/experience.md). Sentetik kapsamda iki alıcı, tek gönderim, eşzamanlı karar ve yetki ayrımı doğrulandı. Gerçek ürün kabulü ve yük ölçümü ayrı tutulur.

**M4e-16 · 26 Aralık 2026.** T61–85 yerel sonuçları [doğrulama kaydında](phases/04e-messaging/qualification.md#yerel-sonuçlar) ayrıldı. İki istemci ve iki ürün raporu geçti. Bağımsız deney ve saha kabulü açık.

**M4e-17 · 26 Aralık 2026 · Codex · `fe92c1e` sonrası.** T68, T74–78 ve T81–85 için [son yerel inceleme](phases/04e-messaging/qualification.md#yerel-sonuçlar) gönderim sınıfı, karantinadaki ekin geri okunması, çoklu bağlantı ayarları ve karma kullanım raporunu kapsar. [Entegrasyon rehberi](../integrations/README.md) güncellendi. Bağımsız kullanıcı, ağ, sürekli yük ve imzalı saha kabulü açık.

**26 Aralık 2026 · Codex · M4e-01…17 · PR 7, `ee5fd1c` sonrası.** T61–85 için [yeniden doğrulama ve kararlar](phases/04e-messaging/review-7.md). T80 ortak sağlayıcı kapasitesi ile tek kapsamlı işletme kotalarını ayrı ölçer. Kapsamlar arası ortak işletme kotası kanıtlanmadı. T68 gerçek tarayıcı, T77 uzun yük ve T78 canlı yayın kabulü açık. Bu kayıt saha durumunu değiştirmez.

**26 Aralık 2026 · Codex · M4e-07, M4e-15…17 · `1676baf` sonrası.** T28, T74 ve T78 için [ek denetimler](phases/04e-messaging/review-7.md#ikinci-doğrulama) ilk hata sayacını, büyük tasarım listesini ve birden çok sayfada yayın kanıtını kapsar. Yerel sonuçlar canlı kullanım izni vermez.

**27 Aralık 2026 · Codex · M4e-08, M4e-17 · `0b13a70` sonrası.** T71 için varsayılan geçerlilik süresiyle zamanlama, açık bitiş zamanı ve iki alanın da olmadığı durumda ret [REST düzeyinde sınandı](../../test/messaging.test.ts). T61–65, T71–72, T74, T79–82 ve T84 için [Sonar incelemesi ve yerel kapsam](phases/04e-messaging/review-7.md#sonar-91) saha kabulünü değiştirmez.

**27 Aralık 2026 · Codex · M4e-16 · `0a22647` sonrası.** T64–66, T70–71, T74, T83–84 için [rehber ve örnek doğrulaması](phases/04e-messaging/qualification.md#entegrasyon-rehberlerinin-doğrulanması) yerel kanıt ekler. T73 için olay saklama, eski imleç ve yeni nesil prosedürü incelendi. Hedef ortam kararı değişmedi.

## M4e tek sözleşme doğrulaması

27 Aralık 2026 · Codex · M4e-01, 08, 13, 16, 17 · T62, T74, T83, T85 · [Yerel sonuçlar ve açık saha koşulları](phases/04e-messaging/qualification.md#tek-ürün-apisi). Önceki paralel yayın kabulü yerine kapalı yollar, yetki ayrımı, mevcut niyetlerin korunması ve tek ürün sözleşmesi denetlenir.

**27 Aralık 2026 · Codex · M4e-17 · PR 7, `67f8de0` sonrası.** [Üç raporun sonuçları](phases/04e-messaging/review-7.md#review-67f8de0) T62–66, T70–78 ve T79–85 için yerel kanıtı genişletir. Eski işçi, ay sonu sayımı, karantina, rol ayrımı, işletim ve kurtarma tekrar sınandı. Tek etkin ürün sözleşmesi REST v2. Bağımsız ürün denemesi, gerçek sağlayıcı ve yayın kabulleri açık.

**27 Aralık 2026 · Codex · M4e-17 · `ab09902` sonrası.** T62–66, T70–78 ve T79–85 için [kalite taraması ve yeniden doğrulama](phases/04e-messaging/review-7.md#sonar-ab09902) aynı yerel ortamı ve kabul sınırlarını kullanır. `622be55` sonrasında alan adı örnekleri ve tutarlı API okumalarında kilidin bırakılması da bu kapsamdadır.

**27 Aralık 2026 · Codex · M4e-16 · `b18a99d` sonrası.** T64–66, T70–71, T73–74, T76–77, T83–84 için [rehber incelemesi ve yerel kanıt](phases/04e-messaging/qualification.md#rehber-ve-bağlantı-incelemesi). Ürün tüketicisi, hedef ağ ve canlı teslimat kabulü açık.

## M4f

27 Aralık 2026 · Codex · [Görev, adım ve doğrulama kaydı](phases/04f-fleet/README.md). Bu tablo kabul koşullarını tanımlar. T77, T78 ve M4d-13 için saha kanıtını tekrar kullan, sentetik sonuçla kapatma.

| Kimlik | Sınama | Beklenen sonuç |
| --- | --- | --- |
| T86 | Ürün, ortam ve iş yükü sınırı. Aynı arka uçta birden çok profil, anahtara bağlı yazma izni ve ortak olay sahibi | İzinsiz açık ve varsayılan profil reddedilir, ayrı API kimlikleri olan uygulamalar aynı Idempotency-Key değerini bağımsız kullanır |
| T87 | 2, 5, 10 kapsam için ayrı süreç, havuz bütçesi, boşta ve karma yük ölçümü | Bellek, CPU, disk, bağlantı ve kimlik gecikmesi ölçülür. Komşu eklenirken mevcut işler sürer |
| T88 | Panelde sahiplik, adres, profil, rota, yetkiler, eksikler, sürüm, gönderimsiz doğrulama ve aktivasyon | Yeniden açıldığında taslak ve geçmiş korunur. Eksik bağlantı veya eski sürüm canlı gösterilmez |
| T89 | Birleşmiş sürüm için bağımsız ürün kararı. Paket, imaj, plan, şema, yedek ve sıra doğrulaması | Yanlış kapsam, eski karar ve yönetim imzası reddedilir. Kapalı kurulum ve geri alma sınanır |
| T90 | Ürün VPN eşleri, özel DNS, güvenlik duvarı ve TCP yönlendirme planı | Yalnız eş ve doğru SNI erişir. Yönetim ağları ayrı kalır, geri alma yolu korunur |
| T91 | Kapsamlı API yetkileri, süreli kasa ve TLS kimlikleri, yenileme, iptal ve geçiş | Yeni kimlikle doğrulama sonrası eski kimlik reddedilir. Kuyruk korunur, sırlar kayıt dışıdır |
| T92 | Stockholm gönderici, DNS, hesap kapasitesi, geçici roller, geri bildirim ve maliyet | Her ürünün kendi hattı ve geri bildirim kanıtı gerekir. Eski kuyruklar korunur |
| T93 | Doğrudan içerikte isteğe bağlı tür ve sürüm. Dönem, profil, sınıf, maliyet ve CSV | Sınıfsız ileti çalışır. Tür istek kimliğine dahildir. Kişisel veri ve sınırsız metrik etiketi üretilmez |
| T94 | Kalıcı iptal niyeti, yarışlar, belirsizlik, saklama ve olay kurtarma | Kesin ret sonrası tekrar yok. Kabul ve belirsizlik korunur. Nesiller arası etkiler uzlaştırılır |
| T95 | İsteğe bağlı tek alıcılı abonelik başlıkları ve taşıma yeteneği | Yalnız yapılandırılmış HTTPS ve iki başlık. Gerçek imza ve POST kanıtı canlı kapısıdır |
| T96 | Yetkili kanıt sorgusu, sağlayıcı kabulü ve teslim zamanları | Varsayılan yanıtlar değişmez. Gecikmiş ve ters sıradaki olaylarda bilinmeyen değerler uydurulmaz |
| T97 | İsteğe bağlı profil ve tür kotaları, ortak sağlayıcı kapasitesi ve öncelik | Kural yokken ölçüm sürer. Uyarı ve engel ayrıdır. Eşzamanlı işlemler sınırı aşmaz |
| T98 | Uygulama sağlık ekranı, kullanım ve maliyet, kuyruk, süreler ve alarm kanıtı | Yetkisiz rapor görünmez. Bilinmeyen sağlık yeşil görünmez. Zaman ve uygulama filtresi korunur |
| T99 | Saklama, el ile yedek, geri yükleme, kasa ve olay nesli geçişi | İptal, mükerrerlik, şikâyet ve engel korunur. Hedef kayıp süresi ve kurtarma süresi sınanır |
| T100 | Anonim tüketici uyumluluğu ve yük | Katı v2 okuma, ayrı iptal ve olay tüketimi, iki kapsam, uzun deney |
| T101 | Ürün bağımsız kılavuzlar | Tüm örnekler ve bağlantılar güncel, hata ve dönüş adımları sınanmış |

27 Aralık 2026 · M4f-01…16 · Codex · Yerel uygulama kanıtı ve geri dönüşler [T86–87](phases/04f-fleet/step1.md), [T88 ve T91](phases/04f-fleet/step2.md), [T91–92 ve T98 yenileme ve alarm](phases/04f-fleet/renewal.md), [T93–96](phases/04f-fleet/step3.md), [T97–98](phases/04f-fleet/step4.md), [T89–90, T92 ve T99](phases/04f-fleet/step5.md) ve [T100–101](phases/04f-fleet/step6.md) altında kayıtlıdır. T86, T93, T94, T96, T97 ve T101 yerel kabul koşullarını karşılar. Diğer on maddede hedef ortam veya bağımsız kabul beklenir.

27 Aralık 2026 · PR 7, M4f-01…16 ve T86…101 · [İki rapor ve SonarCloud incelemesi](phases/04f-fleet/review-7.md) imzalı kabul, görev devri, günlük kota, TLS devri, konsol, stüdyo, yetki, gösterge ve geri yükleme sınamalarını kapsar. Canlı kabul durumları değişmedi.

27 Aralık 2026 · Platform ve ürün · M4f-05, 15, 16 · [T90, T100, T101 takip kaydı](phases/04f-fleet/review-7.md#komutlar-ve-istemci-kabulü). Ubuntu üzerinde üç ağ şablonu doğrulandı. 35 personel komutu için yanıt modelleri ve ilk kurulum denetim kaydı sınandı. İki ürünün yalıtılmış kopyaları güncel v2 ile çalıştı. Ürünlerin kendi CI kanıtı, gerçek ağ ve uzun yük denemesi açık.

## PR 7 merge

**27 Aralık 2026 · İnceleyen Codex · [M4e-01…17](phases/04e-messaging/README.md) · T61–85 · [M4f-01…16](phases/04f-fleet/README.md) · T86–101.** [PR #7](https://github.com/HodeTech/HodeConnect/pull/7) 54 commit ve 282 dosyayla [`ca590d1`](https://github.com/HodeTech/HodeConnect/commit/ca590d1bd5b85bb3225db1ea682255959bd359ed) olarak birleşti. Son kaynak `99c036a` ile birleşmiş sürümün dosya ağaçları eşleşti. Önceki [yönetim yayını](#pr-6-merge-and-manual-management) değişmedi.

| Doğrulama | Sonuç |
| --- | --- |
| GitHub Actions · Ubuntu 24.04 · sentetik veri | [development](https://github.com/HodeTech/HodeConnect/actions/runs/52105744756), [PR #7](https://github.com/HodeTech/HodeConnect/actions/runs/52105749895) ve [main](https://github.com/HodeTech/HodeConnect/actions/runs/52109071064) geçti. [Üç nftables şablonu ve HAProxy](../../checks/host.sh), geri yükleme, sentetik yük, gözlemlenebilirlik ve temiz yayın paketi doğrulandı. Sunucu kuralları değişmedi. |
| SonarCloud · M2-09, M4e-17 | [PR](https://github.com/HodeTech/HodeConnect/runs/161117592140) ve [main](https://github.com/HodeTech/HodeConnect/runs/161128050244) kalite kapıları geçti. [Ana dalda](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&branch=main) 71 açık bakım bulgusu ve 0 güvenlik inceleme noktası görüldü. 43 SQL tekrarını, 13 bilişsel karmaşıklık bulgusunu ve 15 diğer bulguyu bakım kapsamında izleyin. Dal ve PR sayıları toplanmaz. |
| Yerel doğrulama · M4f-04, 15, 16 | macOS arm64, Node 22.23.1, Docker PostgreSQL. `pnpm verify` ile 298 servis ve 10 araç testi geçti. [Linux imajı ve iki ürünün geçici kopyaları](phases/04f-fleet/review-7.md#birleşmiş-sürüm) doğrulandı. 7 portal testi ve 30 Türkçe ve İngilizce örnek geçti. Gerçek gönderim yapılmadı. |

**Kabul kararı.** 33 görevin geliştirmesi teslim edildi. [M4e için 14](phases/04e-messaging/qualification.md#yerel-sonuçlar) ve [M4f için 6](#m4f) görev yerel kabulünü tamamladı. Diğer 13 görev [saha kanıtı](phases/04f-fleet/README.md#üretime-geçmeden-önce) bekliyor. Ürün kurulumuna veya gönderime onay verilmedi. Sorunda [geri dönüş ve uzlaştırma](../runbooks/product-release.md) tamamlanana kadar gönderimi kapalı tutun.

## Ortak taşıma kabulü

**27 Aralık 2026 · Plan incelemesi · Codex · M5-01…03, M6-01…04, M6-06, M6-08, M7-01…03, M8-01…03.** [PR #7](#pr-7-merge) sonrasında [karar 0021](../decisions/0021-transport-boundary.md) ile T03, T05, T20, T21, T30 ve T31’de ürün ve platform kanıtları ayrıldı. Geçmiş ürün örnekleri kendi tarihlerindeki sonuçları korur. Aşağıdakiler planlanan deneylerdir. Henüz kabul verilmedi.

| Kimlik | Deney | Beklenen ve kanıt sahibi |
| --- | --- | --- |
| T102 | İki adaptörde aynı hazır içerik ve yayımlanmış şablon. Birinde gereken özellik eksik | Platform zarfı ve görünürlüğü korur. Uygunsuz rotada sağlayıcı çağrısı yoktur. İstemciye sağlayıcı alanı eklenmez. |
| T103 | Aynı makbuzda erken, geç, tekrar, yabancı ve toplu bildirim. Anahtar devri sırasında kesinti | Platform doğrulanmış her olayı doğru kapsama bir kez uygular. Yetersiz kanıt karantinaya gider. Yeniden iletim ikinci etki üretmez. |
| T104 | A’dan B’ye geçiş, belirsiz eski iş, geç şikâyet ve geri dönüş | Operasyon yalnız yeni niyetlerin rotasını değiştirir. Eski makbuz, kısıt ve ücret korunur. Diğer kapsam etkilenmez. |
| T105 | İki farklı amaçta aynı kısa süreyi kullan. Kuyrukta ve tekrar öncesinde süre dolsun | Platform içerikten süre veya öncelik çıkarmaz. Son denetimde süresi dolmuş işi aktarmaz. Ürün kendi kod veya bağlantısının geçerliliğini ayrıca sınar. |
| T106 | Yeni ad, dil, para birimi ve alanlar. Bir kapsam şablonsuz, diğeri kendi şemasıyla çalışsın | Platform dağıtımı olmadan iki yol da çalışır. Geçerli biçimdeki iş değeri yorumlanmaz. Yanlış tür ve yabancı yayın reddedilir. Ürün yanlış iş değerini kendi testinde yakalar. |
| T107 | Tekil istekle aynı anahtarlı toplu öğe yarışsın. Bir öğe hatalı, biri önceden kabul edilmiş olsun. Yanıt kaybolsun | Platform her öğeyi ayrı uzlaştırır. Başarılı öğe tekrar ücretlenmez. Mevcut çok alıcılı tek istek kısmi kabule dönüşmez. |
| T108 | Ürün hedefi yavaşlasın, anahtar yenilensin, bildirim tekrar gelsin ve çekme konumu kaybolsun | Platformun sınırlı bildirim tekrarları diğer akışları durdurmaz. Ürün çekerek kurtarır. Aynı dış etki bir kez gerçekleşir. |
| T109 | Zamanlanmış iki bağımsız işte ürün kararını değiştir. İptal kabulden önce veya aktarım sırasında ulaşsın | Platform önceki anahtarın sonucunu korur. Ürün belirsiz işi uzlaştırır ve gerekiyorsa yeni niyet açar. Önceki gönderim geri çekilmiş varsayılmaz. |
| T110 | SMS ihtiyacı yokken ve yeni ihtiyaç geldiğinde kanal kararı ver. E-posta teslimi başarısız olsun | Ürün ve platform gerekçeli karar kaydeder. SMS sağlayıcısı çağrılmaz ve kanal kendiliğinden değişmez. |
| T111 | Ticari yetki kapalıyken işlem profiline abonelik alanı, etiket veya farklı bir şablon adı ekle | Platform ticari yetki üretmez. Yetkili ve yetkisiz profiller keşifte ayırt edilir. İçeriğin doğru amaçla gönderildiğini ürün doğrular. |
| T112 | Ürün çıkış bağlantısında GET ve tekrarlı POST uygulasın. Tercih kaynağı kesilsin. Aktarım sonucu geç gelsin | Ürün POST ile tek tercih değişikliği yapar ve ilgili işleri durdurur. GET tercih değiştirmez. Platform iki başlığın aynı geçerli DKIM imzasında olduğunu ve gerçek iptal sonucunu kanıtlar. Teknik engel korunur. |
| T113 | Ticari kuyruk yoğunken öncelikli başka uygulamayı ölç. Ticari yolu durdur | Operasyon gecikme ve maliyeti onaylı hedefle karşılaştırır. Yeni ticari aktarım durur. Bağımsız işlemsel akış ve geri bildirim sürer. |
| T114 | İki uygulamada aynı konu ve görünen adres, süresi geçmiş veya geri çekilmiş yanıt eşlemesi | Platform yalnız geçerli kapsamı seçer. Başka uygulamaya aktarım veya posta kutusunun MX kaydında değişiklik olmaz. |
| T115 | Eşzamanlı gelen ileti tekrarı, ek taraması kesintisi, kayıp alındı, erişim iptali ve silme | Platform tek kalıcı olay kimliğini korur. Karantinadaki veya silinmiş içerik okunamaz. Yeniden teslimde ikinci destek işi açılmadığını ürün kanıtlar. |
| T116 | Sadece SMTP destekleyen bir istemcide yetki, zarf veya tekrar bilgisi eksik olsun | Platform eksikliği ve alternatifleri kaydeder. Ayrı karar ve uygulama olmadan geçit açılmaz. CC ve BCC mevcut v2 yolunda çalışır. |

Her deneyde sürümü, ortamı, bağımsız iki kapsamı, veri kümesini, gözlenen sonucu, eksik kanıtı ve [geri dönüşü](../engineering/change-template.md) kaydedin. Ürün içi doğrulamaların sonucunu ürün deposundaki kanıta bağlayın. Platform testlerine gerçek ürün verisi veya ürüne özel kabul kuralları eklemeyin.

**Plan denetimi · 27 Aralık 2026 · Codex.** `development` üzerinde `4348417` tabanı ve bu belge değişiklikleri. Yerel macOS arm64, Node 22.23.1 ve geçici Docker PostgreSQL ile `pnpm verify` çalıştırıldı. Mevcut 298 servis ve 10 araç testi geçti. `pnpm docs:change --base origin/main` ile görev, senaryo, sözleşme ve bağlantı denetimi yapıldı. Bu sonuçlar M5–M8 özelliklerini gerçekleştirmez. Yeni sağlayıcı, ürün CI’ları, saha, ücret ve gerçek kullanıcı kabulü bu incelemenin dışında. Plan geri alınırsa görev kimliklerini, bağımlılıkları, [kararı](../decisions/0021-transport-boundary.md) ve bu senaryoları birlikte güncelleyin. Şema veya çalışan kurulum değişmedi.

## M5 yerel kanıtı

27 Aralık 2026 · Codex · M5-01 ve M5-02 · T102 ve T103 için [taşıma ve imza testleri](phases/05-portability/implementation.md) yerelde geçti. Gerçek sağlayıcı onayı verilmedi. [İlk inceleme](phases/05-portability/implementation.md) sonrasında ortak engel, ücret sınırı ve iki farklı göndericide makbuz çakışması sınandı.

27 Aralık 2026 · Codex · M5-01…03 · T06–T08, T10, T15, T18–T19, T84, T92, T102–T104. [İki kapsamlı PostgreSQL provasında](../../test/portability.test.ts) aynı v2 içerik iki adaptörden geçirildi. Kalıcı makbuz, geç şikâyet, engel, mükerrer bildirim, eksik geri bildirimde durma, ücreti bir kez kaydetme ve eski rota ile dönüş doğrulandı. [Tarayıcı](../../scripts/portal-check.mjs) seçili profili ileri ve geri taşıdı. [Kapsam ve sınırlar](phases/05-portability/implementation.md) gerçek hesap, imza, fatura, ağ geçidi, yük ve bağımsız işletim onayını açık bırakır.

27 Aralık 2026 · Codex · M5-01, M5-02 ve M5-03 · T102–T104. `0ce7d5e` tabanındaki [ikinci tur düzeltmelerinde](phases/05-portability/implementation.md#adım-2--ikinci-inceleme) ağsız örnek, imzalı kanıt, eski tarife, bekleyen iş, duraklatma ve kayıp işlem yanıtı sınandı. Canlı geçiş ve ücret onayı bekleniyor.

27 Aralık 2026 · Codex · M5-01 · T102 · `8ec0d3e` sonrasında [Avrupa ve ABD hedefleri](phases/05-portability/implementation.md#m5-01--bölge-doğrulaması) ağsız sınandı. İki alan adının DNS doğrulaması tamamlandı. Müşteri doğrulama başvurusu iletildi. Sağlayıcı onayı, gönderim, imzalı olay ve canlı yayın onayı bekleniyor.

27 Aralık 2026 · Codex · M5-01…03 · T06–08, T10, T15, T18–19, T84, T92, T102–104. `584f0e2` sonrasında [uygulama bağlantıları](phases/05-portability/implementation.md#m5-0103--yönetici-bağlantıları) için yerel kapsam genişledi. Adres ve profil önceliği, sabit test alıcısı, ürün rotasını değiştirmeyen alternatif test, farklı tarife, gecikmiş kanıt, geri dönüş ve yeniden oynatma sınandı. Dış sağlayıcı ve üretim kabulü bekleniyor.

28 Aralık 2026 · Codex · M5-03 · T28 ve T104. `c444b56` sonrası [panel ve raporlama](phases/05-portability/implementation.md#yönetim-paneli) için sentetik kapsam karşılaştırması, adres ve mesaj kimliği araması, şablon önizleme, finans ve yetki sınırları yerel provaya eklendi. Canlı geçiş kanıtı ve üretim onayı bekleniyor.

28 Aralık 2026 · Codex · M5-01, M5-02 ve M5-03 · T06–08, T10, T15, T18–19, T28, T84, T92 ve T102–104. [PR 8 yerel incelemesi](phases/05-portability/implementation.md#pr-8) `3bb378f` üzerindeki adres bekletme, sabit test zarfı, işlem kurtarma, arama, sertifika ve veritabanı geçişini kapsar. `a4995e3` ardından arama sınırı ve denetim kaydı da sınanır. Aynı adresi kullanan 129 profil için iki eşleşme beklenir. Yerel denemeler gerçek Zoho yeterliliğini veya üretim onayını değiştirmez.

## PR 8 merge

**28 Aralık 2026 · İnceleyen Codex · M5-01, M5-02, M5-03 · T06–08, T10, T15, T18–19, T28, T84, T92, T102–104.** [PR #8](https://github.com/HodeTech/HodeConnect/pull/8) 15 commit ve 122 dosyayla saat 09.12 TSİ’de `main` dalına alındı. [`c628fbf`](https://github.com/HodeTech/HodeConnect/commit/c628fbf8f6398e2333836811a6086f427d29affa) ile `9deb48a` aynı Git ağacını içeriyor. [Görevler](phases/05-portability/README.md) yerel kabulü tamamladı.

| Denetim | Kayıt |
| --- | --- |
| GitHub Actions · Ubuntu 24.04 | [development](https://github.com/HodeTech/HodeConnect/actions/runs/52188007950) ve [PR #8](https://github.com/HodeTech/HodeConnect/actions/runs/52188011059) geçti. [main](https://github.com/HodeTech/HodeConnect/actions/runs/52237461306) üzerinde de ağ ve sunucu şablonları, tarayıcı, geri yükleme, sentetik yük, izleme ve temiz yayın paketi doğrulandı. |
| SonarCloud · M2-09, M4e-17 | [PR](https://github.com/HodeTech/HodeConnect/runs/161381271425) ve [main](https://github.com/HodeTech/HodeConnect/runs/161539459307) kalite kapıları geçti. PR’da 65 kayıttan [6 SQL tekrarı](phases/05-portability/implementation.md#pr-8) kaldı. [Ana dalda](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&branch=main) 77 bakım kaydı görüldü. Bunların 49’u S1192, 13’ü S3776, 15’i diğer kurallar. Hata, güvenlik açığı ve güvenlik inceleme noktası sayıları sıfır. PR ve ana dal sayıları toplanmaz. |
| Yerel · M5-01…03 | [326 hizmet ve 10 araç testi](phases/05-portability/implementation.md#pr-8), panel ve geri yükleme provaları geçti. [Birleşmiş sürümün imajı, SQL paketi ve kaynak özetleri](phases/05-portability/implementation.md#birleşmiş-sürüm) kaydedildi. |
| Saha · M4f-03, 04 · T88–89 | [Panel ve etkinleştirme](phases/04f-fleet/step2.md) ile [PR #8 paket özetleri](phases/05-portability/implementation.md#birleşmiş-sürüm) ayrı kanıtlardır. Etkinleştirme ve bağımsız yayın kararı açık. |
| Ürünler · M4f-15, 16 · T100–101 | [Yalıtılmış kopyalarda](phases/04f-fleet/step6.md#pr-8-uyumluluğu) 7 portal testi ve 30 Türkçe ve İngilizce örnek geçti. Ürün depolarında kalıcı güncelleme ve ürün CI’ları açık. |

**Kabul kararı.** M5 için `local` kaydı geliştirmeyi ve sentetik doğrulamayı kapsar. [M4 ve M4f çıkış koşulları, sağlayıcı onayı, gerçek olay ve geçiş kanıtları](phases/05-portability/README.md#saha-kabulü) açık. [Son kayıtlı yönetim yayını](#pr-6-merge-and-manual-management) bu birleşmeyle değişmedi. Ürün erişimi veya gönderim açılmadı.

## M6 yerel doğrulama

28 Aralık 2026 · Codex · M6-01, M6-02, M6-03, M6-06 · T105–107 ve T109. [Adım 1](phases/06-service-mail/implementation.md) iki bağımsız kapsam, ürün verisinden bağımsız içerik, kısa ömür, çakışma, kota, iptal ve kayıp makbuzu sınar. [API konsolu](../integrations/batch.md) yerel prova içindir. [Kesintili yazım ve tekrar](phases/06-service-mail/implementation.md#adım-1-inceleme) T107 için denendi. M4 üretim kabulü açık.

28 Aralık 2026 · Codex · M6-04 · T108. [Bağımsız bildirim deneyinde](phases/06-service-mail/implementation.md) yerel mTLS hedefi imzayı doğrulayıp ilk yanıtı kaybetti. İşçi aynı olayı anahtar değişiminden sonra yeniden teslim etti. Denetim modunda bildirim yetkisi kapalı. Ürün okuyucusunun iptal edildiği durumda işçi ayrı gösterildi. Alıcıda kalıcı tekilleştirme, geciken onay sırasında ayrı ürün anahtarıyla çekme ve yeni nesilde önceki iki işlemin tekrar uygulanmadığı doğrulandı. Hedef ortam kanıtı açık.

29 Aralık 2026 · Codex · [PR #9 yerel incelemesi](phases/06-service-mail/implementation.md#pr-9) · M6-03, M6-04 ve M6-06 · T107–109. Kaynak ve anahtar hızı, ara yetki kaybı, imzalı keşif, kısmi yanıt, imleç değişimi, işçi iptali ve yerel kurtarma sınanır. M2-05 ve M6-04 için platform sorumlusu geçmiş mTLS durum farkını hedef ortamda tekrar kontrol eder. M6-08 · T110 [kapsam kararı](phases/06-service-mail/README.md) ile planlı kalır. Aynı aday ve ortam için ürün CI’ları ve saha onayı beklenir.

29 Aralık 2026 · Codex · M6-04 · T108. [Denetim, etkinleştirme ve iptal](phases/06-service-mail/implementation.md#t108--yerel-keşif-ve-iptal) yerel HTTPS ve ayrı sertifikalarla geçti. Üretim onayı verilmedi.

29 Aralık 2026 · Codex · M6-03, M6-04, M6-06 · T107–109. [PR #9 ikinci incelemesi](phases/06-service-mail/implementation.md#pr-9-ikinci-inceleme) ve [hedef ön kontrolü](../integrations/notifications.md) için yerel kanıt eklendi. T107 ve T109 tarayıcıda bağlantı kesintisinden sonra tüm özgün sorgu anahtarlarının korunmasını ve kendiliğinden gönderim yapılmamasını kapsar. İki tüketici aynı aday revizyon ve ortamda doğrulanmalı. Saha yayını ve bağımsız onay açık kalır.

## PR 9 merge

**29 Aralık 2026 · İnceleyen Codex · M6-01, M6-02, M6-03, M6-04, M6-06 · T105–109.** [PR #9](https://github.com/HodeTech/HodeConnect/pull/9) saat 14.56 TSİ’de 13 commit ve 90 dosyayla `main` dalına alındı. [`b8dcfdb`](https://github.com/HodeTech/HodeConnect/commit/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee) ve `9eca0dc` aynı Git ağacını içeriyor. [Beş e-posta görevinin](phases/06-service-mail/README.md) geliştirmesi ve sentetik doğrulaması tamamlandı.

| Denetim | Sonuç ve sınır |
| --- | --- |
| GitHub Actions · Ubuntu 24.04 | [development](https://github.com/HodeTech/HodeConnect/actions/runs/52512782423) ve [PR #9](https://github.com/HodeTech/HodeConnect/actions/runs/52512790856) geçti. [main](https://github.com/HodeTech/HodeConnect/actions/runs/52515306200) doğrulaması da geçti. Özel ortam ve sunucu şablonları, Chrome, geri yükleme, sentetik yük, izleme ve temiz yayın paketi sınandı. |
| SonarCloud · M2-09, M4e-17 | [PR](https://github.com/HodeTech/HodeConnect/runs/162463084217) ve [main](https://github.com/HodeTech/HodeConnect/runs/162471670542) kalite kapıları geçti. PR’da 35 açık kayıt sıfırlandı. [Ana dalda](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&branch=main) önceki 77 bakım kaydının kimlikleri aynı. 49’u S1192, 13’ü S3776, 15’i diğer kurallar. Açık hata, güvenlik açığı ve inceleme bekleyen güvenlik noktası yok. |
| Yerel · T105–109 | [355 hizmet ve 10 araç testi, 7 entegrasyon testi](phases/06-service-mail/implementation.md#pr-9-ikinci-inceleme), üç ekran genişliğinde konsol, altı rol ve iki dilde panel geçti. [Birleşmiş sürüm](phases/06-service-mail/implementation.md#birleşmiş-sürüm) ile amd64 ve arm64 imajları ağsız sınandı. |
| Ürünler · M4f-03, 15, 16 · T88, T100–101 | [Geçici kopyalarda](phases/04f-fleet/step6.md#pr-9-uyumluluğu) 7 Portal testi ve 30 UptimeFinch örneği geçti. Kalıcı sabitlemeler, iki ürünün kendi CI sonuçları, etkinleştirme ve hedef yükü açık. |

**Kabul kararı.** M6-08 · T110 kapsam dışı ve planlı. M6 e-posta görevleri `local` durumunda. [M4, M4e ve M4f saha koşulları](phases/06-service-mail/README.md), bağımsız yayın onayı ve [hedefte mTLS tekrar deneyi](phases/06-service-mail/implementation.md#açık-kanıt-ve-kararlar) açık. Yeni yetenekler varsayılan olarak kapalı. [Son kayıtlı yönetim yayını](#pr-6-merge-and-manual-management) değişmedi.

## M7 yerel doğrulama

29 Aralık 2026 · Codex · [M7-01, M7-02, M7-03 uygulama kaydı ve ölçüm](phases/07-campaigns/implementation.md) · [Yerel test](../../test/commercial.test.ts) · [Panel](../../scripts/portal-check.mjs). Sentetik geliştirme ortamı.

| Görev ve senaryo | Gözlenen sonuç | Saha kanıtı |
| --- | --- | --- |
| M7-01 · T111 | İzinli açık profil keşfedildi. Karma kapsam ve eksik kanıt reddedildi. İptal hakkı kaybında profil gizlendi, yeni aktarım durdu. | İmzalı kurulum, itibar ayrımı, sorumlu ve üretim kararı |
| M7-02 · T112 | Başlıklar test adaptöründe, GET ve yinelenen POST sentetik ürün örneğinde sınandı. Bekleyen iptal ve geç sonuç uzlaştırıldı. | Ürün izin kaynağı ve kalıcı işlem, gerçek alıcı kopyasında aynı DKIM imzası ve M6-06 |
| M7-03 · T113 | Ticari duraklatma sırasında işlemsel akış ve geç kanıt sürdü. Ayrı tahminler ve üç gecikme örneklemi kaydedildi. | Hedef ortamda bağımsız durdurma, kapasite, sağlayıcı ve bütçe hedefleri |

M4 ve ilgili M4f kabulü aynı sürüm ve ortamla aranır. [İşletim adımları](../runbooks/commercial.md) tamamlanmadan gerçek trafik açılmaz.

**29 Aralık · ilk inceleme · Codex otomatik incelemesi · M7-01…03, T111–113.** İnsan ve saha onayı açık. İki farklı açık istemci sertifikasıyla süre aşımını, iptal kimliğinin eksik kanıtını ve [ayrı veritabanı rolleriyle](../../test/commercial.test.ts) duraklatma sonrasında yeni bağlantıyı sınadık. Eski tanık reddedildi, doğrulanmış yeniden başlatmadan sonra iptal ve olay okuma sürdü. İşçi desteklemediği ticari rota için kapasite tüketmedi. Aynı kimlikte trafik türünün değiştirilmesi iki yönde de reddedildi.

**29 Aralık 2026 · PR #10 · Codex · M7-02, T112.** [Duraklatma ve sağlayıcı sonucu](phases/07-campaigns/implementation.md#duraklatma-sırasında-sonuç-kaydı) senaryosunda aynı kapsamda bir çağrı sürerken bir deneme henüz gönderilmemiştir. Kabul kimliği, tek borç, diğer rezervasyonun iadesi ve yeni çağrı yasağı ayrı denetlenir. Gerçek SES kabulü saha koşuludur.

**29 Aralık 2026 · PR #10 · Codex · M7-01…03, T111–113.** [İnceleme ve yerel kanıt](phases/07-campaigns/implementation.md#pr-10-incelemesi) son yetki anını, bağlantı havuzunu, duraklatmada gönderilmemiş deneme iadesini, kapalı geri yüklemeyi ve panelde yayın kilidini kapsar. Gerçek ürün ve sağlayıcı onayı açık.

**29 Aralık · ikinci inceleme · Codex · M7-01…03, T111–113.** Aynı makinedeki yalıtılmış PostgreSQL rollerinde imzalı etkin işçi sentetik SES adaptörüne bir çağrı yaptı. Aynı anahtar tek maliyet kaydı bıraktı. Kanıt sırası değişen yenileme ve duraklatılmış sertifika geçişi başarılı oldu. Eski çift reddedildi. Kota okumasında yetki süresi dolunca yeni kabul ve rezervasyon oluşmadı. [Panel testi](../../scripts/portal-check.mjs) kapalı ticari kayıt, etkin izinler ve iki dilde sağlayıcı yönlendirmesini doğruladı. Ticari sağlayıcı ekranı için sentetik rapor kullanıldı. [İncelenen revizyon ve ölçümler](phases/07-campaigns/implementation.md#yerel-doğrulama-kaydı) yalnız geliştirme ortamına aittir. Saha ve insan onayı açık.

**30 Aralık 2026 · M7-01…03 · Codex · PR #10 ikinci inceleme.** [14 senaryonun ayrı karşılıkları](phases/07-campaigns/implementation.md#pr-10-ikinci-inceleme) T111’de imzalı kurulum ve panel kilidini, T112’de özgün denemenin sonuçlandırılmasını, T113’te ticari API ve işçi uyarılarının ayrımını kapsar. Yerel doğrulama üretim onayı sağlamaz.

## PR 10 merge

**30 Aralık 2026 · Codex · M7-01…03, T111–113 · M4f-03, M4f-15, M4f-16, T88, T100–101.** [PR #10](https://github.com/HodeTech/HodeConnect/pull/10) saat 01.54’te (TSİ) [`5d57c66`](https://github.com/HodeTech/HodeConnect/commit/5d57c667176f34ecc66a6bca0a05b4d7bc445f70) ile `main` dalına alındı. Son PR commit’i `bcdac96` ile dosya ağacı aynı. [M7’nin üç geliştirmesi](phases/07-campaigns/README.md) ve sentetik doğrulaması tamamlandı. Saha kabulü beklediği için durum `local` kalır.

- **Kontroller.** [PR](https://github.com/HodeTech/HodeConnect/actions/runs/52629383352) ve [development](https://github.com/HodeTech/HodeConnect/actions/runs/52629374008) doğrulamaları geçti. [Ana dal doğrulaması](https://github.com/HodeTech/HodeConnect/actions/runs/52631742696) da geçti. Altyapı şablonları, tarayıcı, şifreli geri yükleme, sentetik yük, izleme ve temiz yayın paketi sınandı. Son PR commit’inde CodeRabbit istek sınırına, Sourcery değişiklik boyutu sınırına takıldı. Bu iki otomatik inceleme için onay kaydedilmedi.
- **Kalite · M2-09, M4e-17.** [PR kalite kapısı](https://github.com/HodeTech/HodeConnect/runs/162864178758) sıfır bulguyla geçti. [Ana dal kalite kapısı](https://github.com/HodeTech/HodeConnect/runs/162872374357) geçti. [Önceki 77 kaydın](#pr-9-merge) 14’ü kapandı. [Ana dalda](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&branch=main) yeni kayıt yok. 63 bakım kaydının 50’si SQL geçişleri, altısı işlev karmaşıklığı, dördü özel ağ adresleri, ikisi klavye erişimi, biri JSON testiyle ilgili. İnceleme bekleyen güvenlik noktası yok.
- **Yerel kontroller.** `pnpm verify` ile 370 servis testi ve 10 araç testi geçti. `pnpm docs:change` denetimi hem `origin/main` hem `origin/development` tabanıyla geçti. 17 faz, 131 görev, 116 kabul senaryosu ve 46 uygulama kaydı denetlendi.
- **Sürüm.** [Temiz derlemeler, özetler ve geri dönüş](phases/07-campaigns/implementation.md#birleşmiş-sürüm) REST v2 2.2.0, personel 1.6.0 ve aynı SQL paketiyle doğrulandı. Ticari akış oluşturulduysa önceki çalıştırılabilir sürüme dönmeyin.
- **Ürünler.** [Geçici kopyalarda](phases/04f-fleet/step6.md#pr-10-uyumluluğu) Relavium Portal’ın 7 testi ve UptimeFinch’in 30 örneği geçti. İki ürünün kalıcı sürüm sabitlemesi ve kendi CI sonuçları bekleniyor.
- **Açık kabul.** [M4f kurulumu](phases/04f-fleet/README.md#üretime-geçmeden-önce), M4 saha kabulü, M4f-10 gerçek DKIM kapsamı, M6-06 iptal ve uzlaştırma, ürün izni, sağlayıcı yeterliliği, ticari kapasite ve bağımsız durdurma aynı sürüm ve ortamda kanıtlanmalı. [Ticari trafik](../runbooks/commercial.md) için yayın ya da gerçek gönderim onayı verilmedi.

<a id="iki-özel-cx23"></a>

## İki özel CX23

31 Aralık 2026 · M4d-14, M4d-04, M4d-12, M4d-13, M4f-02, M4f-04…07, M4f-13…15 · Platform ve operasyon · [Karar 0025](../decisions/0025-two-cx23.md) · [Deney planı ve hedefler](phases/04d-application-access/two-host.md)

| Senaryo | Deney | Beklenen sonuç |
| --- | --- | --- |
| T117 | İki boş CX23’ü üçüncü makine ve ortak proje erişimi olmadan kur. Süreli yetkileri ve iki yönlü arşivi doğrula. A ve B kaybını ve geri yüklemeyi yalıtılmış yerel örneklerde sına. | İki bağımsız yönetim yolu, ayrı kimlik ve veri, imzalı boş envanter, kapalı ürün ağı, dışarıya ulaşan alarm, ölçülen yerel sonuçlar ve hedefte ölçülmeyen kayıp ile kurtarma süresi ayrı kaydedilir. Eski yetki ve belirsiz teslimat tekrarlanamaz. |

**Plan incelemesi · Codex.** Tek ve dört sunuculu şablonlar, ağ kuralları, ilk yayın koşulları, kapasite ve yedek sınırları karşılaştırıldı. T52 ve T60 önceki profilin kapsamını korur. T117 için uygulama, gerçek sunucu, yük, yedek, kurtarma, bağımsız karar ve gönderim kanıtı açık. Eski saha kayıtları bu deneyi karşılamaz.

<a id="m4g"></a>

## M4g · Ürünsüz platform ve taşıma yeterliliği

31 Aralık 2026 · [M4g-01…12](phases/04g-production/README.md) · [Karar 0026](../decisions/0026-independent-operation.md) · Platform, güvenlik, veri, UX, operasyon ve yayın sahibi. **Yerel inceleme.** Her satır aynı sıradaki görevin geçme ölçütüdür. T117 ayrıca ortak kurulum kaydıdır.

**1 Ocak 2027 · İşletmeci kararı.** T117–128 için kesinti, kaynak tükenmesi, yeniden kurulum ve hatalı durum senaryoları yalnız yalıtılmış yerel ortamda uygulanır. Ek kaynak ve 24 saatlik saha provası iptal edildi. Hedefte ayrılmış iki sunucunun kurulumunu, boş durumunu, güven zincirini, yetki yenilemelerini, alarm alıcısını ve arşiv akışını hizmet kesmeden ayrıca doğrula. Her kayıtta yerel sonuç, hedefte doğrudan gözlenen sonuç ve ölçülemeyen risk ayrı belirtilir. Yerel başarı, hedef kapasitesi veya kurtarma süresi taahhüdü vermez. T129 için ayrı onay gerekir.

| Senaryo | Deney | Beklenen sonuç |
| --- | --- | --- |
| T118 | İmzalı boş kayıtla aç, sonra kayıp, bozuk, eski, başka ortama ait veya bekleyen işle çelişen kayıt dene. | Yalnız doğrulanmış boş envanter sağlıklı. Çelişkide yetki ve yeni aktarım kapalı, bağımsız alarm açık. |
| T119 | Üç rol yöneticisini 0 ve 2 kapsamla başlat. Rol kaybı, ikinci süreç, aktarımdan önce ve sonra durma, geç olay dene. | Boşta dış erişim yok. Hata kapsamla sınırlı. Tek yetkili dönem, sıfır tekrar, kalıcı kanıttan sonra kuyruk onayı. |
| T120 | İmajı değiştirmeden 0 → 1 → 2 → 1 → 0. Aynı anda iki yönetici, eski imza, yarım ağ değişikliği ve bekleyen iptal dene. | Tek geçerli nesil, bağımsız uzlaştırma, diğer uygulamada kesinti yok. Son kapsam kapanınca ürün yolu kapanır. |
| T121 | TR/EN boş panel, taslak, imza, bağlantı, durdurma ve toparlanmayı klavye, mobil ve ekran okuyucuyla sına. | Veri eksikliği, sıfır ve arıza ayrı. İzin ve etkiler anlaşılır. Kayıp yanıtta aynı işlem bulunur. |
| T122 | İki temiz makineyi aynı tanımla yeniden üret. Fazladan sunucu, silme, yanlış proje ve yarım kurulum dene. | Sadece onaylı kaynaklar kurulur. İkinci plan boş. Ortak makine veya eski durum bağımlılığı yok. |
| T123 | [Alarm profilinde](phases/04g-production/hosts.md#t123--alarm-çıkışı) yalnız alarm UID ve hedeflerinde HTTPS izni verildiğini dene. İki makinede çakışan anahtarları reddet. Yarım rol yazmasında yönetilen imzacıları kapalı tut. Yönetim, personel, bağlantı ve ürün yollarını iki IP ailesinde sına. [Kısıtlı çıkışta](phases/04g-production/hosts.md#t123--kısıtlı-çıkış-provası) DNS, saat, eksik IPv6 rotası, HTTPS engeli ve geri almayı doğrula. Keycloak, WebAuthn, kasa kilidi, [iki denetim hedefi](phases/04g-production/hosts.md#t123--kasa-denetimi), [yedi sunucu rolü](phases/04g-production/hosts.md#t123--sunucu-sertifikalarının-süresi) ve iptali sına. | Her rol tek adla sınırlı, sertifika tarihleri arası en çok yedi gün. Yetkili yollar dışında erişim yok. Bir makine kapalıyken diğeri yönetilebilir. İptal edilmiş hak çalışmaz. Geçici prova kalıcı çıkış kabulü sağlamaz. |
| T124 | İki DB, kasa ve dış kopyayı ayrı aç. Sakin trafik, eksik WAL, dolu disk ve eski iptal kararı dene. | Son geri okunabilen işlem ölçülür. Kopuk zincirde geçiş yok. Bağımsız tanıkla tek yazıcı, hak ve mesaj uzlaştırması sağlanır. |
| T125 | İşletmeci cihazı kapalıyken en az iki yetki devri, kesik yenileme, süre bitimi, duraklatma ve soğuk açılış dene. | Taze kanıtla aynı haklar sürer. Kesinti izin genişletmez. Kilitli kasa insan müdahalesini açıkça bildirir. |
| T126 | [İki Grafana ekranında](phases/04g-production/2027-01-02-m4g-09.md) zaman aralığını koru. Yarım kopyada iki panoyu da yayımlama. Yenileme hızını ve sorgu sayısını denetle. Tarama hatası, kayıp ölçüm ve geçerli sıfırı ayrı göster. [Üç bağımsız sinyalde](phases/04g-production/operations.md#t126--bağımsız-alarm) imza, tekrar, tekil kesinti, alıcı hatası ve düzelmeyi sına. [Grafana görev bütçesini](phases/04g-production/operations.md#t126--grafana-görev-bütçesi) soğuk açılışta sına. Sıfır envanter, beklenen tek örneğin kaybı, bütün serilerin kaybı ve iki makine kesintisi dene. | Grafana yeniden başlamadan iki hedefi gösterir. Gerçek boşluk yanlış alarm üretmez. Eksik gözlem bildirilir. Bağımsız alıcı, teyit, yedek yol ve kapanışın süreleri kayıtlı. |
| T127 | [Kurulum komutunu](phases/04g-production/2027-01-02-m4g-10-cli.md) ayrı süreçte başlat. Geçersiz imzayla veritabanına erişme. İlk kilit alınamazsa bağlantıyı kapat. [Alarm profiliyle](phases/04g-production/2027-01-02-m4g-10.md) imzalı boş envanteri kabul et. Ürünlü envanteri ve değişen ağ özetini reddet. [Ayrı BuildKit konteynerlerinde ikinci derlemeyi önbelleksiz çalıştırıp kurulum arşivlerini](phases/04g-production/qualification.md#ci-ve-imza-sınırı) karşılaştır. İlk ve ikinci imzalı yayını, bozuk makbuzu, yarım kurulumu ve eski onayı dene. | Gerçek VPN ile en az 900 saniye eksiksiz gözlem. İmza tek kullanımlı. Yalnız yönetim yazması ayrıca açılabilir. |
| T128 | Yalnız yerelde sentetik yük, kesinti ve geri okuma dene. Ayrı 24 saatlik prova iptal edildi. Hedefte kesintisiz boş platform gözlemi yap. | [Kapasite ve kurtarma hedefleri](phases/04g-production/qualification.md) ölçülmediyse açıkça kaydedilir. Sızıntı, açıklanamayan kayıp ve tekrar yok. Üretimde sıfır ürün doğrulanır. |
| T129 | Platform kabulünden sonra süreli yetkili deneme kapsamıyla ilk sağlayıcı ve ayrıca onaylı tek gerçek teslimatı doğrula. | API, sağlayıcı, alıcı, olay ve maliyet eşleşir. Belirsizlikte tekrar yok. Deneme yetkisi kaldırılmış ve boş durum doğrulanmış. |

**Kapanış.** T117 ve T118–128 platformun saha kabulü için birlikte gerekir. T129 ayrıca gerçekleşmeden ilk sağlayıcı ve M4g kapanmaz. Bu satırlar hiçbir ürünün canlı kullanım iznini, M3 veya M4f kabulünü devralmaz. [Kapsam ve kanıt formu](phases/04g-production/qualification.md) her sürümde yenilenir.

**Plan doğrulaması · 31 Aralık 2026 · Codex · M4g-01…12.** Node 22.23.1, pnpm 12.18.0, Python 3.12 ve yerel sentetik ortamda `pnpm verify` ile mevcut 370 servis ve 10 araç testi geçti. `pnpm docs:change` ile `origin/main` ve `origin/development` karşılaştırıldı. Görev sayıları, yeni senaryoların tekil eşleşmesi, faz bağımlılıkları ve doküman bağlantıları incelendi. Bu sonuç planın ve mevcut davranışın kontrolüdür. T117–129 için yeni uygulama, sağlayıcı ve saha kanıtı henüz yok.

**M4g-01…04 · 31 Aralık 2026 · Codex.** [T118–121 yerel deneyleri](phases/04g-production/runtime.md) imzalı envanter, rol farkları ve eksik gözlemle sınırlıdır. Hedef kurulum ve ürün gönderimi açık kalır.

**M4d-14 ve M4g-05…07 · 1 Ocak 2027 · Codex.** [T117, T122–124](phases/04g-production/hosts.md) için OpenTofu 1.13.13 ile yedi sahte plan ve yalıtılmış Ubuntu 24.04 üzerinde iki nftables kuralı, HAProxy kimlik yapılandırması, systemd birim söz dizimi ve şifreli örnek dosya geri okuması geçti. systemd deneyi servis başlatmaz. Temiz kurulum, gerçek kimlik ve tam geri yükleme bekliyor.

**M4g-05…07, M4g-11 · 1 Ocak 2027 · Codex.** İkinci turda 13 sahte OpenTofu testi, dört ağ testi, gerçek yalıtılmış SSH deneyi, sanal WebAuthn ve PG16 zaman noktasına dönüş geçti. T128'de ayrı yük provası işletmeci kararıyla iptal edildi. T117 ve T122–124 için hedef kanıtı oluşmadı.

**M4g-08…10 · 1 Ocak 2027 · Codex.** T125–127 yerel sentetik süre, boşluk, kayıp ölçüm ve yayın kararları doğrulandı. Saat, VPN, gerçek sağlayıcı, nöbet ve kurulum kabulü açık.

**M4g-08…10 · 1 Ocak 2027 · Codex ilk inceleme.** PostgreSQL 16 ile iki yetki devri, iptal ve yayın kilitleri, temiz ve yarım kalmış yayın, ikinci sürüm ve imzalı dönüş sınandı. Grafana sorguları ve alarm söz dizimi doğrulandı. Hedefte SSO, seri sürekliliği ve bağımsız kanal ölçümü bekliyor.

**M4g-08…10 · 1 Ocak 2027 · Codex ikinci inceleme.** T125–127 için yalıtılmış Linux yapılandırma, kesintili dosya değişimi, Grafana başlangıç ve OAuth yönlendirme, alarm sorguları ve PostgreSQL yayın dönüşü sınandı. İki bağımsız kaynaktan gerçek süre ve üretim yetki devri bekler.

**1 Ocak 2027 · M4g-11, M4g-12 · T128, T129.** Codex yerel geliştirme. [Ölçüm kaydı](phases/04g-production/implementation.md) ve [işletim adımları](phases/04g-production/qualification.md). Ayrı uzun prova iptal edildi. Kısa sentetik yük, imza, tek hakkın iki oturumda tüketimi ve kapanış olumsuz örnekleri sınandı. Gerçek izin, ileti ve sağlayıcı sonucu yok. T117–129 saha kabulü açık.

**1 Ocak 2027 · M4g-03, M4g-10…12 · T120, T127–129 · Codex.** [İkinci tur](phases/04g-production/implementation.md) bağımsız kurulum makbuzunu, sınırlı devri, imzalı çalışma dizinini, süresi geçmiş denemeyi ve geç sentetik feedback ile tek borcu doğrular. Gerçek hizmet yöneticisi, insan onayı, hedefte sürekli gözlem ve sağlayıcı faturası açık.

**1 Ocak 2027 · M4g-01…12 · T117–129 · Yerel kapanış.** Codex, `development` üzerinde `20b0cb1` uygulama adayı. [Sekiz otomatik inceleme turu ve komut sonuçları](phases/04g-production/implementation.md) dört adıma göre kaydedildi. 370 hizmet, 62 araç testi ve iki makine için yerel doğrulama geçti. 12 görev `local` durumunda. Hedef sistem, canlı alıcı, insan onayı ve sağlayıcı sonucu için kabul verilmedi. Her yeni saha kararında sürüme özel kanıt gerekir.

**1 Ocak 2027 · M4g-02, M4g-04…10, M4g-12 · T119, T121–127, T129 · Codex.** [PR 11 yerel doğrulaması](phases/04g-production/implementation.md#pr-11) ile 370 servis testi, 63 araç testi, ardından eklenen T119 kapanış testi, 13 OpenTofu senaryosu ve Linux üzerinde yalıtılmış arşiv aktarımı geçti. Korumalı kimlik dosyaları, geçersiz özetlerin reddi ve eksik ya da fazla gözlem kanıtı sınandı. Saha kabulü ve gerçek yayın açık.

### PR 11 · İki inceleme raporu

1 Ocak 2027 · M4g-01…12, M4d-14 · T117–129 · Codex. [Kararlar ve sınamalar](phases/04g-production/review.md) yerel ortam içindir. Personel 1.7.0, ürün REST v2 2.2.0 ve ayrı işletim şeması birlikte incelendi. [Saha kabulünde](phases/04g-production/qualification.md) gerçek çift, bağımsız alarm ve kurtarma, imzalı yayın ve tek deneme açık kalır. Yerel kontrol durumu bu satırların saha kararını değiştirmez.

**1 Ocak 2027 · Codex · M4g-02…05, M4g-10, M4g-12 · T117, T119–122, T127, T129.** [Sonar incelemesinde](phases/04g-production/review.md#sonarcloud--c3234d9) HTTPS indirme ve arşiv özeti, deneme kimliğinin süresi, PostgreSQL aşamaları ve yalıtılmış ağ kontrolleri yerelde sınandı. Üretim onayı açık kalır.
