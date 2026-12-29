# İsteğe bağlı imzalı olay bildirimleri

**Karar.** Düzenli [olay okuma](events.md) yeterliyse ek bir servis kurmanız gerekmez. Daha hızlı haberdar olmak istiyorsanız önceden onaylanmış ürün sunucunuzda özel bir HTTPS uç noktası hazırlayın. HodeConnect yeni bir olay olduğunda bu uç noktaya imzalı bir bildirim gönderir. Olay geçmişini ve doğrulanmış son durumu yine özel REST v2 API’sinden alın. Kullanıcı işlemi bildirim işçisini beklemez.

## Kurulum ve keşif

1. Ürün ve operasyon, uygulama kapsamı, sorumlu ekip, abonelik adı, nesil, TLS kimlikleri, hedefin sabit özel adresi ve imza anahtarları üzerinde anlaşır. [Kurulum ve izinler](../runbooks/notifications.md) doğrulanır. Mesaj isteğine hedef URL veya anahtar eklemeyin.
2. Önce ürünün bağımsız `events.read` anahtarını, kalıcı imlecini ve düzenli çekme görevini doğrulayın. İşçi için yalnız `events.read` yetkili ayrı bir kimlik gerekir. `GET /v2/extensions` yanıtında `notifications` alanı bu kimliğin onaylanan plan özetidir. İzin yoksa veya imzalı bağ yalnız denetim modundaysa `null` döner. Bildirim işçisini etkin bağ ve doğrulanmış özet ile başlatın. Diğer ürün anahtarlarında bu değer aboneliğin genel durumunu göstermez. Mevcut ürün okuyucusu kendi kimliği ve imleciyle devam eder. [İmzalı eşleşmede](network.md) ikisini ayrı kaydedin. İşçinin okuması ürününüzün son bağlantı göstergesini güncellemez.
3. Hedefte TLS 1.3 ve karşılıklı sertifika doğrulaması kullanın. Aynı yolda hem HEAD hem POST için yalnız onaylı işçi sertifikasını kabul edin. `HEAD /hodeconnect/events` ön kontrolünde TLS katmanının doğruladığı **istemci yaprak sertifikasının DER baytları** üzerinden SHA-256 hesaplayın. 204 yanıtına tek `X-HodeConnect-Client-SHA256` başlığında 64 küçük harfli onaltılık karakter yazın. İstekten gelen bir başlığı yansıtmayın. SPKI özeti bu alanda geçmez. Gövde veya iş üretmeyin. Güvenilir TLS sonlandırıcısı kullanıyorsanız denetimi ve yanıtı orada uygulayın. Yetkisiz istemciyi bağlantıda veya 403 ile reddedin. İşçi eksik ya da yanlış özette ön kontrolü geçemez.
4. `POST /hodeconnect/events` için yönlendirme yapmayın. Gövde JSON, UTF-8, en çok 4.096 bayt. Tek bir `X-HodeConnect-Signature` başlığı gerekir. TLS kontrolü, imza denetimi ve kalıcı kayıt tamamlanana kadar başarı vermeyin.

## İmza ve içerik

[OpenAPI webhooks.deliveryEvent](../../contracts/v2.openapi.json) ve [referans doğrulayıcı](../../src/notifications/protocol.ts) aynı sözleşmeyi kullanır. İşçi özel anahtarını paylaşmaz. Alıcı yalnız önceden bağlanmış Ed25519 açık anahtarlarını kullanır. `keyId` açık anahtarın SPKI DER baytlarının küçük harfli SHA-256 özetidir. Bildirimdeki kimlikle bir ağ adresinden anahtar indirmeyin.

[Doğrulama örneği](../../contracts/notification-vector.json) ve sözleşmedeki `x-hodeconnect-signature.vector` aynı sabit veriyi içerir. Test saati için `issuedAt * 1000` milisaniye kullanın. Beklenen `validUntil` bu andan sonra olmalıdır. `publicKeySpkiBase64` alanını Base64 ile SPKI DER baytlarına çözün. İmzayı `rawBody` metninin UTF-8 baytlarıyla sınayın. Aşağıdaki girintili gösterim imza girdisi olarak kullanılmaz.

~~~json
{
  "scope": "example/mail/backend/development",
  "subscription": "delivery",
  "generation": "bfe3d700-c049-4efe-b80e-a09c110d2507",
  "version": 1,
  "keyId": "fcd4d54aee0a0a430c8ebaffe744a2b8acfce10c0f699da02057892b32041e04",
  "issuedAt": 1896343200,
  "event": {
    "eventId": "evt_0123456789abcdefghijklmn",
    "recordedAt": "2030-02-03T10:00:00Z",
    "kind": "admission",
    "message": {
      "id": "msg_abcdefghijklmn0123456789",
      "revision": 1,
      "state": "queued"
    }
  }
}
~~~

