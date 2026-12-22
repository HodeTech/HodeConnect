# Ürün markası ve şablonuyla ilk gönderim

**M2c · geliştirme.** Yeni bir ürün, mevcut mesaj türlerinden biriyle çalışabiliyorsa yalnız [uygulama kaydına](../pilot.md) kendi kataloğunu ekler. Ürün sunucusu iş kuralını, alıcıyı ve dili seçer. HodeConnect markayı, metni, yetkiyi ve göndericiyi doğrular. Örnek adlar ve alan adları sentetiktir. Bir ürünün gerçek entegrasyonunu veya metin onayını göstermez.

## Şablonu bulma ve düzenleme

| İhtiyaç | Kaynak |
| --- | --- |
| Hangi uygulama kullanabilir? | Güvenilir `HC_REGISTRY` JSON dosyasında uygulamanın `catalog.scope` ve her `products[].owner` alanı aynı tam kapsamı taşır. Konsolda bu değer [örnek kayıtta](../../contracts/catalog/console.json) `hodetech/sample/backend/development` olarak tanımlıdır. |
| Metin nerede? | `catalog.products[].copy.tr-TR` ve `copy.en-US` içinde `subject` sabit konu, `body` yer tutuculu düz metindir. HTML ve düz metni [motor](../../src/messages/engine.ts) üretir. PostgreSQL ilk sürümü katalogdan alır. Düzenlemeler [şablon kütüphanesinde](template-library.md) yeni bir satır olarak saklanır. |
| Hangi alanlar gönderilir? | `GET /v1/templates` içindeki `variables.required` ve `variables.properties` doğrudan [OpenAPI](../../contracts/openapi.yaml) ile eşleşir. `key`, `version`, `locale` ve `sender` değerlerini beklenen sahiplikle karşılaştırın. |
| Gövdeye ne yazabilirim? | `placeholders` içindeki her belirteci tam bir kez çift süslü parantezle yazın. Girişte `{{code}}`, olayda `{{monitor}}`, `{{state}}`, `{{incidentId}}`, yenilemede `{{plan}}`, `{{renewalDate}}`, `{{billingUrl}}` kullanılır. `validMinutes` süre denetimidir. Ödeme bağlantısını sunucu üretir. |
| Hangi dil ve kopya izni? | `grants[]` marka ve metin sürümünü dil bazında bağlar. `active` yeni istek alır. `draining` yalnız sabitlenmiş işleri tamamlar. `allowCopies: true` yalnız onaylı izleme sürümüne yazılabilir. Varsayılan tek alıcıdır. |

**Metin düzenleme.** [Yönetim servisinde](template-library.md) `POST /v1/template-library/sample-alerts-1/versions` ile yeni bir taslak kaydedin. İki dilin önizlemesini kontrol edip sürüm numarasıyla yayınlayın. Sunucuyu yeniden başlatmanız gerekmez.

**Yeni katalog izni için dosya örneği.** Konsol profilinde `sample-alerts-1` kaydını `sample-alerts-2` adıyla çoğaltın. `owner` değerini koruyun. Türkçe `body` için `{{monitor}} durumu {{state}} olarak değişti. Olay {{incidentId}}.` yazın. İngilizce metni de inceleyin. Mevcut izni `draining` yapın. Aynı marka ve dillerle yeni sürümü işaret eden bir `active` izni ekleyin. `catalog.generation` değerini artırın. `template.version` aynı kalır. `pnpm catalog:preview` ile iki çıktıyı kontrol edin. Konsolu durdurup `pnpm demo:ui` ile yeni geçici oturum açın. **Şablonlar → Gönder** ile sürümü ve alanları doğrulayın.

Kalıcı ortamda [yayın ve geri dönüş adımlarını](../runbooks/catalog.md) izleyin. Gönderim anahtarıyla metin düzenlenemez. Serbest HTML kabul edilmez. Çalışırken düzenleme ayrı geliştirme anahtarıyla sınırlıdır. Yeni bir parametre türü veya iş anlamı eklemek [sürümlü sözleşme, motor ve uyumluluk testleri](onboarding.md) gerektirir.

## İki dilde önizleme

[Kurulum](../../README.md) sonrasında proje kökünde `pnpm catalog:preview` çalıştırın. [Araç](../../scripts/catalog-preview.mjs) ağ bağlantısı, çalışan API, Docker veya müşteri verisi gerektirmez. Yeni özel `.local/catalog-preview-…` dizininde her ürün ve dil için HTML ve düz metin verir. Dosyalar Git’e eklenmez. Araç [ürün örneklerini](../../contracts/catalog/examples.json) ve [konsol profilini](../../contracts/catalog/console.json) işler. Gerçek kayıt dosyasını bu örneklerin yerine koymayın.

| Geliştirme kaydı | API eşleşmesi | İstemci örneği | Beklenen sonuç |
| --- | --- | --- | --- |
| `relavium / identity` | `accounts / sign-in-code / 1` | [sign-in](../../contracts/examples/sign-in.json) | İki dilde kod, sentetik teslimat |
| `uptimefinch / notifier` | `alerts / monitor-change / 1` | [incident](../../contracts/examples/incident.json) | İzleme adı, durum ve olay kimliği, sentetik teslimat |
| `sample / billing` | `billing / renewal-reminder / 2` | [renewal](../../contracts/examples/renewal.json) | Sabit ödeme hedefi, zamanlanmış işin iptali |

