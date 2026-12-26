# Bir uygulamadan e-posta gönderme

Bu rehber REST v1 içindir. Şablonsuz gönderim ve özel parametreli tasarımlar için [v2 rehberini](v2.md) izleyin.

[Ürün deposu için başlangıç](product.md) · [Özel ağ ve güvenli erişim](network.md)

**HodeConnect 0.7.0 · 26 Aralık 2026** · [OpenAPI 3.1](../../contracts/openapi.yaml) · [Node.js istemcisi](../../scripts/integration/email.ts) · [Çalışan entegrasyon testi](../../test/integration.test.ts) · [Ürün kaydı](onboarding.md)

Uygulama sunucusu bildirimin amacını, alıcısını, dilini ve son geçerlilik zamanını belirler. HodeConnect izinli gönderen adreslerini, içerik sürümünü, kotayı, sağlayıcıya teslimi ve geri bildirimi yönetir. Ürün yalnız özel HTTP API’sine bağlanır. Sağlayıcı hesabı, personel oturumu, doğrudan veritabanı bağlantısı veya sağlayıcı kuyruk erişimi almaz.

**Kapsam** · REST v1 e-posta işlemleri için dil bağımsız istemci kuralları ve çalıştırılabilir Node.js örnekleri. [Hata yönetimi](operations.md), [ölçüm ve alarmlar](observability.md) ve [şablon oluşturma](template-library.md) bu akışın parçalarıdır. Tüm demo değerlerini kendi ortamınızın onaylı karşılıklarıyla değiştirin.

## 1. İlk mesajı izleyin

