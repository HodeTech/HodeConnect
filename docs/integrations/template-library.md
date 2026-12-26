# Bir uygulama için e-posta şablonu oluşturma

[Ürün entegrasyonu](product.md) · [Şablon yönetimi OpenAPI](../../contracts/templates.openapi.yaml) · [Gönderim OpenAPI](../../contracts/openapi.yaml) · [Katalog](catalog.md)

**0.7.0 · 26 Aralık 2026** · Bu rehberde `sample / backend` uygulaması için Türkçe ve İngilizce bir hizmet uyarısı hazırlayıp önizleyecek, yayımlayacak ve gönderim isteğinde seçeceksin. Panel ve API aynı işi yapmanın iki yoludur. Örnekler geçici geliştirme ortamındadır.

**API sürümü.** Bu örnekler REST v1 içindir. Kendi parametrelerinizi, dillerinizi ve bağımsız sözleşmelerinizi tanımlamak için [v2 şablon akışını](v2.md#isteğe-bağlı-şablonlar) inceleyin. v2 doğrudan içerik yolunda katalog gerekmez.

## Hangi yolu seçmeliyim?

| İhtiyaç | İzlenecek yol |
| --- | --- |
| Onaylı şablonu kullanmak | Ürün sunucusunda `messages.write` ile `GET /v1/templates` çağır. Doğru sahip, profil, sözleşme, dil ve içerik sürümünü seç. Editör yetkisi gerekmez |
| Mevcut alanlarla farklı metin hazırlamak | Yetkili editör portalda **Bu kaynaktan yeni şablon** ile bağımsız bir `custom.*` kimliği açar. Otomasyon için ayrı bir geliştirme aracı aşağıdaki yönetim API’sini kullanabilir |
| Aynı şablonun metnini düzeltmek | Mevcut kimliğe **Yeni sürüm kaydet**, karşılaştır, ardından seçtiğin sürümü yayınla. Yeni kimlik gerekmiyor |
| Logo, renk, gönderen adresi veya dil iznini değiştirmek | [Ürün kataloğu ve yetkiler](catalog.md) için platforma başvur. İçerik düzenleme bunları değiştirmez |
| Davet, kurtarma, makbuz gibi yeni amaç, yeni değişken veya desteklenmeyen dil | [Uygulama kaydı](onboarding.md) üzerinden yeni sözleşme iste. İhtiyaç listesini aşağıda bulabilirsin |

**Yetki sınırı.** Kütüphane yalnız `development` + `sink` + katalog koşullarını sağlayan uygulamalarda düzenlenir. API anahtarının tek hakkı `templates.manage` olmalı. Ürün işçisine bu anahtarı verme. Editör anahtarıyla mesaj gönderilmez ve `GET /v1/templates` okunmaz. Portalı kullanan kişi personel oturumuyla çalışır. API anahtarları sunucuda kalır. Üretimde panel erişimi şablon yazma izni sağlamaz.

## Portalda ürün ve marka

1. HodeConnect deposunun kökünde [yerel gereksinimleri](../../README.md#ilk-gönderim) hazırla. `pnpm demo:portal` çalıştır. Terminalde yazan **personel portalı** adresini aç ve [sentetik giriş](../runbooks/staff.md#yalıtılmış-panel-denemesi) ile `admin` hesabını seç. Yetkili `editor` da kendi kapsamını düzenleyebilir.
2. **Ürün seçin → sample / backend → Şablonlar** yolunu izle. Kapsam `hodetech/sample/backend/development` olmalı. Gönderici filtresinden `alerts` seç, `sample-alerts-1` kaydını aç. **Marka ve logo**, dil izinleri ve **Yayında / Son kayıt** değerlerini kontrol et. Farklı üründe çalışıyorsan **Ürün değiştir** ile o ürünün kendi kaynağına geç. Başka bir kapsamın `base` değerini kopyalama.
3. **Bu kaynaktan yeni şablon** düğmesine bas ve `custom.outage` yaz. Türkçe ve İngilizce sekmelerine aşağıdaki örneğin konu ve gövde alanlarını gir. **API parametreleri** istek verilerini, **Gövde belirteçleri** metinde kullanacağın yerleri gösterir. Bir belirtece tıklayınca editör mevcut yeri bulur veya eksikse imlece ekler.
4. **Önizle** ile her iki dili, dar ve geniş görünümü, konu ve düz metni denetle. Bu işlem kayıt veya gönderim yapmaz. **Taslak oluştur** ile kaydet. Onay ekranında gösterilen tam kapsamı ve gerekçe için iş kaydını gir. Bu aşamada taslak henüz gönderim listesinde görünmez.
5. Düzenleme gerekiyorsa **Yeni sürüm kaydet** ile devam et. **Sürüm** alanından istediğin numarayı seç. **Yayınla / geri dön** ile metni karşılaştırıp işlemi onayla. İlk taslağı doğrudan yayımladıysan sürüm `1` olur. Aşağıdaki API örneği önce bir düzeltme yaparak `2` numaralı sürümü yayınlar.
6. **Parametreler ve API sözleşmesi** bölümünden seçili dildeki yayının `template` örneğini kopyalayabilirsin. Ürün istemcisi kendi keşif sonucunu doğrulamalı. `sample / backend` için aynı portal oturumunun API konsolunda şablon listesini yenile. Üretime ait adres, alıcı veya gerçek giriş kodu kullanma.

## Metin ve değişkenler

| Sözleşme | Üründen gelen `variables` örneği | Her dilin gövdesinde birer kez bulunacak belirteçler |
| --- | --- | --- |
| `accounts / sign-in-code / 1` | `{"code":"012345","validMinutes":5}` | `{{code}}`. `validMinutes` süre kontrolünde kullanılır |
| `alerts / monitor-change / 1` | `{"monitor":"API","state":"degraded","incidentId":"inc_01"}` | `{{monitor}}`, `{{state}}`, `{{incidentId}}` |
| `billing / renewal-reminder / 2` | `{"plan":"Standard","renewalDate":"2027-02-05","accountPage":"billing"}` | `{{plan}}`, `{{renewalDate}}`, `{{billingUrl}}`. Bağlantıyı HodeConnect üretir |

- Her kayıtta `tr-TR` ve `en-US` için eksiksiz `subject` ve `body` gerekir. Yayın ve gönderim ayrıca kaynağın güncel dil iznine bağlıdır.
- Konu sabit, 1–120 karakterdir. Gövde 1–1000 karakterlik tek satır düz metindir. Başta ve sonda boşluk, satır sonu, HTML, adres, serbest bağlantı veya betik yazma. Konuda süslü parantez kullanma. [Metin motoru](../../src/messages/engine.ts) bunlara ek olarak bağlantı benzeri dizileri de denetler.
- Belirteçler büyük ve küçük harfe duyarlıdır. `{{monitor}}` geçerlidir. `{{ monitor }}`, `{{url}}`, eksik veya yinelenmiş bir belirteç reddedilir. `definition.variables` alanıyla istek verilerini, `definition.placeholders` ile gövdeyi kontrol et.
- [PostgreSQL](../../db/008.sql) her sürümü `hm_template_version` tablosunda kapsam, kimlik, temel kayıt ve sürümle tutar. `definition` içinde iki dilin kaynak metni, motor, sözleşme, şema, belirteçler ve kopya izni vardır. `hm_template_change` durum geçmişini saklar. HTML ve düz metin önizleme veya teslimat sırasında üretilir. Ürün bu tablolara doğrudan yazmaz.

## Başlangıç

Panel örneğinden bağımsız bir deneme için ilk terminalde `pnpm demo:ui` çalıştır. Yerel API `http://127.0.0.1:3100` üzerinde hazır olduğunda ikinci terminalde yine HodeConnect kökünde ol. İlk terminalde yazılan iki `export` satırını uygula. `HC_TEMPLATE_TOKEN_FILE` editör dosyası, `HC_TOKEN_FILE` gönderim dosyası, `HC_EXPECTED_SCOPE` beklenen uygulamadır. Bunlar geçici dosya yolları ve kapsam bilgisidir. Dosya içeriğini kopyalama. `pnpm demo` katalog içermez. `pnpm demo:portal` personel ekranı içindir.

API çağrılarında `Authorization: Bearer <editör-anahtarı>` ve `X-HodeConnect-Expected-Scope: hodetech/sample/backend/development` zorunludur. Gerçek bir özel geliştirme kurulumunda [mTLS şartları](network.md) da geçerlidir. Eski kapsam başlığını kullanma. Gizli değerleri tarayıcıya, kabuk geçmişine veya Git’e koyma.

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
| DELETE | `/{id}` | `If-Match`, gövdesiz. Yalnız taslak veya kapalı şablon silinir. Aynı kimlik yeniden kullanılamaz. Kaynak ve geçmiş içeride korunur. API’den bu kimliğin geçmişi ve sürümleri de artık okunamaz. |

`definition.variables` istek alanlarının JSON Schema tanımıdır. Metin düzenleyicisi `definition.placeholders` listesini kullanır. İki dilin konu ve gövdesini birlikte kaydedin. Her belirteç gövdede tam bir kez yer alır. Konu, o içerik sürümü ve dil için sabittir. HTML, kullanıcı bağlantısı, kod çalıştırma ve serbest parametre tanımı yoktur. [Üç sözleşmenin farkları](catalog.md) geçerlidir. Gerçek kişi bilgilerini veya erişim kodlarını kaynaklara ve önizlemeye koymayın. HTML önizlemeyi betiksiz, dış ağ erişimsiz ve yalıtılmış bir çerçevede gösterin.

## Göndermeden deneme

Aşağıdaki `POST /v1/template-library` gövdesi [OpenAPI’deki Create örneği](../../contracts/templates.openapi.yaml) ile aynıdır. Tam istek dizisini otomatik deneyeceksen JSON’u ayrıca gönderme.

```json
{
  "id": "custom.outage",
  "base": "sample-alerts-1",
  "copy": {
    "tr-TR": {
      "subject": "Hizmet uyarısı",
      "body": "{{monitor}} durumu {{state}}. Kayıt {{incidentId}}."
    },
    "en-US": {
      "subject": "Service alert",
      "body": "{{monitor}} status is {{state}}. Record {{incidentId}}."
    }
  }
}
```

### Elle veya başka bir dilde uygulama sırası

| Adım | İstek | Beklenen sonuç |
| --- | --- | --- |
| 1. Kaynağı bul | `GET /v1/template-library` ve `GET /v1/template-library/sample-alerts-1/versions/1` | Doğru `owner`, izinli diller, `definition.key`, şema ve belirteçler. Kaynak yoksa o ürüne ait bir temel kayıt iste |
| 2. Oluştur | `POST /v1/template-library` ve yukarıdaki gövde | `state=draft`, `latest=1`, `active=null`, `ETag: "1"` |
| 3. Önizle | `POST /v1/template-library/custom.outage/preview` ile `{"version":1,"locale":"tr-TR","variables":{"monitor":"API","state":"degraded","incidentId":"inc_01"}}` | `subject`, `text`, `html`, `purpose`. İngilizce için `en-US` ile tekrarla. Kaydetmeden değişiklik denemek için tam `copy` ekle |
| 4. Düzelt | `POST /v1/template-library/custom.outage/versions` ile `If-Match: "1"` ve sadece iki dili içeren `{"copy":…}` | `latest=2`, `active=null`, `ETag: "2"`. Kaydedilen 2. sürümü iki dilde yeniden önizle |
| 5. Yayınla | `POST /v1/template-library/custom.outage/publish` ile `If-Match: "2"` ve `{"version":2}` | `state=published`, `latest=2`, `active=2`, `revision=3` |
| 6. Üründe doğrula | Bu kez `messages.write` ile `GET /v1/templates` | `content.id=custom.outage` ve `content.version=2`. Aynı satırdaki `version=1` değişken sözleşmesidir |

Tablodaki `ETag` değerleri sıfırdan başlayan bu akışa özgüdür. Her değişiklikte sunucunun döndürdüğü güncel etiketi tırnaklarıyla kullan. `latest` veya `active` üzerinden hesaplama. `GET /{id}/versions/{version}` kaynak sürümünü okur. Yazma öncesi güncel etiketi almak için `GET /v1/template-library/{id}` kullan.

### Çalıştırılabilir yerel örnek

İkinci terminalde bir kez çalıştır. Bu örnek OpenAPI örneklerini okur, ayrı bir kimlik oluşturarak 1. ve 2. sürümleri önizler, 2. sürümü **yalnız geçici katalogda** yayımlar ve yazıcıyla keşfeder. Mesaj oluşturmaz. Aynı oturumda ikinci kez çalıştırırsan mevcut kaydın üzerine yazmak yerine `409` alırsın.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { protectedFile } from './dist/src/access/tls.js'
import { createMailClient } from './dist/scripts/integration/email.js'

const origin = 'http://127.0.0.1:3100'
const scope = process.env.HC_EXPECTED_SCOPE
assert.equal(scope, 'hodetech/sample/backend/development')
const secret = path => protectedFile(path, 256).toString().trim()
const editor = secret(process.env.HC_TEMPLATE_TOKEN_FILE)
const writer = createMailClient({ origin, scope, token: secret(process.env.HC_TOKEN_FILE) })
const schemas = parse(readFileSync('contracts/templates.openapi.yaml', 'utf8')).components.schemas
const draft = schemas.Create.examples[0]
const { variables } = schemas.Preview.examples[0]
const path = '/' + draft.id

async function library(suffix, body, etag) {
  const res = await fetch(origin + '/v1/template-library' + suffix, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: 'Bearer ' + editor,
      'X-HodeConnect-Expected-Scope': scope,
      ...(body && { 'Content-Type': 'application/json' }),
      ...(etag && { 'If-Match': etag })
    },
    body: body && JSON.stringify(body)
  })
  if (res.status !== 200) throw Error('Template HTTP ' + res.status)
  return { data: await res.json(), etag: res.headers.get('etag') }
}
async function preview(version, copy) {
  for (const locale of ['tr-TR', 'en-US']) {
    const { data } = await library(path + '/preview', { version, locale, variables })
    assert.equal(data.subject, copy[locale].subject)
    assert.ok(data.text.includes(variables.monitor) && data.html.includes(variables.monitor))
    console.log(version, locale, data.subject)
  }
}
const { data: catalog } = await library('')
assert.ok(catalog.items.some(t => t.owner === scope && t.id === draft.base &&
  t.locales.includes('tr-TR') && t.locales.includes('en-US')))
