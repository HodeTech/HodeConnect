# HodeConnect dokümantasyonu

**[M4g · Bağımsız üretim işletimi](roadmap/phases/04g-production/README.md) yerelde doğrulandı.** Saha kabulü, kapasite ve kurtarma ölçümleri açık. İki özel CX23 üzerinde önce uygulama bağlı olmadan HodeConnect’i, ardından ilk sağlayıcıyı doğrulayacağız. Ürünler ayrı ayrı bağlanacak. [Kabul ölçütleri](roadmap/acceptance.md#m4g)

**31 Aralık 2026 · [İlk üretim kurulumu](roadmap/phases/04d-application-access/two-host.md)** iki özel CX23 üzerinde planlandı. [Mimari](decisions/0025-two-cx23.md) ve [saha kabulü](roadmap/acceptance.md#iki-özel-cx23) uygulamadan önce incelenir.

**30 Aralık 2026 · [PR #10](roadmap/acceptance.md#pr-10-merge) ile M7’nin üç e-posta görevi `main` dalına alındı.** [Birleşmiş sürüm](roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) `5d57c66`, REST v2 **2.2.0** ve personel API’si **1.6.0** kullanır. [Ticari e-posta](integrations/subscriptions.md) ayrı kapsamda ve varsayılan olarak kapalıdır. İzin ve alıcı tercihleri üründe kalır.

[PR #9](roadmap/acceptance.md#pr-9-merge) ile gelen [toplu kabul](integrations/batch.md) ve [imzalı bildirimler](integrations/notifications.md) ayrı izinlerle kullanılabilir. [Sıradaki işler](roadmap/README.md#sıradaki-işler) bağımsız platform kurulumu ve saha doğrulamasıyla başlar. SMS kapsam dışındadır.

**[Uygulama entegrasyon standardı](integrations/README.md)** · [Şablon oluşturma](integrations/template-library.md) · [Hata yönetimi](integrations/operations.md) · [Gözlemlenebilirlik](integrations/observability.md) · [Özel ağ ve mTLS](integrations/network.md) · [Ürün teslim formu](integrations/template.md) · [Olaylar ve kurtarma](integrations/events.md)

[PR #7 birleşme kaydı](roadmap/acceptance.md#pr-7-merge) · [M4f çoklu uygulama ve profil yönetimi](roadmap/phases/04f-fleet/README.md) · [İstemci uyumluluğu](integrations/compatibility.md) · [Kapalı ürün kurulumu](runbooks/product-release.md) · [Saha kabulü](roadmap/phases/04f-fleet/README.md#üretime-geçmeden-önce)

**[M4e ortak e-posta altyapısı](roadmap/phases/04e-messaging/README.md)** · [Kullanım raporları ve yönetilebilir kotalar](roadmap/phases/04e-messaging/usage.md) · [İçerik ve diller](roadmap/phases/04e-messaging/content.md) · [V2 entegrasyon rehberi](integrations/v2.md) · [Kabul ölçütleri](roadmap/acceptance.md#m4e-plan)

**[M4d yerel uygulama ve saha kabulü](roadmap/phases/04d-application-access/README.md)** · [Uygulama ve Erişim Yönetimi](roadmap/phases/04d-application-access/portal.md) · [Hetzner ve kimlik](roadmap/phases/04d-application-access/infrastructure.md) · [DNS ve sağlayıcı seçimi](roadmap/phases/04d-application-access/providers.md) · [Kabul](roadmap/phases/04d-application-access/qualification.md)

**[REST v2](integrations/v2.md) · [Yerel konsol](integration.md) · [İlk e-posta](integrations/email.md) · [Şablon oluşturma](integrations/template-library.md)**

[**Güncel fazlar ve işler**](roadmap/README.md) · [**API’ye bağlan**](integration.md) · [**Operasyon müdahalesi**](runbooks/access.md)

[PR #6 yönetim yayını](roadmap/acceptance.md#pr-6-merge-and-manual-management) panel ve kapalı taslakları kapsar. [Sıradaki işler](roadmap/README.md#sıradaki-işler) önce sıfır ürünle çalışma ve bağımsız kurtarma kanıtını kapsar.

## Ürün ve platform sorumlulukları

[Karar 0021](decisions/0021-transport-boundary.md) · [Ürün ve platform testleri](integrations/product.md#karar-ve-test-sahipliği) · [M5 sağlayıcı geçişi](roadmap/phases/05-portability/README.md) · [M6 ortak iletim](roadmap/phases/06-service-mail/README.md) · [M7 ticari trafik](roadmap/phases/07-campaigns/README.md) · [M8 gelen ileti](roadmap/phases/08-conversations/README.md)

## M4c personel paneli ve kurulum

[Paneli dene](runbooks/staff.md#yalıtılmış-panel-denemesi) · [Kalıcı hesap ve kimlik](roadmap/phases/04c-platform/access.md) · [Kullanıcı deneyimi](roadmap/phases/04c-platform/experience.md) · [Hetzner ve yayın](roadmap/phases/04c-platform/delivery.md) · [Kabul ölçütleri](roadmap/acceptance.md#m4c-plan)

## Üretim hazırlığı

| Alan | Yerelde doğrulanan | Sonraki kanıt |
| --- | --- | --- |
| Ürün mimarisi | [Altı sorumluluk ve kod sınırları](engineering/product-architecture.md) | [Marka, şablon ve yeni ürün kabulü](integrations/onboarding.md) |
| Ürün kataloğu | [Yayımlanmış şablonların keşfi](integrations/catalog.md) · [Katalog ve arşiv provası](runbooks/catalog.md) | [M2c ilk ürün, marka ve bağımsız arşiv onayı](roadmap/phases/02c-catalog/README.md) |
| Kuyruk | [İş seçimi, tekrar ve kanıt](engineering/queue-worker.md), [ortak bütçe ve rezervasyon](roadmap/phases/02-hardening/handoff.md) | [Onaylı tarife, hacim ve maliyet sınırları](roadmap/phases/00-scope/README.md) |
| Gözlemlenebilirlik | [M2b panel, iz, metrik ve alarm deneyi](runbooks/observability.md) | [Üretim gereksinimleri](roadmap/phases/02b-observability/README.md) |
| Kontrollü geçiş | [M4 yerel uygulaması](roadmap/phases/04-rollout/implementation.md) · [Gönderim ve durdurma koşulları](runbooks/rollout.md) | Ürün ve alıcı izni, ayrı altyapı, maliyet ve doğrulanmış kurtarma |
| Personel deneyimi | [Paneli çalıştır](runbooks/staff.md) · [Şablonları düzenle](integrations/template-library.md) · [M4b provaları](roadmap/phases/04b-console/implementation.md) | Bağımsız çok faktörlü giriş, kayıt saklama, gerçek fatura ve kullanıcı kabulü |
| Teknik inceleme | [Temizlik, okuma ve işçi deneyleri](roadmap/phases/02-hardening/review.md) · [PR #4 incelemesi](roadmap/phases/04d-application-access/pr4-review.md) | [Ana dalın SonarCloud sonucu ve bağımsız yayın kontrolleri](roadmap/phases/02-hardening/operations.md#pr-4-merge) |
| Uygulama sözleşmesi | [REST v2 OpenAPI](../contracts/v2.openapi.json) · [HTTP işlemleri](application-api.md) | [Ürün bağlantısının doğrulanması](integrations/network.md) |
| Servis ayrımı | [Ayrı roller, mTLS](runbooks/private.md), anahtar kapsamı ve satır politikaları | [Hedef ağ ve kimlik yönetimi](engineering/security.md) |
| İş akışı | Tekilleştirme, planlama, iptal, olay günlüğü ve [süreç kesintileri](roadmap/phases/01-rest/implementation.md) | [Ürün tüketicisinde uzlaştırma](integrations/events.md) |
| Operasyon | [Anahtar iptali ve durdurma](runbooks/access.md), [yalıtılmış kurtarma](runbooks/recovery.md) | [Bağımsız nöbet ve şifreli yedekten kurtarma onayı](runbooks/recovery.md) |
| Performans | [Kota sorgusu](roadmap/phases/02-hardening/quota.md) ve [sentetik yük](engineering/performance.md) | [Onaylı profille 24 saatlik dayanım testi](engineering/performance.md) |
| Sağlayıcı | [SES planı ve sentetik teslimat](roadmap/phases/03-ses/qualification.md#pr-2-merge) · [Amazon konsolu](runbooks/amazon.md) | [SES yetkileri, bölge, DNS, kota ve gerçek simülatör olayları](runbooks/ses-qualification.md) |
| Kullanım kolaylığı | [Üç çalıştırılabilir akış](integrations/README.md) | [İlk entegrasyon süresi ve bağımsız operatör denemeleri](engineering/experience.md) |

## Belge ağacı

- **Ürün** [Kullanım senaryoları](scenarios.md), [işletim ve rapor tanımları](operations.md), [sağlayıcı karşılaştırması](providers.md).
- **Entegrasyon** [Alanlar ve hata yönetimi](application-api.md), [kimlik](integrations/identity.md), [faturalama](integrations/billing.md), [izleme](integrations/monitoring.md) ve [olay aboneliği](integrations/events.md).
- **Tasarım** [Hedef mimari](architecture.md), [veri yaşam döngüsü](engineering/data.md), [karar geçmişi](roadmap.md) ve [eşzamanlı erişim kararı](decisions/0001-online-controls.md).
- **Geliştirme** [El kitabı](engineering/README.md), [yerel kurulum](pilot.md), [sürüm süreci](engineering/delivery.md), [kabul kanıtları](roadmap/acceptance.md), [değişiklik günlüğü](../CHANGELOG.md) ve [katkı kuralları](../CONTRIBUTING.md).

Takip ve entegrasyon rehberleri Türkçe, ayrıntılı teknik tasarım ve test kayıtları ağırlıklı olarak İngilizcedir.
