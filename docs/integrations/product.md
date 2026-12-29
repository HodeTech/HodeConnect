# HodeConnect uygulama entegrasyon standardı

[Ticari iletimde](subscriptions.md) kitle, izin kaydı, tercih değişiklikleri ve dalga planı üründe kalır. Tercih kaynağına ulaşılamıyorsa durun. Başka kapsamdan göndererek engeli aşmayın.

[İsteğe bağlı imzalı bildirimler](notifications.md) yalnız ayrı izinle açılır. Düzenli olay okumasını sürdürün.

## 1. Başlangıç

[Bağlantı ve yetkileri](network.md) kur, [e-posta örneğini](email.md) sentetik ortamda çalıştır. [HTTP sözleşmesinde](v2.md) yer alan `/v2` yollarını kullan. Ürün sunucusu gönderim, durum, iptal ve olay süreçlerini kendi sorumluluklarıyla eşler. Tarayıcı HodeConnect kimliği taşımaz.

### Karar ve test sahipliği

| Değişiklik | Üründe uygulayın ve sınayın | HodeConnect’te kontrol edin |
| --- | --- | --- |
| Yeni bir bildirim veya dil | Alıcıyı, iş koşulunu, dili, metni, tutarı ve hedef bağlantıyı belirleyin. Hazır `content` ile başlayabilir veya kendi `template` tanımınızı yayımlayabilirsiniz. | İşlem hakkı, izinli profil ve adres, zarf biçimi. Yönetilen şablonda ayrıca kapsam, yayın, sürüm, dil ve parametre biçimi. |
| Karar değişti | Gönderilmemiş işi ürün kuyruğunda durdurun. Kabul belirsizse özgün anahtarla [iptal isteyin](operations.md). Yeni bir iş gerekip gerekmediğine sonuçla birlikte karar verin. | İptal, aktarım ve geç kanıtları ayrı izleyin. Sağlayıcıya devredilmiş bir ileti geri çağrılamaz. |
| Teslimat sonucu geldi | Bildirimi tekilleştirin. Ödeme, giriş, üyelik veya destek işlemini kendi kaynağınızdan doğrulayın. | [Alıcı durumu ve kanıtı](events.md) okuyun. Profil veya şablon adı yeni yetki vermez. |

Başarılı `POST /v2/messages/validate` gönderim, alıcı izni veya iş verisinin doğruluğunu kanıtlamaz. Örneğin şablon bir alanı metin olarak bekliyorsa biçime uyan yanlış tutarı ancak ürün yakalar. Kimliğin kapsamıyla beklenen kapsam uyuşmazsa platform isteği reddeder. Yetkili bir kimlikle yanlış kişiyi seçmeyi önlemek ise ürüne aittir. [Sorumluluk kararı](../decisions/0021-transport-boundary.md)

## 2. Ürünü incele ve sınırları belirle

1. Mevcut SMTP, sağlayıcı SDK’sı, arka plan görevleri, yeniden denemeler, zamanlanmış işler ve elle tekrar gönderme ekranlarını çıkar. Aynı işin iki yoldan e-posta üretip üretmediğini kontrol et.
2. Her iş olayı için **tek bildirim kararı** tanımla. Örneğin alarm kimliği, durum değişikliğinin sıra numarası, abonelik kimliği ve eylem türü birlikte bir iş anahtarı olabilir. Aynı alarmdaki düzelme yeni bir olaydır. Aynı olayın kuyruktan tekrar okunması yeni bir gönderim oluşturmaz.
3. Kullanıcının bu hesaba erişimini, alıcı tercihini, dilini ve gönderim amacını ürün sunucusunda doğrula. Dışarıdan gelen HTTP isteğini HodeConnect’e aynen aktarma. Kullanıcı serbestçe bir adres listesi, şablon, gönderici veya sağlayıcı seçememeli.
4. Her kullanım için [teslim formunu](template.md) doldur. Ürün, platform ve içerik sorumlularının eksik kararlarını ayrı kaydet. Gerçek adres, gizli değer veya üretim makinesi ayrıntılarını herkese açık depoya koyma.
5. Var olan sağlayıcı varsa geçişi iş akışı bazında yap. **Hangi sistemin göndereceğini ilk niyetle birlikte kaydet.** Yeni sürümün bayrağı değişse de başlamış işleri ilk seçilen sisteme göre uzlaştır.