const { data: base } = await library('/' + draft.base + '/versions/1')
assert.equal(base.definition.key, 'monitor-change')
const first = await library('', draft)
assert.ok(first.etag && first.data.state === 'draft' && first.data.active === null)
await preview(1, draft.copy)
const copy = structuredClone(draft.copy)
copy['tr-TR'].subject = 'Hizmet durumu değişti'
copy['en-US'].subject = 'Service status changed'
const second = await library(path + '/versions', { copy }, first.etag)
assert.ok(second.etag && second.data.latest === 2 && second.data.active === null)
await preview(2, copy)
const published = await library(path + '/publish', { version: 2 }, second.etag)
assert.equal(published.data.active, 2)
for (const locale of ['tr-TR', 'en-US']) {
  const t = await writer.template('alerts', 'monitor-change', 1, locale, draft.id)
  assert.equal(t.content.version, 2)
  console.log(locale, t.content.id, t.content.version)
}
JS
```

Son iki satır `tr-TR custom.outage 2` ve `en-US custom.outage 2` olmalı. Aynı oturumda `export HC_MAIL_ORIGIN=http://127.0.0.1:3100` ve `unset HC_MAIL_TLS_DIR` sonrasında `pnpm mail:check alerts monitor-change 1 tr-TR custom.outage` ile yayını tekrar doğrulayabilirsin. İçerik kimliğini atlarsan kontrol aracı varsayılanı seçer. Oturum sonunda ilk terminali Ctrl+C ile kapat ve ikincide `unset HC_EXPECTED_SCOPE HC_TEMPLATE_TOKEN_FILE HC_TOKEN_FILE HC_MAIL_ORIGIN` çalıştır.

