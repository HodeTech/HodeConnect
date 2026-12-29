# Tek tıklamayla abonelikten ayrılma

Abonelik ve izin bilgisini uygulama tutar. Başlık desteği ticari gönderim yetkisi sağlamaz. [Ticari taşıma](../roadmap/phases/07-campaigns/README.md) ayrı kapsamda, varsayılan kapalıdır. HodeConnect tercih kaynağınızı sorgulamaz. İzin son ana kadar değişebiliyorsa planlamayı ürün kuyruğunda tutun ve gönderim isteğinden hemen önce kontrol edin. Bu seçenek, kişiye özel tek tıklamalı abonelikten çıkış bağlantısı taşıyacak e-postalar içindir. Gönderme kararı, içerikte görünecek bağlantı ve iptalin hangi listeye uygulanacağı ürün sahibine aittir.

## Ayrılma bağlantısını işletme

1. Yazıcıyla [yetenekleri](network.md) okuyun. İlgili HTTPS kökeni `oneClickOrigins` içinde bulunmalı. Özellik gerekli ama kullanılamıyorsa gönderimi bekletin. Üretimde `check` kipinde veya ticari kapsam duraklatıldığında ya da son durum, iptal veya ürün olay okuyucusu kaybolduğunda başarılı keşifte `oneClickOrigins` sunulmaz, `senders` boştur ve `GET /v2/extensions` yanıtında `batch` değeri `null` olur. `rights` anahtara ait izinleri gösterir. `content` ve `validitySeconds` gibi özellikler görünmeye devam edebilir. Bunlar gönderim onayı sağlamaz. `batch: null` iken yeni toplu işlem başlatmayın. Hâlâ yetkili istemcinin aynı anahtar ve aynı içerikle sunduğu, önceden kabul edilmiş bir öğe için eski makbuz dönebilir. Kayıp yanıtta önce özgün anahtarla durum sorgulayın. Erişim bütünüyle reddedilebilir. Keşif sonucunu kalıcı yetki olarak saklamayın. Etkin bağda yazma yetkisi, yapılandırılmış kökenler ve onaylı taşıma kanıtı gerekir. Yerel posta kutusunda bu özelliğin çalışması üretimde geçerli DKIM imzası kanıtı sağlamaz.
2. Sunucunuzda alıcıya ve listeye bağlı, tahmin edilemeyen ve başka amaçla kullanılamayan bir bağlantı oluşturun. Adresi veya hesap bilgisini açıkça URL içine yazmayın. [Tek alıcılı örneği](v2.md#seçime-bağlı-alanlar) uygulayın. CC, BCC, ortak görünürlük ve serbest başlık kullanmayın. Doğrudan içerik veya yönetilen şablon kullanabilirsiniz. Her iki durumda da `unsubscribe` üst düzey bir alandır. Ayrı alıcı için yeni bir iş oluşturun. Aynı işin tekrarında aynı gövde ve bağlantıyı koruyun.
3. HodeConnect `List-Unsubscribe` ve `List-Unsubscribe-Post` başlıklarını üretir. Ürün HTTPS uç noktası, giriş veya çerez gerektirmeden `List-Unsubscribe=One-Click` değerini içeren form POST isteğini işler. URL kodlu ve çok parçalı formu sınayın. Bağlantıdaki yetkiyi ve listeyi doğrulayın. GET, tarayıcı önizlemesi veya hatalı belirteç tercih değiştirmez.
4. Tercih değişikliği ve bekleyen iptal işlemlerini tek kalıcı işlemde kaydedin. Başarı yanıtını kayıt tamamlandıktan sonra verin. Yönlendirme yapmayın. Aynı isteği tekrar kabul etmek yinelenen iş üretmemeli. Yeni gönderimleri engelleyin. Kabulü belirsiz işleri de [niyet anahtarıyla iptal edin](operations.md). Aktarılmış e-postaları geri çağırma garantisi vermeyin.
5. Belirteci, URL'yi, gövdeyi veya başlıkları günlüklere almayın. Geçerli, yinelenen, bozuk ve geçici hatalı işlemleri toplam sayılarla izleyin. Tercih kaynağına ulaşılamıyorsa ilgili abonelik gönderimlerini bekletin.

**Kabul koşulu** için sentetik MIME testinden sonra onaylı kontrollü bir iletinin kaynağında iki başlığın da aynı geçerli DKIM imzasına dahil olduğunu doğrulayın. Alıcının gerçekleştirdiği POST, yinelenen POST ve yeni gönderimin durması gözlenmeden taşıma desteğini onaylamayın. Ayrıntılar [RFC 8058 bölüm 4](https://www.rfc-editor.org/rfc/rfc8058.html#section-4) ve [platform kararı](../decisions/0020-product-fleet.md) içindedir.

## Ticari gönderime başlama

1. [Kurulum sorumlusuyla](../runbooks/commercial.md) ürünün mevcut projesi ve ortamı altında **ayrı uygulama kimliği** oluşturun. Kapsamı, istemci sertifikasını ve işlem anahtarlarını [özel ağ rehberine](network.md) göre sabitleyin. Gönderme, durum, iptal ve olay okuma için ayrı anahtarlar alın. Her kapsamın kalıcı niyet kaydı ve olay imleci ayrı olmalı. Aynı projedeki ticari ve işlemsel kurulumlar yerel denemede de ortak teknik engelleri kullanmalı. [Sertifika veya kurulum değişikliğinde](../runbooks/commercial.md#planlı-bakım) ticari bağ önceki nesli `previous` olarak kabul etmez. Tek nesilde en çok iki farklı onaylı istemci sertifikası bulunabilir. Ayrı işlem anahtarları aynı sertifikayı kullanabilir. Her güncel çifti sınayın. Üründe yeni gönderimleri durdurun ve bekleyen iptalleri yeni erişimle tamamlayın.
2. Yazıcının `GET /v2/capabilities` yanıtında beklenen kapsamı, geçerli anahtarı, `senders` içinde onaylı profil ve adresin `class: "marketing"` değerini, içerik türünü ve `oneClickOrigins` kökenini birlikte arayın. Profil görünmüyorsa yeni niyetleri bekletin. Keşif geçici rota bekletmesi, anlık kapasite veya teslimat garantisi vermez. Diğer üç kimliğin erişimini de ayrı doğrulayın.
3. İzni ve hedef listeyi son kez denetleyin. Her alıcı için ayrı özgün anahtar, değişmez gövde ve son geçerlilik anı saklayın. [Tekil kabul](v2.md) veya ayrıca açılmış [toplu isteğin](batch.md) her öğesi için aynı kural geçerlidir. Ticari işlerde `sendAt`, çoklu alıcı, ortak görünürlük, ek dosya ve sağlayıcı seçimi kullanmayın. Yeni dalgayı göndereceğiniz ana kadar ürün kuyruğunda tutun.

Aşağıdaki `POST /v2/messages` gövdesi örnek bir profil ve varsayılan `validitySeconds` varsayar. Varsayılan süre yoksa veya ürünün süresi daha kısaysa `expiresAt` verin. Örnek bağlantıyı üretimde kullanmayın. Görünen GET sayfasında kullanıcı onayını ayrıca alın. E-posta istemcisinin tek tık POST işlemi doğrudan çalışmalıdır.

~~~json
{
  "sender": {"profile": "news"},
  "to": [{"address": "reader@example.org"}],
  "content": {
    "subject": "Güncelleme",
    "text": "Yeni sayı hazır. Listeden ayrılmak için https://example.org/out/unique-test-token"
  },
  "unsubscribe": {"url": "https://example.org/out/unique-test-token", "oneClick": true}
}
~~~

| Durum | Ürünün yapacağı işlem |
| --- | --- |
| 202 | İleti kuyruğa kabul edildi. [Durumu ve olayları izleyin](events.md). Sağlayıcı hız sınırına takılırsa bekleme ve yeniden denemeyi HodeConnect yönetir. Aynı ileti için yeni istek oluşturmayın. |
| 403 veya 422 | Yetki, gönderici, şablon sınıfı, tek alıcı ve bağlantıyı kontrol edin. Eksik bağlantı `422 invalid_message` ve `/unsubscribe` verir. İşlemsel profile geçmeyin. |
| 429 | HTTP 200 içindeki reddedilen öğede `retryAfter`, HTTP 429 yanıtında `Retry-After` süresini izleyin. [Toplu kabulde](batch.md) kabul edilmiş öğeyi yeniden başlatmayın. |
| Yalnız doğrulama sırasında 503 | `POST /v2/messages/validate` kuyruk kaydı oluşturmaz. Erişim geri geldiğinde doğrulamayı yineleyin. Bu yanıt önceki bir gönderimin sonucunu göstermez. |
| Gönderimde 503 veya kayıp yanıt | 503 bütün isteği keser. Önceki öğeler kabul edilmiş olabilir. Varsa `Retry-After` süresine uyun. Ticari beklemede bu süre 30 saniyedir. [Her niyeti özgün anahtarla sorgulayın](operations.md). İzin ve geçerlilik sürüyorsa sınırlı tekrarı aynı anahtar ve gövdeyle yapın. Süresi biteni yeniden başlatmayın. Vazgeçilenleri iptal edin. Duraklatma veya yaşam döngüsü yetkisi kaybında operasyonu uyarın. |
| Vazgeçme veya iznin doğrulanamaması | Yeni işleri durdurun. Duraklatma veya yetki değişikliğinden sonra bağlantı yenilenirken erişim kesilebilir. Bekleyen iptalleri kalıcı tutun ve [operasyon doğrulamasından](../runbooks/commercial.md) sonra yeniden deneyin. Vazgeçmede gönderilmiş olabilecek her ilgili anahtar için iptal isteyin. Duraklatma sırasında daha önce başlamış bir aktarım için sağlayıcı kabulü kayda geçebilir. [Olaylardan ve durumdan](events.md) son sonucu izleyin. Duraklatmayı iptal kanıtı olarak kullanmayın. Diğer listelerin iznini değiştirmeyin. |
| Kesinti veya geri yükleme | Yeni nesilde güncel tercihleri ve bekleyen etkileri tek tek uzlaştırın. Eski listeden devam etmeyin. Şikâyet veya kalıcı adres hatası gibi teknik engeller izinden bağımsızdır. |