[Giriş kodu](identity.md), [hatırlatma](billing.md) ve [izleme](monitoring.md) örneklerinden işinize benzeyen akışın kabul ve iptal koşullarını inceleyin.

**Kapsam kararı** için [uygulama ve profil ayrımını](README.md#önce-kapsamı-seçin) kullanın. Aynı kapsamdaki tüm profiller bir tekilleştirme alanını paylaşır. İş kuyruğunuzda kapsam, iş olayı, eylem ve hedef alıcı veya sabit alıcı grubu için tek yetkili kayıt oluşturun. Aynı rolde birden fazla alıcı olabilir. Her alıcıyı rol ve dizinle ayrı eşleyin. Gövdeyi, süreyi, profili, gerekiyorsa [bildirim türünü](email.md) ve [abonelik seçimini](subscriptions.md) ilk denemede sabitleyin.

Birden fazla kapsamı birleştirirken yeni işleri kısa süre durdurun. Başlamış işleri, imleçleri, iptalleri ve eylemleri eski kapsamlarında bitirin veya uzlaştırın. Aynı anahtarı yeni kapsamda kullanmak önceki gönderimin tekrarını engellemez. Yeni kapsamı yalnız yeni niyetler için açın. [İki ürünle eşzamanlı çalışma](compatibility.md) sınamasından geçmeden eski erişimi kaldırmayın.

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

## 4. Önce yerelde çalıştır

HodeConnect deposunda `pnpm test:integration` ile istemci ve API sözleşmesini test et. [Yerel konsolda](../integration.md) aynı isteği iki kez gönderip makbuzları karşılaştır. Ürün deposundaki istemciyi de çalıştır. Kalıcı kuyrukla çökme ve tekrar denemesi yap. Sentetik sonuçları gerçek teslimat kanıtı olarak kullanma.

## 5. Özel bağlantıdan ilk mesaja

1. `GET /v2/capabilities` ile kapsam, yetki, geçerlilik ve içerik özelliklerini doğrula. [Bağlantı kontrolü](network.md) ve etkinleştirmeyi ayrı tamamla.
2. [Göndereni seç](email.md#aynı-profilden-birden-çok-adres). Mesajı `content` ile hazırla veya [yayımlanmış şablonun](catalog.md) sözleşmesini uygula. İkisini bir arada gönderme.
3. Etkin bağ kurulduğunda ve kapsam duraklatılmamışken isteği `POST /v2/messages/validate` ile denetle. Ürün işçisini [açılış onayına](onboarding.md) kadar kapalı tut. Yetki başlıklarını koru, `Idempotency-Key` gönderme. Her gönderimden önce bu ek çağrı zorunlu değildir. Bu adım teslimat veya kapasite ayırmaz. Son geçerlilik ve izinleri üründe tekrar denetle.
4. Açılış onayından sonra `POST /v2/messages` için kalıcı anahtarı kullan. `202` sonrası yeni bir gönderim oluşturma. `sub_` niyet kimliğini ve her `msg_` kimliğini kaydet.

## 6. Gönderim ve iptal işçisini uygula

### Ürün veritabanında tutulacak en az bilgi

| Kayıt | Kimlik ve alanlar | Ne zaman yazılır? |
| --- | --- | --- |
| Gönderim niyeti (outbox) | Benzersiz `(kapsam, iş_anahtarı)` ve `(kapsam, idempotency_key)`. Seçilen kanal ve API sürümü, şifreli istek, son geçerlilik, ilk deneme, deneme sayısı, bir sonraki deneme, işçi kilidinin süresi ve sürümü, iptal isteği, sonuç | Ürün değişikliğiyle aynı işlemde, ağ çağrısından önce |
| Alıcı ve mesaj eşlemesi | Benzersiz `(kapsam, messageId)`. Niyet, alıcının üründeki opak kimliği, `to/cc/bcc` ve sıra, durum, `revision` ve güncelleme zamanı | `202` yanıtındaki tüm kimlikler tek işlemde. Sonradan durum ve olay okumalarında güncellenir |
| Olay tüketimi | [İmleç, işlenmiş olay, mesaj görünümü ve ürün eylemi](events.md) | Her tam sayfa, eylem kayıtları ve yeni imleç aynı işlemde |

`Idempotency-Key` için örneğin 24 rastgele baytı dolgusuz base64url ile kodla. Anahtar 16–96 karakter olmalı ve yalnız `A-Z a-z 0-9 _ -` içermeli. E-posta, iş numarası veya kod kullanma. `reference` ayrı bir ilişkilendirme alanıdır. Tekilleştirme anahtarını buraya kopyalama. Tekilleştirme veya erişim kontrolü için kullanma. Şifreli gövdeyi sadece yetkili işçi okuyabilsin. [Makbuz kontrolü](operations.md#kayıp-makbuzun-doğrulanması) için gerekli eşlemeyi önceden kaydet. İçeriği tutma ihtiyacı veya izin verilen saklama süresi bittiğinde temizle. Gönderim süresi dolduktan sonra yalnız uzlaştırma yap. Anahtar ve sonuç eşleşmesini tekrarları engelleyecek süre boyunca koru.

**Makbuzda** her niyetin `sub_` kimliğini ve `selection` kararını sakla. Makbuz gönderici profilini verir. Belirli bir adres gerekiyorsa keşiften seçip hem `sender.profile` hem `sender.address` alanını özgün istekte sakla. Varsayılanlar teknik doğrulama ile kabul arasında değişebilir. Her `recipients` satırındaki `role` ve `index` çiftini istek dizisiyle, `messageId` değerini alıcı kaydıyla eşleştir. Aynı anahtar ve gövdeyle tekrar gönderim ve niyet sorgusu, kayıt saklandığı sürece ilk makbuzu döndürür. Yeni mesaj durumunu daha eski bir makbuzla ezme.

### Başarılı akış ve çökmeden dönüş

```text
ürün işlemi içinde
    iş değişikliğini kaydet
    aynı iş anahtarı için niyet yoksa bir kez anahtar üret, isteği dondur ve kaydet
    kaydı tamamla

işçi
    zamanı gelen tek niyeti süreli kilit ve sürümle al
    yeni gönderim için izin, iptal, hedef, bayrak ve süreyi yeniden denetle
    kilit sürümünü kaydet ve veritabanı işlemini kapat
    önceki denemenin sonucu belirsizse önce niyet sorgusuyla uzlaştır
    yeni denemeye izin varsa yetkiyi, iptali ve kilit sürümünü kontrol edip denemeyi kalıcılaştır
    yalnız izin verilen gönderimde kayıtlı anahtar ve gövdeyle POST yap
    yanıtı doğrula, kilit sürümünü tekrar denetle
    tek işlemde mesaj eşlemelerini ve sonucu yaz, varsa bekleyen iptali koru
```

İşçi yanıtı almadan veya kaydetmeden çökerse kilit süresi dolunca başka işçi **aynı** kaydı devralır. Eşzamanlı işçilerden gelen eski yanıt, daha yeni durumu veya arada alınan iptal isteğini ezmemeli. Ağ çağrısı sırasında veritabanı işlemini açık tutma.

[Salt okuma ve niyet iptalini](operations.md#1-önce-kaydın-durumunu-belirle) kullan. Son geçerliliği aşan bir işi yeniden göndermeden yalnız sorgula. Ürün izni kalktıysa belirsiz niyeti `POST /v2/submissions/cancel` ile durdur. Mesaj sunucuya aktarılmışsa geri çağrılamaz.

## 7. Olayları tüket ve kesintiden dön

Çekme için dinleyici gerekmez. [İmzalı bildirim](notifications.md) seçilirse ayrıca özel mTLS dinleyicisi gerekir. Ürünün işçisi özel API’yi okur. [Kayıt modeli, işlem sözde kodu ve kurtarma örneklerini](events.md) uygula.

1. İlk `GET /v2/events?limit=50` çağrısında `after` kullanma. Sonraki sayfada `after` değerini önceki `nextCursor` ile URL parametresi olarak kodla. `limit` 1–100 aralığındadır. Boş sayfanın imlecini de kaydet ve tekrar okumadan önce bekle.
2. `items` içindeki `eventId`, `kind`, `recordedAt` ve `message` alanlarını doğrula. Mesaj eşlemesi henüz kaydedilmediyse olayı güvenli biçimde beklet ve eşleme geldiğinde uzlaştır. Kayıtsız bir olayı sessizce atlayıp imleci ilerletme.
3. Aynı akış neslinde yalnız daha yüksek `revision` görünümü değiştirir. Durum sorgusu önce gelmiş olabilir. Olayın gerektirdiği bekleyen ürün eylemini ayrıca değerlendir. Eylemi kalıcı iş kimliğiyle tekilleştir. `eventId`, anahtar veya akış nesli değişince tamamlanmış eylem tekrarlanmamalı.
4. Yedi günden eski olaylar akışın başından silinebilir. `410` sonrasında izlenen tüm kimlikleri ayrı `messages.read` ile sorgula, sonra `after` olmadan örtüşen olayları işle. Eksik kanıtı kayda al. **Veritabanı geri yüklemesinde** `410` bekleme. Yeni nesle geç, geri yüklenen daha düşük sürümü de başlangıç kabul et. Bütün aboneler uzlaştırılana dek gönderimi ve dış eylemleri kapalı tut.

## 8. Entegrasyon hangi koşullarda hazır?

| Ürün deposunda çalıştırılacak test | Beklenen kanıt |
| --- | --- |
| Aynı iş iki kez, iki işçi, kabulden hemen sonra kesinti | Bir niyet, tek anahtar, aynı mesaj kimlikleri. Eski işçi son durumu ezmez |
| Şablon, dil, içerik sürümü veya gönderici izni eksik | Gönderim durur. Başka ürün, dil veya sağlayıcıya otomatik yönelmez |
| Yanlış kapsam, süresi geçmiş kimlik veya güvenilmeyen test sertifikası | Özel erişim kapalı kalır. Günlükte ileti veya anahtar yoktur |
| Zaman aşımı, `429`, `503`, süre sonu ve iptal yarışı | Bekleme, salt okuma ve niyet iptali, yeni gönderimin durması ve her kimliğin ayrı sonucu doğrulanır |
| Boş, yinelenen, eski ve eşleme öncesi olaylar, `410` ve geri yükleme | Konum kaybı ve çift eylem yoktur. Daha düşük geri yükleme sürümü kabul edilir |
| Özellik kapatma, süreç yeniden başlatma ve kimlik yenileme | Mevcut işler özgün kanalı, anahtarı ve imleci korur. Yeni işlerin seçimi doğrulanır |

**İzleme.** İş akışı ve ortam bazında bekleyen iş sayısı, en yaşlı işin yaşı, kabul gecikmesi, hata sınıfı, belirsiz sonuç sayısı, olay okuyucunun son başarılı okuma zamanı ve sertifika bitişini izle. İş hacmine ve son tarihlere göre alarm eşiği belirle. Tanı kaydında işlem adı, HTTP durumu, bilinen hata kodu ve `requestId` yeterlidir. Ham istek, yanıt, adres, kod, token, anahtar, sertifika veya değişkenleri günlük, iz veya metriklere koyma.

**Açılış.** [Teslim formuna](template.md) ürünün değişen dosyalarını, test komutlarını, temizlenmiş kanıtları ve eksikleri yaz. Yerel başarı, [özel bağlantı kabulü](network.md) ve [canlı gönderim onayı](onboarding.md) üç ayrı sonuçtur. Platform ilgili rotayı ve geri bildirimleri doğrulayıp onay verdikten sonra kararlaştırılan tek akışla başla. Kabul, olay, alıcı sonucu ve maliyet kaydını uzlaştırmadan kapsamı genişletme.
