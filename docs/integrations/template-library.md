# Şablon kütüphanesi API’si

**0.7.0 · Yerel geliştirme.** [Yönetim OpenAPI](../../contracts/templates.openapi.yaml) taslakları, sürümleri ve önizlemeyi tanımlar. [Uygulama OpenAPI](../../contracts/openapi.yaml) yalnız gönderime açık seçenekleri sunar. [Personel panelinde](../runbooks/staff.md) `editor` hesabıyla gönderici, durum ve dile göre süzün. Bir kaynak seçip **Bu kaynaktan yeni şablon** ile başlayın. İki dilde konuyu ve gövdeyi düzenleyin. **API parametreleri** istekteki girdilerdir. Metne yalnız **Gövde belirteçleri** listesini ekleyin. Örneğin `validMinutes` gövdeye yazılmaz. `accountPage` için `billing` seçildiğinde bağlantıyı sistem `{{billingUrl}}` alanına yerleştirir. **Önizle** kaydetmeden sentetik değerlerle yalıtılmış HTML ve düz metin üretir. Kaydedilen taslağı yayınla karşılaştırın. Başka bir sürümü yayınlayarak geri dönebilirsiniz. `412` durumunda yerel metni koruyup tekrar karşılaştırın. Kayıt başarılı olup liste okunamazsa yalnız **Listeyi yenile** ile tekrar okuyun. Kapatma bekleyen gönderimleri geri çeker. Silme kimliği yeniden kullanıma açmaz.

## Portalda ürün ve marka

`pnpm demo:portal` ile **admin → Ürün seçin → Şablonlar** yolunu izleyin. `relavium / identity` giriş kodu, `uptimefinch / notifier` durum bildirimi örneğini içerir. API konsolu ile aynı veriyi kullanmak için `sample / backend` seçin. **Ürün değiştir** erişiminiz olan uygulamaları açar. Her kütüphane tek bir kurum, ürün, uygulama ve ortamla sınırlıdır. Bir şablonun kimliğini taşımak başka bir ürün adına gönderim izni vermez.

1. Ad, anahtar, marka veya gönderici ile arayın. Durum, dil ve gönderici filtrelerini kullanın. Etkin dil izni kalmayan kayıtta önizleme ve yayın kapalıdır. Son kayıt ile yayındaki sürüm farklı olabilir.
2. Kaynağı seçin. **Marka ve logo** altında izinli marka, harf veya katalog logosu ile dil eşleşmelerini kontrol edin. Marka değişikliği için ürün kataloğunun onaylı sürümünü güncelleyin. Serbest resim adresleri, izleme pikselleri ve HTML düzenleme yoktur.
3. Yeni kimlik için **Bu kaynaktan yeni şablon** seçin. Türkçe ve İngilizce sekmelerinde konu ve gövdeyi yazın. Bir belirteci seçmek metinde yerini gösterir veya eksikse imlece ekler. API parametrelerindeki tüm değerlerin gövdeye konması gerekmez. Şema ve zorunlu belirteçler ayrı gösterilir. Yayımlanmış sürüm varsa **Parametreler ve API sözleşmesi** altında seçili dilin `template` nesnesini örnek verilerle kopyalayabilirsiniz. Taslak metin bu örneği değiştirmez.
4. Dar ve geniş önizlemede konu, yalıtılmış HTML ve düz metni gözden geçirin. Örnek değerler sentetiktir. Kaydetme ve yayımlama ayrı işlemlerdir. Yayın öncesi sürümleri karşılaştırın. Kapatma ve silme etkilerini aşağıdaki yaşam döngüsüne göre değerlendirin.

## Başlangıç

`pnpm demo:ui` ile geçici PostgreSQL ve yerel API’yi açın. Terminalin verdiği `HC_EXPECTED_SCOPE` ve `HC_TEMPLATE_TOKEN_FILE` dışa aktarımlarını ikinci terminalde uygulayın. Editör anahtarını tarayıcıya, komut satırına veya kaynak dosyaya koymayın. API konsolu gönderim anahtarıyla çalışır. Bir saat sonunda demo ve geçici veriler silinir. Kalıcı geliştirme için [kurulum](../pilot.md) ve [geçiş](../runbooks/catalog.md) rehberlerini kullanın.

