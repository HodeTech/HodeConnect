# HodeConnect’in altı sorumluluk alanı

**M0-05 · 27 Aralık 2026.** [Modül kararı](../decisions/0004-module-boundaries.md) kod sınırlarını, [karar 0019](../decisions/0019-common-messaging.md#sorumluluk-sınırı) içerik sahipliğini, [karar 0020](../decisions/0020-product-fleet.md) kapsam ve profilleri belirler. [Karar 0021](../decisions/0021-transport-boundary.md) aynı sınırı M5–M8 için korur.

## M4e ile sorumluluk ayrımı

Ürün kendi veritabanı, kullanıcıları ve iş kayıtlarıyla HodeConnect’in dışında kalır. [REST v2](../integrations/v2.md) isteği tek içerik kaynağı kullanır. Hazır konu ve gövde için `content`, HodeConnect’te tutulan bir tasarım için `template` seçilir. İki yol aynı bağlantı, erişim, zarf, kuyruk ve kanıt hizmetlerini kullanır. Ürün isterse hiç şablon kaydetmeden çalışabilir.

## Sahiplik ve değişim

| Alan | Kararı kim verir? | Uygulama ve sınır |
| --- | --- | --- |
| İletim hizmeti | HodeConnect | [Kabul](../../src/messaging/submission.ts), kapsam içinde tekilleştirme, adres biçimi, kopya görünürlüğü, zaman, kuyruk, iptal, teknik engel, ücret ve [kanıt](../../src/storage/feedback.ts). Sağlayıcı protokolünü [adaptör](../../contracts/provider.ts) yürütür. Çekirdek sağlayıcı seçimini, tarife ve kanıt bağını, yetenek ve devir koşullarını denetler. |
| Şablon motoru | HodeConnect | [Yönetilen içerik](../../src/messaging/library.ts) için yayımlanmış sürüm, izin, parametre yapısı, dil çözümü ve güvenli çıktı üretimi. Ürün veritabanına bağlanmaz. Hazır HTML’i ticari amaç, dil veya anlam açısından değerlendirmez. |
| Marka ve adresler | Tasarım ve hitap ürünün, gönderim yetkisi platformun | Ürün içerik, bağlantı hedefi, görsel, çeviri ve erişilebilirliği değerlendirir. Platform gönderen ve yanıt adresi yetkisini [uygulama yapılandırmasından](../../src/messaging/settings.ts) doğrular. Logo veya alan adı metni yetki vermez. |
| Uygulama ve profiller | Platform yöneticisi | [Uygulama ve ortam](../integrations/README.md#önce-kapsamı-seçin) kimlik ve kayıt sınırıdır. Bir uygulamada birden fazla gönderen profili olabilir. Yazma anahtarının profil filtresi, okuma ve iptal izinlerini bölmez. |
| Ürünün şablonları | Ürün sahibi ve yetkili editör | Ortak [şablon kütüphanesi](../integrations/template-library.md) tasarım, değişken şeması, dil ve sürümleri kapsam içinde saklar. Yayın ve gönderim ayrı izinlerdir. Ürün sahibi metni, iş değerlerini ve örnekleri doğrular. |
| Ürün uygulaması | Ürün ekibi | [Ürün çıkış kaydı](../integrations/product.md), olayın tekilliği, alıcı ve izin, zamanlama, bağlantı güvenliği, hesap, üyelik, tutar, vergi, kullanıcı dili ve sonuçtan doğan iş kararı. Ürün aynı işi ikinci bir göndericiye aktarmaz. |

## Bugünkü yol

```mermaid
flowchart LR
  A[Ürün çıkış kaydı] --> B[REST v2 kimlik ve niyet kontrolü]
  B --> C[Hazır içerik]
  B --> D[Yönetilen şablon ve parametreler]
  C --> E[İzinli zarf ve alıcı bazlı kayıt]
  D --> E
  E --> F[İşçi ve son gönderim kontrolü]
  F --> G[Bağlı sağlayıcı]
  G --> H[Doğrulanmış geri bildirim]
  H --> I[Durum ve olay akışı]
  I --> A
```

1. **Erişim.** Anahtarın ve özel bağlantının kapsamı beklenen kurum, proje, uygulama ve ortamla eşleşir. Keşif, yazma izninin veya gerçek gönderim onayının yerine geçmez. Yetkili gönderenler arasından profil ve gerektiğinde adres seçilir.
2. **Tekilleştirme.** Özgün anahtar ve aynı istek için geçerli makbuz yeniden kullanılır. Aynı anahtarla değişen istek çakışır. Aynı iş için sağlayıcı, gövde, alıcı sırası veya anahtar değiştirilerek tekrar yapılmaz. [Kayıp yanıt ve iptal](../integrations/operations.md) ayrı işlemlerdir.
3. **İçerik.** Uygulama şablon kullanıyorsa izinli sınıf ve profili, sözleşme sürümünü, yayımlanmış içeriği ve dili kontrol eder. HodeConnect parametre biçimini doğrular. Yönetilen şablon dışındaki içerik için uygulama kendi çıktı ve kullanıcı girdisi kontrollerini yapar.
4. **Gönderim.** Kabul edilen içerik şifreli saklanır. [İşçi](../../src/storage/dispatch.ts) uygunluk, süre, izin, duraklatma, kapasite, engeller ve rota bağını denetler. Kullanım ölçümü işletme kotası kapalıyken de sürer. Ürünün sonradan değişen kararını bildirmesi gerekir.
5. **Kanıt ve kurtarma.** Doğrulanmış sağlayıcı kanıtı ilgili deneme ve alıcıya uygulanır. Bilinmeyen aktarım başka sağlayıcıda denenmez. [Olay tüketicisi](../integrations/events.md) önceki etkileri tekrarlamadan toparlanır. Alıcı sunucunun kabulü kullanıcının iletiyi okuduğunu veya bir işlem yaptığını kanıtlamaz.

## Sürümlü katalog hedefi

Eski [M2c katalog modeli](catalog.md), [geri dönüş deneyi](../runbooks/catalog.md) ve [örnek veriler](../../contracts/catalog/examples.json) tarihsel kayıtları açıklar. Güncel modelde uygulama yeni bir şablon anahtarı, sözleşme veya çeviri için platform sürümü beklemez. Yetkili editör taslak oluşturur, önizler ve yayımlar. Yayın değişikliği daha önce kabul edilen işi yeni metinle tekrar üretmez. Bir şablonu kapatmayı, bekleyen niyetin [iptal sonucundan](../integrations/operations.md) ayrı izleyin.

## Senaryo sınamaları

| Değişiklik | Kanıt |
| --- | --- |
| Aynı adla iki kapsamda şablon | Yabancı yayın veya gönderici kullanılamaz. Bir kapsamın yetki iptali diğerini etkilemez. |
| Daha önce bilinmeyen bir iş alanı | Doğrudan içerik veya uygulamanın yeni şema sürümüyle çalışır. Ürün anlam hatasını, platform biçim hatasını yakalar. |
| Gönderici veya sağlayıcı değişimi | [M5](../roadmap/phases/05-portability/README.md) yeni niyetlerin rotasını ve eski denemelerin geç kanıtını sınar. Yeni rota eski işi devralmaz. |
| İş değişti veya alıcı vazgeçti | [M6](../roadmap/phases/06-service-mail/README.md) iptal yarışını, [M7](../roadmap/phases/07-campaigns/README.md) ticari trafiğin ayrımını sınar. Kararı ürün verir. |
| Ürüne e-posta yanıtı geldi | [M8](../roadmap/phases/08-conversations/README.md) kapsamı doğrulanmış aktarımı planlar. Kullanıcının kimliğini ve konuşma yetkisini ürün doğrular. |

[Kabul senaryoları](../roadmap/acceptance.md#ortak-taşıma-kabulü) · [Yeni projeyi bağla](../integrations/onboarding.md) · [Sinyal sınırları](observability.md)
