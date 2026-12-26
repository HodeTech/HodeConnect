# Bir ürünü HodeConnect’e bağlamak

**API sürümünü önce belirleyin.** [v2 ile gönderim ve şablon yönetimi](integrations/v2.md) yalnız o sürüme tanımlı anahtarlarla açılır. Şablonsuz yol için katalog gerekmez. Aşağıdaki pilot, konsol ve katalog örnekleri v1 içindir.

**Yeni ürünler için başlangıç** · [Ortak entegrasyon standardı](integrations/README.md), [Ürün deposunda yapılacak işler](integrations/product.md) ve [özel ağ kurulumu](integrations/network.md). Bu sayfa yerel pilotun ayrıntılarını içerir.

[Uçtan uca e-posta rehberi](integrations/email.md) ürün sunucusunu ve olay tüketicisini bağlar. Birlikte denemek için `pnpm demo:portal` ile [konsolu](http://127.0.0.1:3141/) ve [yeni paneli](https://127.0.0.1:3143/) açın. Port doluysa terminaldeki adresleri kullanın. Bu oturumda yalnız sentetik alıcı kullanın. Uygulama ayarlarında çakışma olursa yerel değerleri sunucudakilerle karşılaştırın ve kaydetmeden önce güncel kaydı açın. Ürün API’sinin mesaj biçimi değişmedi. Davet ve rol kararları personel oturumuyla verilir, ürün API anahtarı bu işlemlere yetki vermez.

[Şablon kütüphanesi](integrations/template-library.md) ayrı bir yetkiyle veritabanında taslak kaydetmeyi, önizlemeyi ve yayınlamayı sağlar. Ürününüze özel metin ve marka için [katalog denemesini](integrations/catalog.md) izleyin. Tek alıcılı eski istekler geçerlidir. Keşif yalnız etkin izinleri gösterir. Şablon seçerken dönen dil listesini kullanın. Bir dilin desteklenmesi tek başına ilgili ürün sürümüne izin vermez. [İşçi](engineering/queue-worker.md) kuyruktaki mesajı kabul edildiği içerikle işler.

Bu rehber [yerel pilot](../README.md) içindir. Ürün, alıcının kim olduğunu ve mesajın ne zaman geçersiz olacağını belirler. HodeConnect kayıt, şablon, kuyruk, sağlayıcı ve teslimat takibini yönetir. Ürünün kendi işlem kaydıyla gönderim niyetini birlikte sakla. Bir ödeme ya da oturum açma işlemini e-posta durumuna dayanarak onaylama.

Yeni bir ürün için [bağlantı kontrol listesini](integrations/onboarding.md) kullan. Bağlantı denetiminde `messages.write` yetkisini ve `credentialExpiresAt` değerinin geçerli, gelecekte bir tarih olduğunu doğrula. [Katmanlar ve sahiplik](engineering/product-architecture.md) marka, uygulama yetkisi ve iş kararlarını ayırır.

## API konsolu

**Yerel geliştirme.** `pnpm dev` paneli ve API konsolunu yalnız sentetik teslimatla açar. Bir ürün bağlamadan önceki yönetim profili ve sürekli gönderim için [üretim geçişine](runbooks/rollout.md#continuous-production) bakın.

**Amazon SES testi.** [Stockholm hesabı sandbox’tan çıktı](roadmap/phases/03-ses/qualification.md#production-access-granted). Mevcut `pnpm sandbox` bu hesapla çalışmaz. `pnpm demo:portal` sentetik kullanım içindir. Aşağıdaki Amazon adımları yalnız ayrı ve yetkili bir sandbox hesabı için geçerlidir. [Özel kurulum](runbooks/amazon.md) tamamlandığında `pnpm sandbox` ile açın. Terminalin verdiği 3201 bağlantısında her istekte [SES sandbox’ta doğrulanmış bir alıcıya](runbooks/amazon.md#yeni-alıcı) `monitor-change` gönderebilirsiniz. Betiklerden sonraki son adresi kontrol edin. `202` sonrasında **Durumu sorgula** ile gerçek sağlayıcı olaylarını izleyin. Bekleyen gönderim ve kesintilerde otomatik yeniden deneme yoktur. Uygulama API sözleşmesi değişmedi.

### Çevrimdışı örnek

[Kurulumu](../README.md#ilk-gönderim) tamamladıktan sonra proje dizininde `pnpm demo:ui` çalıştır. [Yerel konsol](http://127.0.0.1:3101/) yalnızca `hodetech/sample/backend/development` için çalışır. Açılışta yetkileri sorgular. Tarayıcıya anahtar girmen gerekmez. Bu demoda gerçek e-posta gönderilmez. İzin listesindeki adresler de buna dahildir.

1. **Yetkiler → Gönder** ile kullanılabilir şablonları ve sınırları gör. **Şema** sekmesi seçili işlemin [OpenAPI](../contracts/openapi.yaml) tanımını özetler.
2. **Mesaj gönder** içinde bir örnek seç. İlk gönderimde düzenlenmemiş örneğin tarihleri güncellenir. Düzenlediğin JSON için UTC tarihlerini kendin kontrol et. **Gönder** ile dönen `202` kaydı doğrular. **Durumu sorgula** son durumu getirir. Bu demoda `delivered` yerel teslimat simülasyonudur.
3. Aynı içeriği aynı anahtarla tekrar gönderdiğinde aynı kimlik döner. İçeriği değiştirirsen `409` alırsın. Yeni bir mesaj için **Başlıklar → Yeni anahtar üret** düzenlediğin gövdeyi korur. **Yeni istek** örneği güncel tarihler ve yeni anahtarla baştan yükler.
4. **Planlı yenileme → Gönder → İptale geç → Gönder** ile beş dakika sonrasına planlanan mesajı iptal et. **Olay akışı → Gönder** ile değişiklikleri ve sonraki sayfanın imlecini incele.
5. **Şablonlar → Gönder** ile etkin dilleri ve değişkenleri gör. **monitor-change · v1 · tr-TR → CC/BCC ile hazırla** seçeneği yeni bir örnek doldurur. **Gönder** sonrasında sağ alttaki listeden **Asıl**, **CC 1** veya **BCC 1** seçip **Durumu sorgula** ile yalnız seçtiğin alıcıyı izle.
6. Oturum bitince `pnpm demo:ui` ile yeniden başlat ve sayfayı yenile. Önceki mesajlar yeni demoya taşınmaz.

Yanıtı klavyeyle incelemek için **Yanıtı kopyala** düğmesinden sonra **Tab** tuşuna bas. Odak **Sunucu yanıtı** alanına geçer. İstek tamamlanamazsa yeni anahtar üretmeden önce gönderim durumunu kontrol et. Gövde ve başlıklar arasında geçiş yapmak isteği yeniden göndermez.

Güvendiğin, paylaşılmayan bir geliştirme bilgisayarında yalnızca sentetik verilerle çalış. Konsol, altı işlemi yerel sunucu üzerinden çağırır. Makinedeki diğer süreçler de bu demoya erişebilir. Portları paylaşma veya dışarı yönlendirme. Ürün uygulamalarında erişim anahtarını kendi sunucunda tut.

### İstekleri düzenle ve kontrol et

Her işlemde **Dokümantasyon** ile yetkiyi, alan kurallarını, örnek yanıtı ve hata açıklamalarını aç. **Şema** teknik sözleşmeyi özetler. **Gövde** yalnızca mesaj gönderiminde vardır. Diğer işlemlerde **Parametreler** altında mesaj kimliğini ya da sayfalama alanlarını düzenle. İptal gövdesizdir. **Başlıklar** içinde `Accept` seçilebilir. Gönderimde ayrıca `Content-Type` ile `Idempotency-Key` düzenlenir. Örneğin `text/plain` göndererek `415` yanıtını inceleyebilirsin. `Authorization` sunucuda kalır.

**Betikler** her işleme ayrı, isteğe bağlı JSON kuralları uygular. İki editörde de **Örnek yükle** bulunur. Aşağıdaki akışla bir isteğin sonucunu bir sonraki istekte kullanabilirsin.

1. **Mesaj gönder → Betikler** altında iki editörde de **Örnek yükle** seç. İstek öncesi kuralı dili değiştirir ve yeni bir referans oluşturur. Yanıt sonrası kuralı kabulü ve durum adresini doğrular, kimliği `mesaj` adıyla saklar.
2. **Gönder → Yanıt → Testler** ile sonuçları incele. Kimlik kaydedildiyse **Mesaj durumu → Betikler → İstek öncesi** alanında **Örnek yükle** seç. `{{mesaj}}` değeri kimlik alanını doldurur. **Gönder** ile durumu oku.

| Kural | Davranış |
| --- | --- |
| İstek öncesi | Seçili işlemin betik panelinde gösterilen alanları değiştirir. Gövdede var olan alanlara ve `body.reference` alanına yazabilirsin. Örneğin `body.to.cc.0.address` ilk CC adresini değiştirir. Anahtar yalnızca Başlıklar’dan değiştirilir. Betik mesaj kimliğini değiştirirse yeni kimliği doğrula. Durumu sorgula ve Sonraki sayfa kısayolları seçtiğin kimliği veya imleci korur. |
| Dinamik değerler | `{{uuid}}` ve UTC’de 300 saniye sonrası için `{{now+300}}` kullan. Değişkeni değerin tamamı olarak yaz. Aynı gönderimi tekrarlarken son 32 anahtarın üretilen değerleri korunur. Yeni gönderim için yeni anahtar üret. |
| `expect` | Değer ve türü birlikte karşılaştırır. `{"exists":true}` alanın varlığını denetler. `body.items.0.kind` ilk olay türünü okur. Yanıtta `body.copies.bcc.0.id` ilk gizli alıcının kimliğini verir. |
| `save` | Bütün kontroller geçerse seçilen tekil değerleri birlikte kaydeder. Hata olursa önceki değişkenler korunur. HTTP yanıtı ve test sonucu ayrı gösterilir. |

Betikler yalnızca bu sayfanın belleğinde tutulur. Her editör için 4096 karakter, her kural nesnesi için 16 alan sınırı vardır. Betikler JavaScript çalıştırmaz, ağ isteği başlatmaz ve kalıcı kayıt oluşturmaz. Kurallar hatalıysa gönderim başlamaz. Yanıt testinin başarısız olması daha önce kabul edilen mesajı geri almaz. Gönderim belirsizse aynı anahtarı, kuralları ve gövdeyi koru. Gönderimden sonra örneği değiştirirken sıfırlama onayını reddedersen taslak ve anahtar korunur. Yeni istek örneği sıfırlar, betikleri korur. Betik ve değişkenleri ayrı temizleyebilir veya sayfayı yenileyebilirsin.

### OpenAPI üzerinden konsolu güncelle

[Konsol katmanında](../contracts/openapi.console.overlay.yaml) `actions[0].update.paths` altından yolu ve HTTP metodunu seç. [OpenAPI Overlay 1.0](https://spec.openapis.org/overlay/v1.0.0.html) biçiminin tek kök güncellemesi desteklenir. [Temel sözleşme](../contracts/openapi.yaml) katalog arşivinin doğruladığı dosyadır. Metinler ve hazır betikler bu katmanda yer alır. Tüm temel işlemler, yanıt kodları ve örnek adları eşleşmelidir. Gövde verisini değiştirmek için temel sözleşmenin işaret ettiği örnek dosyasını düzenle. Konsol tek kök güncellemesine ve tanımlanmış alanlara izin verir. `info.title` ve `info.version` katmanı tanıtır. İndirilen API belgesinin başlığı ve sürümü temel sözleşmeden gelir. Bu profil yalnız `1.0.0` biçimini destekler.

| OpenAPI alanı | Konsolda göründüğü yer |
| --- | --- |
| `summary`, `description`, `responses.<kod>.description` | İşlem adı, rehber, yanıtlar ve hata önerileri |
| `x-hodeconnect-console.hint`, `permission`, `fields`, `usage` | Kısa açıklama, yetki, alan kılavuzu ve işleme özel kullanım |
| `x-hodeconnect-console.variables` | Şablonlar kartlarında `şablon-anahtarı.alan` karşılığı Türkçe açıklama. Türler ve sınırlar API’den gelir. |
| `x-hodeconnect-console.examples` | Gönderim örneklerinin adları ve sırası. Gövde verileri temel sözleşmedeki dosyalardan gelir. |
| `x-hodeconnect-console.before`, `after`, `beforeHint` | İki editördeki **Örnek yükle** seçenekleri ve isteğe bağlı açıklama |
| Kök `x-hodeconnect-console` | Ortak erişim açıklaması, istek takibi ve betik yardımı |

YAML dosyasını kaydet ve konsolu yenile. Sayfa içindeki taslaklar silinir. Hazır betikleri kullanmak için editöre yükle. Değişiklikler için yeniden derleme gerekmez. **OpenAPI** düğmesi Türkçe açıklamalar, JSON kuralları ve gömülü örneklerle birleşik belgeyi indirir. Kişisel düzenlemeler veya oturum değerleri bu belgeye eklenmez. Katman hatalıysa dosyayı düzeltip sayfayı yenile. Değişikliği kayda almadan önce `pnpm verify` çalıştır.

## Ürün, servis ve erişim anahtarı

Her kayıt tek bir `organization / project / app / environment` birleşimidir. Bir ürün içindeki ayrı servisler farklı gönderenlere, kotalara ve olay günlüklerine sahip olabilir. Aşağıdaki örnekler önerilen ayrımı gösterir. Bu ürünlere henüz bağlantı yapılmadı.

| Kuruluş | Ürün | Servis | Ortam | Profil ve şablon |
| --- | --- | --- | --- | --- |
| hodetech | relavium | identity | development | accounts · sign-in-code v1 |
| hodetech | relavium | billing | development | billing · REST v1 `renewal-reminder` şablonunun 2. sürümü yalnızca örnek. [Relavium tutar şartı](roadmap/relavium.md) için yeni bir şablon sürümü gerekiyor. |
| hodetech | uptimefinch | notifier | development | alerts · monitor-change v1 |

Bir servisin gönderim sürecine `messages.write`, durum sorgusuna `messages.read`, zamanlayıcısına gerekirse `messages.cancel` ver. Aynı servisin teslimat dinleyicisine ayrı bir `events.read` anahtarı tanımla. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili bir durum okuyucusu hazırla. Bu anahtarlar aynı mesajları, kotaları ve tekrar önleme kayıtlarını paylaşır. Başka bir uygulama aynı projede olsa bile o olayları göremez. Birden fazla ürün izleyen dahili bir süreç, yetkili olduğu her servis için ayrı anahtar ve ayrı okuma konumu kullanır. Genel yetkili bir ürün anahtarı yoktur.

İstemci sadece kendi ürün sunucusuna erişir. HodeConnect anahtarını mobil uygulamaya, tarayıcıya, masaüstü yazılımına ya da dağıtılan CLI’a koyma. Anahtarın kapsamı sunucudaki [kayıt dosyasından](pilot.md) gelir. Kullanıcı isteğinden kuruluş, sağlayıcı, konu, HTML, bağlantı adresi veya gerçek gönderen seçilemez.

[Servis bazlı rehberler](integrations/README.md) · [Operasyon adımları](runbooks/access.md)

## 1. Yetkiyi doğrula

Her çağrıda `Authorization: Bearer <anahtar>` gönder. Örnek bir kimlik servisi için `GET /v1/capabilities` yanıtı aşağıdaki gibidir. Ürün başlangıçta kimlik, ortam, yetki ve şablon sürümünü beklediği değerlerle karşılaştırmalı.

```json
{
  "organization": "hodetech",
  "project": "relavium",
  "application": "identity",
  "environment": "development",
  "scopes": ["messages.write", "messages.read"],
  "credentialExpiresAt": "2027-03-01T00:00:00Z",
  "limitPerMinute": 30,
  "recipientLimitPerHour": 5,
  "templates": [
    {"sender":"accounts","key":"sign-in-code","version":1,
     "locales":["en-US","tr-TR"],"schedule":false,"replyProfiles":[]}
  ]
}
```

`templates` uygulamaya tanımlı profilleri gösterir. Yazma izni ayrıca gerekir. Limitler yapılandırılmış tavanlardır. Kalan kapasiteyi göstermez.

## 2. Gönderimi kaydet

`channel` alanına `"email"` yazabilirsin. Göndermezsen e-posta seçilir. [Kapsamı açık gönderim örneğinde](../contracts/examples/alert-copies.json) kanal, gönderici uygulama, asıl alıcı ve kopyalar birlikte gösterilir. Aynı anahtarla yapılan tekrarda alanı atlamak ile `email` vermek aynı işlemdir. `sms` ve diğer değerler `422 invalid_message` döndürür. Başka kanala kendiliğinden geçiş yoktur. Kanal mesajın türünü belirler. Taşıyıcıyı HodeConnect seçer.

`POST /v1/messages` için `Content-Type: application/json` ve rastgele bir `Idempotency-Key` zorunlu. Her işleme ayrı bir UUID üret. Tekrar denemelerde anahtarı, alıcıyı, içeriği ve son geçerlilik zamanını aynen koru. Örnek saat 1 Şubat 2027, 10.00 UTC. Çalışan [örnek istemci](../scripts/example.mjs) tarihi günceller.

```json
{
  "sender": "accounts",
  "to": {"address": "member@example.net"},
  "template": {
    "key": "sign-in-code", "version": 1, "locale": "tr-TR",
    "variables": {"code": "000000", "validMinutes": 5}
  },
  "expiresAt": "2027-02-01T10:05:00Z",
  "reference": "challenge_01ABC"
}
```

`202 Accepted` ile `Location: /v1/messages/msg_0123456789abcdef` döner. Durum sorgusu ve iptal aynı yanıt biçimini kullanır.

```json
{
  "id":"msg_0123456789abcdef","state":"queued","revision":1,
  "acceptedAt":"2027-02-01T10:00:00Z","updatedAt":"2027-02-01T10:00:00Z",
  "expiresAt":"2027-02-01T10:05:00Z","reference":"challenge_01ABC"
}
```

| Profil | Şablona özel alanlar | Zaman kuralı |
| --- | --- | --- |
| [accounts](../contracts/examples/sign-in.json) | `code` altı rakamlık metin, `validMinutes` 1–10 | Hemen. Ürün kodu üretir, tek kullanımlık olmasını ve süresini kendisi denetler. |
| [billing](../contracts/examples/renewal.json) | `plan`, `renewalDate` (YYYY-MM-DD), `accountPage=billing`. İsteğe bağlı `replyTo=support` ve `labels.feature=subscription` | İsteğe bağlı `sendAt` en çok 7 gün ileri, son geçerlilik planlanan zamandan en çok 24 saat sonra. |
| [alerts](../contracts/examples/incident.json) | `monitor`, `state` (down, degraded, recovered), `incidentId`. İsteğe bağlı `labels.feature=monitoring` | Hemen, en çok 15 dakika. |

Bir asıl alıcı ve izinli bildirimlerde isteğe bağlı kopyalar, en çok 32 KiB, UTF-8 JSON. `to.name` isteğe bağlı. Tarihler UTC ve tam saniye. `reference` en fazla 96 karakterlik isteğe bağlı, kişisel veri taşımayan bir iş referansıdır. Okuyuculara ve olaylara aynen gider. Şablonlardaki serbest metinleri yalnızca güvenilir ürün verisinden doldur. Kodları, adresleri veya anahtarları loglama.

## Uygulama ve kopyalar

Anahtarı kendi yapılandırmandaki kurum, proje, uygulama ve ortamla karşılaştır. Üretimde ve imzalı bağlantı bulunan her ortamda zorunlu olan `X-HodeConnect-Expected-Scope: hodetech/sample/backend/development` başlığı yanlış anahtarla işlem yapılmasını önler. Kapsamı sunucu belirler. Farklı bir değer gönderirsen `403` alırsın. Beklediğin kapsamı aynı çağrının cevabından üretme.

Üretimde her işlemde tam kapsam başlığı zorunludur. [`ses-canary` denemesinde](runbooks/rollout.md) yalnız incelenmiş `alerts` profili, izinli alıcılar ve onaylanan zaman aralığı geçerlidir. [`ses-production`](runbooks/rollout.md#continuous-production) yayınlanan profil ve şablonlara, adres izinlerine ve üretim kotalarına göre çalışır. Ürün yetkisi ve saha kabulü olmadan gönderim açılmaz.

[Yerel personel panelinde](runbooks/staff.md) `pnpm demo:staff` yalnız geçici geliştirme örnekleriyle çalışır. [Uygun sandbox hesabında `pnpm sandbox` ile açılan SES staging paneli](runbooks/amazon.md) kalıcı test veritabanını kullanır. İptal yalnız seçilen kimlik bilgisini engeller. Başlatıcı her açılışta yeni bir kimlik bilgisi üretir ve önceki iptal bu yeni anahtarı kapsamaz. Yeniden başlatmada da gönderimi durdurmak için ilgili kapsamı duraklatın. Duraklatma açıkça kaldırılana kadar geçerlidir.

`messages.write` ile `GET /v1/templates` çağır. `owner`, `key`, `version` ve `locale` yanında beklenen `content.id` değerini de karşılaştır. Aynı dilde birden çok şablon bulunabilir. Belirli yayını seçmek için kaydın tam `sender` nesnesini ve `template.content` içinde `content` değerini gönder. Seçim yoksa yalnız etkin varsayılan kullanılır. Katalog kullanmayan pilotta `content` bulunmaz. `variables` bir JSON Schema nesnesidir. `required` alanlarını ve `properties` içindeki tipleri, seçenekleri ve sınırları doğrula. [Katalog yazımı](integrations/catalog.md) metnin nasıl değiştirildiğini açıklar. Keşifte `senderAddresses` varsa listenin bir üyesini olduğu gibi `sender.address` alanına eklemek zorunludur. Bu durumda adresi atlamak, profil metni kullanmak veya başka adres vermek 403 döndürür. Liste yoksa keşifteki nesneyi aynen gönder. Eski profil metnini yalnız tek adresli geliştirme örneklerinde kullan. [Adres seçimi ve yeniden deneme](integrations/email.md#aynı-profilden-birden-çok-adres) kurallarını izle.

[Kopyalı istek örneğinde](../contracts/examples/alert-copies.json) `to.address` asıl alıcıdır. `to.cc` ve `to.bcc` ayrı ayrı en fazla dört adet `{"address":"…","name":"…"}` nesnesi alır. İsim isteğe bağlıdır. Boş listeyi hiç gönderme. Adresler büyük küçük harf farkıyla dahi tekrarlanamaz. Asıl adres ve CC herkese görünür. Bir kopyayı iptal etmek, görünen adresini diğer iletilerden silmez. Gizli adresleri gövdeye, etiketlere veya referansa yazma.

Kopyalar yalnız `maxCopiesPerList` sıfırdan büyükse kullanılabilir. Kayıt tüm alıcılar için aynı işlemde gerçekleşir. Hatalı alan veya dakika kotasından büyük grup `422`, izin eksikliği `403`, geçici kota aşımı `429` verir. Bir adresin engeli yalnız o adreste `suppressed` üretir. Tüm alıcılar kota kullanır. Tekrar için anahtarı, gönderici biçimini, liste sırasını ve zamanı sabit tut.

`202` ve `Location` asıl mesajı gösterir. Kopya varsa `copies.cc` ve `copies.bcc` içinde her alıcının kimliği ve durumu istek sırasıyla döner. Adresler dönmez. Her kimliği ayrı kaydet. Durum, iptal, olay, yeniden deneme ve ücretlendirme alıcı bazındadır. Aynı referans altında farklı sonuçlar oluşabilir.

## 3. Durumu izle veya iptal et

`GET /v1/messages/{messageId}` ile son sürümü oku. `POST /v1/messages/{messageId}/cancel` çağrısında gövde veya `Idempotency-Key` göndermek `400` döndürür. İkinci iptal de `200 cancelled` döner. Başka bir uygulamaya ait bir kimlik `404` verir.

| Durum | Ürünün yapacağı işlem |
| --- | --- |
| scheduled, queued, retry_wait | Hâlâ gerekiyorsa bekle. Gerekmiyorsa iptal et. |
| dispatching | Deneme kaydedildi. Sağlayıcı çağrısının başlayıp başlamadığı henüz bilinmiyor. Gönderici izni son kontrolde kaldırılmışsa uygun iş tekrar beklemeye dönebilir. İkinci bir istek oluşturma. |
| submitted, delayed | Sağlayıcı iletiyi kabul etti. Sonucu izle. |
| unknown | Sağlayıcı kabul etmiş olabilir. Operasyon sorumlusuna bildir ve doğrulanmış olayı bekle. |
| delivered | Alıcı sunucusu kabul etti. Yerel sağlayıcıda bu bir simülasyondur. Okunma anlamına gelmez. |
| bounced, complained, suppressed | Otomatik yeniden gönderme. Şikâyet ve kalıcı geri dönüşlerde ilgili alıcı engellenir. |
| cancelled, expired, failed | Bu iş sona erdi. Yeni iş gerekiyorsa ürün uygunluğu yeniden değerlendirsin. |

Bağlantı kontrolünde `409` adımın kullanıldığını, süresinin geçtiğini veya eşleşmediğini gösterir. Önce paneldeki kaydı incele. Gönderimde `409 conflict` aynı anahtarın farklı bir istekle kullanıldığını, `409 too_late` ise iptalin geç kaldığını belirtir. Altı işlemin her birinde süreç başına kaynak ve anahtar sınırı uygulanır. Yeni gönderimde kalıcı kota da denetlenir. `429` yanıtında `Retry-After` saniyesine uy. Gönderim için aynı anahtar ve gövdeyi, okumalar için aynı adres ve sorguyu, olaylarda son kalıcı `after` değerini koru. İptali aynı kimlikle gövdesiz ve anahtarsız yinele. Geçerli bir anahtar sonradan iptal edilirse 401 alınır. Servis duraklatıldığında yeni kayıtlar için 503 ve 30 saniyelik bekleme önerisi döner. Mevcut bir kaydı aynı istekle tekrar okuma, olay takibi ve iptal çalışır. 503 veya bağlantı kaybında varsa bekleme süresine uy. Aynı işlemi giderek uzayan ve rastgele değişen aralıklarla sınırlı sayıda dene. Süresi geçmiş kodu yenilemek için önce eski kodu üründe geçersiz kıl. [Tüm hata kodları](application-api.md) ve [alan şemaları](../contracts/openapi.yaml) sözleşmenin parçasıdır.

## 4. Olayları bağımsız tüket

Gönderim tek bir REST komutudur. Sonuçlar uygulama başına kalıcı bir olay günlüğüne yazılır. Her abone kendi konumunu tutar. Böylece örneğin teslimat takibi ve hata bildirimi aynı olayı birbirinden bağımsız alır. İlk aşamada Kafka, RabbitMQ ve internete açık bir geri çağrı adresi gerekmiyor.

```mermaid
sequenceDiagram
    participant U as Ürün sunucusu
    participant H as HodeConnect API
    participant D as PostgreSQL
    participant W as İşçi
    participant T as Teslimat dinleyicisi
    U->>H: POST /v1/messages
    H->>D: Mesaj ve ilk olayı birlikte kaydet
    H-->>U: 202 ve kimlik
    W->>D: Gönderim girişimini kaydet
    W->>W: Bağlı adaptöre bir kez ilet
    W->>D: Sonucu ve yeni sürümü kaydet
    T->>H: GET /v1/events?limit=50
    H-->>T: items ve nextCursor
    T->>T: İşlenen olaylarla konumu birlikte sakla
```

`GET /v1/events?limit=1` için örnek ilk sayfa aşağıdadır. Örnek konum temsili olduğundan gerçek yanıttaki değeri kullan.

```json
{
  "items":[{"eventId":"evt_0123456789abcdef","kind":"admission",
    "recordedAt":"2027-02-01T10:00:00Z",
    "message":{"id":"msg_0123456789abcdef","state":"queued","revision":1,
      "acceptedAt":"2027-02-01T10:00:00Z","updatedAt":"2027-02-01T10:00:00Z",
      "expiresAt":"2027-02-01T10:05:00Z","reference":"challenge_01ABC"}}],
  "nextCursor":"1_0123456789abcdef0123456789abcdef0123456789a"
}
```

1. İlk okumada `after` kullanma. Sayfa boyutu 1–100, varsayılan 50. Sonraki çağrı `GET /v1/events?after=<nextCursor>&limit=50`.
2. Okuma konumunu kuruluş, ürün, servis, ortam ve tüketici adıyla sakla. Aynı tüketicinin birden çok kopyası çalışıyorsa tek birinin konumu ilerletmesini sağla.
3. Kendi veritabanında `eventId` ile tekrarları ele. Aynı nesilde mesaj görünümünü yalnız daha yüksek `revision` ile güncelle. Bekleyen izinli eylemleri sürümden bağımsız değerlendir. Eksik eylemleri ürünün çıkış kuyruğuna yaz ve tüm sayfa işlendikten sonra aynı işlemde `nextCursor` kaydet.
4. Boş sayfada konumu koru. Kısa bir beklemeden sonra tekrar sor. Kesinti sonrası aynı sayfa yeniden gelebilir. Okuma diğer abonelerin kayıtlarını silmez.
5. Son yedi günlük olaylar tutulur. İmleç saklama aralığının dışında kaldığında `410 cursor_expired` alınır. Önce takip edilen kimlikleri `messages.read` yetkili durum sorgusuyla uzlaştır, ardından tutulan ilk sayfadan başlayarak örtüşen olayları işle ve en yüksek sürümleri koru. Geçmişin tamamı yeniden kurulamayabilir. Normal durum kayıtları 30 gün tutulur.

**Geri yükleme sonrası** eski imleç geçerli görünse bile [kurtarma prosedürünü](runbooks/recovery.md) uygula. Özgün olay sırası kurtarılamıyorsa gönderimi ve abone eylemlerini durdurulmuş tut. Operasyon ekibiyle yeni bir akış nesli başlat. API imleci nesil bilgisi taşımaz. Her abone için eski imleci ve sürüm eşiğini devreden çıkar. İzlenen her kimliği `messages.read` ile sorgula. Geri yüklenen durum daha düşük bir `revision` taşısa bile onu yeni başlangıç olarak kaydet. Tutulan ilk sayfadan itibaren görünümü yalnız yeni nesildeki artışlarla güncelle. `410` kurtarmasında olduğu gibi durum sorgusunda ve örtüşen olaylarda eksik eylemleri nesilden bağımsız anahtarla kuyruğa yaz. Tamamlanmış eylemleri yineleme. Eksik veya çelişkili kayıtları ayır ve hizmeti açmadan önce [her abonenin uzlaştırıldığını doğrula](integrations/events.md).

SES’in SNS → SQS akışı HodeConnect’in sağlayıcıdan teslimat bilgisi alması içindir. Ürünler bu kuyruğa erişmez. İleride imzalı webhook eklenirse aynı olay kimliği ve sürümü kullanılacak. Bağlantı kesintilerinde REST günlüğünden eksikler tamamlanabilecek.

## Kalıcı personel oturumu

[Özel personel API’si](../contracts/staff.openapi.json) yönetim panelinin aynı kökendeki sunucusudur. Ürün anahtarı ve personel oturumu birbirinin yerine kullanılamaz. [Yalıtılmış denemede](runbooks/staff.md) `pnpm demo:portal` komutu sentetik hesaplarla [doğrudan atamayı, daveti ve çalışan taleplerini](runbooks/staff.md#kullanıcı-ve-davet-yönetimi) sınar. Konsol ile aynı kapsamı görmek için yönetici olarak `sample / backend` seçin. Yönetici seçimi doğrudan geçerlidir. Davet akışında yalnız çalışanın kabulü beklenir. Özel kurulumda yöneticinizin verdiği HTTPS alan adını ve kurum kimliğinizi kullanın. Yetkiler uygulama ve ortama bağlıdır. Ortam değiştirince yeniden giriş gerekir. Ürünlerin `/v1` sözleşmesi değişmedi.

## İmzalı uygulama bağlantısı

[Özel bağlantı denetiminde](integrations/network.md) panelde kontrolü başlat. Seçilen tek yetkili anahtarla v1 için `pnpm mail:check --probe`, v2 için `pnpm mail:check --probe-v2` çalıştır. Yalnız bu akıştaki `409 conflict` artık kullanılamayan bir denetime işaret eder. Normal çağrılarda denetim başlığı gönderme. Tam durdurma, okuma ve iptal isteklerini de keser. Eski anahtarlarla tekrar deneme yapma.