Eski kapsam başlığı şablon yönetiminde kabul edilmez. `X-HodeConnect-Expected-Scope` kullanın. Yönetim yalnız `development` ortamında, `sink` hedefli kataloglu uygulamada, tek izni `templates.manage` olan ayrı bir anahtarla çalışır. Her çağrıda `Authorization: Bearer …` ve tam `X-HodeConnect-Expected-Scope` zorunludur. Özel ağda iş yükü sertifikası da gerekir. Adres, marka, yetki, parametre şeması ve kapsam istekle değişmez.

## Kimlik ve sürüm

| Alan | Örnek | Anlamı |
| --- | --- | --- |
| `owner` | `hodetech/sample/backend/development` | Kimliği doğrulanan uygulama. Tüm aramalar bu kapsamdadır. |
| `base` | `sample-alerts-1` | Onaylı ürün revizyonu. Gönderici, dil, marka ve kopya sınırlarını belirler. |
| `id` | `custom.outage` | Kapsama özgü sabit şablon adı. Yeni ad `custom.` ve en fazla 48 karakterli küçük harfle başlayan harf, rakam, tire dizisinden oluşur. Varsayılanda `id = base`. |
| `definition.key` ve `definition.version` | `monitor-change` ve `1` | Gönderim sözleşmesi. Metin düzenlendiğinde aynı kalır. |
| `latest` ve `active` | `3` ve `2` | En son kaydedilen içerik 3, yeni gönderimlerde kullanılan içerik 2. Yayın yoksa `active` boş. |
| `revision` | `5` | Kayıt ve durum değişikliklerinde artan işlem sırası. Yazarken en son `ETag` değerini tırnaklarıyla `If-Match` olarak kullanın. |
| `locales` | `["en-US","tr-TR"]` | Kaynağın güncel dil izinleri. Liste boşsa yayımlanmış bir sürüm bile yeni gönderim alamaz. |

## İşlemler

Tüm yollar `/v1/template-library` altında. Başarılı işlemler `200` ve JSON döndürür. Yönetimde `Idempotency-Key` kullanılmaz. Gövdeli işlemler `application/json` ve en fazla 32 KiB kabul eder.

| İşlem | Yol sonu | Girdi ve sonuç |
| --- | --- | --- |
| GET | kök | Geçerli katalogdaki varsayılanlar ve kapsamın silinmemiş özel şablonları. Kaynak metin içermez. En fazla 64 silinmemiş özel şablon. |
| POST | kök | `id`, `base` ve `copy` ile sürüm 1 taslağını oluşturur. |
| GET | `/{id}` | Durum, sürüm numaraları ve `ETag`. |
| GET | `/{id}/versions/{version}` | İki dilde kaynak, motor, değişken şeması, belirteçler ve `allowCopies` sınırı. |
| GET | `/{id}/history` | Son 50 işlem. `nextBefore` doluysa `?before=…` ile önceki sayfayı okuyun. |
| POST | `/{id}/versions` | `If-Match` ve eksiksiz `{"copy":…}` ile yeni sürüm kaydeder. Mevcut yayın ve kapalı durum korunur. |
| POST | `/{id}/preview` | `version`, `locale` ve sentetik `variables` ile konu, metin, HTML ve amaç döner. İsteğe bağlı tam `copy` ile kaydetmeden deneyin. Kuyruk, alıcı ve teslimat yoktur. |
| POST | `/{id}/publish` | `If-Match` ve `{"version":2}` ile belirtilen sürümü yayınlar. Önceki sürüme dönmek veya kapalı şablonu açmak için aynı işlemi kullanın. |
| POST | `/{id}/disable` | `If-Match`, gövdesiz. Yeni kabulü durdurur. Henüz teslimata geçmemiş işleri kalıcı olarak geri çeker. |
| DELETE | `/{id}` | `If-Match`, gövdesiz. Yalnız taslak veya kapalı şablon silinir. Kimlik kullanıma kapatılır, geçmiş denetim ve kuyruk bağı için kalır. |

`definition.variables` istek alanlarının JSON Schema tanımıdır. Metin düzenleyicisi `definition.placeholders` listesini kullanır. İki dilin konu ve gövdesini birlikte kaydedin. Her belirteç gövdede tam bir kez yer alır. Konu sabittir. HTML, kullanıcı bağlantısı, kod çalıştırma ve serbest parametre tanımı yoktur. [Üç sözleşmenin farkları](catalog.md) geçerlidir. Gerçek kişi bilgilerini veya erişim kodlarını kaynaklara ve önizlemeye koymayın. HTML önizlemeyi betiksiz, dış ağ erişimsiz ve yalıtılmış bir çerçevede gösterin.

