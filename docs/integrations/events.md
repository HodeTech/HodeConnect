# Bağımsız olay tüketicisi

**Sözleşme** [GET /v1/events](../integration.md), `events.read`. Bu anahtar tek başına mesaj durumunu okuyamaz. Kurtarma için aynı kapsamda `messages.read` yetkili ayrı bir okuyucu belirle. Her tüketicinin kendi konumu vardır. Konumu uygulama anahtarına bağlama. Aynı servisin yeni kimlik bilgisiyle devam edilebilmelidir. HodeMail’in sağlayıcı kuyruğuna ürün erişimi gerekmez.

## Ürün veritabanındaki kayıtlar

| Kayıt | Benzersiz anahtar | Amaç |
| --- | --- | --- |
| Okuma konumu | kuruluş, proje, uygulama, ortam, tüketici | Son tamamlanan sayfanın `nextCursor` değeri ve yerel kilit sürümü |
| İşlenmiş olay | aynı kapsam ve tüketici, `eventId` | Tekrar gelen olayın aynı etkiyi yaratmasını önler |
| Mesaj görünümü | kapsam, tüketici, `message.id` | En büyük `revision`, durum, son güncelleme ve opak ürün referansı |
| İkincil iş | kapsam, tüketici, olay, işlem türü | Dış eylem için benzersiz çıkış kaydı |

## Bir sayfanın işlenmesi

```text
scope = verified application binding + consumer name
start = loadCheckpoint(scope)
page = getEvents(after = start.cursor if present, limit = 50)
transaction:
    lock checkpoint for scope
    if checkpoint.version differs from start.version: rollback and read again
    for each event in page.items:
        if already recorded for this consumer: continue
        record eventId
        if event.message.revision > current revision for this message:
            update projection
            enqueue permitted effect once if required
    save nextCursor and advance checkpoint.version
commit
```

İlk çalıştırmada tek bir konum kaydını benzersiz kısıtla oluştur. HTTP isteği boyunca veritabanı kilidini açık tutma. Kilit yarışını kaybeden tüketici aldığı sayfayı atar. Uygulama işlem tamamlandıktan sonra çökerse yeni konum zaten kayıtlıdır. Daha önce çökerse aynı sayfa tekrar okunur. Dış eylemi yapan işçi de aynı anahtarla tekrarları güvenle karşılamalı.

**Hata kuralları.** Boş sayfada son konumu koru ve bekle. 400 durumunda konumu ve kapsamı doğrula. 401 veya 403 durumunda kimlik bilgilerini ve izni düzelt. `429` yanıtında zorunlu, `503` yanıtında varsa `Retry-After` süresini bekle. Sınırlı tekrarlar arasında rastgele ek bekleme uygula. Aynı `after` ve `limit` ile tekrar oku, ilk sayfada yine `after` gönderme. Sayfa kaydedilmeden konumu ilerletme.

**Kurtarma.** `410` durumunda önce takip ettiğin mesaj kimliklerini `messages.read` yetkisiyle sorgula, ardından en eski tutulan sayfadan başlayarak örtüşen olayları işle, en yüksek sürümü koru ve açık kalan boşluğu kaydet. Bir durum sorgusu kayıp tüm olayların yeniden oluşturulmasını garanti etmez. Tanınmayan bir durum otomatik yeniden gönderim başlatamaz.

Teslimat ve şikâyet aynı deneme için iki sırada da gelebilir. En yüksek sürümdeki `complained` durumunu koru. Daha sonra gelen eski teslimat kanıtı alıcı engelini kaldıramaz.

**Kabul.** Aynı sayfayı iki kez uygula, işlem ortasında kesinti oluştur, iki okuyucuyu yarıştır ve anahtarı değiştir. Her yan etkinin yalnız bir kez kuyruğa yazıldığını doğrula. Bu taslak ürün tarafında uygulanacaktır. Yerel örnekler sunucunun sayfalamasını gösterir.

[Entegrasyonlar](README.md)