## Yayın ve gönderim

Ürün sunucusunda `GET /v1/templates` yanıtını yenile. Beklenen `owner`, `sender`, `key`, `version`, `locale` ve `content.id` ile tek satır seç. Onaylı `content.version` ile karşılaştır. [Gönderim isteğinin](product.md) `sender` alanını aynı kayıttan oluştur. `senderAddresses` varsa izinli adreslerden birini `sender.address` içine ekle. [Örnek seçim kodu](email.md#aynı-profilden-birden-çok-adres) tek ve çok adresli profilleri ayırır.

Bu örnekte gövdenin yalnız `template` alanı aşağıdaki gibidir. Üst düzey `sender` için `hodetech/sample/backend/development` kapsamının `alerts` profilini kullan. `to`, yeni `expiresAt` ve tekilleştirme anahtarını [ürün kurallarıyla](product.md) belirle. Gövdeye `copy`, `subject`, HTML veya `owner` ekleme.

```json
{
  "key": "monitor-change",
  "version": 1,
  "content": {"id": "custom.outage", "version": 2},
  "locale": "tr-TR",
  "variables": {"monitor": "API", "state": "degraded", "incidentId": "inc_01"}
}
```

`content` gönderilmezse yalnız etkin varsayılan seçilir. `GET /v1/capabilities` bir özettir. Özel yayını `GET /v1/templates` ile doğrula. Kapalı varsayılandan başka şablona kendiliğinden geçilmez. Aynı kaynaktan gelen özel şablonlar bağımsızdır. Tümünü durdurmak için [katalog iznini geri çekin](../runbooks/catalog.md). Bekleyen işler yayın değiştiğinde özgün sürümü kullanır. Kapatma sonrası tekrar yayın eski işleri canlandırmaz. Son kontrolden sonra başlayan dış çağrı geri alınamaz.

## Üretime geçiş ve yeni şablon talebi

Geliştirme veritabanındaki `custom.outage` ve içerik sürümü `2` kendi ortamına aittir. [Kaynak denetimi](../../src/messages/library.ts) düzenlemeye kapalı ortamlarda yalnız katalogdan alınan `id = base` ve içerik sürümü `1` olan kaynağı kabul eder. Panelde **Yayınla** düğmesine basmak geliştirme metnini başka ortama kopyalamaz.

1. Ürün ekibi [teslim formuna](template.md) amaç, alıcı, gönderici profili, iki dilde metin, değişkenlerin kaynağı ve sınırları, örnek değerler, son geçerlilik, kopya ve yanıt gereksinimini ekler. İki dil için onaylı sürümü `GET /v1/template-library/{id}/versions/{version}` ile okuyup `definition.copy` metnini incelemeye sunabilir. Kişisel veri veya anahtar paylaşma.
2. Yeni bir iş amacı, dil veya değişken gerekiyorsa HodeConnect ekibi [sözleşme sürecini](onboarding.md) yürütür. Örneğin `renewal-reminder` v2’ye `expectedUsd` eklenemez. Yeni alan ancak yeni bir sözleşme tanımlanıp yayımlandıktan sonra kullanılabilir. Ürünün gerekli alanı serbest metne gömmemesi gerekir.
3. Aynı sözleşmede yeni metin için platform hedef kapsamda yeni katalog revizyonunu, marka ve dil izinlerini, göndericileri ve onaylı sürümü hazırlar. [Katalog geçişinde](../runbooks/catalog.md) eski bekleyen işleri ve geri alma yolunu korur. Geliştirme veritabanını üretime taşıma. Üretimde aynı profil ve dil için eşzamanlı bağımsız `custom.*` seçenekleri varsayma.
4. Ürün sunucusu [özel bağlantı kabulünden](network.md) sonra **hedef ortamın** `GET /v1/templates` çıktısından yeni kimlik ve içerik sürümünü doğrular. Örneğin değişken sözleşmesi `1` kalırken yeni katalog revizyonunun ilk içeriği de `1` olabilir. Beklenen yayın bulunmazsa gönderimi kapalı tut. Ürün onayı ve sağlayıcı kabulünü ayrıca kaydet.

## Hata ve toparlanma

- `401/403` durumunda anahtarı, kapsamı, kaynak iznini ve sürümü karşılaştırın. Başka uygulamaya veya varsayılan metne geçmeyin.
- `404` erişilebilir kayıt veya sürüm bulunmadığını gösterir. `409` ad çakışması, dolu kapasite veya geçersiz durum geçişidir.
- `412` durumunda yerel metni koruyup güncel kaydı karşılaştırın. `428` için güncel `If-Match` gerekir. Bağlantı kesildiğinde sonucu geçmişten ve sürüm kaydından kontrol edin. Yazmayı yeni sıra numarası ile körlemesine tekrarlamayın.
- `422` için alanları, iki dili ve belirteçleri düzeltin. `429` yanıtındaki `Retry-After` süresine uyun. `503` veya belirsiz sonuçta önce durumu okuyun. Gönderimin [tekilleştirme kuralları](../integration.md) ayrıca geçerlidir.

## Denetim ve saklama

Geçmişteki `actor` işlemi yapan kimliğin tanımlayıcısıdır. Erişim anahtarı döndürülmez. Sürüm kaydı metni, değişken şemasını ve ürünün kopya sınırını korur. Güncel dil izinlerini `locales` alanından, geçerli gönderim seçeneklerini `GET /v1/templates` ile okuyun. Konu sabit metindir. Yalnız gövdedeki izinli yer tutucular değişken alır.

Kapsam başına silinmemiş 64 özel kimlik sınırı vardır. Her kayıt yeni tam sürüm oluşturur. Silme adı kalıcı olarak ayırır, geçmişi ve kaynak metni fiziksel olarak silmez. Sürümler ve silme kayıtları kendiliğinden temizlenmez. Gerçek veri eklemeyin. Kalıcı kullanım öncesinde büyümeyi ölçün, saklama ve imha için onay alın. [Sözleşme geçişi](../runbooks/catalog.md#sözleşme-değişikliği) sırasında eski kuyrukları koruyun.
