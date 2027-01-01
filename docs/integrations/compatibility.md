# REST v2 istemci uyumluluğu

REST v2 2.2.0 gönderici ve şablon sınıflarına `marketing` ekler. Kapalı enum kullanan istemcileri güncelleyin. [Ticari kapsamı](subscriptions.md) ayrı anahtarlarla sınayın. Ticari kapsam duraklatıldığında `senders` boşalır, `rights` değişmez. İşlemsel kapsamda duraklatma gönderici listesini gizlemez. Eksik ayrılma bağlantısında öğe reddi, kabul kaybında özgün anahtarla sorgu ve vazgeçmede iptal bekleyin. Önceki sürüme ait özetleri taşımayın.

[Bağımsız içerikleri birlikte gönderme](batch.md) · Ayrı anahtar, ayrı makbuz ve öğe bazında kurtarma.

Bu denetimleri yeni kurulumda, istemci veya [sözleşme](../../contracts/v2.openapi.json) değiştiğinde ve kapsamlar birleştirilmeden önce çalıştırın. Ürün sunucusu tek sürüm kullanır. [Ağ ve izin kontrolleri](network.md) ayrı yapılır.

REST v2 2.2.0, 2.1.0 ile gelen toplu kabul ve isteğe bağlı [ürün alıcısını](notifications.md) korur. Makbuz ve olay sayfası biçimi aynıdır. Yeni istemci üretiyorsanız `webhooks` tanımını ürün sunucusunda ele alın. Yeni kaynak ve sözleşme özetlerini birlikte doğrulayın.

### Genişletmeler için geçiş deneyi

| Seçim | Ürün deposundaki kontrol | Kabul koşulu |
| --- | --- | --- |
| Mevcut tekil akış | Aynı gönderim, iptal, durum ve olay örneklerini yeni sözleşmeyle çalıştırın | Yeni uç noktaları çağırmadan da önceki makbuz ve olay biçimleriyle çalışır |
| [Bağımsız öğeler](batch.md) | Kapatılmış izin, geçerli ve geçersiz iki öğe, eksik yanıt ve tekrar deneyin | Yetki yoksa çağrı yapılmaz. Bilinmeyen sonuç özgün anahtarla sorgulanır. Kabul edilen öğe ikinci kez gönderilmez |
| [İmzalı bildirimler](notifications.md) | Hedefte [HEAD sertifika doğrulaması](notifications.md) için doğru, eksik ve yanlış parmak izini sınayın. İmza değişimi, eksik onay, yavaş hedef, aynı olay ve yeni nesille tekrar deneyin | Ürün kendi konumuyla okumayı sürdürebilir. Eski nesil reddedilir. Tamamlanmış işlem tekrarlanmaz |

## 1. İki tarafın sürümünü sabitleyin

Kaynak revizyonu ve ürün sözleşmesinin SHA-256 özeti ayrı değerlerdir. Ürün hesabı için yalnız [REST v2](../../contracts/v2.openapi.json) dosyasını kullanın. Özel personel sözleşmesi panel içindir. Sürüm etiketi aynı kalsa bile alan kuralları değişebilir. HodeConnect deposunda incelenmiş adayın tam Git kimliğini `ADAY` değişkenine atayın. Dosyanın kaydedilmiş baytlarını, arşiv doğrulayan projelerde ayrıca arşivin kendisini ölçün.

```bash
set -euo pipefail
test "$(git rev-parse --verify "${ADAY:?}^{commit}")" = "$ADAY"
git show "$ADAY:contracts/v2.openapi.json" | openssl dgst -sha256
git archive --format=tar "$ADAY" | openssl dgst -sha256
```