İmza girdisi UTF-8 olarak `HodeConnect notifications/1\nPOST /hodeconnect/events\n` sabiti ve hemen ardından gelen HTTP gövdesinin özgün baytlarıdır. İki `\n` birer LF baytıdır. RFC 8032 Ed25519 kullanılır. Ön özetleme uygulanmaz. 64 baytlık imza dolgusuz Base64URL ile 86 karakterdir. Gövdeyi JSON ayrıştırıcısından önce alın. İmza geçerli olsa bile beklenen kapsam, abonelik ve nesil uyuşmalı. `issuedAt` Unix saniyesidir. En fazla 300 saniye saat farkı kabul edilir. Her iki saati NTP ile eşitleyin. Alıcının yerel `expected` kaydı onaylı `scope`, `subscription`, `generation`, `signers` ve `validUntil` değerlerini içerir. Süre dolunca kabulü durdurun. En fazla iki onaylı açık anahtar yükleyin. Hedef başına ayrı abonelik, nesil ve imza anahtarı kullanın. İmza alıcı URL’sini taşımaz. Olayın asıl zamanı `recordedAt` daha eski olabilir.

~~~ts
// mTLS ve başlık sayısı denetiminden sonra, yerel olarak tanımlanmış anahtarlarla
const notice = verifyNotice(rawBytes, signature, expected, approvedPublicKeys)
if (!notice) return reply(403)

await database.transaction(async tx => {
  const added = await tx.recordOnce(
    notice.scope, notice.subscription, notice.generation, notice.event.eventId
  )
  if (added) await tx.scheduleFeedRead(notice.scope)
})
return reply(204)
~~~

`recordOnce` için birleşik benzersiz indeks kullanın. İki işlemin aynı veritabanı işleminde kalıcı olduğundan emin olun. Kalıcı yazım başarısızsa 503 dönün. Önceden işlediğiniz geçerli tekrarda yeniden iş başlatmadan 204 dönün. Aynı olay yeni zaman veya yeni imzayla gelebilir. Ham imza tekrar anahtarı olamaz. Bildirimden alıcı, yetki, ödeme veya kullanıcı tercihi çıkarmayın.

## Teslimat kaybı ve geri dönüş

- Yalnız 204 alındı sayılır. Zaman aşımı, bağlantı kaybı, 408, 429 veya 5xx durumunda ilk denemeden sonra 1, 5 ve 30 saniye beklenerek en fazla üç tekrar yapılır. Geçici yoğunluk ve depo kesintisinde 429 veya 503 dönün. 403 dahil kalıcı bir ret işçiyi hemen durdurur. Durma kaydı yazılamazsa süreç hata ile çıkar. Başka bir süreç veya denetimsiz bir yeniden başlatma bekleyen olayı tekrar iletebilir. Tüm kopyaları durdurup ürün kayıtlarıyla uzlaştırın. Diğer 204 dışı kalıcı yanıtlarda da [operatör incelemesi](../runbooks/notifications.md) gerekir. Hedef izinleri ve plan aynı kaldıkça yeniden başlatma tekrar sayısını sıfırlamaz.
- İşçi durursa ürün kendi `GET /v2/events` görevini sürdürür. İmleci yalnız ürünün kalıcı işleminden sonra ilerletin. İlk okumada saklanan geçmişten olaylar gelebilir. Mesaj kaydı henüz yoksa eşleşmeyi bekletin. Durumu güncellemiş olmak dış eylemlerin tamamlandığını göstermez.
- İmleç kaybında [410 ve geri yükleme](events.md) adımlarını uygulayın. Geri yüklenen durum daha küçük revizyona sahip olabilir. Aboneleri yeni nesilde tek tek uzlaştırın. Tamamlanmış dış işlemleri nesilden bağımsız ürün anahtarıyla koruyun. Bildirimdeki `eventId` tek başına farklı nesillerde aynı işin tekrarını önleyemez.
- İzlemeye son başarılı çekme zamanı, bekleyen işler, gecikme ve tekrar sayılarını ekleyin. İmzayı, gövdeyi, anahtarı veya imleci kaydetmeyin. [İşçi kesintisi ve anahtar değişimi](../runbooks/notifications.md) operasyonun sorumluluğundadır.
