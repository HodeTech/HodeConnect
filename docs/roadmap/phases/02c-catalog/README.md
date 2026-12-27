# M2c · Şablon motoru, marka profilleri ve ürün şablonları

**27 Aralık 2026 · M4e-01.** Bu fazdaki özgün API ve katalog senaryoları regresyon geçmişidir. Ürün entegrasyonu için [tek geçerli sözleşme](../../../integrations/README.md) kullanılır.

**23 Aralık 2026 · [PR #2 birleşti](../../acceptance.md#pr-2-merge).** M2c-03, M2c-08 ve M2c-09’un yerel geliştirmeleri tamamlandı. [Kütüphane testleri](library.md) uyumsuz sürüm, toplu geri çekme, eski yedek ve eşzamanlı düzenlemeyi kapsar. [M4b-04 editör arayüzü](../04b-console/README.md) yerelde çalışıyor. Saha kabulü bekliyor.

**Öncelik.** M1 üzerinde M2 ve M2b ile paralel başlar. Çıkış M0 kararlarına bağlıdır. Eski M6-05 kapsamı M2c-01…05, M6-07 kapsamı M2c-06 ve M2c-08 ile takip edilir. İlk ürün incelemesi tarihsel katalog yolunu kapsar. Doğrudan içerik için katalog gerekmez. [M6](../06-service-mail/README.md) ortak iletim yeteneklerini sınar. Yeni ürün metinlerini ve alan doğrulamalarını ürün ekibi yönetir.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M2c-01 | local | Sınırlı değişkenler, iki dil, güvenli metin ve HTML, deterministik üretim | T03, T33 | [Kanıt](implementation.md) |
| M2c-02 | local | Kapsam, marka adı, renk, metin işareti ve gönderici alan adı kontrolü | T09, T32, T33 | [Kanıt](implementation.md) |
| M2c-03 | local | Şablon başına sahiplik, değişken şeması, kopya yetkisi, açık izinler, keşif ve kabul eşleşmesi | T02, T03, T32, T36 | [Kanıt](implementation.md) |
| M2c-04 | local | Kalıcı nesil, içerik özeti, eski işçi engeli, önceki sürümü tüketme ve seçim sonrasında dil iznini iptal etme | T04, T05, T08, T34 | [Kanıt](implementation.md) |
| M2c-05 | active | Marka dosyası onayı, statik logo ve erişilebilirlik, istemci uyumu, sözleşme ve içerik sürümlerinin bağımsız yayın denetimi | T03, T09, T33 | [Yerel inceleme](qualification.md) |
| M2c-06 | local | İki ürün ve üçüncü kapsam için sentetik önizleme ve izolasyon kanıtı | T09, T32, T34 | [Kanıt](implementation.md) |
| M2c-07 | active | İlk canlı ürünün gerçek içerikleri, yetkisi, iki dilde bağımsız inceleme ve geri alma provası | T05, T09, T33, T35 | [UptimeFinch](qualification.md) |
| M2c-08 | local | İzni kaldırılmış eski işleri yeniden açmadan üçüncü ürün kabul deneyi, özel rollerde katalog geçişi, sabit referans ve güncel OpenAPI ile arşiv doğrulama, kapalı nesilden ayrı izinle geri dönüş ve ortak test saatiyle yerel teslim provası | T12, T17, T32, T34, T35 | [Arşiv ve kurtarma](qualification.md) |
| M2c-09 | local | [Şablon oluşturma ve yayın](../../../integrations/template-library.md). Uygulama kapsamında veritabanında içerik sürümleri, taslak, önizleme, yayın, kapatma ve silme API’si, sürüm ve gönderici eşleştirme, izin doğrulama ve kuyruk bağları | T03, T05, T09, T17, T32, T33, T34, T37 | [Uygulama](library.md) |

[Kabul incelemesinde](../00-scope/review.md) M2c-08 için yalnız çevrimdışı teknik prova kabul edildi. Bağımsız ürün kabulü, korumalı arşivden kurtarma ve imzalı teslim kaydı zorunlu. M2c-05 ve M2c-07 eski katalog yolunda ürünün marka ve içerik kabulünü izler. [Karar 0021](../../../decisions/0021-transport-boundary.md) uyarınca doğrudan içerik için platform marka, metin veya dil onayı gerekmez.

[M1-05](../01-rest/connect.md) ile uygulanacak 009 geçişi şablon kaynaklarını ve kuyruk bağlarını korur. Şablonlar e-posta kanalına aittir.

## M4e ile ilişki

Bu fazdaki iki dilli v1 kanıtı korunur. [M4e-04…07 önerisi](../04e-messaging/content.md) v2 için bağımsız şablon sözleşmesi, doğrudan içerik ve tek dille yayın getirir. Yönetilen şablonda yetki, üretim ve geri alma incelemesi yayımlanan dilleri kapsar. [Hazır içerik](../04e-messaging/delivery.md#şablonsuz-gönderim) kullanan uygulamada ürünün kendi metnini doğrulama sorumluluğu uygulamadadır. HodeConnect katalog ve şablon kaydı istemez. v1 örnekleri yeni bir v2 içeriğini onaylamaz.

## Çıkış
M2c-01 ve 02 ardından 03 ve 04, sonra 05 ve 06, son olarak 07 ve 08. M2c-09 yerel yönetim servisini ekler. Editör ekranı [M4b-04](../04b-console/README.md) kapsamındadır. Ürün ve güvenlik sorumluları gerçek hedefler, iki dilde görüntü, iş kuralı sahipliği, izin iptali, kayıt koruma, sürüm düşürme engeli, kurtarma ve farklı projelerin izolasyonu için kanıt bırakır. M2c müşteriye veya sağlayıcıya veri göndermeden doğrulanır. M3 DNS ve sağlayıcı doğrulamasını yapar. M4 aynı onaylı sürümle başlar.
