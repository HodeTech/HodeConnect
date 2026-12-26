# HodeConnect’in altı sorumluluk alanı

**Karar · M0-05.** Öneriyi altı mantıksal sorumluluk alanı olarak benimsiyoruz. HodeConnect tek kod tabanında çalışıyor. API ve işçi ayrı süreçler olabilir. Ürün uygulaması kendi veritabanı, kullanıcıları ve işlem kaydıyla HodeConnect’in dışında kalır. [Modül kararı](../decisions/0004-module-boundaries.md) bugünkü kod sınırlarını, [yol haritası](../roadmap/README.md) açık işleri gösterir.

## M4e ile sorumluluk ayrımı

[Karar 0019](../decisions/0019-common-messaging.md#sorumluluk-sınırı) v2’de iki bağımsız yol tanımlar. Uygulama kendi doğruladığı konu ve gövdeyi doğrudan gönderebilir. İsterse HodeConnect’in şablon motorundan yararlanır. Her iki yol aynı kimlik, zarf, kuyruk ve teslimat hizmetini kullanır. Eski katalog ve marka kayıtları yalnız geçmiş işlerin takibi içindir. Güncel yayınlar [uygulama sözleşmesine](../integrations/template-library.md) bağlıdır.

## Sahiplik ve değişim

| Alan | Hangi kararı kim verir? | Bugünkü uygulama ve hedef |
| --- | --- | --- |
| HodeConnect Core | Platform, doğrulanmış kapsam içinde isteği kabul eder, tekilleştirir, sınırları ve engelleri uygular. Kuyruk, deneme, bilinmeyen sonuç ve teslimat kanıtı tek yetki altında kalır. | [API](../../src/api/http.ts), [işlem](../../src/storage/transaction.ts), [işçi](../../src/delivery/worker.ts) ve [sağlayıcı sözleşmesi](../../contracts/provider.ts). Ortak bütçe M2-03 ve sağlayıcı değişimi M5. |
| Template Engine | Platform, izinli değişkenlerle belirli dil ve sürümden konu, metin ve güvenli HTML üretir. Şema, boyut, kaçış ve dil kurallarını sınar. Ağ, ürün veritabanı, saat, rastgele seçim ve kullanıcı betiği gerekmez. | [Motor](../../src/messages/engine.ts) izinli alanları iki dilde metne ve HTML’e dönüştürür. Katalogda motor ve içerik birlikte sabitlenir. |
| Brand Profiles | Ürün sahibi görünen isim, logo, renk, destek metni ve bağlantı niyetlerini onaylar. Platform alan adı sahipliğini, gönderici kimliğini ve izinli hedefleri bağımsız doğrular. | [Sürümlü marka](catalog.md) görünen adı, metin işaretini, rengi ve tam gönderici alan adını bağlar. Statik logo ve erişilebilirlik incelemesi M2c-05. |
| Application Profiles | Platform her servis ve ortam için kimlik, kapsam, işlem izinleri, şablon izinleri, gönderenler, limitler, durum ve rotayı yönetir. | [Kayıt](../../src/access/registry.ts) ve [çevrimiçi kısıtlar](../../src/access/control.ts). Katalogda her gönderici ve dil için tek etkin sürüm seçilebilir. Önceki sürüm açık izinle bekleyen işler için korunabilir. |
| Product Templates | Ürün ekibi amaç, dil, değişken sözleşmesi, erişilebilir içerik ve örneklerden sorumlu. HodeConnect ekibi gözden geçirip onaylı sürümü katalogda yayımlar. | [Ürün metinleri](../../contracts/catalog/examples.json) mevcut [üç sözleşmeye](../../src/messages/templates.ts) bağlıdır. İlk ürünün onayı M2c-07, sonraki işlem aileleri M6 kapsamındadır. |
| Product Applications | Ürün sunucusu kimlik, alıcı uygunluğu, rıza, tetikleyici, kullanıcı zamanı, tutar, vergi, kupon, doğrulama kodu ve hak kazanma kararını verir. Aynı işlemin tekrarını önler. | [Ürün çıkış kaydı ve istemci](../integration.md). Teslimat olayı ödeme, giriş, üyelik, davet kabulü veya kesintinin bittiği anlamına gelmez. |

Aynı markayı kullanan iki servis farklı izin ve kotaya sahip olabilir. Bir projeye ait logo, gönderici yetkisi vermez. Başka bir uygulamanın teslimatını izlemek için onun kapsamında ayrı okuma yetkisi gerekir. Dış müşteri ve müşteri kontrollü marka M9’da ayrı güven ve veri sınırı kararı gerektirir.

## Bugünkü yol

```mermaid
flowchart LR
  A[Ürün işlem kaydı] -->|v2 ve sabit işlem anahtarı| B[API ve erişim kontrolü]
  B --> C[Uygulama kaydı ve gönderici]
  C --> D[İstek doğrulama ve tekilleştirme]
  D --> E[(Şifreli iş ve olay)]
  E --> F[İşçi ve sürüm kontrolü]
  F --> G[Sağlayıcı adaptörü]
  G --> H[Doğrulanmış geri bildirim]
  H --> E
  E -->|Yetkili olay okuyucu| A
```

Yeni kayıtta içerik bağı, kullanılan gönderen, şablon, dil, motor, rota ve yalnızca kullanılan destek adresi veya fatura kökü üzerinden hesaplanır. Bir fatura URL’sinin değişmesi aynı uygulamanın yeni giriş kodlarını geçersiz kılmaz. Bağ değişirse ilgili bekleyen iş `failed` olur. Kimlik ve rota eşleşen eski geri bildirim kabul edilebilir. Geçiş öncesi kayıtlar eski geniş bağı denetlemeyi sürdürür. Özet eski şablonu yeniden üretmeye yetmez. Bu nedenle pilotta varsayılan işletim kuralı, ayar değişiminden önce eski işlerin tamamlanmasıdır.

[M2c’deki katalog](catalog.md) etkinse yeni işe kapsam, marka, ürün içeriği, motor ve dil özeti de yazılır. [Kuyruk](queue-worker.md) eski içeriği yalnız tam eşleşme ve geçerli izinle gönderir. Önceki sürümü tüketme, izin iptali ve [geri alma](../runbooks/catalog.md) yerelde çalışır.

## Sürümlü katalog hedefi

Aşağıdaki hedef, mevcut uygulamanın ötesinde bağımsız varlık onayı, tüm sürüm işaretçilerinin arşivi ve ortak kota denetimini de içerir. Güncel kayıt biçimi için [çalışan örneği](../integrations/catalog.md) kullanın.

```mermaid
flowchart TD
  A[Doğrulanmış uygulama ve ortam] --> G[İzinli tam eşleşme]
  B[Proje marka sürümü] --> G
  C[Onaylı ürün şablonu ve dil] --> G
  D[Doğrulanmış kimlik ve hedefler] --> G
  G --> K[Yetenek listesi ve yeni kabul]
  K --> P[(Sabit içerik ve rota sürümleri)]
  P --> R{Güncel yetki ve politika geçerli mi?}
  R -->|Evet| E[Deterministik motor]
  R -->|Hayır| X[Durdur ve olay kaydet]
  E --> W[Bağlı sağlayıcı]
  W --> F[Deneme ve eski rota ile doğrulama]
```

**Örnek iç kayıt.** Aşağıdaki alanlar tasarım örneğidir. İstemci bunları isteğe ekleyemez. Pilot kayıt dosyası bu biçimi kabul etmez.

```yaml
scope: hodetech/uptimefinch/notifier/development
grant:
  sender: alerts
  key: monitor-change
  version: 1
  locales: [tr-TR, en-US]
  purpose: alert
  permittedReplies: []
  scheduled: false
pins:
  brandRevision: uptimefinch-3
  templateRevision: incident-1
  schemaRevision: incident-input-1
  engineRevision: text-html-1
  senderIdentityRevision: alerts-2
  destinationsRevision: none-1
  routeRevision: local-sink-1
```

1. **Çözümleme.** Anahtar kapsamı sunucuda belirler. Keşif yalnızca izinli birleşimleri döndürür. Başarılı keşfin ardından da yazma yetkisi gerekir. Kabul, şablonun proje sahipliğini, tam sürümü, dili, göndereni, hedefi, amacı ve süresini doğrular. Eşleşme yoksa işlem durur. Başka markaya, yakın dile veya en yeni sürüme otomatik geçiş yoktur.
2. **Tekilleştirme.** Kimlik, güncel erişim ve gövde doğrulamasından sonra aynı anahtar ve aynı istek mevcut kaydı verir. İçerik değişirse `409`. Yeniden deneme güncel markayla yeni çıktı üretmez. Yalnızca yeni niyetlerde izinli eşleşme seçilir. Kayıtla birlikte içerik ve değişken şeması özetleri, tam dil, izin kararı ve tüm sürüm işaretçileri atomik saklanır.
3. **Yayın.** İçerik sahibi ve ikinci inceleyen farklı dillerde metin ve HTML çıktısını onaylar. Şablonlar kısıtlı veri ve gözden geçirilmiş bileşenlerden oluşur. Bağlantılar onaylı sunucu hedeflerine çözülür. Görseller kapalıyken metin, kontrast, alternatif açıklama ve ekran okuyucu sırası doğrulanır. Çağıran taraf ham HTML, logo URL’si, başlık, gönderici adresi, rotayı veya hesap bilgilerini seçemez.
4. **Gönderim.** Güncel erişim, duraklatma, son tarih, alıcı engeli, kota ve rota uygunluğu son geri alınabilir adımda tekrar denetlenir. Kullanımdan kaldırma yeni kabulleri durdurabilir, güvenlik iptali kuyruktaki ilgili işlere de uygulanır. Eksik sürüm veya bozuk içerik gönderimi durdurur. Onaylı eski sürümler iş, tekrar, kanıt ve geri yükleme pencereleri kapanana dek okunabilir kalır.
5. **Kanıt ve geri alma.** Geri bildirim deneme, makbuz, kapsam, rota ve alıcıyla doğrulanır. Yeni marka dağıtımı eski şikâyeti silmez. Eski rota okuyucusu yeni gönderim yetkisi kazanmaz. Sorunlu sürümü kapat, yalnızca yeni niyetler için önceki onaylı sürümü etkinleştir, belirsiz denemeleri incele. Diğer ürünlerin trafiği korunur.

## Senaryo sınamaları

| Değişiklik | Beklenen sonuç |
| --- | --- |
| Relavium kimlik ve faturalama aynı marka altında | Ayrı anahtar ve kota. Kimlik servisi fatura gönderemez. Hatırlatma tutarı, para birimi ve takvim tarihini ürün hesaplar. Pilot v2 tutar taşımaz. |
| UptimeFinch aynı olay için yeniden dener | Olay ve alıcı bazında aynı niyet kullanılır. Durumun değiştiğine izleme ürünü karar verir. Başka projenin göndereni ve olayları görünmez. |
| Üçüncü ürün aynı uyarı şablonunu kullanır | Aynı semantik ve veri sözleşmesi varsa kendi kapsamı, kendi izni ve marka sürümüyle eklenir. Sağlayıcı kodunda ürün adı kontrolü gerekmez. |
| Yeni bir davet veya ücret alanı gerekir | Yeni anahtar veya sürüm, yeni şema ve olumsuz örnekler gerektirir. Eski katı istemciler bilinmeyen anahtarlarla sınanır. Gerekirse uyumlu keşif veya paralel API sürümü sağlanır. |
| Pazarlama, destek veya gelen ileti | M7 izin ve ayrılma, M8 gönderici güveni ve görüşme yetkisi çözülmeden mevcut işlemsel şablonlara eklenemez. |

[T32 ve kabul senaryoları](../roadmap/acceptance.md) · [Yeni projeyi bağla](../integrations/onboarding.md) · [Sinyal sınırları](observability.md)