## Göndermeden deneme

Aşağıdaki örnek demo için yeni bir taslak oluşturup önizler. Anahtar yalnız bu işlemin belleğinde okunur. Aynı adla ikinci kayıt `409` döndürür.

```sh
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
const schemas = parse(readFileSync('contracts/templates.openapi.yaml', 'utf8')).components.schemas
const token = readFileSync(process.env.HC_TEMPLATE_TOKEN_FILE, 'utf8').trim()
async function post(path, body) {
  const response = await fetch('http://127.0.0.1:3100/v1/template-library' + path, {
    method: 'POST', redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      'X-HodeConnect-Expected-Scope': process.env.HC_EXPECTED_SCOPE,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })
  if (!response.ok) throw Error(String(response.status))
  return response.json()
}
const draft = await post('', schemas.Create.examples[0])
console.log(draft)
console.log(await post('/' + draft.id + '/preview', schemas.Preview.examples[0]))
JS
```

## Yayın ve gönderim

Yayın sonrasında gönderim anahtarıyla `GET /v1/templates` listesini yenileyin. Aynı sözleşme ve dilde birden fazla kayıt olabilir. Beklenen `owner`, tam `sender`, `key`, `version`, `locale` ve `content.id` değerlerini karşılaştırın. Seçtiğiniz satırın `sender` ve `content` nesnelerini aynen kullanın. [Gönderim örneğindeki](../../contracts/examples/alert-copies.json) `template` alanı için bir örnek aşağıdadır.

```json
{
  "key": "monitor-change",
  "version": 1,
  "content": {"id": "custom.outage", "version": 2},
  "locale": "tr-TR",
  "variables": {"monitor": "API", "state": "degraded", "incidentId": "inc_01"}
}
```

`content` gönderilmezse yalnız etkin varsayılan seçilir. `GET /v1/capabilities` bu varsayılanları listeler. Kapalı varsayılandan başka şablona kendiliğinden geçilmez. Aynı kaynaktan gelen özel şablonlar bağımsızdır. Tümünü durdurmak için [katalog iznini geri çekin](../runbooks/catalog.md). Bekleyen işler yayın değiştiğinde özgün sürümü kullanır. Kapatma sonrası tekrar yayın eski işleri canlandırmaz. Son kontrolden sonra başlayan dış çağrı geri alınamaz.

## Hata ve toparlanma

- `401/403` durumunda anahtarı, kapsamı, kaynak iznini ve sürümü karşılaştırın. Başka uygulamaya veya varsayılan metne geçmeyin.
- `404` erişilebilir kayıt veya sürüm bulunmadığını gösterir. `409` ad çakışması, dolu kapasite veya geçersiz durum geçişidir.
- `412` durumunda yerel metni koruyup güncel kaydı karşılaştırın. `428` için güncel `If-Match` gerekir. Bağlantı kesildiğinde sonucu geçmişten ve sürüm kaydından kontrol edin. Yazmayı yeni sıra numarası ile körlemesine tekrarlamayın.
- `422` için alanları, iki dili ve belirteçleri düzeltin. `429` yanıtındaki `Retry-After` süresine uyun. `503` veya belirsiz sonuçta önce durumu okuyun. Gönderimin [tekilleştirme kuralları](../integration.md) ayrıca geçerlidir.

## Denetim ve saklama

Geçmişteki `actor` işlemi yapan kimliğin tanımlayıcısıdır. Erişim anahtarı döndürülmez. Sürüm kaydı metni, değişken şemasını ve ürünün kopya sınırını korur. Güncel dil izinlerini `locales` alanından, geçerli gönderim seçeneklerini `GET /v1/templates` ile okuyun. Konu sabit metindir. Yalnız gövdedeki izinli yer tutucular değişken alır.

Kapsam başına silinmemiş 64 kimlik sınırı vardır. Her kayıt yeni tam sürüm oluşturur. Silme adı kalıcı olarak ayırır, geçmişi ve kaynak metni fiziksel olarak silmez. Sürümler ve silme kayıtları kendiliğinden temizlenmez. Gerçek veri eklemeyin. Kalıcı kullanım öncesinde büyümeyi ölçün, saklama ve imha için onay alın. [Sözleşme geçişi](../runbooks/catalog.md#sözleşme-değişikliği) sırasında eski kuyrukları koruyun.
