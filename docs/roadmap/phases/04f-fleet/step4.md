# Adım 4 · Kotalar ve operasyon

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-12 · T97

İsteğe bağlı profil ve tür kotaları, ortak sağlayıcı kapasitesi ve öncelik. Kural yokken ölçüm sürer. Uyarı ve engel ayrıdır. Eşzamanlı işlemler sınırı aşmaz.

## M4f-13 · T98

Uygulama sağlık ekranı, kullanım ve maliyet, kuyruk, süreler ve alarm kanıtı. Yetkisiz rapor görünmez. Bilinmeyen sağlık yeşil görünmez. Zaman ve uygulama filtresi korunur.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

[Kotalar](../../../../src/messaging/quota.ts), [rapor](../../../../src/staff/usage.ts) ve [panel](../../../../staff/usage.js) gönderici, tür ve sürümü birlikte kullanır. [Kurulum](../../../../src/access/domains.ts) ortak kaynak paylarını kontrol eder. [İşlev](../../../../test/messaging.test.ts), [kurulum](../../../../test/platform.test.ts) ve [tarayıcı](../../../../scripts/portal-check.mjs) kanıtı sentetiktir. Eski kural listesini yeni revizyonla geri getir. Sınıf içeren geçmişi okuyamayan sürüme dönme. Dış alarm, yük ve gerçek maliyet doğrulaması açık.

İlk inceleme · Eski filtreyle CSV, sınıf detayına geçiş, geçerli olmayan sürüm ve gecikmiş planlı iş sayısı düzeltildi. Yoğunlukta örnekleme işi kilitlemez. [Kurulum ön denetimi](../../../../src/platform/fleet.ts) kapasite toplamlarını aynı yöntemle denetler. Ekran görüntüsünde filtrelerin sağlık özetini aşağı itmesi üzerine kapsam sağlığı üst bölüme taşındı.

İkinci inceleme · Taslak filtre ile geçerli raporun ayrılması, kural değişikliğini izleyen yenileme ve paylaşılan kimlik önceliği kontrol edildi. Yerel Prometheus kural testi ve yalıtılmış gözlem deneyi geçti. Veri toplayıcısı, Prometheus ve Alertmanager kesintileri bağımsız alıcıda görüldü. İki işçi ve ortak sayaç uzlaştırıldı. Bu kanıt gerçek personel alarm kanalını kapsamaz.

27 Aralık 2026 · [PR 7 yeniden doğrulaması](review-7.md). macOS arm64, Node 22, yalıtılmış PostgreSQL 16, sentetik veri. `pnpm verify`, `pnpm observe:rules`, `pnpm observe:check`, `pnpm bench:messaging`. Hedef ortam ve sağlayıcı kabulü ayrıca izlenir.
