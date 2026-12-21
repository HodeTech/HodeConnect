# HodeMail dokümantasyonu

[**Güncel fazlar ve işler**](roadmap/README.md) · [**API’ye bağlan**](integration.md) · [**Operasyon müdahalesi**](runbooks/access.md)

## Üretim hazırlığı

| Alan | Yerelde doğrulanan | Sonraki kanıt |
| --- | --- | --- |
| Ürün mimarisi | [Altı sorumluluk ve kod sınırları](engineering/product-architecture.md) | [Marka, şablon ve yeni ürün kabulü](integrations/onboarding.md) |
| Ürün kataloğu | [İki dilde önizleme ve HTTP denemesi](integrations/catalog.md) · [Katalog dağıtımı](runbooks/catalog.md) | [M2c ilk ürün, marka ve arşiv onayı](roadmap/phases/02c-catalog/README.md) |
| Kuyruk | [İş seçimi, tekrar ve kanıt](engineering/queue-worker.md) | [Ortak sağlayıcı bütçesi](roadmap/phases/02-hardening/README.md) |
| Gözlemlenebilirlik | [M2b panel, iz, metrik ve alarm deneyi](runbooks/observability.md) | [Üretim gereksinimleri](roadmap/phases/02b-observability/README.md) |
| Teknik inceleme | [Temizlik, okuma, işçi ve kanıt deneyleri](roadmap/phases/02-hardening/review.md) | [Ortak rezervasyon ve uzlaştırma](engineering/workflows.md) |
| Uygulama sözleşmesi | [Beş REST işlemi](../contracts/openapi.yaml), üç örnek ve Türkçe istemci rehberi | Gerçek ürünün çıkış kuyruğu, şablon onayı ve sürüm uyumu |
| Servis ayrımı | Anahtar kapsamı, farklı uygulamalar, saklı içerik, veritabanı satır politikaları | [Rol ayrımı, özel ağ ve kimlik yönetimi](engineering/security.md) |
| İş akışı | Tekilleştirme, planlama, iptal, kalıcı olay günlüğü ve simülasyon | [Gerçek süreç kesintisi, ortak maliyet ve gönderim sınırları](engineering/workflows.md) |
| Operasyon | [Anahtar iptali ve servisi durdurma](runbooks/access.md) | [Bağımsız uyarı ve yedekten geri yükleme tatbikatı](runbooks/recovery.md) |
| Performans | [Kota sorgusu ölçümü](roadmap/phases/02-hardening/quota.md) | [Uçtan uca kapasite ve uzun süreli yük testi](engineering/performance.md) |
| Sağlayıcı | Adaptör, çevrimdışı teslimat ve sahte AWS olayı | [SES yetkileri, bölge, DNS, kota ve gerçek simülatör olayları](integrations/ses.md) |
| Kullanım kolaylığı | [Üç çalıştırılabilir akış](integrations/README.md) | [İlk entegrasyon süresi ve bağımsız operatör denemeleri](engineering/experience.md) |

## Belge ağacı

- **Ürün** [Kullanım senaryoları](scenarios.md), [işletim ve sonraki panel](operations.md), [sağlayıcı karşılaştırması](providers.md).
- **Entegrasyon** [Alanlar ve hata yönetimi](application-api.md), [kimlik](integrations/identity.md), [faturalama](integrations/billing.md), [izleme](integrations/monitoring.md) ve [olay aboneliği](integrations/events.md).
- **Tasarım** [Hedef mimari](architecture.md), [veri yaşam döngüsü](engineering/data.md), [karar geçmişi](roadmap.md) ve [eşzamanlı erişim kararı](decisions/0001-online-controls.md).
- **Geliştirme** [El kitabı](engineering/README.md), [yerel kurulum](pilot.md), [sürüm süreci](engineering/delivery.md), [kabul kanıtları](roadmap/acceptance.md), [değişiklik günlüğü](../CHANGELOG.md) ve [katkı kuralları](../CONTRIBUTING.md).

Takip ve entegrasyon rehberleri Türkçe, ayrıntılı teknik tasarım ve test kayıtları ağırlıklı olarak İngilizcedir.
