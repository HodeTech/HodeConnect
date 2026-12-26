# HodeConnect uygulama entegrasyon standardı

**Sözleşme seçimi.** Ürün mimarisi, kalıcı işlem kaydı ve olay işleme kuralları iki sürüm için ortaktır. Bu sayfadaki HTTP örnekleri v1 içindir. [v2](v2.md) yetkisi verilen ürünlerde API yollarını, istek ve makbuz biçimini, iptal ve sorgu akışını v2 rehberinden alın. Şablonsuz kullanımda şablon, çeviri ve katalog adımlarını atlayın. Uygulama içerikten ve alıcı seçiminden sorumludur.

**Ürün geliştiricisi ve kodlama ajanı için başlangıç noktası** · 27 Aralık 2026 · REST v1 ve v2

Bu rehber bir ürünün arka ucuna işlemsel e-posta eklemek içindir. Örnek akış bir izleme durumunun değişmesiyle başlar. Kayıt, ödeme veya giriş kodu gibi akışlarda aynı bağlantıyı kullan, iş kurallarını ürününe göre belirle.

> **Uygulama kapsamı** · Bu kurallar her ürün, servis ve ortam için geçerlidir. Anahtarlar, özel hedef, izinler ve şablonlar kurulumdan alınır. Aşağıdaki `sample / backend` yalnız depoda çalışan sentetik örnektir. Gerçek bağlantı ve gönderim, hedef ortamda ayrı ayrı doğrulanıp onaylanana kadar kapalı kalır.

## 1. Nereden başlamalı?

**Zorunlu** şartlar tüm entegrasyonlara uygulanır. **Koşullu** şartlar belirtilen özellik kullanılıyorsa zorunludur. **Örnek** değerler platform ayarı veya üretim onayı sağlamaz. Uygulama bu belgedeki ortak kuralları kendi teknoloji yığınına uyarlar.

| Hedef | Önce oku | Elinde olması gereken sonuç |
| --- | --- | --- |
| Ürün deposuna kod yazmak | Bu belge ve [v1](email.md) veya [v2](v2.md) protokolü | Mevcut mimariye uyan adaptör, kalıcı kayıtlar, testler ve kontrollü açılış |
| Ağ ve kimliği kurmak | [Özel ağ, mTLS ve bağlantı kabulü](network.md) | Onaylı hedef, eş, kapsam, tek amaçlı kimlikler ve makbuzlar |
| Mesajları takip etmek | [Olay sayfaları ve kurtarma](events.md) | Kesintiden devam eden ve bir işi ikinci kez uygulamayan tüketici |
| Bir uygulama veya şablon kaydettirmek | [Ürün kaydı](onboarding.md) ve [teslim formu](template.md) | İş akışı, yetki, gönderici, içerik, bütçe ve sorumlular |
| Entegrasyonu işletmek | [Hata ve kesinti kuralları](operations.md) | İşleme göre tekrar kararı, bekleme, durdurma ve kurtarma |
| Sağlığı izlemek | [Gözlemlenebilirlik](observability.md) | Ölçümler, alarm koşulları, güvenli tanı ve kabul kanıtı |
| Şablon oluşturmak | [Şablon oluşturma ve yayın](template-library.md) | Kaynaktan taslak, önizleme, doğru sürüm ve hedef ortam onayı |

**Sözleşme kaynağı** · v1 için [contracts/openapi.yaml](../../contracts/openapi.yaml), v1 şablon yönetimi için [templates.openapi.yaml](../../contracts/templates.openapi.yaml), v2 için [contracts/v2.openapi.json](../../contracts/v2.openapi.json). İstek ve yanıtları bu dosyadan üret veya doğrula. HodeConnect deposundaki `git rev-parse HEAD` değerini, kullandığın sözleşme sürümünü ve varsa kopyaladığın istemci revizyonunu ürün deposuna kaydet. Bir örnek ile sözleşme veya çalışan servis çelişirse otomatik olarak daha geniş yetkiye geçme. Farkı kaydet ve uyumlu sürümle çöz.

