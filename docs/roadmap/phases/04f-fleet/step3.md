# Adım 3 · API ve teslimat

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-08 · T93

Doğrudan içerikte isteğe bağlı tür ve sürüm. Dönem, profil, sınıf, maliyet ve CSV. Sınıfsız ileti çalışır. Tür istek kimliğine dahildir. Kişisel veri ve sınırsız metrik etiketi üretilmez.

## M4f-09 · T94

Kalıcı iptal niyeti, yarışlar, belirsizlik, saklama ve olay kurtarma. Kesin ret sonrası tekrar yok. Kabul ve belirsizlik korunur. Nesiller arası etkiler uzlaştırılır.

## M4f-10 · T95

İsteğe bağlı tek alıcılı abonelik başlıkları ve taşıma yeteneği. Yalnız yapılandırılmış HTTPS ve iki başlık. Gerçek imza ve POST kanıtı canlı kapısıdır.

## M4f-11 · T96

Yetkili kanıt sorgusu, sağlayıcı kabulü ve teslim zamanları. Varsayılan yanıtlar değişmez. Gecikmiş ve ters sıradaki olaylarda bilinmeyen değerler uydurulmaz.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

[İstek](../../../../src/messaging/submission.ts), [teslimat](../../../../src/storage/store.ts) ve [MIME](../../../../src/delivery/ses/copies.ts) [API örneğiyle](../../../integrations/v2.md) ve [saklama rehberiyle](../../../integrations/operations.md) birlikte değişti. [Şema 013](../../../../db/013.sql) üzerinde [yarışlar ve MIME](../../../../test/messaging.test.ts) ile [imleç ilerlemesi](../../../../test/v2contract.test.ts) sentetik olarak sınanır. Önceki sürümün iptal niyetini görmeden çalışmasını engelle. Yayını durdur ve uyumlu ileri düzeltme uygula. Canlı imza ve alıcı tercihi testi ayrı yetki bekler.

İlk inceleme · 278 testlik temel koşu geçti. Çelişkili geç kabul için uzlaştırma, kanıt görünümünün sınırlı yetkileri, doğrulanmamış rotada abonelik ilanı, istemci doğrulaması ve [paket envanterinde](../../../../scripts/release.mjs) 013 düzeltildi.

İkinci inceleme · Bağımsız rol ve eşzamanlılık testi, görünüm ve etkinlik alanı kontrolleri, [referans istemcide](../../../../scripts/integration/email.ts) ayrıntı doğrulaması ve [sözleşmede](../../../../contracts/v2.openapi.json) köken kuralları. Yalıtılmış ileri sarma ve yedekten okuma provası geçti. Gönderim kapalı kaldı.

27 Aralık 2026 · [PR 7 yeniden doğrulaması](review-7.md). macOS arm64, Node 22, yalıtılmış PostgreSQL 16, sentetik veri. `pnpm verify`, `pnpm test:integration`, `pnpm test:console`. Hedef ortam ve sağlayıcı kabulü ayrıca izlenir.
