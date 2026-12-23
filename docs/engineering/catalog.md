# Sürümlü marka ve ürün şablonu kataloğu

**M2c · yerel doğrulama.** [Örnek profiller](../../contracts/catalog/examples.json) kimlik bilgisi içermez. [Ürün rehberi](../integrations/catalog.md) önizleme ve REST denemesini, [işletim adımları](../runbooks/catalog.md) dağıtımı ve geri dönüşü anlatır. [Karar 0005](../decisions/0005-catalog.md) kapsamı, [0007](../decisions/0007-qualification.md) yayın kanıtını açıklar.

## Kayıt biçimi ve yetki sınırı

Katalog, her uygulamanın güvenilir `HC_REGISTRY` kaydındaki isteğe bağlı `catalog` nesnesidir. Dosya marka, izin ve ilk sürümün kaynağıdır. [Karar 0011](../decisions/0011-template-library.md) ile kaynak metnin sürümleri ve yayın geçmişi PostgreSQL’de saklanır. Sahiplik, şema ve izin denetimleri süreç başlarken yapılır. Gönderim istemcisinden marka, gönderici adresi, motor, görsel, başlık veya izin tanımı kabul edilmez. Anahtarla gelen uygulama, kayıtlı kapsamı belirler.

| Alan | Kural |
| --- | --- |
| `scope` | `organization/project/app/environment` birleşimiyle tam eşleşme. Başka uygulamaya aynı dosya olduğu gibi taşınamaz. |
| `generation` | 1…2.147.483.647 arası artan tam sayı. Aynı nesil yalnız aynı içerik ve bağlı ayar özetiyle yeniden açılır. 0 katalog kullanmamış kapsam içindir. |
| `brands[]` | 1–16 marka. `revision` tekil, `name` görünen ad, `accent` altı basamaklı renk, `domain` izinli gönderici alan adı. İsteğe bağlı tek işaret seçilir. `mark` en çok beş büyük ASCII harf veya rakam, `logo` yalnız `pulse-1` olabilir. Görsel dosyası veya harici URL alınmaz. |
| `products[]` | 1–32 ürün metni. Her metnin `owner` alanı tam `scope` değerine eşittir. Tekil `revision`, `sender`, `key`, `version` ve `copy` zorunludur. `allowCopies: true` yalnız izleme bildirimlerinde, ayrı sürüm ve izinle eklenir. İki dilde de konu ve gövde zorunlu. Gönderen ve açık API sürümü [anahtar eşlemesiyle](../../src/messages/templates.ts) uyumlu olmalı. |
| `grants[]` | 0–64 izin. Her satır `brand` ve `template` sürümlerini `locales` ve `state` ile bağlar. Her gönderen ve dil için tek etkin seçim. Yinelenen izin, eksik sürüm, eşleşmeyen gönderici alan adı veya aynı dilde iki etkin sürüm reddedilir. |
| `active` | Keşif ve yeni kabul için görünür. Bekleyen aynı içeriğin gönderimine de izin verir. |
| `draining` | Keşifte ve yeni kabulde görünmez. Yalnızca önceden sabitlenmiş tam eşleşmeyi gönderebilir. |
| İznin kaldırılması | Güncel işçi ilgili bekleyen işi `failed / policy` ile kapatır. Önceden kesinleşmiş dış deneme geri çekilemez. Eşleşen geç geri bildirim ayrıca işlenebilir. |

Bir içerik sürümü, ürün API’sindeki şablon sürümünden bağımsızdır. Örneğin `sign-in-code` v1 sözleşmesini koruyup Türkçe metni değiştirmek için [kütüphanede](../integrations/template-library.md) yeni bir içerik sürümü yayımlanır. Dosyadan izin değişikliği için yeni nesil gerekir. Tutar, farklı amaç veya yeni anahtar gerektiğinde API sözleşmesi ayrıca incelenir. Başvuru şemasını yalnızca metin değişikliğiyle genişletemezsiniz.

[Karar 0010](../decisions/0010-scoped-submission.md) kapsamında sahiplik kullanılmayan metinler dahil başlangıçta ve sürüm çözümlendiğinde doğrulanır. Sahiplik doğrulaması, içerik bağına zaten giren kapsamı tekrarlar. Eski işlerin içerik özetini korumak için `owner` ikinci kez özetlenmez. Kopya izni özete dahildir. Katalog kullanmayan pilotta yalnız sabit genel metinler bulunur. Bu metinler de istekte bulunan uygulamanın kapsamı ve izinli profilleriyle sunulur. Kopya izni yoktur.

