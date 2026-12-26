# Şablon kataloğu ve izinleri

**REST v1 kataloğu.** [v2 ile kendi şablonunuzu oluşturun](template-library.md#v2-şablon-yönetimi) veya uygulamanın hazırladığı içeriği gönderin. Bu katalog v2 için ön koşul oluşturmaz. v1’deki `template.content` bir içerik sürümünü seçer. v2’deki üst düzey [`content`](v2.md#şablonsuz-gönderim-ve-takip) konu ve gövdeyi taşır. v2 yönetilen şablonlarda `template.contractVersion` ve isteğe bağlı `template.contentVersion` kullanılır.

[Entegrasyon standardı](README.md) · [Şablon oluşturma ve yayınlama](template-library.md) · [API ile gönderim](email.md)

Katalog, belirli bir kuruluş, proje, uygulama ve ortamda hangi gönderen profili, marka, dil ve sözleşmenin kullanılabileceğini tanımlar. HodeConnect platform ekibi bunu yönetir. Uygulama sunucusu yalnızca kendisine açılan yayını seçer. Metin düzenleme işlemi katalog izni vermez.

## 1. Gönderimden önce doğru kaydı bul

1. Yazıcı kimliğinin `GET /v1/capabilities` yanıtında tam kapsamı, `messages.write` hakkını, geçerliliği ve sınırları kontrol et. `templates` özeti tek başına özel içerik seçimi için yeterli değildir. Özellikle yerel katalogda varsayılan kapalıyken aynı temelden üretilmiş bağımsız bir yayın açık kalabilir.
2. `GET /v1/templates` sonucunda `owner` metni ve `sender` içindeki dört kapsam bileşeni dağıtım ayarıyla eşleşmeli. İstenen `sender.profile`, `key`, `version` ve `locale` değerlerini karşılaştır. Açıkça seçilmiş içerikte `content.id` ve onaylanan `content.version` eşleşmeli. Varsayılan isteniyorsa kataloglu kayıtta `content.id === revision` koşulunu kullan. Birden fazla eşleşme veya beklenen yayının yokluğunda işlemi durdur.
3. Gönderici adresi seçenekleri varsa [izinli adresi seç](email.md#aynı-profilden-birden-çok-adres). `variables` JSON Schema ile iş verisini doğrula. `schedule`, `replyProfiles` ve `maxCopiesPerList` değerlerini uygula. Yetkili keşifte görünmeyen dil, kopya, yanıt veya profil seçeneği ekleme.
4. `POST /v1/messages` gövdesine `sender` ile `template.key`, `template.version`, `template.locale`, `template.variables` ve varsa **keşiften alınan `template.content` nesnesini** koy. Katalogsuz yerel pilotta `content` dönmez ve gönderilmez. `revision`, `owner`, `base`, renk, logo, HTML, rota, konu ve izinler istek alanı değildir.
5. Yeni işler için keşfi başlangıçta, kimlik veya yayın değişiminde yenile. Önbelleği en az kapsam ve kimlik yetkisine göre ayır. Eski bir niyetin gövdesini sonradan değişen keşif sonucuyla güncelleme. [Kayıp yanıtı](operations.md) özgün istekle uzlaştır.

## 2. Aynı isimli alanları ayırt et

| Değer | Örnek | Ne zaman değişir? |
| --- | --- | --- |
| `catalog.generation` | `1` | Platform yeni katalog ve izin kümesi uyguladığında |
| `GET /v1/templates` satırındaki `revision` | `sample-alerts-1` | Katalogdaki temel ürün revizyonu değiştiğinde |
| `template.version` | `1` | Uygulamanın göndereceği alanların sözleşmesi sürümlendiğinde |
| `template.content` | `{"id":"custom.outage","version":2}` | Seçilen metin kimliği veya yayımlanan içerik sürümü değiştiğinde |
| Kütüphane `revision` ve `ETag` | `3` ve `"3"` | Kayıt veya durum değişikliği gerçekleştiğinde |
| Mesaj `revision` | `4` | Belirli bir alıcının mesaj durumu güncellendiğinde |

## 3. Kapsamı veya içeriği değiştir

- **Yeni metin** için ayrı geliştirme yetkisiyle [kütüphane adımlarını](template-library.md) izle. `definition.variables` ile `definition.placeholders` farklı alanlardır. Gövdede yalnız belirteçler kullanılabilir.
- **Yeni marka veya izin** için platform `catalog.scope` ve `products[].owner` değerlerini kapsamla eşleştirir. `grants[]` marka ve temel metin revizyonunu dile bağlar. `active` yeni kabulü açar. `draining` yalnız önceden sabitlenmiş işleri tamamlatır. Profil ve dil başına izin çakışmasını gider.
- **Yeni katalog revizyonunda** mevcut içerik kimliğini yerinde değiştirme. Yeni revizyon tanımla, önceki gerekli kaynak ve izinleri tüketim süresince koru, nesli artır. Katalog ve yayın değişikliklerini [yayın ve geri dönüş prosedürü](../runbooks/catalog.md) ile uygula. Kapatılarak geri çekilen eski işler sonraki yayında kendiliğinden açılmaz.
- **Yeni anlam, parametre veya dil** için [sözleşme talebi](onboarding.md) aç. Hazır şablonun başka bir alanına yeni iş verisi sıkıştırma.

## 4. Sentetik doğrulama

`pnpm catalog:preview` komutunu HodeConnect deposunda çalıştır. [Önizleme aracı](../../scripts/catalog-preview.mjs) hazır dosya kataloglarından üç tek profilli uygulama ve üç profilli konsol için iki dilde **12 HTML ve 12 düz metin** çıktısını `.local/catalog-preview-…` altında üretir. Veritabanındaki özel taslakları okumaz. Onlar için kütüphane önizlemesini kullan. İki çıktıda amaç, dil, marka, değişken, bağlantı ve okunabilirliği karşılaştır.

[Sentetik konsol kataloğunda](../../contracts/catalog/console.json) `pnpm demo:ui` ile üç sözleşmeyi aynı ortamda dene. [Kapsam, komutlar ve beklenen sonuçlar](email.md) kayıtlıdır. Yeni bir ortam için bu örnek dosyaya gerçek değerler yazma.
