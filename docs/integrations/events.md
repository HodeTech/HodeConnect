# Bağımsız olay tüketicisi

[İsteğe bağlı imzalı bildirimler](notifications.md) yalnız ayrı izinle açılır. Düzenli olay okumasını sürdürün.

Olaylar için `GET /v2/events`, güncel durum için `GET /v2/messages/{id}` kullan. [Kabul makbuzunu](v2.md) ve her alıcının mesaj kimliğini sakla.

**Sözleşme** · [GET /v2/events](../../contracts/v2.openapi.json), `events.read`. Her olay o revizyondaki mesajı içerir. Bu anahtar tek başına güncel durumu sorgulayamaz. Kurtarma için aynı kapsamda `messages.read` yetkili ayrı bir okuyucu belirle. Kapsamın kalıcı imlecini tek bir mantıksal okuyucu yönetir. Aynı kapsamdaki profillere ait işleri teslim alan abonelerin ilerlemesini ayrı izle. Konumu uygulama anahtarına bağlama. Aynı servisin yeni kimlik bilgisiyle devam edilebilmelidir. HodeConnect’in sağlayıcı kuyruğuna ürün erişimi gerekmez.

[Kopyalı bildirimde](../integration.md#uygulama-ve-kopyalar) `recipients[].messageId` ile olayın `message.id` değerini eşleştir. Bir kopyanın teslim edilmesi asıl mesajın teslim edildiğini göstermez. Alıcıya özel eylemlerde kalıcı ürün işlem kimliğine ürünün alıcıya ait işlem kimliğini dahil et. Tüm bildirim için tek seferlik eylemleri kopya başına tekrarlama.

**Olay geçmişi ile makbuz süresi ayrıdır.** [Temizlik](../../src/storage/retention.ts) akışın başından başlayarak en az yedi gün önce kaydedilmiş olayları silebilir. Daha yeni bir kayda geldiğinde durur. v2 `retentionDays` değerini olay okuma aralığı olarak kullanma. Kesinti bütçeni bu pencereden kısa tut. İmleç silinen bölümde kaldıysa aşağıdaki `410` uzlaştırmasını uygula.

## Ne zaman ve nasıl oku?

Kalıcı teslimat takibi ve dış eylemler için aynı uygulama kapsamında düzenli okuma yapan bir arka plan işçisi çalıştır. Gönderim yanıtını bekleyen kullanıcı isteğini olay döngüsüne bağlama. Olaylar uygulama ve ortam düzeyindedir. Bir son kullanıcı tüm akışı görmemeli.

- İlk çağrı `GET /v2/events?limit=50`. İmleçsiz okuma saklanan en eski olaydan başlar. Önceden silinen olayları geri getirmez. `limit` 1–100, varsayılan 50. Sonraki çağrıda aynı sürüm ve yola `?after=<nextCursor>&limit=50` ekle. İmleci opak değer olarak URL parametresine kodla. Kendin üretme, çözmeye çalışma veya başka kapsama taşıma.
- Yanıtta `items[]` ve `nextCursor` bulunur. Her kayıt `eventId`, `kind`, `recordedAt` ve o sürümdeki `message` görünümünü taşır. `kind` olayın nedenini, `message.state` teslimat durumunu belirtir. Örneğin `feedback` tek başına teslimat anlamına gelmez. [Durum tablosunu](email.md) uygula.
- Sayfa doluysa işledikten sonra devam et. Boş sayfada da imleci kaydet, bekle ve aynı okuyucuyla sürdür. Bekleme aralığını gecikme hedefine göre belirle. Yedi günden eski olayların hâlâ bulunacağına güvenme. [En son başarılı kayıt zamanını izle](observability.md).
- **Olay kabul yanıtından önce geldiyse** henüz eşleşmemiş olayı aynı işlemde kapsam ve mesaj kimliğiyle kalıcı beklemeye al. İmleci ancak güvenli kayıt gerçekleşince ilerlet. Ürün niyeti ve alıcı doğrulanınca olayı yeniden değerlendir. Önceden kaydettiğin `eventId` bu değerlendirmeyi engellememeli. Eşleşme yoksa dış eylem üretme. Bekleme uzarsa operasyon incelemesi aç.

### İlk sayfa örneği

[Örnek makbuzdaki](v2.md#makbuzu-iş-kaydına-bağlama) `to[0]` için kabul olayı aşağıdaki gibi görünür. Bu örnekteki imleç temsilidir. Sonraki istekte sunucunun verdiği gerçek değeri kullan.

~~~http
HTTP/1.1 200 OK
X-Request-Id: req_ABCDEFGHIJKLMN0123456789
Content-Type: application/json

{
  "items": [{
    "eventId": "evt_0123456789abcdefghijklmn",
    "kind": "admission",
    "recordedAt": "2030-02-03T10:00:00Z",
    "message": {
      "id": "msg_abcdefghijklmn0123456789",
      "state": "queued",
      "acceptedAt": "2030-02-03T10:00:00Z",
      "updatedAt": "2030-02-03T10:00:00Z",
      "expiresAt": "2030-02-03T10:10:00Z",
      "revision": 1
    }
  }],
  "nextCursor": "AQIDBAUGBwgJCgsMDQ4PEA"
}
~~~

## Ürün veritabanındaki kayıtlar

| Kayıt | Benzersiz anahtar | Amaç |
| --- | --- | --- |
| Okuma konumu | kuruluş, proje, uygulama, ortam, tüketici, akış nesli | Son tamamlanan sayfanın `nextCursor` değeri ve yerel kilit sürümü |
| İşlenmiş olay | kapsam, tüketici, akış nesli, `eventId` | Tekrar gelen olayın aynı etkiyi yaratmasını önler |
| Mesaj görünümü | kapsam, tüketici, akış nesli, `message.id` | En büyük `revision`, durum, son güncelleme ve opak ürün referansı |
| İkincil iş | kapsam, mantıksal tüketici, kalıcı ürün işlem kimliği, eylem türü | Dış eylem için benzersiz çıkış kaydı |

Okuma konumunu, işlenmiş olayları ve mesaj görünümünü akış nesline göre ayır. Geri yükleme sonrasında aynı işlem için farklı bir `eventId` üretilebilir. Dış eylem kaydını nesilden, yenilenen sertifika ve işlem anahtarından, geçici işçi kimliğinden ve `eventId` değerinden bağımsız tut. Yeniden işlerken kalıcı ürün işlem kimliği ve eylem türüyle mevcut kaydı kontrol et.

## Bir sayfanın işlenmesi

```text
application = verified organization + project + application name + environment
scope = application + logical consumer name + active feed generation
start = loadCheckpoint(scope)
page = getEvents(after = start.cursor if present, limit = 50)
validate the entire page and require cursor progress for any nonempty page
transaction:
    lock active generation and checkpoint for scope
    if generation, worker ownership or checkpoint.version changed: rollback and read again
    for each event in page.items:
        if eventId already recorded for scope and not reconciling and not pending: continue
        record eventId for scope if absent
        if recipient mapping missing:
            upsert pending event and continue without external action
        if event.message.revision > current revision for this message:
            update projection
        for each pending effect for this operation permitted by current rules and evidence:
            enqueue once by application, logical consumer, product operation ID and action type
        clear pending marker for this mapped event
    save nextCursor and advance checkpoint.version
commit
```

İlk çalıştırmada tek bir konum kaydını benzersiz kısıtla oluştur. HTTP isteği boyunca veritabanı kilidini açık tutma. Kilit yarışını kaybeden tüketici aldığı sayfayı atar. Uygulama işlem tamamlandıktan sonra çökerse yeni konum zaten kayıtlıdır. Daha önce çökerse aynı sayfa tekrar okunur. Dış eylemi yapan işçi de aynı anahtarla tekrarları güvenle karşılamalı.

**Hata kuralları.** En az bir kayıt içeren sayfada imleç ilerlemiyorsa veya bir döngü oluştuysa konumu değiştirme. Okumayı durdur ve alarm ver. İmleci sayıya çevirip sıralama. Boş sayfada aynı imleç geçerlidir. Boş sayfada da dönen `nextCursor` değerini kaydet, bekle ve sonraki istekte `after` olarak kullan. 400 durumunda konumu ve kapsamı doğrula. 401 veya 403 durumunda kimlik bilgilerini ve izni düzelt. `429` yanıtında zorunlu, `503` yanıtında varsa `Retry-After` süresini bekle. Sınırlı tekrarlar arasında rastgele ek bekleme uygula. Aynı `after` ve `limit` ile tekrar oku, ilk sayfada yine `after` gönderme. Sayfa kaydedilmeden konumu ilerletme.

**Eylemleri uzlaştırma.** Hem `410` sonrasında hem geri yüklemede sürüm karşılaştırmasını yalnız mesaj görünümüne uygula. Her durum sorgusunda ve daha önce kaydedilmiş olanlar dahil her örtüşen olayda, ürün kayıtlarını ve mevcut kanıtları çıkış kuyruğu ve tamamlanma kayıtlarıyla karşılaştır. Hâlâ gerekli ve izinli bir eylem eksikse aynı işlemde yukarıdaki kalıcı anahtarla kuyruğa ekle. Kuyruktaki veya tamamlanmış işi tekrarlama. Kanıt yetersizse eylemi incelemeye ayır.

**Önce nesli doğrula.** Başka kapsama ait veya geçersiz bir imleç `400` döndürür. [Akış sorgusu](../../src/storage/store.ts) aynı kapsamdaki geçerli imleç hem saklanan aralığın gerisinde hem de son konumun ilerisinde kaldığında `410` döndürür. Bu yanıt tek başına kesintinin nedenini göstermez. Eski bir yedeğe dönülüp dönülmediğini işletim ekibiyle doğrula. Sonuç belirsizken dış eylemleri beklet.

**Aynı nesilde kurtarma.** Geri yükleme olmadığını doğruladıktan sonra `410` durumunda önce takip ettiğin mesaj kimliklerini `messages.read` yetkisiyle sorgula, ardından en eski tutulan sayfadan başlayarak örtüşen olayları işle, en yüksek sürümü koru ve açık kalan boşluğu kaydet. Bir durum sorgusu kayıp tüm olayların yeniden oluşturulmasını garanti etmez. Tanınmayan bir durum otomatik yeniden gönderim başlatamaz.

**Veritabanı geri yüklendiğinde** eski imleç yeniden kullanılmış bir konuma işaret edebilir. `410` bekleme. [Kurtarma planına](../runbooks/recovery.md) göre gönderimi ve dış eylemleri kapalı tut. Eksik makbuzları ve kabulden önce kaydedilen iptal engellerini [iş kayıtlarıyla](operations.md#kayıp-makbuzun-doğrulanması) uzlaştır.

1. Operasyon ekibiyle her kapsam için yeni bir akış nesli belirle. Nesli tüketicide sakla. API imlecinde bu alan yoktur. Eski okuyucuları durdur ve eski imleci, olay kümesini ve mesaj sürümü eşiğini yeni nesle taşıma.
2. Her abone için izlenen tüm mesajları `messages.read` ile sorgula. Geri yüklenen durumu eski eşikle karşılaştırmadan başlangıç olarak kabul et. Örneğin eski sürüm 8, geri yüklenen sürüm 5 ise 5’i kaydet. 4. sürümdeki olay görünümü değiştirmez, 6. sürümdeki olay günceller. Her iki olayın da bekleyen eylemlerini değerlendir. Bulunamayan veya çelişkili kayıtları ayır. Yeniden gönderim başlatma.
3. `after` vermeden ilk tutulan sayfadan başla. Görünümü yeniden kur ve eksik eylemleri kuyruğa yaz. Yeniden açma onayına kadar bu işleri çalıştırma. Boşlukları ve her abonenin uzlaştırma sonucunu kaydet. Tüm aboneler açıkça uzlaştırılmadan hizmeti açma.

Teslimat ve şikâyet aynı deneme için iki sırada da gelebilir. En yüksek sürümdeki `complained` durumunu koru. Daha sonra gelen eski teslimat kanıtı alıcı engelini kaldıramaz.

**Kabul.** Aynı sayfayı iki kez uygula, işlem ortasında kesinti oluştur, iki okuyucuyu yarıştır ve anahtarı değiştir. Her iki kurtarma yolunda da önce durum sorgusuyla 5. sürümü kaydet. Ardından eylem için gereken kanıtı taşıyan 5. sürümdeki olayı iki kez işle. Tek çıkış kaydı oluştuğunu doğrula. Aynı işlemi yeni nesilde farklı bir `eventId` ile tekrar oku. Tamamlanan eylem yeniden kuyruğa girmemeli. Olayı kabul yanıtından önce işleyip daha sonra eşlemeyi oluştur. Bekleyen işin kaybolmadığını ve eylemin bir kez oluştuğunu kanıtla. Yerel örnekler sunucunun sayfalamasını gösterir. Uygulama kendi kalıcı tüketicisini ayrıca sınar.

## Eski nesilden kalan işleri kapatma

Eski neslin işçilerini durdurup yazma yetkilerini geri çekin. Akış neslini, imleç sürümünü ve işçi sahipliğini kayıt işleminde de karşılaştırın.

| Önceki nesildeki kayıt | Yeni nesil açılmadan önce |
| --- | --- |
| Eşlenmemiş olay | Eski olayın alıcı ve iş bağlantısını sonradan gelen makbuzla yeniden arayın. Kanıtı ve kaynağını koruyun. Eski olayın sürümünü yeni görünüme yazmayın. |
| Eşlenmiş ama bekleyen eylem | Güncel izin ve iş durumuyla eylemi tekrar değerlendirin. Aynı kalıcı eylem anahtarını kullanın. Artık izin yoksa gerekçeli kapatın. |
| Dış işlemin sonucu belirsiz | Hedef sistemden önceki işlemi sorgulayın. Tamamlanmışsa kapatın. Sonucu doğrulamadan yeniden çalıştırmayın. |
| Tamamlanmış eylem | Olay kimliği, akış nesli veya mesaj sürümü değiştiğinde de ikinci kez çalıştırmayın. |

Eski neslin eşlenmemiş işlerini yeni okuyucunun kendiliğinden bulmasını beklemeyin. Her abone için taranan, kapatılan ve açık kalan kayıt sayılarını karşılaştırın. Açık bir belirsizlik varken etkilenen akışı bekletin. [İptal ve saklama](operations.md) ile [kurtarma](../runbooks/recovery.md) kararını birlikte kaydedin.

[Ürün entegrasyon rehberi](product.md) · [Entegrasyonlar](README.md)