## Motor

[Şablon motoru](../../src/messages/engine.ts) kısıtlı bir metin dili kullanır. Konu sabittir, en fazla 120 karakterdir. Gövde üst sınırı 1.000 karakterdir. HTML etiketi, satır ve kontrol karakterleri, sabit metinde yaygın bağlantı biçimleri, bilinmeyen veya yinelenen yer tutucular reddedilir. Her zorunlu alan tam bir kez bulunur. Derlenen işlev, koşul, betik, iç içe yorumlama, serbest hedef veya ağ erişimi yoktur. Sabit gövde ve değişkenler tek geçişte birleştirilip HTML metin bağlamında kaçışlanır. `accent` üst sınır çizgisini belirler. `pulse-1` çubukları sabit `#007660` rengindedir. HTML metninde `&`, `<` ve `>` kaçışlanır. Serbest metin HTML niteliklerine yerleştirilmez. Düz metinde marka adı ve aynı içerik yer alır. Posta istemcilerinin otomatik bağlantı oluşturması engellenemez. Ürün ekibi plan ve izleme adları için yalnız denetlenen girdiler kullanmalıdır.

| Sözleşme | Gövdedeki belirteçler | Uygulama sınırı |
| --- | --- | --- |
| `accounts / sign-in-code / 1` | `{{code}}` | Kod konusu ve başlığı sabittir. `validMinutes` süre kontrolüne katılır. Kodun üretimi ve doğrulanması üründedir. |
| `alerts / monitor-change / 1` | `{{monitor}}`, `{{state}}`, `{{incidentId}}` | Olay durumunu ürün bildirir. Motor Türkçe karşılığını seçer. |
| `billing / renewal-reminder / 2` | `{{plan}}`, `{{renewalDate}}`, `{{billingUrl}}` | URL, sunucunun `accountOrigin` kökü ve sabit `/billing` yolundan türetilir. İstemci yalnız `accountPage=billing` verir. Tutar hesaplanmaz. |

### M2c-05 ve M2c-07 · Dekoratif işaret

`pulse-1` yalnız güvenilir sunucu profilinde seçilen beş sabit CSS çubuğudur. Dekoratif alan `aria-hidden` taşır. Marka adı canlı metin olarak kalır. İki dilde de HTML, biçimlendirme kaldırıldığında düz metinle aynı sırada okunur. Gövde 16 piksel, satır yüksekliği 1,5 ve metin rengi beyaz üzerinde `#202124`. Uzun olay kimlikleri için satır kaydırma tanımlıdır. CSS desteği sınırlı posta okuyucularında işaret görünmeyebilir. Gerçek istemci, ekran okuyucu ve marka incelemeleri açıktır.

Bu seçim yeni bir marka sürümüne yazılır. Eski `text-html-1` çıktısı ve özetleri korunur. `pulse-1` çizimi değiştirilemez. Yeni bir tasarım için ayrı bir kimlik ve marka sürümü gerekir. Eski çalıştırılabilir dosyalar `logo` alanını tanımaz. Kataloğu yükseltmeden önce onları durdurun. [Özet kaydı](../../contracts/catalog/uptimefinch.lock.json) OpenAPI belgesinin tamamını, ayrıca şemalarını, profili, marka ve metin sürümlerini ve iki dilde altı çıktıyı karşılaştırmaya yarar. `engineRevision` bir sürüm kimliğidir. Uygulama motor kodunun özetini çalışma anında doğrulamaz. Çıktıyı değiştiren bir güncelleme için ayrı motor sürümü, mevcut işleri tüketme planı ve bağımsız derleme incelemesi gerekir.

## Veritabanında sürüm ve yayın

[008](../../db/008.sql) her `(scope, id, version)` için bir `hm_template_version` satırı saklar. `definition` JSONB alanı iki dilde kaynak metni, sözleşme anahtarı ve sürümünü, profili, kopya iznini, değişken şemasını, belirteçleri ve motor kimliğini içerir. `base` onaylı ürünü seçer. Durum ve işlem geçmişi `hm_template_change` tablosuna eklenir. Bir şablonun son `revision` değeri taslak ve yayındaki sürümü gösterir. İki tabloya yazma aynı kapsam kilidi ve veritabanı işlemi içindedir. Başka bir ürünün satırı seçilemez. [İşlem örnekleri](../integrations/template-library.md) sürüm seçimini açıklar.

## Kabul, sabitleme ve geri alma

