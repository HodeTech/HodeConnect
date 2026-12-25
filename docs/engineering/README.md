# HodeConnect mühendislik el kitabı

**Sürüm 0.7.0 · Yerel doğrulama.** Ürün API’si `/v1`. [Şablon kütüphanesi](../decisions/0011-template-library.md) ve [mesaj kanalları](../decisions/0012-message-channels.md) ayrı kararlarda tanımlanır. Canlı ortam tanımlı değil. Sağlayıcı kimlik bilgisi, kullanıcı verisi veya kurum adına harcama gerektirmeden [yerel deneme](../../README.md) yapılabilir.

| Başlangıç noktası | Okuma sırası |
| --- | --- |
| Ürün sınırlarını tanımlayacağım | [Altı sorumluluk](product-architecture.md) → [Modül kararı](../decisions/0004-module-boundaries.md) → [Ürün ekleme](../integrations/onboarding.md) |
| Marka ve ürün şablonları | [Karar](../decisions/0005-catalog.md) → [Katalog](catalog.md) → [Değişiklik ve geri dönüş](../runbooks/catalog.md) |
| Mesaj nasıl işleniyor? | [Kuyruk ve işçi](queue-worker.md) → [İş akışları](workflows.md) → [Kurtarma](../runbooks/recovery.md) |
| Gözlem ve müdahale | [Sinyaller](observability.md) → [Yerel panel ve alarm](../runbooks/observability.md) → [M2b](../roadmap/phases/02b-observability/README.md) |
| İlk geçişi inceleyeceğim | [Karar 0013](../decisions/0013-controlled-release.md) → [Kapalı gönderim adayı](../runbooks/rollout.md) → [M4](../roadmap/phases/04-rollout/implementation.md) |
| Kalıcı personel erişimini ve dağıtımı doğrulayacağım | [M4c görevleri](../roadmap/phases/04c-platform/README.md) → [Kimlik kararı](../decisions/0015-staff-platform.md) → [Hetzner ve yayın](../roadmap/phases/04c-platform/delivery.md) |
| Personel panelini deneyeceğim | [Yerel giriş ve roller](../runbooks/staff.md) → [Şablonlar](../integrations/template-library.md) → [M4b](../roadmap/phases/04b-console/implementation.md) |
| Bir ürünü bağlayacağım | [Entegrasyon sözleşmesi](../integration.md) → [Ürün rehberleri](../integrations/README.md) → [İstemci deneyimi](experience.md) |
| Bir API değişikliği yapacağım | [Fazlar](../roadmap/README.md) → [OpenAPI](../../contracts/openapi.yaml) → [İş akışları](workflows.md) → [Değişiklik kaydı](change-template.md) |
| Üretim tasarımını inceleyeceğim | [Hedef mimari](../architecture.md) → [Güvenlik](security.md) → [Veri](data.md) → [Performans](performance.md) |
| Özel çalışma modu | [Rol ayrımı, mTLS ve anahtar değişimi](../runbooks/private.md) → [Erişim](../runbooks/access.md) |
| Gönderimi durduracağım | [Canlı yetki kontrolü](../runbooks/access.md) → [Kurtarma](../runbooks/recovery.md) → [Kilit kararı](../decisions/0001-online-controls.md) |
| Sürümü değerlendireceğim | [Sürüm süreci](delivery.md) → [Kabul senaryoları](../roadmap/acceptance.md) → [Kalan işler](../roadmap/phases/02-hardening/README.md) |

[SES doğrulama kararı](../decisions/0008-ses-qualification.md) · [M3 görevleri ve onay koşulları](../roadmap/phases/03-ses/README.md)

## Hangi belge hangi konuda geçerli?

- Alan adları ve yanıt şemaları için OpenAPI, uygulanan veri yapısı için [001](../../db/001.sql), [002](../../db/002.sql), [003](../../db/003.sql), [004](../../db/004.sql), [005](../../db/005.sql), [006](../../db/006.sql), [007](../../db/007.sql), [008](../../db/008.sql), [009](../../db/009.sql) [010](../../db/010.sql), özel kurulumda [personel 001–003](delivery.md#m4d-01-and-m4d-06--ordered-upgrade) ve [011](../../db/011.sql) sıralı geçişleri esas alınır.
- [Pilot kurulumu](../pilot.md) ve [iş akışları](workflows.md) bugün çalışan davranışı açıklar. Hedef mimari, panel ve işletim önerileri gelecekteki işleri de içerir.
- İş durumu ilgili fazdaki tek satırda tutulur. Kararlar gerekçeyi, uygulama kaydı değişikliği, kabul tablosu doğrulama sınırını gösterir. Yeni bir karar öncekinin yerini alırsa eski kayıt korunur.
- Sürüm kaydı, kanıt ve kullanıcı rehberi aynı değişiklikle güncellenir. [Katkı kuralları](../../CONTRIBUTING.md) gelecekteki geliştirmeleri de kapsar.