[UptimeFinch adayı](monitoring.md) ikinci katalog neslini kullanır. İki dilde HTML ve metinde marka, izleme adı, durum ve olay kodunu karşılaştırın. HTML biçimlendirmesi kaldırıldığında aynı bilgi aynı sırada kalmalıdır. [Yayın provası](../runbooks/catalog.md) üç durumun iki dildeki çıktısını ayrı doğrular. Bağımsız [üçüncü ürün profili](../../contracts/catalog/third.json) yalnız testte kullanılır.

## Gerçek HTTP ve geçici PostgreSQL ile deneme

1. Docker açıkken ilk terminalde `pnpm demo:catalog uptimefinch` çalıştırın. Komut yerel `sink` kullanır. Başka bir demo 3100 portunu kullanıyorsa önce onu durdurun.
2. Yalnızca bu sürecin yazdığı `export HC_EXPECTED_SCOPE=… HC_TOKEN_FILE=…` satırını ikinci terminalde çalıştırın. Kapsam `hodetech/uptimefinch/notifier/development` olmalıdır. Dosya içeriğini kopyalamayın.
3. İkinci terminalde `node scripts/example.mjs incident` çalıştırın. [İstemci](../../scripts/example.mjs) yetenekleri okur, zamanları yeniler, aynı niyeti iki kez gönderir, kimliklerin eşleştiğini ve teslimat olayının görüldüğünü doğrular. Beklenen son satır `incident verified delivered`.
4. İlk terminalde Ctrl+C ile geçici ortamı kapatın. İkinci terminalde `unset HC_TOKEN_FILE HC_EXPECTED_SCOPE` çalıştırın. Diğer eşleşmeler için ayrı ayrı `pnpm demo:catalog relavium` ile `sign-in` ve `pnpm demo:catalog sample` ile `renewal` deneyin. Her başlatmada yeni satırı aktarın. Kapsam değişkeni yoksa istemci genel demonun `hodetech/sample/backend/development` kapsamını bekler. Demo tek anahtarla okur ve yazar. Üründe [olay okuyucusunu](events.md) ayrı yetkilendirin.

## Ürün sunucusu sözleşmesi

- Hizmet kaydında kuruluş, proje, uygulama ve ortamı kalıcı seçin. Sunucuda `catalog.scope` bu dört alanla birebir eşleşmelidir. [Katalog alanları](../engineering/catalog.md) ve [yayın prosedürü](../runbooks/catalog.md) platform ekibinin sorumluluğundadır.
- `GET /v1/capabilities` yanıtında kapsam, `messages.write` ve `templates[]` içindeki `sender`, `key`, `version` ve `locales` değerlerini denetleyin. Örneğin izleme uygulaması yalnızca `alerts / monitor-change / 1` ve izinli dilleri görür. Liste boşsa yeni gönderim yapmayın. `draining` sürümleri keşifte görünmez.
- `POST /v1/messages` için [mevcut başlık ve alanları](../integration.md) kullanın. `Idempotency-Key` aynı iş olayı ve sıralı alıcı kümesi için sabit kalır. [Kopya kurallarına](../integration.md#uygulama-ve-kopyalar) uyun. Marka, içerik sürümü, renk, HTML, konu, bağlantı ya da rota eklemeyin. `template.version` değişken sözleşmesinin sürümüdür. Metin düzeltmesi bu sayıyı değiştirmez.
- `202` yanıtındaki `id`, `state`, `revision` ve zamanları saklayın. `revision` durum güncelleme sırasıdır. Aynı anahtar ve gövde sonraki katalog neslinde de saklanan kaydı döndürür. Yeni gönderi oluşturmaz. [Durum ve olaylar](events.md) üzerinden takip edin.
- Kullanım amacı veya zorunlu veri değiştiğinde yeni API sözleşmesi gerekir. Örneğin tutar içeren yenileme bildirimi için mevcut v2 uygun değildir. Serbest metin alanına tutar veya URL yerleştirmeyin.

| Sonuç | Ürün sunucusunun yapacağı işlem |
| --- | --- |
| `401` veya `403` | Anahtar, kapsam, şablon ve dil izinlerini denetleyin. Başka ürünün kimliğiyle denemeyin. |
| `409` | Aynı niyet için farklı gövdeyi araştırın. Önceki isteği ve ürün kaydını uzlaştırın. |
| `422` | İstek şeması ve süreleri düzeltin. Bilinmeyen bir marka veya içerik alanı kabul edilmez. |
| `429` veya `503` | Varsa `Retry-After` ve ürün son tarihini gözetin. Gönderimi aynı gövde ve anahtarla, okumayı aynı imleç ve sorguyla, iptali aynı kimlikle gövdesiz ve anahtarsız yineleyin. Deneme sayısını sınırlayın. Sürekli `503` için platform ekibi nesil uyumunu ve duraklatmayı kontrol etsin. |
| `failed` ve `policy` olayı | Yayın ve izin değişikliğini araştırın. Yeni markayla otomatik tekrar göndermeyin. |
| `unknown` | [Kuyruk ve işçi rehberindeki](../engineering/queue-worker.md) uzlaştırma adımını izleyin. Sağlayıcıya doğrudan ikinci çağrı yapmayın. |

İlk canlı ürün için [M2c çıkış kanıtı](../roadmap/phases/02c-catalog/README.md), M3 ve [M4 ürün doğrulaması](../roadmap/phases/04-rollout/README.md) gereklidir.

İzin kaldırıldığında bekleyen iş o izni kalıcı olarak kaybeder. Aynı metni daha yüksek nesilde yeniden yetkilendirmek bekleyen eski niyetleri açmaz. Geçerli yeni bir iş kararı varsa ürün kendi çıkış tablosunda yeni niyet oluşturur. Belirsiz sonuç için bunu otomatik yapmayın.