[PR #10 birleşme kaydında](../roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) `5d57c66` için tam revizyonu, REST v2 dosyasının ve kaynak arşivinin ayrı özetlerini bulabilirsiniz. [PR #9 ölçümleri](../roadmap/phases/06-service-mail/implementation.md#birleşmiş-sürüm) yalnız önceki revizyon için geçerlidir. Aynı sürüm etiketiyle farklı sözleşme özetleri üretilebilir. Dağıtılacak adayın dosyalarını yeniden ölçüp onaylayın.

Beklenen değerleri ayrı incelemede onaylayın. Testin bunları çalışırken güncellemesine izin vermeyin. Arşiv özeti seçilen dosyalara, arşivleme seçeneklerine ve Git sürümüne bağlıdır. Tüm kaynak için ölçülen değeri alt dizin arşivine uygulamayın.

Birleşme farklı bir commit ürettiyse revizyonu, özetleri ve eşleşme testini yeniden doğrulayın. `git archive` bir commit’ten tar üretirken commit kimliğini de yazar. Dosyalar ve OpenAPI özeti aynı kalsa bile tam arşiv özeti değişebilir. Eski sabitlemeye dönüldüğünde çalışma ortamının o sürümle uyumunu da sınayın.

Ürün deposunda denenen HodeConnect kaynak revizyonunu ve OpenAPI özetini kaydedin. Her iki depoyu temiz, ayrı çalışma dizinlerinde ve doğrulanmış bağımlılıklarla derleyin. Sabit bir servis imajı kullanıyorsanız imaj özetini de kaydedin. Ürünün olağan testinde beklenen sürüm ile çalışan sürüm farklıysa testi durdurun. Aday yükseltmesinde sadece deneme kopyasının sürümünü bilinçli değiştirin. Önceki ve yeni sonuçları karşılaştırın.

HodeConnect deposunda [yerel kurulumdan](../engineering/delivery.md) sonra `pnpm verify` çalıştırın. [İki kapsamlı test](../../test/messaging.test.ts), [sözleşme testi](../../test/v2contract.test.ts) ve referans istemci gerçek ürünün kabul testinin bir kısmını karşılar. Ürün kendi kuyruğundan gerçek istemcisini çağırmalı. Metni, HTML'yi, adres eşlemesini ve olayla kapanışı sentetik posta kutusunda kontrol edin. Sağlayıcı oturumu veya canlı adres kullanmayın.

Yerel ürün testi HodeConnect veritabanını kendisi başlatıyorsa sabit geçiş sayısını, tablo kopyalarını ve elle verilmiş kullanıcı haklarını yeni sürümle karşılaştırın. [Yalıtılmış kurulum](../../scripts/local.mjs) güncel örnektir. Bu sürümde hizmet şeması 015’tir. Laboratuvarda eksik [013](../../db/013.sql), [014](../../db/014.sql) ve [015](../../db/015.sql) geçişleri sırasıyla birer kez uygulanmalı ve [rol yetkileri](../../db/roles.sql) yenilenmelidir. Kısıtlı API ve işçi rollerinin `hm_route_health` görünümünü ve rota seçiminde gereken `hm_route` sütunlarını okuyabildiğini doğrulayın. Kısıtlı API hesabının `hm_delivery` görünümünü okuyabildiğini, `hm_message.cancel_requested` alanını okuyup güncelleyebildiğini ve `hm_stream` tablosundaki `last_api_at`, `last_feed_at` alanlarını güncelleyebildiğini doğrulayın. Laboratuvarda da şema geçişini uygulayan hesap ve kısıtlı çalışma hesabı ayrı olmalı. Ürün çalışma zamanı hiçbir HodeConnect veritabanı rolü kullanmaz.

Sanal saatle saklama deneyi yapan tek süreçli geliştirme laboratuvarında [temizlik yolu](../../src/storage/retention.ts) `hm_webhook` tablosundan doğrudan siler. Ayrı bir test düzeneği kuruyorsanız yalnız o tek kullanımlık birleşik rolün okuma ve silme yetkilerini [yerel başlatıcıyla](../../scripts/local.mjs) karşılaştırın. Süre aşımını, olay imlecinin geçersizleşmesini ve makbuzun saklama sonunda silinmesini sınayın. Üretim işçisi [sınırlı temizleme işlevini](../../db/015.sql) kullanır. Ürün, API ve olay girişi rollerine bu tablo için silme yetkisi vermeyin.

## 2. Keşif ve yanıt ayrıştırma

| Denetim | Beklenti |
| --- | --- |
| Aynı ürün ve ortam, iki profil | Gönderimi `sender.profile` ve gerekirse `sender.address` ile seçin. Tek kayıt veya ilk elemanı varsaymayın. Yetkisiz profil kullanılmaz. Profil filtresi okuma ve iptal haklarını bölmez. |
| Her işlem anahtarı | Tam kapsam, API sürümü, beklenen hak, süre ve politika sürümü doğrulanır. Okuyucuda boş gönderici listesi normaldir. Geçişte yeni kimliklerle de sınayın. |
| İsteğe bağlı özellikler | Doğrudan içeriği kayıtlı `classification` çiftiyle ve bu alan olmadan sınayın. Yönetilen şablonda bu alan reddedilmelidir. Tek alıcı için `unsubscribe` açık ve kapalı durumlarını kontrol edin. Eksik zorunlu yetenekte işi bekletin. Aktif kota ve sonradan kapatılmış, revizyonu sıfırdan büyük kota ile çalışın. |
| Katı istemci | Makbuz, durum ve olay şemasını ayrı doğrulayın. Teslimat kanıtı ayrı sorgudur. Eksik alan, beklenmeyen durum, yanlış kimlik, yinelenen alıcı sırası veya bozuk sayfada işlem tamamlandı işareti koymayın. |
| Ortak akış | Her kapsamda tek etkin okuyucu, kalıcı imleç ve tüm alıcılara eşleme bulunur. Alt iş akışları kendilerine ait olmayan kayıtları sessizce düşürmez. Önce eşleme yapılır. |

## 3. Zorunlu iş senaryoları

1. Aynı anahtarı iki kapsamda eşzamanlı kullanın. Her kapsam ayrı makbuz üretir. Saklama süresi içinde aynı kapsam, anahtar ve gövdeyle yetkili tekrar aynı makbuzu döndürür. Aynı kapsamda profil veya gövde değişikliği yeni iş açamaz. Diğer kapsamın mesajı ve teslimat ayrıntısı okunamaz.
2. Bir kapsamda gönderimi geçici olarak duraklatın (`pause`). Devam edenleri uzlaştırın, yeni kabulün durduğunu ve komşu kapsamın ilerlediğini gösterin. Ürün yetkisini ve bekleyen işin geçerliliğini yeniden kontrol ederek duraklatmayı kaldırın (`resume`). Kalıcı erişim iptalini (`stop`) bu denemede kullanmayın. O işlemden sonra [yeni bir bağlantı kaydı](../runbooks/private.md#m4d-1012) gerekir.
3. Kabul ve iptal yanıtlarını ayrı ayrı kaybedin. İptali gönderimden önce ve aktarım sırasında yineleyin. Geçici kesin ret, belirsiz sonuç ve geciken kanıtı [ayrı değerlendirin](operations.md). İletinin bir defadan fazla üretilmediğini posta kutusunda sayın.
4. Durum sorgusu ilerlerken olayları ters sırada ve iki kez işleyin. Sayfa işleminde kesinti, ilerlemeyen imleç, `410`, saklama sonrası `404` ve daha düşük sürümle gelen [geri yükleme](events.md) durumlarını sınayın. Bekleyen eylemler kaybolmaz. Tamamlanmış eylemler tekrarlanmaz.
5. Her dilde metin ve HTML, gönderici seçimi, şablon geri çekme, kota kapalı, uyarı ve engel durumlarını deneyin. [Ölçümleri](observability.md) uygulama ve alıcı sayılarıyla karşılaştırın. Kimlik ve sertifikayı ayrı ayrı yenileyin, eski erişimin kapandığını doğrulayın.

Ürün CI'ında bu denemeleri ağdan yalıtılmış çalıştırın. Yeni sürüme geçerken uyum testi, [teslim formu](template.md), sürüm sabiti ve geri dönüş kararını aynı incelemede güncelleyin. Gerçek tünel, 24 saatlik hedef yükü, geri yükleme, dış alarm ve kontrollü gerçek gönderimin her biri ayrı kanıt gerektirir.

[TypeScript örneğini](../../scripts/integration/email.ts) kullananlar [yanıt doğrulayıcısını](../../scripts/integration/results.ts) ve [ortak sınırları](../../src/shared/batch.ts) aynı revizyondan almalıdır. Tekil çağrılar ve çekme dahil kendi CI’ınızda doğrulayın. Bildirim kurulacaksa [açık anahtarlı örneği](../../contracts/notification-vector.json) ve bozulmuş bir kopyasını da sınayın. Paket numarası değişmese bile sözleşme dosyası değiştiğinde özeti yenileyin.

**M7 sözleşme sabitlemesi.** [Birleşen revizyonda](../roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) ilk incelemeye göre 2.2.0 ve personel 1.6.0 dosyalarının özeti değişti. İstemci kurulumunda sürüm etiketine ek olarak seçilen commit ve o dosyanın SHA-256 değerini doğrulayın. REST alanları değişmedi. Yalnız sunucu içi düzenlemelerde iki sözleşmenin özeti aynı kalsa bile yeni commit için arşiv ve paket özetlerini yeniden alın. Personel 1.6.0 istemcilerinde `controls.head` varsa veritabanı saatine göre hesaplanan `unexpired` alanını okuyun. Eski üreticiden alan eksik gelirse ayar erişimi varsaymayın. 503 için varsa `Retry-After` değerine uyun. [Ticari erişim](subscriptions.md) kesildiğinde önce mevcut niyetleri uzlaştırın.

**M4g-01…04.** Ürün REST v2 2.2.0 aynı kalır. [Personel 1.7.0](../../contracts/staff.openapi.json) `overview` sonucunda yönetim yöneticisine isteğe bağlı `platform` döner. Örnek hata durumu `"platform":null`. Eksik değer, `verified:false` veya boş envanter uygulama kurma ya da gönderme yetkisi vermez. Ürünler panel uçlarına bağlanmaz.

M4g-03 kurulumu kesilirse platform yöneticisi aynı kurulum kimliğini uzlaştırır. Ürün yeni bir ileti oluşturmaz. Halen kabul edilmiş isteklerin [özgün anahtarlarını koruyun](operations.md).

Panelde son ölçüm görünürken bağlı portföy veya nesil doğrulanamıyorsa platform sorumlusunun incelemesini bekleyin. Hangi ürüne erişim olduğu güncel yetki denetiminden belirlenir.

**M4g · İstemci regresyonu.** Yetki yayını, kota kararı ve şablon düzenleme için istek biçimleri aynı kalır. Bu bakım güncellemesi istemci üretimi gerektirmez. Sürüm denemesinde yetki yenilemesi sırasında bekleyen iletinin durumunu sorgulayın. [Olay sayfalamasında](events.md) aynı kapsamın imlecini koruyun. Paneldeki eski veya eksik ölçüme dayanarak ikinci bir gönderim başlatmayın.