### Diğer depoya verilecek görev

Aşağıdaki metni ürün deposundaki geliştiriciye veya ajana ilet. HodeConnect ayrı bir çalışma alanındaysa rehbere ve bağlantılı dosyalara okuma erişimi sağla.

> HodeConnect deposundaki `docs/integrations/README.md` ve `product.md` standardını izle. `operations.md` ve `observability.md` içindeki hata, tekrar, ölçüm ve alarm kurallarını uygula. Bu ürünün mevcut e-posta çağrılarını, iş olaylarını, alıcı izinlerini, veritabanı işlemlerini, görev kuyruğunu, sır yönetimini ve testlerini incele. Her akışı kendi kapsamı ve yetkili API sürümüyle eşleştir. v2 için `v2.md` rehberini kullan. İçeriği uygulama oluşturuyorsa şablonsuz yolu, ortak yönetim gerekiyorsa isteğe bağlı şablonları kullan. Uygun akışları bu ürünün arka ucunda, mevcut teknoloji yığınıyla ve varsayılan kapalı bir özellik anahtarıyla uygula. Kalıcı tekilleştirme, olay ve durum takibi, kesintiden dönüş, gerekiyorsa iptal, sentetik testler ve geri alma planını ekle. Kod değişikliklerini yalnız entegrasyon yapılan ürün deposunda tut. Canlı altyapı değişikliği, gerçek alıcı veya yeni sağlayıcı yetkisi bu göreve dahil değil. Eksik özel ayarlar için yer tutucu ve teslim listesi bırak. Hangi akışların çalıştığını, neyi sınadığını ve hangi dış girdilerin eksik olduğunu raporla.

## 2. Ürünü incele ve sınırları belirle

1. Mevcut SMTP, sağlayıcı SDK’sı, arka plan görevleri, yeniden denemeler, zamanlanmış işler ve elle tekrar gönderme ekranlarını çıkar. Aynı işin iki yoldan e-posta üretip üretmediğini kontrol et.
2. Her iş olayı için **tek bildirim kararı** tanımla. Örneğin alarm kimliği, durum değişikliğinin sıra numarası, abonelik kimliği ve eylem türü birlikte bir iş anahtarı olabilir. Aynı alarmdaki düzelme yeni bir olaydır. Aynı olayın kuyruktan tekrar okunması yeni bir gönderim oluşturmaz.
3. Kullanıcının bu hesaba erişimini, alıcı tercihini, dilini ve gönderim amacını ürün sunucusunda doğrula. Dışarıdan gelen HTTP isteğini HodeConnect’e aynen aktarma. Kullanıcı serbestçe bir adres listesi, şablon, gönderici veya sağlayıcı seçememeli.
4. Her kullanım için [teslim formunu](template.md) doldur. Ürün, platform ve içerik sorumlularının eksik kararlarını ayrı kaydet. Gerçek adres, gizli değer veya üretim makinesi ayrıntılarını herkese açık depoya koyma.
5. Var olan sağlayıcı varsa geçişi iş akışı bazında yap. **Hangi sistemin göndereceğini ilk niyetle birlikte kaydet.** Yeni sürümün bayrağı değişse de başlamış işleri ilk seçilen sisteme göre uzlaştır.

| Ürün olayı | v1 geliştirme örneği | Uygulamaya ait karar |
| --- | --- | --- |
| İzleme durumu değişti | [Durum bildirimi](monitoring.md) · `alerts / monitor-change / 1` | Durum geçişi, abonelik, sıra ve bildirim süresi |
| Kullanıcı giriş kodu istedi | [Kimlik](identity.md) · `accounts / sign-in-code / 1` | Kodu üretme, istek sınırı, kodu doğrulama ve önceki kodu geçersizleştirme |
| Abonelik yenileme uyarısı | [Örnek faturalama](billing.md) · `billing / renewal-reminder / 2` | Abonelik durumu, tarih, hatırlatma kuralı ve iptal |