[Kurulum](../../README.md#ilk-gönderim) için Node.js 22.18+, pnpm 12.18, Docker, Python 3 ve OpenSSL kullanın. Komutları depo kökünde çalıştırın. Üç denemede de dış sağlayıcı veya gerçek adres gerekmez.

| Amaç | Komut | Başarı ölçütü |
| --- | --- | --- |
| Protokolü otomatik sınama | `pnpm test:integration` | v1 örnekleri, v2 istemcileri, ayrı TLS sertifikaları, gönderim, tekrar, durum, iptal ve olay testleri geçer. İşlem bitince test verisi kaldırılır. |
| Konsol ve personel deneyimi | `pnpm demo:portal` | [Konsol](http://127.0.0.1:3141/) ve [portal](https://127.0.0.1:3143/) aynı geçici veritabanını kullanır. `admin` ile konsol mesajları için `sample / backend` seçin. |
| Ürünün kendi sunucusunu bağlama | `pnpm demo:ui` | `http://127.0.0.1:3100` altında `sample / backend` kataloğu açılır. Bu örneği portal demosundan ayrı çalıştırın. |

**Tarayıcı denemesi.** Tablodaki portlar varsayılandır. Port doluysa aynı terminalde yazan iki adresi kullanın. İkinci demoyu ayrı tarayıcı profilinde açın. Konsolda **Mesaj gönder** bölümünde örneği gönderin. `202` yanıtındaki `msg_…` değerini alın. Portalda [sentetik giriş](../runbooks/staff.md#yalıtılmış-panel-denemesi) ile `support` rolünü seçin. **Mesaj takibi** alanına tam kimliği yapıştırın. **Durumu getir** ile durumu ve geçmişi kontrol edin. `operations` ile **Teslimat** ve **Uygulamalar**, `editor` ile **Şablonlar** açılır. Rol değiştirmek için çıkış yapın veya başka tarayıcı profili kullanın. Geçici sertifika yalnız bu demo içindir.

**Ürün denemesi.** `pnpm demo:ui` açıkken ikinci terminalde ilk terminalin ürettiği `HC_EXPECTED_SCOPE` ve `HC_TOKEN_FILE` dışa aktarma satırını çalıştırın. Gönderim için `HC_TEMPLATE_TOKEN_FILE` kullanmayın. Yeni terminalde önce yalnız keşif, sonra sentetik mesaj için aşağıdaki komutları çalıştırın.

~~~sh
unset HC_MAIL_TLS_DIR
export HC_MAIL_ORIGIN=http://127.0.0.1:3100
pnpm mail:check alerts monitor-change 1 en-US sample-alerts-1
node scripts/example.mjs incident
~~~

`mail:check` yalnız yetkileri ve şablonları okur. Beklenen içerik seçilemiyorsa başarısız çıkar. Son komut mesajı aynı anahtarla tekrarlar, tek kimlik ve `delivered` olayı bekler. `Ctrl+C` geçici ortamı kaldırır. Aynı demo oturumunda üç senaryoyu da deneyebilirsiniz. Her yeniden başlatmada yeni dosya yollarını kullanın.

| Kullanım | `pnpm mail:check` parametreleri | `node scripts/example.mjs` parametresi |
| --- | --- | --- |
| [Giriş kodu](identity.md) | `accounts sign-in-code 1 tr-TR sample-accounts-1` | `sign-in` |
| [Durum bildirimi](monitoring.md) | `alerts monitor-change 1 en-US sample-alerts-1` | `incident` |
| [Yenileme hatırlatması](billing.md) | `billing renewal-reminder 2 en-US sample-billing-1` | `renewal` |

`scripts/example.mjs` yalnız yerel HTTP demosunda varsayılan yayını seçer. Özel içerik için [yayımlanmış sürümü kimliğiyle seçin](template-library.md). Üretimde uygulama kendi kimliklerini, sürelerini ve iş kurallarını kullanır.

## 2. Kimlik, ağ ve yetkiler

Ürün sahibi [kayıt formunda](template.md) teknik sorumlu, izin kaynağı, gönderici, yanıt adresi, dil, veri sınıfı, trafik, süre, bütçe ve alternatif kanalı kaydeder. Platform ekibi her uygulama ve ortam için ayrı [kayıt ve rota](catalog.md) hazırlar. İzinler süreli ve sunucuya özeldir. Tarayıcı, telefon uygulaması ve kullanıcının gönderdiği JSON, kapsamın kaynağı olamaz.

| İstemci ayarı | Değer ve kontrol |
| --- | --- |
| `HC_MAIL_ORIGIN` | Özel API’nin tam kökeni, örneğin `https://api.dev.example.org`. Yol, `/v1`, sorgu ve kullanıcı bilgisi eklemeyin. Düz HTTP yalnız `127.0.0.1` üzerindeki development demosuna ayrılmıştır. |
| `HC_EXPECTED_SCOPE` | `organization/project/application/environment`. Ürünün dağıtım ayarından alın. Her istekte `X-HodeConnect-Expected-Scope` ile gönderin. Üretimde zorunludur. Sunucunun döndürdüğü değerle ayarı otomatik değiştirmeyin. |
| `HC_TOKEN_FILE` | Salt okunur, uygulamaya ait `0600` dosya. Yalnız 43 karakterlik ham anahtarı yazın. `Authorization: Bearer ` önekini istemci ekler. Komut satırı, kaynak kod, log, destek kaydı veya URL’ye koymayın. |
| `HC_MAIL_TLS_DIR` | Özel bağlantıda `ca.pem`, `client.pem` ve `client-key.pem` içeren korumalı dizin. TLS 1.3, sunucu adı doğrulaması ve aynı iş yüküne bağlanan en fazla 24 saatlik istemci sertifikası gerekir. Yerel HTTP demosunda bu değişkeni tanımlamayın. |

`pnpm mail:check` bu ayarları okur. Başarı yalnız erişim ve şablon eşleşmesini gösterir. [Özel erişim](../runbooks/private.md) için ağ geçidi TLS’i API’ye kadar değiştirmeden iletir. Sertifika veya anahtar değişirken yeni kimliği aynı kapsamda keşifle doğrulayın, işlemleri yeni bağlantıya alın, eski erişimi iptal edin. Olay konumu ve mevcut niyetler değişmez. Herhangi bir uyumsuzlukta [erişim kılavuzunu](../runbooks/access.md) izleyin.

| İşlem | Gerekli hak | Sonuç |
| --- | --- | --- |
| `GET /v1/capabilities` | Geçerli uygulama anahtarı | `200` kapsam, haklar, süre, limitler ve varsayılan profiller |
| `GET /v1/templates` | `messages.write` | `200` geçerli dil, içerik ve değişken şemaları |
| `POST /v1/messages` | `messages.write` | `202` kalıcı kabul, birincil kimlik, `Location` ve varsa kopyalar |
| `GET /v1/messages/{id}` | `messages.read` | `200` son durum ve artan `revision` |
| `POST /v1/messages/{id}/cancel` | `messages.cancel` | `200` iptal edildi veya önceden iptal edilmiş |
| `GET /v1/events?limit=50` | `events.read` | `200` olay sayfası ve `nextCursor` |

Özel bağlantıda her anahtar yalnız bir hak taşır. Yazıcıya `messages.write`, olay tüketicisine `events.read`, iptal işçisine gerekiyorsa `messages.cancel` verin. Kurtarma için aynı kapsamda `messages.read` gerekir. Yalnız gönderimde `Content-Type: application/json` ve `Idempotency-Key` gönderin. Diğer beş işlemin gövdesi yoktur. İptalde `{}` bile göndermeyin.

## 3. Şablonu doğru seçin

İlk bağlantıda kapsamı, hakları, bitiş tarihini ve ürün limitlerini kontrol edin. `GET /v1/capabilities` yanıtındaki `templates` alanı profil ve dil seçeneklerini özetler. Özel içerik için yetkili `GET /v1/templates` sonucunu kullanın. `GET /v1/templates` sonucunda `owner` metni beklenen kapsamla, `sender` içindeki dört kimlik alanı bu kapsamın bileşenleriyle aynı olmalı. Profil, anahtar, sözleşme sürümü, dil ve varsa onaylı `content.id` birlikte **tek** kaydı seçmeli. Liste boşsa, birden fazla seçim kalıyorsa veya beklenen dil yoksa gönderimi durdurun. Başka markaya ya da dile otomatik geçmeyin.

- `template.version` parametre sözleşmesidir. `template.content.version` yayınlanan metin sürümüdür. Seçilen yayının `content` nesnesini değiştirmeden ekleyin. Özel sürüm onayı gerekiyorsa `content.version` değerini de ürünün onay kaydıyla karşılaştırın. Yeni bir yayında eski isteğin içeriğini yenilemeyin.
- `variables` keşifte bir JSON Schema’dır. Göndermeden önce şemayı destekleyen bir doğrulayıcı ile tipleri, zorunlu ve ek alanları denetleyin. `placeholders` gösterim içindir. Türetilen bağlantıları, `revision` veya `owner` alanını değişkenlere eklemeyin.
- [Şablon düzenleyicisi](template-library.md) ayrı `templates.manage` yetkisiyle yalnız development ve `sink` ortamında çalışır. Taslak, önizleme, kayıt, yayın ve kapatma işlemlerini burada yapın. Bir ürüne yeni sözleşme ekliyorsanız [katalog ve sürüm adımlarını](onboarding.md) izleyin.

| Profil ve sözleşme | Zorunlu değişkenler | Ürünün sorumluluğu |
| --- | --- | --- |
| `accounts / sign-in-code / 1` | `code` altı rakamlı metin, `validMinutes` 1–10 tamsayı | Tek kullanımlık kodu ürün üretip doğrular. Geçerlilik üretildiği anda başlar. `sendAt`, `labels`, `replyTo` ve kopyalar kullanılamaz. Süreyi uzatmayın. Kod ve hesap varlığını log veya dış yanıtla açığa çıkarmayın. |
| `alerts / monitor-change / 1` | `monitor` 1–80 karakter, `state` için `degraded`, `down` veya `recovered`, `incidentId` 1–96 karakterlik opak değer | Abonelik, olay sırası ve tekrar önleme ürüne aittir. Etiket varsa `feature=monitoring`. Son geçerlilik kabulden en fazla 15 dakika sonradır. |
| `billing / renewal-reminder / 2` | `plan` 1–80 karakter, `renewalDate` ISO takvim tarihi, `accountPage` yalnız `billing` | Aboneliği ve tarihi doğrulayın. `replyTo: "support"` yalnız keşifte izinliyse, etiket varsa `feature=subscription`. En çok 7 gün ileri planlama, gönderime hazır olma zamanından en fazla 24 saat sonrasına kadar geçerlilik. |

Yalnız keşifteki tam `tr-TR` veya `en-US` değerini kullanın. Kod ve izleme bildirimleri zamanlanamaz. Ürün serbest konu, HTML, dış bağlantı, sağlayıcı veya özel e-posta başlığı seçemez.

## 4. Tek bir gönderim niyeti hazırlayın

Aşağıdaki gövde [sentetik katalog](../../contracts/catalog/console.json) ile uyumludur. Zamanlar örnektir. UTC tam saniye kullanın, `expiresAt` değerini ilk isteği hazırlarken üretin. Zamanlanmış istekte `sendAt` gelecekte ve `expiresAt` değerinden önce olmalı. İstek UTF-8 JSON olarak en fazla 32 KiB olabilir. Bilinmeyen alanlar ve tekrarlanan anahtarlar kabul edilmez.

~~~http
POST /v1/messages HTTP/1.1
Host: api.dev.example.org
Authorization: Bearer <server-token>
X-HodeConnect-Expected-Scope: hodetech/sample/backend/development
Content-Type: application/json
Idempotency-Key: 34172c01-bcc4-4fd6-b608-04c714fa44a3

{
  "channel": "email",
  "sender": {
    "organization": "hodetech",
    "project": "sample",
    "application": "backend",
    "environment": "development",
    "profile": "alerts"
  },
  "to": {"address": "oncall@example.org"},
  "template": {
    "key": "monitor-change",
    "version": 1,
    "locale": "en-US",
    "content": {"id": "sample-alerts-1", "version": 1},
    "variables": {"monitor": "Public API", "state": "degraded", "incidentId": "inc_01ABC"}
  },
  "reference": "incident_01ABC",
  "expiresAt": "2027-02-01T10:10:00Z",
  "labels": {"feature": "monitoring"}
}
~~~

`to.address` tek posta kutusudur. İsteğe bağlı `name` görüntü adıdır. Adresin yerel kısmına müdahale etmeyin. `reference` yalnız hassas veri içermeyen iş eşleştirme değeridir. Birden çok bildirim aynı referansı taşıyabilir.

**CC ve BCC.** Yalnız izinli izleme şablonunda `maxCopiesPerList` sıfırdan büyükse [kopyalı örneği](../../contracts/examples/alert-copies.json) izleyin. `to.cc` ve `to.bcc` ayrı ayrı en çok dört adres nesnesi içerir. Boş listeyi atlayın. Harf büyüklüğü farkı dahil tekrar kullanmayın. Ana adres ve CC herkes tarafından görülebilir. Her alıcı ayrı kota tüketir. Maliyet ve rezervasyon sonucu her alıcı için ayrı izlenir. Bir kopyayı iptal etmek görünen başlıklardan adresini kaldırmaz. `copies.cc` ve `copies.bcc` dizilerindeki her kimliği istek sırasıyla bağımsız kaydedin. Durum, engel ve iptal her kimliğe özeldir.

~~~http
HTTP/1.1 202 Accepted
Location: /v1/messages/msg_0123456789abcdef
Content-Type: application/json

{
  "id": "msg_0123456789abcdef",
  "state": "queued",
  "revision": 1,
  "acceptedAt": "2027-02-01T10:00:00Z",
  "updatedAt": "2027-02-01T10:00:00Z",
  "expiresAt": "2027-02-01T10:10:00Z",
  "reference": "incident_01ABC"
}
~~~

**`202` HodeConnect’in sorumluluğu aldığını gösterir.** Teslimat kararı için durum veya olay okuyun. Zaman aşımında yeni bir anahtar üretmeyin.

## 5. Node.js ile entegrasyon

[Örnek istemci](../../scripts/integration/email.ts) yalnız Node.js standart kütüphanesini kullanır. `pnpm build` ile derledikten sonra depo kökünden ES modülü olarak kullanabilir veya TypeScript dosyasını ürün sunucunuza alabilirsiniz. Bu kod altı uygulama işlemini gösterir. Kalıcı iş kaydı ve şema doğrulaması ürünün sorumluluğundadır. Diğer dillerde [OpenAPI](../../contracts/openapi.yaml) sözleşmesini alın. Üreteciniz `x-required-security` alanını atlıyorsa istemci sertifikasını ayrıca yapılandırın.

Aşağıdaki örnek derlenmiş depodaki `protectedFile` yardımcısıyla anahtar dosyasının izinlerini ve sahibini kontrol eder. Bağımsız üründe aynı kontrolleri uygulayın. Örnek `sample / backend` geliştirme kataloğu içindir. Özel sunucuda `HC_MAIL_TLS_DIR` ve sunucu kimliği zorunludur. Gerçek alıcı ve olay bilgisini yalnız yetkili ürün kayıtlarından okuyun.

~~~js
import { protectedFile } from "./dist/src/access/tls.js"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { createMailClient, selectSender } from "./dist/scripts/integration/email.js"

const dir = process.env.HC_MAIL_TLS_DIR
const connection = {
  origin: process.env.HC_MAIL_ORIGIN,
  scope: process.env.HC_EXPECTED_SCOPE,
  ...(dir && { tls: {
    ca: protectedFile(join(dir, "ca.pem"), 65536, true),
    cert: protectedFile(join(dir, "client.pem"), 65536, true),
    key: protectedFile(join(dir, "client-key.pem"))
  } })
}
const mail = createMailClient({
  ...connection,
  token: protectedFile(process.env.HC_TOKEN_FILE, 256).toString().trim()
})
const rights = await mail.capabilities()
if (!rights.scopes.includes("messages.write")) throw Error("Gönderim izni yok")
const t = await mail.template("alerts", "monitor-change", 1, "en-US", "sample-alerts-1")
if (t.content?.version !== 1) throw Error("Beklenen yayın değişti")

// Yalnız yeni bir iş kaydı oluşturulurken çalışır.
const intent = {
  key: randomUUID(),
  body: JSON.stringify({
    channel: "email",
    sender: selectSender(t),
    to: { address: "oncall@example.org" },
    template: {
      key: t.key, version: t.version, locale: t.locale, content: t.content,
      variables: { monitor: "Public API", state: "degraded", incidentId: "inc_01ABC" }
    },
    reference: "incident_01ABC",
    expiresAt: new Date(Date.now() + 300000).toISOString().slice(0, 19) + "Z",
    labels: { feature: "monitoring" }
  })
}
~~~

Bu örnek tek adresli katalog içindir. `senderAddresses` dönen profillerde `selectSender(t, selectedAddress)` kullanın. `selectedAddress` ürünün doğruladığı iş kuralından gelmelidir.

Ürün işlemi tamamlandıktan sonra ayrı çalışan gönderici depodaki kaydı okur. Aşağıdaki `saved` kalıcı kayıttan çözülen özgün anahtar ve gövdedir. İstemci kendiliğinden tekrar denemez ve yönlendirme takip etmez. Toplam istek süresi beş saniye ve yanıt üst sınırı 1 MiB olarak seçildi. Bunlar örnek istemci ayarlarıdır.

~~~js
async function submitSaved(saved) {
  const primary = await mail.submit(saved.key, saved.body)
  return [primary, ...(primary.copies?.cc ?? []), ...(primary.copies?.bcc ?? [])]
}
~~~

İstemci özgün istekteki CC ve BCC sayılarını, dönen her kimliği ve kimliklerin benzersizliğini denetler. Eksik veya çelişkili bir makbuzda kabul belirsizdir. Her dönen kimliği kaydedin. Okuma yetkisi olan istemcide `await mail.status(id)` kullanın. Ürün iş kuralı iptal gerektiriyorsa iptal yetkili istemci ile `await mail.cancel(id)` çağırın. Olaylar için aynı kapsama bağlı `events.read` anahtarı ve onunla eşleşen sertifikayla ayrı istemci oluşturun, `await feed.events(after, 50)` kullanın. İlk çağrıda `after` değerini `undefined` geçin. [Tam test](../../test/integration.test.ts) bu akışı geçici yerel HTTPS sunucuları ve yalıtılmış bir veritabanı üzerinde çalıştırır.

## 6. Çift gönderimi önleyin

1. Ürün olayını ve çıkış kuyruğu satırını **aynı veritabanı işlemiyle** oluşturun. Örneğin abonelik, olay ve durum geçişi başına tek bir ürün işlem kimliği ayırın. `(scope, businessId)` ve `(scope, idempotencyKey)` için ayrı benzersizlik kısıtları koyun. Çakışmada önceki kaydı kullanın. Gönderim anahtarı rastgele 16–96 ASCII harf, rakam, `_` veya `-` içersin. Adres ya da kod içermesin.
2. Gövdeyi şifreli tutun. Geçerlilik, son deneme, sonraki deneme, belirsizlik, iptal talebi ve alıcı başına mesaj kimliğini kaydedin. Çalışanlar aynı satırı birlikte alamamalı. İlk ağ çağrısından **önce** denemeyi kaydedin. Ağ boyunca veritabanı kilidi tutmayın.
3. Yanıt kaybolursa aynı kapsam, anahtar ve serileştirilmiş gövdeyi kullanın. Zamanı, şablonu ve alıcı sırasını yeniden üretmeyin. Kesin kabul bulunursa aynı kimliğin güncel durumu döner. İçerik değişmişse `409` gelir. v1 tekrar planını en fazla 30 günlük eşleşme penceresine göre yapın. Sürenin dolması aynı işi yeniden göndermek için gerekçe oluşturmaz.
4. Son geçerlilikten sonra hiç denenmemiş işi kapatın. Yanıtı kayıp ilk denemeyi bulmak için özgün istekle **bir kez** sorgulayın. Sonuç hâlâ belirsizse manuel uzlaştırmaya alın. Gerekli doğrulama tamamlanınca hassas gövdeyi saklama politikasına göre silin. Mesaj kimliği, iş anahtarı ve tamamlanan eylemlerin kayıtlarını koruyun.
5. İptal talebi sırasında kabul belirsizse yeni gönderimi durdurun. Geçerlilik sürerken aynı istek ilk gönderimi oluşturabilir. Kimliği olaylar ve operasyon kaydıyla uzlaştırın, gerekirse yukarıdaki süre sonrası sorguyu kullanın. `scheduled`, `queued` ve `retry_wait` iptal edilebilir. Daha önce iptal edilen aynı kimlik yeniden `200` verir. `409 too_late` halinde son durumu okuyun. Sağlayıcıya geçen e-posta geri çağrılamaz. Bağlantı açıldığında ürün yetkiyi yeniden kontrol etmeli.

## 7. Durumları ve hataları yorumlayın

| Durum | Ürün davranışı |
| --- | --- |
| `scheduled`, `queued`, `retry_wait` | İş HodeConnect’te bekliyor. Yeni gönderim oluşturmayın. |
| `dispatching`, `submitted`, `delayed` | Gönderim sürüyor, sağlayıcı kabul etti veya teslimat gecikti. Olayları izleyin. |
| `unknown` | Sağlayıcı sonucu belirsiz. Gönderimi tekrarlamayın. Mesaj kimliği ile operasyon incelemesi açın. |
| `delivered` | Alıcı sunucusu kabul etti. Gelen kutusu, okuma veya kullanıcı işlemi kanıtlanmış sayılmaz. |
| `bounced`, `complained`, `suppressed` | Adres ve izin politikasını gözden geçirin. Engeli aşmak için başka gönderici kullanmayın. |
| `failed`, `expired`, `cancelled` | Başarılı teslimat saymayın. İş ihtiyacı devam ediyorsa ürün kuralına göre yeni kararı ayrıca kaydedin. |

[Hata zarfı](../application-api.md) `code`, `requestId` ve bazen `field` döndürür. İki adımlı bağlantı kontrolünün ilk adımı başarılı olduysa `MailError.receipt` kontrol kimliğini taşıyabilir. Bu değer HTTP isteğinin `requestId` alanından ayrıdır. `MailError` ayrıca `status` ve varsa saniye cinsinden `retryAfter` sunar. Kod, HTTP durumu ve istek kimliği teşhis için yeterlidir. Tam yanıt, anahtar, alıcı, kişisel veri, değişken, kod ve sertifikayı loglamayın.

| HTTP | Eylem |
| --- | --- |
| `400 / 413 / 415 / 422` | Sözleşme, gövde boyutu, medya türü, dil, alanlar ve süreyi düzeltin. Kör tekrar yapmayın. |
| `401 / 403` | Sertifika, süre, iptal, kapsam, yetki, gönderici ve yayın seçimini inceleyin. Başka uygulama anahtarı denemeyin. |
| `404 / 410` | Eksik veya erişilemeyen mesajı ayrı tutun. Eski olay konumu için aşağıdaki kurtarmayı başlatın. |
| `409` | `conflict` aynı anahtarın farklı içerikle kullanılmasıdır. `too_late` iptal yarışının kaybedildiğini gösterir. Kontrolde `409` eşleşmeyen, süresi dolan veya kullanılmış adım anlamına gelir. Önce paneldeki sonucu inceleyin. |
| `429 / 503` | `429` için zorunlu, `503` için varsa `Retry-After` alt sınırını bekleyin. Kademeli bekleme ve küçük rastgele gecikmeyle süre ve deneme bütçesini aşmadan aynı isteği tekrarlayın. |
| Bağlantı kesintisi, diğer 5xx, bozuk yanıt, `unconfirmed` | Sonuç belirsiz. İstek ulaşmış olabilir. Anahtarı, gövdeyi ve son tamamlanan olay konumunu koruyun. |

[İşleme göre tekrar ve durdurma tablosu](operations.md) özellikle iptal, yanıt kaybı ve kütüphane yazmalarındaki istisnaları açıklar. [Gözlemlenebilirlik standardıyla](observability.md) HTTP denemelerini iş ve alıcı sonuçlarından ayrı ölçün.

## 8. Olayları kaybetmeden tüketin

[Olay tüketicisi rehberi](events.md) kalıcı kayıt ve eşzamanlılık kurallarını içerir. Her uygulama, ortam ve tüketici için ayrı konum gerekir. Her sayfada 1–100 kayıt istenebilir. Boş sayfada da dönen `nextCursor` değerini kullanın. Sayfa doluysa hemen devam edin, boşsa bekleyin. İmleci ayrıştırmayın.

- Olay kimliğiyle tekrarları ayıklayın. Aynı nesilde yalnız artan `message.revision` için görünümü güncelleyin. İş etkilerini, örneğin bir uyarının teslim kaydını, görünüm ilerlemiş olsa bile ayrıca kontrol edin. Olay, görünüm, eksik eylemler ve yeni konumu **birlikte** kaydedin. Harici eylemi ayrı ve tekrar çalıştırılabilir bir kuyruktan yürütün.
- Akış yedi gün tutulur. `410 cursor_expired` sonrasında bilinen **tüm** kimlikleri durum okuyucusuyla sorgulayın. Ardından en eski eldeki sayfadan tekrar okuyup aradaki olaylarla örtüşün. Bir durum sorgusu aynı sürümü kaydetmiş olsa bile bekleyen izinli eylemi atlamayın.
- [Yedekten dönüşte](../runbooks/recovery.md) `410` beklemeyin. Gönderimi ve abone eylemlerini dondurun. Eski akış korunamadıysa API dışında yeni nesil tanımlayın. Eski imleci ve sürüm eşiğini bırakın. Her kimlik için geri yüklenen durumu **daha düşük sürümde bile** yeni başlangıç kabul edin. Akışı örtüşerek okuyun. Tamamlanmış eylemlerin nesilden bağımsız anahtarlarını koruyun. Eksik veya çelişkili kayıtları ayırın. Her abone uzlaştırılmadan tekrar açmayın.

## 9. Canlı geçiş kontrol listesi

- [ ] Ürün ve platform sorumluları kapsamı, mesaj amacını, alıcı iznini, iş hacmini, maliyeti ve kesinti planını onayladı. Eski göndericiyle aynı işi iki kez göndermeyecek geçiş noktası seçildi.
- [ ] Her dil, şablon sürümü ve cihazda önizleme incelendi. Yanlış kapsam, eski içerik, izin dışı alıcı, çift istek, kayıp yanıt, iptal yarışı ve olay kurtarma denendi.
- [ ] Ürün sunucusunda `mail:check` geçti. Anahtar ve sertifika yenileme, geri alma, özel ağ ve yetki ayrımı doğrulandı. [Personel rolleri](../runbooks/staff.md) ayrı sınandı.
- [ ] Platform, gönderici alan adı, imzalama, yanıt politikası, kota, sağlayıcı izinleri, geri bildirim ve hata kuyruğu için hedef ortam kanıtını doğruladı.
- [ ] [Kontrollü açılış](onboarding.md) için kayıt, onay, izleme süresi ve durdurma ölçütleri hazır. Operasyon mesaj kimliğiyle durumu, finans para birimi ve dönemle maliyeti uzlaştırdı.

**Geri dönüş.** Ürün çıkış kuyruğunda yeni işleri durdurun. Gerekirse personel panelinde ilgili kapsamı duraklatın. Tek bir anahtarı iptal etmek diğer anahtarların gönderimini engellemez. Kabul edilen, bekleyen, iptal edilmiş ve belirsiz işleri alıcı bazında uzlaştırın. Geri bildirimleri izlemeyi sürdürün. Eski sağlayıcıya yalnız açıkça gönderilmemiş ve hâlâ geçerli işleri onaylı geçiş noktasından devredin.

[Özel bağlantı kabulünde](network.md) her tek yetkili kimliği panelde ayrı doğrulayın. `pnpm mail:check --probe` bağlantı makbuzunu tamamlar. Standart `mail:check` ise yazıcının seçtiği yayını doğrular. Keşif başarısı gönderim yetkisini veya sistemin gönderime açık olduğunu garanti etmez.

## Aynı profilden birden çok adres

Ürün sunucusu `GET /v1/templates` yanıtında kendi `owner`, `key`, `version`, `locale` ve gerekiyorsa `content` kaydını seçer. `senderAddresses` varsa ürün iş kuralıyla bu listeden bir tam adres seçmek zorundadır. Adresi son kullanıcıdan serbest metin olarak aktarmayın. Alan adının tek başına eşleşmesi yetmez. Dizi yoksa keşiften gelen `sender` nesnesini olduğu gibi kullanın. [TypeScript örneğindeki](../../scripts/integration/email.ts) `selectSender(entry, selectedAddress)` bu ayrımı uygular.

Aşağıdaki sentetik örnekte panelde bir bildirim profili için iki adres tanımlıdır. Keşif kaydında `senderAddresses` alanı `["alerts@example.org", "notify@example.org"]` döner. İkinci adres için [örnek isteğin](../../contracts/examples/alert-copies.json) `sender` alanı şu değeri alır.

```json
{
  "organization": "hodetech",
  "project": "sample",
  "application": "backend",
  "environment": "development",
  "profile": "alerts",
  "address": "notify@example.org"
}
```

Adres geçersiz biçimdeyse 422, yetkisizse veya birden çok seçenek varken eksikse 403 alınır. Seçilen adres gövdeyle birlikte uygulama outbox kaydına yazılır. Aynı niyette özgün gövde ve anahtar korunur. Aynı anahtar ile adresi değiştirmek 409 döndürür. CC ve BCC alıcılarında aynı gönderen korunur. Gerçek kullanımda `X-HodeConnect-Expected-Scope` gönderin. Uygulama kimliği ve API anahtarı gövdedeki alanlar üzerinden seçilemez.

`pnpm dev` ile açılan sentetik API konsolunda şablon listesini çalıştırın. Bildirim kartında **Gönderen adresi** seçin ve **İstek hazırla** ile gövdeyi oluşturun. Birincil adres konsoldaki varsayılan örnekte açıkça belirtilir.

### Yerel örnekte adres seçimi

Standart tek adresli katalogda `node scripts/example.mjs incident` yeterlidir. Örnek `sink` profiline ek adres tanımladıysan `node scripts/example.mjs incident <kayıtlı-adres>` komutunda keşif listesindeki adreslerden birini aynen kullan. Adres seçimini ilk istekle birlikte kaydet. Aynı işlem anahtarıyla farklı bir izinli adres vermek 409 döndürür. Tanımsız adresi yeniden deneyerek düzeltmeye çalışma. [Uçtan uca örnek](../../test/integration.test.ts) yerel TLS üzerinden keşif, gönderim, 403, tekrar ve 409 yollarını doğrular.

Örnek istemci tanı için işlem adını, HTTP durumunu ve bilinen hata kodunu gösterir. Gönderici, alıcı, gövde ve işlem anahtarını çıktıya eklemez.
