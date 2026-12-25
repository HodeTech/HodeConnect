# HodeConnect dokümantasyonu

**[M4d yerel uygulama ve saha kabulü](roadmap/phases/04d-application-access/README.md)** · [Uygulama ve Erişim Yönetimi](roadmap/phases/04d-application-access/portal.md) · [Hetzner ve kimlik](roadmap/phases/04d-application-access/infrastructure.md) · [DNS ve sağlayıcı seçimi](roadmap/phases/04d-application-access/providers.md) · [Kabul](roadmap/phases/04d-application-access/qualification.md)

**[E-posta entegrasyonu](integrations/email.md)** · Kapsam, mTLS, çalışan istemci, örnek istekler, izinler, iptal, tekrar, olay tüketimi ve canlı geçiş.

[**Güncel fazlar ve işler**](roadmap/README.md) · [**API’ye bağlan**](integration.md) · [**Operasyon müdahalesi**](runbooks/access.md)

[PR #3 birleşme kaydı](roadmap/acceptance.md#pr-3-merge) M4 ve M4b için tamamlanan geliştirmeleri, saha kabulünü ve [Stockholm SES denemelerini](roadmap/phases/03-ses/qualification.md#pr-3-merge) ayrı gösterir. [M4c](roadmap/phases/04c-platform/README.md) yerelde doğrulandı. Gerçek ortam ve kullanıcı kabulü bekleniyor. [M0-01 kapsamında ilk ürün ve bildirim seçimi](roadmap/phases/00-scope/README.md#decision-form) canlı geçiş için açık.

## M4c personel paneli ve kurulum

[Paneli dene](runbooks/staff.md#yalıtılmış-panel-denemesi) · [Kalıcı hesap ve kimlik](roadmap/phases/04c-platform/access.md) · [Kullanıcı deneyimi](roadmap/phases/04c-platform/experience.md) · [Hetzner ve yayın](roadmap/phases/04c-platform/delivery.md) · [Kabul ölçütleri](roadmap/acceptance.md#m4c-plan)

## Üretim hazırlığı

| Alan | Yerelde doğrulanan | Sonraki kanıt |
| --- | --- | --- |
| Ürün mimarisi | [Altı sorumluluk ve kod sınırları](engineering/product-architecture.md) | [Marka, şablon ve yeni ürün kabulü](integrations/onboarding.md) |
| Ürün kataloğu | [İki dilde önizleme ve HTTP denemesi](integrations/catalog.md) · [Katalog ve arşiv provası](runbooks/catalog.md) | [M2c ilk ürün, marka ve bağımsız arşiv onayı](roadmap/phases/02c-catalog/README.md) |
| Kuyruk | [İş seçimi, tekrar ve kanıt](engineering/queue-worker.md), [ortak bütçe ve rezervasyon](roadmap/phases/02-hardening/handoff.md) | [Onaylı tarife, hacim ve maliyet sınırları](roadmap/phases/00-scope/README.md) |
| Gözlemlenebilirlik | [M2b panel, iz, metrik ve alarm deneyi](runbooks/observability.md) | [Üretim gereksinimleri](roadmap/phases/02b-observability/README.md) |
| Kontrollü geçiş | [M4 yerel uygulaması](roadmap/phases/04-rollout/implementation.md) · [Gönderim ve durdurma koşulları](runbooks/rollout.md) | Ürün ve alıcı izni, ayrı altyapı, maliyet ve doğrulanmış kurtarma |
| Personel deneyimi | [Paneli çalıştır](runbooks/staff.md) · [Şablonları düzenle](integrations/template-library.md) · [M4b provaları](roadmap/phases/04b-console/implementation.md) | Bağımsız çok faktörlü giriş, kayıt saklama, gerçek fatura ve kullanıcı kabulü |
| Teknik inceleme | [Temizlik, okuma ve işçi deneyleri](roadmap/phases/02-hardening/review.md) · [PR #3 incelemesi](roadmap/phases/02-hardening/operations.md#pr-3-review) | [SonarCloud ve bağımsız yayın kontrolleri](roadmap/phases/02-hardening/operations.md#pr-3-merge) |
| Uygulama sözleşmesi | [Altı uygulama işlemi](../contracts/openapi.yaml), [on şablon yönetim işlemi](../contracts/templates.openapi.yaml) ve [Türkçe konsol rehberi](integration.md#api-konsolu) | Gerçek ürünün çıkış kuyruğu, şablon onayı ve sürüm uyumu |
| Servis ayrımı | [Ayrı roller, mTLS](runbooks/private.md), anahtar kapsamı ve satır politikaları | [Hedef ağ ve kimlik yönetimi](engineering/security.md) |
| İş akışı | Tekilleştirme, planlama, iptal, olay günlüğü ve [süreç kesintileri](roadmap/phases/01-rest/implementation.md) | [Ürün tüketicisinde uzlaştırma](integrations/events.md) |
| Operasyon | [Anahtar iptali ve durdurma](runbooks/access.md), [yalıtılmış kurtarma](runbooks/recovery.md) | [Bağımsız nöbet ve şifreli yedekten kurtarma onayı](runbooks/recovery.md) |
| Performans | [Kota sorgusu](roadmap/phases/02-hardening/quota.md) ve [sentetik yük](engineering/performance.md) | [Onaylı profille 24 saatlik dayanım testi](engineering/performance.md) |
| Sağlayıcı | [SES planı ve sentetik teslimat](roadmap/phases/03-ses/qualification.md#pr-2-merge) · [Amazon konsolu](runbooks/amazon.md) | [SES yetkileri, bölge, DNS, kota ve gerçek simülatör olayları](integrations/ses.md) |
| Kullanım kolaylığı | [Üç çalıştırılabilir akış](integrations/README.md) | [İlk entegrasyon süresi ve bağımsız operatör denemeleri](engineering/experience.md) |

## Belge ağacı

- **Ürün** [Kullanım senaryoları](scenarios.md), [işletim ve rapor tanımları](operations.md), [sağlayıcı karşılaştırması](providers.md).
- **Entegrasyon** [Alanlar ve hata yönetimi](application-api.md), [kimlik](integrations/identity.md), [faturalama](integrations/billing.md), [izleme](integrations/monitoring.md) ve [olay aboneliği](integrations/events.md).
- **Tasarım** [Hedef mimari](architecture.md), [veri yaşam döngüsü](engineering/data.md), [karar geçmişi](roadmap.md) ve [eşzamanlı erişim kararı](decisions/0001-online-controls.md).
- **Geliştirme** [El kitabı](engineering/README.md), [yerel kurulum](pilot.md), [sürüm süreci](engineering/delivery.md), [kabul kanıtları](roadmap/acceptance.md), [değişiklik günlüğü](../CHANGELOG.md) ve [katkı kuralları](../CONTRIBUTING.md).

Takip ve entegrasyon rehberleri Türkçe, ayrıntılı teknik tasarım ve test kayıtları ağırlıklı olarak İngilizcedir.