Bu tablo v1 geliştirme ortamına aittir. v2 için isteğe göre doğrudan içerik veya [yönetilen şablon](template-library.md#v2-şablon-yönetimi) kullan. Aday şemaları çalışan API’ye yollama. Parola sıfırlama, fatura, davet gibi başka bir anlamı benzer gördüğün şablona sıkıştırma. [Yeni sözleşme sürecine](onboarding.md) taşı. HodeConnect teslimat sonucu giriş, ödeme veya kullanıcı doğrulaması yerine geçmez.

## 3. Ürün deposunda kurulacak yapı

```text
Web / mobil → ürünün kimlik doğrulamalı arka ucu
                   │ aynı veritabanı işlemi
                   ├─ iş kaydı
                   └─ gönderim niyeti → ürün işçisi → özel HTTPS → HodeConnect
                            ↑                               │
                   mesaj durumu ve alıcı eşlemesi ← durum / olay okuyucu
                            │
                   tek seferlik ürün eylemleri
```

Mevcut modülleri kullan. Tablodaki isimler örnektir. Ayrı bir veritabanı ya da kuyruk teknolojisi zorunlu değildir.

| Bileşen | Sorumluluk |
| --- | --- |
| İş katmanı | `notifyMonitorChanged` gibi dar bir işlem sunar. Ürün olayı ve niyeti aynı işlemde kaydeder. Ağ yanıtını kullanıcı isteğinin başarısına bağlamaz |
| HodeConnect istemcisi | Sabit köken, TLS, hak başına kimlik, zaman aşımı, yanıt doğrulama ve güvenli hata sınıflandırması |
| Gönderim işçisi | Bir işi tek çalışana ayırır, gönderme öncesi izin ve süreyi tekrar kontrol eder. Kabul ve kopyaları kalıcılaştırır |
| Olay tüketicisi ve durum okuyucu | Kendi anahtarlarıyla çalışır. İmleç, mesaj sürümü, boşluk ve bekleyen eylemleri uzlaştırır |
| İşletim | Ortama göre yapılandırma, bayrak, sağlık göstergeleri, alarm ve geri dönüş komutları. Ürün API’sinde personel oturumu kullanılmaz |

### İlk kurulumda varsayılan davranış

- Ürün bayrağı kapalıysa yeni işlerin mevcut güvenilir yolunu koru. İlk kez açılan bir akışta bu bayrak kapalıyken gerçek hedefler için iletilecek kuyruk biriktirme. Test verisini canlı kuyruğa taşıma.
- Canlı yol seçiliyken kimlik, hedef, kapsam veya seçilen yolun gerektirdiği şablon eksikse ilgili gönderim işçisini durdur ve bir operasyon uyarısı üret. Otomatik olarak SMTP’ye, başka bir ürüne veya `sink` ortamına geçme.
- HodeConnect’in [Node.js örneği](../../scripts/integration/email.ts) standart kütüphanelerle çalışır. Ürün deposunda bağımsız bir sunucu modülü olarak uyarlayabilirsin. Çalışma anında başka bir reponun `dist/` klasörüne bağlanma. Başka dilde yetkili olduğun sürümün gerekli işlemlerini ürünün HTTPS istemcisiyle uygula. Üretilen istemciye mTLS ve tekrar davranışını ayrıca tanımla.
- HodeConnect URL’sini, erişim anahtarını veya sertifikayı tarayıcı paketine, mobil uygulamaya, herkese açık ortam değişkenine ya da son kullanıcıya verme. Ürün yalnız kendi yetkili kullanıcısına kendi kayıtlarının maskelenmiş durumunu döndürsün.

## 4. Önce yerelde çalıştır

Komutlar **HodeConnect deposunun kökünde** çalışır. Node.js 22.18+, pnpm 12.18, Docker, Python 3 ve OpenSSL kullan. Ürün deposundaki program kendi paket yöneticisini kullanmaya devam eder. Gerçek sağlayıcı ve bulut oturumu gerekmez.

`pnpm test:integration` iki sürümü de geçici sertifikalarla sınar. Aşağıdaki `demo:ui` örneği v1 içindir. v2 denemesi için [yerel prova](v2.md#tekrarlanabilir-yerel-prova) ve [e-posta stüdyosu](v2.md#panelde-kullanım-takibi-ve-kota) adımlarını kullan.

**Terminal A** · Temiz bir çalışma alanında bağımlılıkları kur, otomatik testi ve sonra demoyu başlat.

```sh
pnpm install --frozen-lockfile
pnpm test:integration
pnpm demo:ui
```

**Terminal B** · Terminal A’nın yazdığı `HC_EXPECTED_SCOPE` ve `HC_TOKEN_FILE` içeren tek `export` satırını aynı makinedeki bu terminale aktar. Token dosyasının içeriğini yazdırma. `HC_TEMPLATE_TOKEN_FILE` editör içindir. Servisin dinlemeye başlamasını bekle.

```sh
unset HC_MAIL_TLS_DIR
export HC_MAIL_ORIGIN=http://127.0.0.1:3100
pnpm mail:check alerts monitor-change 1 en-US sample-alerts-1
node scripts/example.mjs incident
```

İlk komutlar yalnız bu kabuktaki yerel bağlantıyı hazırlar. `mail:check`, `hodetech/sample/backend/development` kapsamını ve doğru yayını bulmalı. `incident` sentetik mesajı aynı anahtarla iki kez gönderip tek kimliği ve teslimat olayını doğrular. [Diğer iki örneği](email.md) aynı sentetik katalogda farklı niyetlerle çalıştırabilirsin.

**Ürünü gerçekten sınamak için** aynı kabuktan ürün deposuna geç. Yukarıdaki üç ayarı doğrudan veya kendi ayar isimlerine eşleyerek ürün testini çalıştır. Test kendi adaptörü üzerinden yeni bir sentetik iş olayı üretmeli, tekrarı ve olay tüketimini ürün veritabanında doğrulamalı. Sadece HodeConnect örneğinin geçmesi ürün entegrasyonunun bittiği anlamına gelmez. Ayrı bir konteynerin `127.0.0.1` adresi kendi ağ alanıdır. Bu demo için istemciyi aynı makinede ve ağ alanında çalıştır. Yerel portu dış ağa açma. Terminal A’da Ctrl+C ile ortamı kapat, Terminal B’deki geçici değişkenleri temizle. Sonraki oturumda yeni değerleri al.

## 5. Özel bağlantıdan ilk mesaja

[Ağ rehberindeki](network.md) teslim paketi gelmeden canlı uç çağırma. Bu bölümdeki altı işlem ve gövde kuralları v1 mesaj API’sine aittir. v2 kullanıyorsan [v2 işlem ve yetki tablosunu](v2.md#işlem-ve-yetki) uygula ve 6. bölümde ortak işçi akışıyla devam et.

| İşlem | Tek amaçlı hak | Başarı ve kullanım |
| --- | --- | --- |
| `GET /v1/capabilities` | Geçerli uygulama kimliği | `200`. Beklenen dört kapsam alanını, işlem hakkını, `credentialExpiresAt` ve limitleri kontrol et |
| `GET /v1/templates` | `messages.write` | `200`. Yayımlanmış kayıtlar, sahip, sözleşme ve alıcı sınırları |
| `POST /v1/messages` | `messages.write` | `202`. `Location`, ana mesaj ve varsa ayrı kopya kimlikleri |
| `GET /v1/messages/{id}` | `messages.read` | `200`. Kimliği ve güncel `revision` değerini denetle |
| `POST /v1/messages/{id}/cancel` | `messages.cancel` | `200`. Başarılı veya önceden yapılmış iptal |
| `GET /v1/events?limit=50` | `events.read` | `200`. `items` ve `nextCursor`. Devamda `after` ekle |

**Her çağrıda** `Authorization: Bearer <ürün-anahtarı>` ve `X-HodeConnect-Expected-Scope: <kuruluş>/<proje>/<uygulama>/<ortam>` başlıklarını birer kez gönder. Açılı ayraçlı ifadeler yer tutucudur. Kapsamı dağıtım ayarından al. `X-Tenant-Id`, `X-Provider` gibi yönlendirme başlıkları ekleme. Özel erişimde mTLS ayrıca zorunludur. [İki adımlı denetim](network.md) için ayrılmış `X-HodeConnect-Probe` başlığını normal isteklerde gönderme.

**Bu altı v1 işleminden yalnız mesaj gönderiminde** `Content-Type: application/json` ve `Idempotency-Key` ekle. UTF-8 gövde en fazla 32.768 bayt. Sıkıştırma, tekrarlanan JSON anahtarı veya bilinmeyen alan kullanma. İptal dahil kalan beş işlemde gövde, `Transfer-Encoding` ve tekilleştirme başlığı gönderme. Bazı istemciler boş POST için otomatik `{}` üretir. Bunu kapat.

### Şablon ve gönderen seçimi

1. Yazıcı ile keşif yap. `owner` metni beklenen kapsamla, `sender` içindeki dört kimlik alanı bu kapsamın bileşenleriyle eşleşmeli. Profil, `key`, `version`, `locale` ve izinli içerik kimliğiyle **tek** yayın seç. Yoksa veya birden fazlaysa dur. Önbelleği kapsam ve yayın sürümüyle ayır. Her mesajda ağdan yeniden keşif yapmak yerine açılışta, yenilemede ve yayın değişikliğinde doğrula.
2. `sender` nesnesini seçilen kayıttan al. `senderAddresses` varsa ürün sunucusundaki iş kuralıyla tam bir izinli adres seçip `sender.address` ekle. Yoksa nesneyi değiştirme. Kimliği gövdedeki `sender` belirlemez.
3. `template.version` değişken sözleşmesidir. `template.content` yayınlanan metnin kimliği ve sürümüdür. Keşifte varsa nesneyi değiştirmeden isteğe al. Değişkenleri dönen JSON Schema ile doğrula. Ham HTML, serbest konu veya yanıt adresi ekleme.
4. `to.address` tek ana adrestir. `maxCopiesPerList` sıfırsa kopya ekleme. İzin varsa [CC ve BCC biçimini](../../contracts/examples/alert-copies.json) kullan ve her adresin yetkisini doğrula. CC görünür. Bildirim abonelerini tek bir görünür listeye toplama. `replyTo` yalnız izinli profil olabilir.
5. `expiresAt` mutlak UTC tam saniyedir. İlk niyet oluşturulurken belirle. Ürünün son geçerlilik zamanını aşma. `sendAt` yalnız zamanlama izni varsa ve bitişten önce kullanılabilir. [Tam HTTP örneği, değişkenler ve her profilin süre sınırları](email.md) için örnekteki sabit zamanı test saatine uyarla.

**İstek örneği** · Aşağıdaki örnekte yazıcı sentetik geliştirme kaydını seçmiştir. `expiresAt` burada yalnız 1 Şubat 2027 saat 10.00 UTC test saati için geçerlidir. Gerçek kodda önce yeni işin zamanını hesapla, ardından gövdeyi bir kez serileştir.

```json
{
  "channel": "email",
  "sender": {
    "organization": "hodetech",
    "project": "sample",
    "application": "backend",
    "environment": "development",
    "profile": "alerts"
  },
  "to": { "address": "oncall@example.org" },
  "template": {
    "key": "monitor-change",
    "version": 1,
    "locale": "en-US",
    "content": { "id": "sample-alerts-1", "version": 1 },
    "variables": { "monitor": "Public API", "state": "degraded", "incidentId": "inc_01ABC" }
  },
  "reference": "incident_01ABC",
  "expiresAt": "2027-02-01T10:10:00Z",
  "labels": { "feature": "monitoring" }
}
```

## 6. Gönderim ve iptal işçisini uygula

### Ürün veritabanında tutulacak en az bilgi

| Kayıt | Kimlik ve alanlar | Ne zaman yazılır? |
| --- | --- | --- |
| Gönderim niyeti (outbox) | Benzersiz `(kapsam, iş_anahtarı)` ve `(kapsam, idempotency_key)`. Seçilen kanal ve API sürümü, şifreli istek, son geçerlilik, ilk deneme, deneme sayısı, bir sonraki deneme, işçi kilidinin süresi ve sürümü, iptal isteği, sonuç | Ürün değişikliğiyle aynı işlemde, ağ çağrısından önce |
| Alıcı ve mesaj eşlemesi | Benzersiz `(kapsam, message.id)`. Niyet, alıcının üründeki opak kimliği, `to/cc/bcc` ve sıra, durum, `revision` ve güncelleme zamanı | `202` yanıtındaki tüm kimlikler tek işlemde. Sonradan durum ve olay okumalarında güncellenir |
| Olay tüketimi | [İmleç, işlenmiş olay, mesaj görünümü ve ürün eylemi](events.md) | Her tam sayfa, eylem kayıtları ve yeni imleç aynı işlemde |

`Idempotency-Key` için örneğin 24 rastgele baytı dolgusuz base64url ile kodla. Anahtar 16–96 karakter olmalı ve yalnız `A-Z a-z 0-9 _ -` içermeli. E-posta, iş numarası veya kod kullanma. `reference` bir ilişkilendirme alanıdır. Tekilleştirme veya erişim kontrolü için kullanma. Şifreli gövdeyi sadece yetkili işçi okuyabilsin. Yeniden deneme ihtiyacı bitince kişisel veriyi ürünün saklama kararına göre temizle. Anahtar ve sonuç eşleşmesini tekrarları engelleyecek süre boyunca koru.

**v2 eşlemesi.** Ayrıca niyet için `sub_` kimliğini ve `selection` kararını sakla. Makbuz gönderici profilini verir. Belirli bir adres gerekiyorsa keşiften seçip hem `sender.profile` hem `sender.address` alanını özgün istekte sakla. Varsayılanlar teknik doğrulama ile kabul arasında değişebilir. Her `recipients` satırındaki `role` ve `index` çiftini istek dizisiyle, `messageId` değerini alıcı kaydıyla eşleştir. Sonraki tekrar ve sorgular ilk makbuzu döndürür. Yeni mesaj durumunu daha eski bir makbuzla ezme.

### Başarılı akış ve çökmeden dönüş

```text
ürün işlemi içinde
    iş değişikliğini kaydet
    aynı iş anahtarı için niyet yoksa bir kez anahtar üret, isteği dondur ve kaydet
    kaydı tamamla

işçi
    zamanı gelen tek niyeti süreli kilit ve sürümle al
    yeni gönderim için izin, iptal, hedef, bayrak ve süreyi yeniden denetle
    deneme kaydını kalıcılaştır, veritabanı işlemini kapat
    kayıtlı anahtar ve gövdeyle POST yap
    yanıtı doğrula, kilit sürümünü tekrar denetle
    tek işlemde mesaj eşlemelerini ve sonucu yaz, varsa bekleyen iptali koru
```

İşçi yanıtı almadan veya kaydetmeden çökerse kilit süresi dolunca başka işçi **aynı** kaydı devralır. Eşzamanlı işçilerden gelen eski yanıt, daha yeni durumu veya arada alınan iptal isteğini ezmemeli. Ağ çağrısı sırasında veritabanı işlemini açık tutma.

**v2’de** [salt okuma ve niyet iptalini](operations.md#1-önce-kaydın-durumunu-belirle) kullan. Son geçerliliği aşan bir işi yeniden göndermeden yalnız sorgula. Aşağıdaki kabul ve iptal adımları **v1 içindir**.

- **`202 Accepted`** kalıcı kabulü bildirir. Birincil `id` değerini doğrula. HTTP başlıklarına erişebiliyorsan `Location` değerini `/v1/messages/{id}` ile karşılaştır. Varsa `copies.cc` ve `copies.bcc` sayısını, sırasını ve kimliklerini doğrula. Aynı anahtarla tekrar güncel durumu döndürebilir. Hatalı veya yarım yanıtı kesin ret sayma. Kopyaların teslimatı, kotası ve iptali ayrı izlenir. [Örnek Node.js istemcisi](../../scripts/integration/email.ts) yalnız gövdeyi döndürür. Bu istemcide durum ve iptal için kaydedilen `id` değerini kullan.
- **Yanıt kayıp, kabul belirsiz** ise geçerlilik ve ürün izni devam ettiği sürece özgün istekle sınırlı tekrar yap. Süre dolduğunda hiç denenmemiş işi yerelde bitir. İlk kabul belirsiz kaldıysa 30 günlük anahtar eşleşmesi içinde süre geçtikten sonra **bir kez** aynı anahtar ve aynı gövdeyle sonucu sorgula. Bu hakkın kullanıldığını çağrıdan önce kalıcılaştır. Sonuç hâlâ belirsizse incelemeye ayır. Yeni süre, yeni anahtar veya doğrudan sağlayıcı kullanma.
- **Bilinen mesajın durumu `unknown`** ise HodeConnect’te sağlayıcıya aktarım belirsizdir. Yeniden POST yapma. Kimlik üzerinden durum, olay ve operasyon incelemesiyle ilerle. `submitted` sağlayıcı kabulüdür, `delivered` okundu bilgisi vermez. Sonraki şikâyet kaydı alıcı kararını değiştirebilir.
- **İptal veya abonelikten çıkış** geldiğinde önce ürün kararını kaydet ve yeni gönderimi kes. Henüz denenmeyen işi yerelde kapat. Kabul belirsizken geçerlilik süresi içinde tekrar POST ilk gönderimi yaratabilir. Kimliği olay ve operasyon kaydıyla uzlaştır, gerekirse yukarıdaki süre sonrası sorguyu kullan. Bilinen her uygun kimlik için ayrı iptal et. `scheduled`, `queued` ve `retry_wait` iptal edilebilir. Tekrar iptal `200`, geç kalınmış iptal `409 too_late` döner. Güncel durumu oku. Ürün tarafındaki kod veya bağlantının geçerliliğini ayrıca kaldır.

### Hata davranışı

[İşlem ve sonuca göre karar tablosunu](operations.md) uygula. Zaman aşımı, `429`, `503` ve hatalı yanıtları tek katmanda yönet. `GET` çağrısının tekrarı, kabulü belirsiz bir `POST` ve şablon yönetimi yazması farklı kararlar gerektirir. Deneme ve durdurma gerekçelerini [izleme sözleşmesine](observability.md) göre kaydet.

## 7. Olayları tüket ve kesintiden dön

Ürüne gelen bir webhook açman gerekmez. Ürünün işçisi özel API’yi okur. [Kayıt modeli, işlem sözde kodu ve kurtarma örneklerini](events.md) uygula.

1. İlk `GET /v1/events?limit=50` veya `GET /v2/events?limit=50` çağrısında `after` kullanma. Sonraki sayfada `after` değerini önceki `nextCursor` ile URL parametresi olarak kodla. `limit` 1–100 aralığındadır. Boş sayfanın imlecini de kaydet ve tekrar okumadan önce bekle.
2. `items` içindeki `eventId`, `kind`, `recordedAt` ve `message` alanlarını doğrula. Mesaj eşlemesi henüz kaydedilmediyse olayı güvenli biçimde beklet ve eşleme geldiğinde uzlaştır. Kayıtsız bir olayı sessizce atlayıp imleci ilerletme.
3. Aynı akış neslinde yalnız daha yüksek `revision` görünümü değiştirir. Durum sorgusu önce gelmiş olabilir. Olayın gerektirdiği bekleyen ürün eylemini ayrıca değerlendir. Eylemi kalıcı iş kimliğiyle tekilleştir. `eventId`, anahtar veya akış nesli değişince tamamlanmış eylem tekrarlanmamalı.
4. Olaylar 7 gün tutulur. `410` sonrasında izlenen tüm kimlikleri ayrı `messages.read` ile sorgula, sonra `after` olmadan örtüşen olayları işle. Eksik kanıtı kayda al. **Veritabanı geri yüklemesinde** `410` bekleme. Eski sıra korunamadıysa yeni nesle geç, geri yüklenen daha düşük sürümü de başlangıç kabul et. Bütün aboneler uzlaştırılana dek gönderimi ve dış eylemleri kapalı tut.

## 8. Entegrasyon hangi koşullarda hazır?

| Ürün deposunda çalıştırılacak test | Beklenen kanıt |
| --- | --- |
| Aynı iş iki kez, iki işçi, kabulden hemen sonra kesinti | Bir niyet, tek anahtar, aynı mesaj kimlikleri. Eski işçi son durumu ezmez |
| Şablon, dil, içerik sürümü veya gönderici izni eksik | Gönderim durur. Başka ürün, dil veya sağlayıcıya otomatik yönelmez |
| Yanlış kapsam, süresi geçmiş kimlik veya güvenilmeyen test sertifikası | Özel erişim kapalı kalır. Günlükte ileti veya anahtar yoktur |
| Zaman aşımı, `429`, `503`, süre sonu ve iptal yarışı | Bekleme, v1’de tek süre sonrası sorgu, v2’de salt okuma ve niyet iptali, yeni gönderimin durması ve her kimliğin ayrı sonucu doğrulanır |
| Boş, yinelenen, eski ve eşleme öncesi olaylar, `410` ve geri yükleme | Konum kaybı ve çift eylem yoktur. Daha düşük geri yükleme sürümü kabul edilir |
| Özellik kapatma, süreç yeniden başlatma ve kimlik yenileme | Mevcut işler özgün kanalı, anahtarı ve imleci korur. Yeni işlerin seçimi doğrulanır |

**İzleme.** İş akışı ve ortam bazında bekleyen iş sayısı, en yaşlı işin yaşı, kabul gecikmesi, hata sınıfı, belirsiz sonuç sayısı, olay okuyucunun son başarılı okuma zamanı ve sertifika bitişini izle. İş hacmine ve son tarihlere göre alarm eşiği belirle. Tanı kaydında işlem adı, HTTP durumu, bilinen hata kodu ve `requestId` yeterlidir. Ham istek, yanıt, adres, kod, token, anahtar, sertifika veya değişkenleri günlük, iz veya metriklere koyma.

**Açılış.** [Teslim formuna](template.md) ürünün değişen dosyalarını, test komutlarını, temizlenmiş kanıtları ve eksikleri yaz. Yerel başarı, [özel bağlantı kabulü](network.md) ve [canlı gönderim onayı](onboarding.md) üç ayrı sonuçtur. Platform ilgili rotayı ve geri bildirimleri doğrulayıp onay verdikten sonra kararlaştırılan tek akışla başla. Kabul, olay, alıcı sonucu ve maliyet kaydını uzlaştırmadan kapsamı genişletme.

**Geri dönüş.** Ürün bayrağıyla yeni niyetleri durdur. Gerekirse platformdan kapsamı duraklatmasını iste. Alınmış kimlikleri okumaya, uygunları iptal etmeye ve olayları uzlaştırmaya devam et. Belirsiz işleri eski kanala toplu aktarma. Geçişten önceki ve sonraki işleri kaydedilmiş kanal kararına göre ayır. Düzeltmeden sonra sentetik testi ve gerekli özel kontrolleri tekrarla.