```mermaid
flowchart TD
    C[Sunucu kaydı] --> V[Kapsam ve metin doğrulama]
    V --> L[Uygulama akış kilidi]
    L --> G[(Nesil ve değişmez sürüm özetleri)]
    G --> T[(Şablon sürümleri ve yayın geçmişi)]
    H1[Editör] --> L
    T --> D[Aktif izinleri keşfet]
    D --> A[Yeni istek]
    A --> I{Aynı niyet mi?}
    I -->|Evet| X[Önceki durum veya 409]
    I -->|Hayır| B[Yetki ve aktif sürüm]
    B --> P[(Şifreli iş ve içerik özeti)]
    P --> W{İşçinin nesli güncel mi?}
    W -->|Hayır| H[İşi almadan dur]
    W -->|Evet| E{Aynı izin ve sabit içerik var mı?}
    E -->|Aktif veya tüketiliyor| R[Metin ve HTML oluştur]
    E -->|Yok| F[Politika olayı]
    R --> S[Denemeyi kaydet ve sağlayıcıyı çağır]
```

1. [Kayıt](../../src/access/registry.ts) bilinmeyen alanları reddeder. [Katalog](../../src/messages/catalog.ts) gönderici, marka, dil ve sürüm eşleşmesini denetler. Alan adı karşılaştırması DNS sahiplik kanıtı sağlamaz. M3 ayrıca doğrular.
2. [Başlangıçta](../../src/main.ts) doğrulanmış kataloglu uygulama kaydı bellekte değişikliğe kapatılır. Hesaplanan özet süreç içinde yeniden kullanılır. Veritabanındaki güncel nesil ve özet her yeni kabul ve iş seçiminde denetlenir. [Etkinleştirme](../../src/storage/catalog.ts) uygulama akış kilidinde yapılır. İlk geçiş `queued`, `scheduled`, `retry_wait` veya `dispatching` durumunda pilot işi bulursa durur. Katalog, motor, gönderici, destek, hesap kökü ve rota özeti `hm_stream` üzerindedir. Marka ve ürün sürümlerinin ayrı özetleri `hm_catalog_revision` tablosunda kalır. Aynı kapsam ve sürüm adıyla değiştirilmiş dosya yeni nesille dahi etkinleşemez. İşlem hatası yeni satırları da geri alır.
3. [Kabul](../../src/storage/admission.ts) yetkili tekrarları yeni izin çözümlemesinden önce yanıtlar. Yeni bir gönderi için sunucu nesli güncel olmalıdır. İzinli içerik, iki çevirisi, seçilen dil, marka, motor sürümü ve kapsam özeti `hm_message.content_pin` alanına yazılır. Gönderici, destek, kök, rota ve şablonun kullanımdaki bağı ayrıca denetlenir. Özetler kişisel alanlar, kullanıcı değişkenleri veya içerik arşivi taşımaz.
4. [İşçi](../../src/storage/dispatch.ts) eski nesille iş seçemez. İzinli önceki sürüm korunuyorsa ilk içeriği üretir. Kaldırılan, değişen veya başka kapsama ait sürümle yeni bir deneme başlatmaz. [Son kontrolde](../../src/storage/store.ts) birleşik işçi de iptal kaydına bakar. Kontrolün tamamlanmasıyla dış çağrı arasında yapılan iptalin gönderimi durduracağı garanti edilemez. [Sağlayıcı kanıtı](../../src/storage/feedback.ts) yalnız taşıyıcı rotası, alıcı, deneme ve makbuzla ilişkilendirilir. Marka değişikliği eski kanıtı geçersiz kılmaz.
5. Yeniden başlatma ve geri dönüş için eski onaylı dosyaları ayrıca tutun. Özetlerden içerik üretilemez. Katalog izni için geri alma daha yüksek nesille eski onaylı içeriğin tekrar seçilmesidir. Kütüphanede önceki metin sürümü güncel işlem sırası ile yeniden yayımlanır. Her uygulamanın etkinleştirme işlemi ayrı tamamlanır. Birden çok uygulamanın topluca atomik yayını henüz desteklenmez.

**Kalan sınırlar.** `/v1` hâlâ her gönderen için tek açık anahtar ve sözleşme sürümü destekler. Aynı anda eski ve yeni metin sürümleri çalışabilir. Aynı sözleşmede birden çok adlandırılmış şablon olabilir. Özel parametre türü, görsel dosyası ve çoklu API sürümü desteklenmez. M2c kapanmadan önce [M2c-05, 07 ve 08](../roadmap/phases/02c-catalog/README.md) kanıtları gerekir.
