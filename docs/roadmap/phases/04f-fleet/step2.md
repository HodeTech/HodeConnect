# Adım 2 · Panel ve kimlik

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-03 · T88

Panelde sahiplik, adres, profil, rota, yetkiler, eksikler, sürüm, gönderimsiz doğrulama ve aktivasyon. Yeniden açıldığında taslak ve geçmiş korunur. Eksik bağlantı veya eski sürüm canlı gösterilmez.

## M4f-06 · T91

Kapsamlı API yetkileri, süreli kasa ve TLS kimlikleri, yenileme, iptal ve geçiş. Yeni kimlikle doğrulama sonrası eski kimlik reddedilir. Kuyruk korunur, sırlar kayıt dışıdır.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

## Yerel uygulama

[Portal](../../../../staff/applications.js) taslağa çoklu gönderici, sınıf ve istenen hakları ekler. [Öneri](../../../../src/access/proposal.ts) etkin yetkiden ayrıdır. [Panel](../../../../src/staff/main.ts) ve dizin tek [doğrulanmış envanteri](../../../../src/platform/portfolio.ts) kullanır. [Yayın](../../../../src/access/binding.ts) öncesinde güncel denetimler aranır. Kasa istemci ve sunucu sertifikası adayını [mevcut araç](../../../../scripts/machine.mjs) üretir. API anahtarı bir kez doğrudan iş yüküne yazılır. Yeni sertifikanın doğrulayıcısı ayrı imzalı kayıt gerektirir. [Kimlik testleri](../../../../test/identity.test.ts), [ürün eşleştirme](../../../../test/platform.test.ts) ve [iki dilde ekranlar](../../../../scripts/portal-check.mjs). [Geri alma](../../../runbooks/staff.md) sırasında canlı hak ekleme. İmzalı kurulum, dizin üyeliği ve hedef makine yenilemesi adım 5 ile ortak saha kanıtı bekler.

İlk inceleme · Yönetim kapsamı dışındaki görünürlük, ürün API hedefleri, kurulu öneri farkı, işlem başına denetim ve kimlik geçişi incelendi. [Yeni kapsam üyeliği](../../../../scripts/enroll.mjs) ve [negatif kontroller](../../../../scripts/deploy-check.mjs) dizin yetkisini genişletmez. [TLS yenileme testi](../../../../test/renewal.test.ts) yeni yaprağın aynı istemci güveniyle devralınmasını ve eski yaprağın reddini doğrular. Yerel testler gerçek OpenBao işlemi değildir.

İkinci inceleme · Kurulumdan çıkarılan hakkın öneride kalması, dizin uygunluğunun gözlem sırasında kaybolması, eski ek kimliğin tekrar kullanılması ve yaprak değişmeden özel anahtarın değişmesi için ret kontrolleri eklendi. Ayrı istemci ve sunucu otoriteleri denendi. Bir ara koşuda Python TLS örneği başarısız oldu. Birleşik yerel koşu 275 test ve iki dilde panel ile geçti.

27 Aralık 2026 · [PR 7 yeniden doğrulaması](review-7.md). macOS arm64, Node 22, yalıtılmış PostgreSQL 16, sentetik veri. `pnpm verify`, `pnpm test:portal`, `pnpm test:keycloak`. Hedef ortam ve sağlayıcı kabulü ayrıca izlenir.
