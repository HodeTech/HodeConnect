# Uygulama API’si ve teslimat akışı

**M4e-08…10 · Yerel v2.** Kurulumda [entegrasyon standardını](../../../integrations/README.md) ve [OpenAPI sözleşmesini](../../../../contracts/v2.openapi.json) izleyin. [Şablon örneği](content.md) · [Kotalar ve kullanım](usage.md) · [Kabul](qualification.md).

## M4e-08 · Kısa yol

Özel bağlantıda mTLS, tek işlem hakkıyla eşleşen Bearer ve `X-HodeConnect-Expected-Scope` kullanılır. Kimlik tam kapsamı belirler. İstek içinde organizasyon adını tekrar yazmak gerekmez. Bu örneklerin her biri ayrı bir iş niyetidir. Gönderimde `Content-Type: application/json` ve kalıcı `Idempotency-Key` kullanılır.

### Şablonsuz gönderim

`POST /v2/messages` çağrısında tek varsayılan gönderici ve olağan geçerlilik ayarı varsa aşağıdaki istek yeterlidir. Şablon, dil, marka, şablon değişkenleri ve içerik yayın adımı gerekmez. Öncesinde keşif, doğrulama veya önizleme çağrısı yapmak zorunlu değildir.

~~~json
{
  "to": [{ "address": "reader@example.org" }],
  "content": {
    "subject": "Raporunuz hazır",
    "text": "Raporunuzu hesabınızdaki Raporlar bölümünden açabilirsiniz."
  }
}
~~~

Aynı hizmet yalnız HTML ile de çalışır. Uygulama her iki sürümü hazırladıysa aynı `content` içinde `text` ve `html` birlikte verilir.

~~~json
{
  "to": [{ "address": "reader@example.org" }],
  "content": {
    "subject": "Raporunuz hazır",
    "html": "<p><a href=\"https://reports.example.org/archive\">Raporu aç</a></p>"
  }
}
~~~

