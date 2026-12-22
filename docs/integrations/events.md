# Bağımsız olay tüketicisi

**Sözleşme** [GET /v1/events](../integration.md), `events.read`. Bu anahtar tek başına mesaj durumunu okuyamaz. Kurtarma için aynı kapsamda `messages.read` yetkili ayrı bir okuyucu belirle. Her tüketicinin kendi konumu vardır. Konumu uygulama anahtarına bağlama. Aynı servisin yeni kimlik bilgisiyle devam edilebilmelidir. HodeMail’in sağlayıcı kuyruğuna ürün erişimi gerekmez.

## Ürün veritabanındaki kayıtlar

| Kayıt | Benzersiz anahtar | Amaç |
| --- | --- | --- |
| Okuma konumu | kuruluş, proje, uygulama, ortam, tüketici | Son tamamlanan sayfanın `nextCursor` değeri ve yerel kilit sürümü |
| İşlenmiş olay | aynı kapsam ve tüketici, `eventId` | Tekrar gelen olayın aynı etkiyi yaratmasını önler |
| Mesaj görünümü | kapsam, tüketici, `message.id` | En büyük `revision`, durum, son güncelleme ve opak ürün referansı |
| İkincil iş | kapsam, tüketici, kalıcı ürün işlem kimliği, eylem türü | Dış eylem için benzersiz çıkış kaydı |

Okuma konumunu, işlenmiş olayları ve mesaj görünümünü akış nesline göre ayır. Geri yükleme sonrasında aynı işlem için farklı bir `eventId` üretilebilir. Dış eylem kaydını nesilden ve `eventId` değerinden bağımsız tut. Yeniden işlerken kalıcı ürün işlem kimliği ve eylem türüyle mevcut kaydı kontrol et.

## Bir sayfanın işlenmesi

```text
scope = verified application binding + consumer name + active feed generation
start = loadCheckpoint(scope)
page = getEvents(after = start.cursor if present, limit = 50)
transaction:
    lock checkpoint for scope
    if generation changed or checkpoint.version differs from start.version: rollback and read again
    for each event in page.items:
        if already recorded for this consumer in this generation: continue
        record eventId
        if event.message.revision > current revision for this message:
            update projection
            enqueue permitted effect once per product operation and action type if required
    save nextCursor and advance checkpoint.version
commit
```

İlk çalıştırmada tek bir konum kaydını benzersiz kısıtla oluştur. HTTP isteği boyunca veritabanı kilidini açık tutma. Kilit yarışını kaybeden tüketici aldığı sayfayı atar. Uygulama işlem tamamlandıktan sonra çökerse yeni konum zaten kayıtlıdır. Daha önce çökerse aynı sayfa tekrar okunur. Dış eylemi yapan işçi de aynı anahtarla tekrarları güvenle karşılamalı.

**Hata kuralları.** Boş sayfada son konumu koru ve bekle. 400 durumunda konumu ve kapsamı doğrula. 401 veya 403 durumunda kimlik bilgilerini ve izni düzelt. `429` yanıtında zorunlu, `503` yanıtında varsa `Retry-After` süresini bekle. Sınırlı tekrarlar arasında rastgele ek bekleme uygula. Aynı `after` ve `limit` ile tekrar oku, ilk sayfada yine `after` gönderme. Sayfa kaydedilmeden konumu ilerletme.

**Aynı nesilde kurtarma.** `410` durumunda önce takip ettiğin mesaj kimliklerini `messages.read` yetkisiyle sorgula, ardından en eski tutulan sayfadan başlayarak örtüşen olayları işle, en yüksek sürümü koru ve açık kalan boşluğu kaydet. Bir durum sorgusu kayıp tüm olayların yeniden oluşturulmasını garanti etmez. Tanınmayan bir durum otomatik yeniden gönderim başlatamaz.

**Veritabanı geri yüklendiğinde** eski imleç yeniden kullanılmış bir konuma işaret edebilir. `410` bekleme. [Kurtarma planına](../runbooks/recovery.md) göre özgün sıra kurtarılamıyorsa gönderimi ve dış eylemleri kapalı tut.

1. Operasyon ekibiyle her kapsam için yeni bir akış nesli belirle. Nesli tüketicide sakla. API imlecinde bu alan yoktur. Eski okuyucuları durdur ve eski imleci, olay kümesini ve mesaj sürümü eşiğini yeni nesle taşıma.
2. Her abone için izlenen tüm mesajları `messages.read` ile sorgula. Geri yüklenen durumu eski eşikle karşılaştırmadan başlangıç olarak kabul et. Örneğin eski sürüm 8, geri yüklenen sürüm 5 ise 5’i kaydet. Bu nesilde 4’ü atla, 6’yı uygula. Bulunamayan veya çelişkili kayıtları ayır. Yeniden gönderim başlatma.
3. `after` vermeden ilk tutulan sayfadan başla. Tamamlanmış dış eylemleri tekrarlamadan görünümü yeniden kur. Boşlukları ve her abonenin uzlaştırma sonucunu kaydet. Tüm aboneler açıkça uzlaştırılmadan hizmeti açma.

Teslimat ve şikâyet aynı deneme için iki sırada da gelebilir. En yüksek sürümdeki `complained` durumunu koru. Daha sonra gelen eski teslimat kanıtı alıcı engelini kaldıramaz.

**Kabul.** Aynı sayfayı iki kez uygula, işlem ortasında kesinti oluştur, iki okuyucuyu yarıştır ve anahtarı değiştir. Her yan etkinin yalnız bir kez kuyruğa yazıldığını doğrula. Bu taslak ürün tarafında uygulanacaktır. Yerel örnekler sunucunun sayfalamasını gösterir.

[Entegrasyonlar](README.md)