- `content.subject` bir başlık değeridir. `text` ve `html` alanlarından en az biri bulunur. Biçimlerden birinin eksik olması diğerini üretme veya reddetme nedeni oluşturmaz. [SES ileti biçimi](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_Message.html) bu üç gövde seçimini destekler. Gövdeyi yalnızca sağlanan parçalarla hazırla.
- `content.locale` isteğe bağlı rapor bilgisidir. Gövdenin dilini saptama, çevirmeye çalışma veya katalogla karşılaştırma. Parametre, şablon işareti, URL, renk, marka, kod, isim, tutar veya bağlantı hedefi arama. İçerikteki `{{title}}` metni aynen kalır.
- `messages.write` hakkı v2 için tanımlanmış uygulamada doğrudan gönderimi kapsar. Metin ve HTML aynı hakkı kullanır. `templates.manage`, katalog okuma ve ek bir içerik onayı istenmez. Mevcut v1 kimliklerine geçiş sırasında kendiliğinden v2 hakkı verilmez.
- [Posta başlıklarını](https://www.rfc-editor.org/rfc/rfc5322.html#section-2.2) HodeConnect üretir. Başlık değerinde satır sonu gibi yeni bir başlık oluşturabilecek girdiyi reddet. Gövdedeki satır sonlarını koru. İletim için gereken karakter kodlaması ve MIME düzeni dışında konu ve gövdeyi değiştirme. HTML temizleme, bağlantı değiştirme, izleme ekleme, imza veya alt bilgi ekleme yoktur.
- Adreslerin uygunluğu ve gövdenin alıcıya güvenle gösterilebilmesi uygulamaya aittir. HodeConnect yalnız adres biçimini, yetkili göndericiyi, kopya görünürlüğünü, teknik boyut ve sağlayıcı uyumunu, zamanlamayı, açık kuralları ve teslimat engellerini denetler. İletiye gömülü kaynakları indirme. [Önizleme](content.md#önizleme-ve-gönderim) özgün içerikten ayrı kalır.

### Yönetilen şablonla gönderim

**Yönetilen şablon.** Yalnız bir geçerli varsayılan gönderici bulunduğunda aşağıdaki alanlar yeterlidir. Örnek yayın, Avusturya Almancası için Almancayı açıkça eşlemiştir.

~~~json
{
  "to": [{ "address": "reader@example.org" }],
  "template": {
    "key": "report-ready",
    "contractVersion": 1,
    "locale": "de-AT",
    "variables": { "title": "Monatsbericht", "count": 12 }
  }
}
~~~

### İsteğe bağlı alanlar

Şablonsuz bir çağrıda farklı bir gönderici, yanıt profili ve iş referansı seçilebilir. Aşağıdaki örnek aynı iletinin iki biçimini de içerir.

~~~json
{
  "sender": { "profile": "service", "address": "updates@example.org" },
  "to": [{ "address": "reader@example.org", "name": "Örnek Kullanıcı" }],
  "replyTo": "service-desk",
  "content": {
    "locale": "tr",
    "subject": "Dışa aktarma tamamlandı",
    "text": "Raporunuz hazır.\nHesabınızdaki Raporlar bölümünden açabilirsiniz.",
    "html": "<p>Raporunuz hazır.</p><p>Hesabınızdaki <strong>Raporlar</strong> bölümünden açabilirsiniz.</p>"
  },
  "reference": "export_042"
}
~~~

### Ortak işlem kuralları

Her çağrıda `template` veya `content` alanlarından tam biri seçilir. İkisi de eksikse veya ikisi birden verilirse `422` döner. `channel` atlanırsa e-posta seçilir. Sınıf, uygulamanın yetkili ayarlarından veya seçilen şablon yayınından gelir. Hazır gövde için ayrı bir içerik profili gerekmez. Kullanıcı önceliği bir metinle yükseltemez. Yalnız şablon yolunda `template.contentVersion` belirtilebilir. Atlanırsa etkin sürüm ve dil bir kez çözülür. Bu örneklerde olağan işlem sınıfının varsayılan geçerlilik süresi tanımlıdır. Kişiye özgü son geçerliliği olan akışlarda uygulama `expiresAt` vermelidir.

| İşlem | İşlev ve sınır |
| --- | --- |
| `GET /v2/capabilities` | Etkin kapsam, sınıflar, gönderici varsayılanı, içerik yolları, kopya ve zamanlama, isteğe bağlı kota modu, saklama süresi ve politika sürümü |
| `GET /v2/templates` ve tek sürüm ayrıntısı | İzinli profil, şablon, dil, içerik sürümleri, alan şeması ve dil alternatifleri. Arama, imleç, güncel sürüm denetimi. Gönderim anahtarı taslak metinleri okuyamaz |
| `POST /v2/messages/validate` | İsteğe bağlı teknik denetim. Zarf, erişim ve taşıma uygunluğunu, yalnız yönetilen şablonda parametre biçimini denetle. Gerçek gönderim, engel listesi açıklaması, kayıt, rezervasyon ve maliyet yok. İçerik önizlemesi ayrı haktır. Gerçek kabul koşulları tekrar değerlendirilir |
| `POST /v2/messages` | Tek niyetin sıralı alıcılarını atomik kabul et. `202` ile kalıcı kimlikler ve verilen kararlar dön. İstemci aynı iş için sürüm veya API yolu değiştirmez |
| `POST /v2/submissions/lookup` | `messages.read` ve gövdede özgün niyet anahtarıyla salt okuma. Anahtarı URL’ye taşıma. Henüz bulunamaması geç gelen ilk kabulü dışlamaz |
| `POST /v2/submissions/cancel` | `messages.cancel` ile özgün anahtara göre iptal. Henüz kayıt yoksa aynı kapsam ve anahtarda saklama süresi boyunca engel bırak. Önceden devredilenler için ayrı sonuç |
| `GET /v2/messages/{id}` ve `POST /v2/messages/{id}/cancel` | Tek alıcı durumunu ve revizyonunu oku veya iptal edilebilir zarfı durdur. Geç iptali başarı diye gösterme |
| `GET /v2/events` | Yetkili kapsam, kararlı imleç, sıralı ve tekrar okunabilir olaylar. Nesil değişiminde [kurtarma](../../../integrations/events.md) uygulanır |

Şablonsuz çağrıda `selection`, `mode: "direct"`, seçilen gönderici ve politika sürümünü taşır. Şablon kimliği ve üretilmiş dil bilgisi eklenmez. Yönetilen şablon örneğinin kısaltılmış hedef makbuzu aşağıdadır. `recipients` istek sırasına bağlanır. Adresler yanıt içinde tekrar edilmez.

~~~json
{
  "id": "sub_example00000000000000001",
  "acceptedAt": "2027-02-01T10:00:00Z",
  "expiresAt": "2027-02-01T12:00:00Z",
  "selection": {
    "mode": "template",
    "key": "report-ready",
    "contractVersion": 1,
    "contentVersion": 3,
    "requestedLocale": "de-AT",
    "resolvedLocale": "de",
    "senderProfile": "service",
    "policyRevision": 8
  },
  "recipients": [
    { "role": "to", "index": 0, "messageId": "msg_example00000000000000001", "state": "queued", "revision": 1 }
  ]
}
~~~

### Tekilleştirme, hata ve iptal

Ürün iş kaydıyla birlikte özgün gövdeyi, API sürümünü, anahtarı, alıcı sırasını ve son zamanı güvenli çıkış kuyruğuna yazar. Tüm işlemler kapsam ve güncel hakla doğrulanır. Aynı anahtarla sorgu, kabul ve niyet iptali aynı kapsam kilidi altında işlemsel olarak sıralanır. Aynı gövdeye ilk makbuzu dön. Değişmiş gövde veya diğer API sürümü aynı anahtarla gelirse `409` ver. Anahtar değişimi erişimi yeniler, niyeti yenilemez. İçerik, zaman ve varsayılanlar tekrar hesaplanmaz.

v2 saklama penceresi keşifte açıklanır. İki sürüm çalışırken v1’in gönderim yolunda da v2 niyeti veya iptal engeli öncelikle denetlenir. Sürüm bilgisi bulunmayan eski niyetler v1’e aittir. Eşleşme ve iptal engeli azami iş ömrü, desteklenen tekrar süresi ve ilgili açık denemeleri kapsar. Saklama sonrasında eski işi otomatik tekrar etme. İstemcinin ilk iş anahtarı ürün kaydında yaşamaya devam eder. v1’in [30 günlük mevcut tekrar protokolünü](../../../integrations/operations.md) koru.

| Gözlem | Karar |
| --- | --- |
| `400/413/415/422` | Kararlı neden, alan yolu ve düzeltme yardımını göster. Yönetilen şablonda `422 locale_unavailable` için keşifteki izinli seçimleri sun. Kesin ret doğrulanırsa düzeltilmiş işi ayrı takip et |
| `401/403/404` | İlgili erişimi ve kapsamı kontrol et. Başka uygulamaya ait kayıtları doğrulama. Kayıp kabul aramasındaki boş sonuçta iptal talebi varsa niyet engelini yaz |
| `409` | Anahtar çakışması, geç iptal veya eski sürüm için farklı kod. Güncel durumu oku, otomatik yeni anahtar oluşturma |
| `429/503` | Kaynağı ayır. Tanımlı geçici ret için `Retry-After` ve rastgele gecikme kullan. Duraklatma, iptal, son zaman ve işlem bütçesini gözet. Ağ geçidinin kesinlik taşımayan yanıtını belirsiz işle |
| Yanıt kaybı, yarım makbuz, zaman aşımı | Salt okuma ile sorgula. Hâlâ izinli, süresi geçmemiş aynı niyet için aynı gövde ve anahtarı kullan. Hak geri çekilmişse gönderimi tekrarlama. İptal ve uzlaştırma yoluna geç |
| Sağlayıcı sonucu `unknown` | Yeni devir yok. Rezervasyonu tut, geri bildirimi işle, bağımsız kanıtla uzlaştır. Yalnız kesin ve geçici reddedilmiş deneme tekrar edilebilir |
| Olayda `410` veya geri yükleme | İlgili tüketiciyi durdur. İzlenen her mesajı uzlaştır. Geri yüklemede daha düşük revizyonu da kabul eden yeni nesil başlat. Tamamlanmış yan etkilerin iş anahtarları nesilden bağımsız kalır |

Hata zarfı `{"code":"locale_unavailable","field":"/template/locale","requestId":"req_example00000000000000001"}` biçimindedir. Sunucu, alıcı veya gönderilen değeri yansıtmaz. [Mevcut istemci](../../../../scripts/integration/email.ts) korunur. Ayrı v2 istemcisi zaman aşımı, iptal, gövde doğrulama, giriş, ret, izleme ve olay örneklerini çalıştırır.

## M4e-09 · Alıcı ve zaman seçimi

- Tek To en kısa yoldur. Çoklu To için varsayılan `individual` her alıcıya yalnız kendi adresini gösterir. Farklı kişiselleştirme veya diller ayrı niyetlerdir. Ortak görünür grup için `visibility: "shared"` açıkça istenir. CC ve BCC bu modda yetkiye bağlıdır. Tekilleştirme tüm listelere uygulanır. Beklenmeyen görünürlükte doğrulama hatası dön.
- Ortak modda To ve CC tüm zarflarda görünür. HodeConnect BCC listesini başlığa, gövdeye, başka alıcının kaydına veya genel olaylara eklemez. Uygulama hazırladığı içerikte gizli alıcıları açıklamamaktan sorumludur. Her kopya kendi dış zarfına sahiptir. Adres paylaşımı uygun değilse ayrı mod kullanılmalıdır. Engellenen veya iptal edilen alıcının ortak görünür başlıktaki adresinin kalabileceğini önizlemede göster.
- Alıcı ve kopya uygunluğunu uygulama belirler. Kayıtlı tek alıcı veya kopya kuralını gönderici ve teslimat ayarlarından uygula. Metne bakarak sınıf atama. Dönen yanıtı hedefleyecek profil ve gerçek posta kutusu doğrulanmış olmalıdır. Yanıt adresi gelen posta servisi kurmaz.
- Adresin görünen adı Unicode olabilir. Alan adını desteklenen uluslararası biçimde değerlendir. [SES adres kuralları](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_Destination.html) nedeniyle bu yolda ASCII dışı yerel kısmı dönüştürüp başka adrese gönderme. Dil, gösterim adı ve posta kutusu uyumluluğunu ayrı açıkla.
- `sendAt` verilmezse ilk uygun anı, `expiresAt` verilmezse yalnız izinli sınıfın tanımlı varsayılanını kullan. Uygulama saat dilimini ve tatil kararını belirler. İletişim için kesin UTC anları saklanır. İzinli gönderim aralığı, gerçek son zaman, içerik ve dosya geçerliliği kesişmiyorsa kabul öncesi bildir. Bekleme veya tekrar son zamanı uzatmaz.
- Ürün kendi şemasındaki işlem etiketlerini ve kişisel bilgi taşımayan referansını kullanabilir. Bunlar yetki, başlık, sınıf veya serbest metrik etiketi üretemez. Birden çok alıcının farklı içeriklerle ayrı sonuç aldığı toplu iş [M6-03](../06-service-mail/README.md) kapsamındadır.

## M4e-10 · Kalıcı teslimat ve gözlem

1. Ortak zarfı ve kodlanmış boyutu denetle. Hazır içerikte şablon çözümleyicisine girme. Yalnız şablon isteğinde sürüm ve parametre biçimini kontrol et. Son işlemde yetki veya ilgili sürüm değiştiyse yeniden çöz veya çakışma bildir. Uzun derlemeyi kapsam kilidi altında yürütme.
2. İşçi hazır zarfları uygulamalar ve sınıflar arasında adil seçer. Beklemede olan iş diğer kapsamları kilitlemez. Sağlayıcı hesabı için ortak hız ve paralellik, kullanıcı seçerse [kota](usage.md) uygulanır. Fiyat, gövde, başlık ve eklerin kodlanmış boyutu hesaba girer.
3. Devirden hemen önce güncel durdurma, iptal, alıcı engeli, süre, dosya, izin ve rota denetlenir. Kesin gönderilmemiş girişimin rezervasyonunu bırak. Belirsizliği kesin ret olarak değerlendirme. Kapatılan şablonu başka içerikle veya farklı sağlayıcıyla değiştirme.
4. Geri bildirim özgün rota, zarf, deneme ve sağlayıcı kimliğiyle eşleşir. Tekrarlı veya geç olaylar eski sonucu iki kez işleyemez. Alıcı kısıtlaması politika düzeyinde yayılır. Diğer uygulamalara engelin kaynağı açıklanmaz.
5. Tüketici olayları dayanıklı yazar, bekleyen yan etkileri güncel durum revizyonundan bağımsız değerlendirir, sonra imleci ilerletir. Ortak akışta eski okuyucuyu bozabilecek alanlar ayrı v2 görünümünde kalır. Sürüm geçişinde itiraz ve kurtarma kayıtları kaybolmaz.

**Teslimatın anlamı.** `202` HodeConnect’in kalıcı kabulüdür. Sağlayıcı kabulü dış sisteme devri gösterir. [Teslimat olayı](https://docs.aws.amazon.com/ses/latest/dg/monitor-sending-activity.html) alıcının posta sunucusunun kabulünü bildirir. Gelen kutusuna yerleşim, iletiyi okuma veya doğru kişinin işlemi yapması bu olayla kanıtlanmaz. Sağlayıcının sonradan bildirdiği ret, gecikme veya geri dönüş ilgili zarfın geçmişinde görünür.

**Test ve geri alma.** [Kabul](../../../../src/storage/admission.ts), [işçi](../../../../src/storage/dispatch.ts), [adaptör](../../../../src/delivery/ses/send.ts), [kopyalar](../../../../test/scoped-submission.test.ts), [çökme](../../../../test/crash.test.ts), [sağlayıcı](../../../../test/provider.test.ts) ve [geçiş](../../../../test/rollout.test.ts) için T62, T68, T70–73 ve T83–85. Tutarsızlıkta ilgili v2 kabulünü durdur. Kimliği belirsiz işleri uzlaştır. Eski v1 yoluna otomatik tekrar gönderme.

## M4e-08, M4e-09, M4e-10 · Uygulama kaydı

26 Aralık 2026 · API ve platform, `50ac3e8` sonrası. [Kabul ve niyet](../../../../src/messaging/submission.ts), [işçi](../../../../src/storage/dispatch.ts), [istemci](../../../../scripts/integration/email.ts) ve [v2 sözleşmesi](../../../../contracts/v2.openapi.json). [Yalıtılmış HTTP ve PostgreSQL](../../../../test/messaging.test.ts) doğrulamasında ilk koşu kapasite eşlemesinde yanlış tablo başvurusu buldu. Düzeltme sonrasında 228 servis ve 7 ek test geçti. İçerik yalnız şifreli işte, tekil alıcı adresi yalnız o alıcının zarfında kalır. v2 kabulünü geri almak için yazıcıyı kapat, iptal engellerini koru ve aynı işçiyi geri bildirimle uzlaştır. Gerçek sağlayıcı, tepe yükü ve bağımsız geçiş açık. [İstek ve kurtarma](../../../integrations/v2.md).

**26 Aralık 2026 · M4e-09.** İlk turda karma kapsam, aylık dönem ve istemci kurtarması düzeltildi. `cfa3d59` sonrası [ayrı roller](../../../../test/messaging-roles.test.ts), [dönem testi](../../../../test/v2quota.test.ts) ve [istemci](../../../../test/v2contract.test.ts) ile doğrulandı. Sentetik Docker üzerinde `pnpm verify` geçti. Ortak kapasite ve tarife açık kalır. Eski imzalı kararlar için yeni sürüme otomatik geçiş yok. Geri dönüşte yeni kabulü durdurun ve yürürlükteki sayaç ile makbuzları koruyun.

M4e-10 · Ayrı çalışma rolleriyle iki kapsamda kabul, iptal, devir ve sonuç doğrulandı. `pnpm test:integration`, `pnpm ses:drill` ve `pnpm bench:quota` yerel olarak geçti. SES provası sentetiktir. Kapasite ölçümü v1 kıyaslamasıdır. Bildirim sağlayıcısına gönderim yapılmadı.
