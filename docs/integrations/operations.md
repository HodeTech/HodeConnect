# Hata yönetimi, tekrar ve kesintiden dönüş

[Bağımsız içerikleri birlikte gönderme](batch.md) · Ayrı anahtar, ayrı makbuz ve öğe bazında kurtarma.

İlk [gönderimin](v2.md) kapsamını, tekilleştirme anahtarını ve serileştirilmiş gövdesini birlikte koruyun. Anahtar aynı kapsamın bütün profillerinde ortaktır. Farklı bir profil veya gönderen seçerek tekrarlamayın. Belirsiz yanıtı yenilenen kimlikle sorgularken özgün kapsamı koruyun.

[Entegrasyon standardı](product.md) · [HTTP ve durumlar](email.md) · [Olaylar](events.md) · [Alarm ve tanı](observability.md)

Bu kurallar uygulama işçisine aittir. Kararı önce **işlem türüne**, sonra **sonuç hakkında ne bilindiğine** göre ver. HTTP yanıtı, HodeConnect’in kalıcı kabulü ve alıcıya teslim üç ayrı aşamadır.

## 1. Önce kaydın durumunu belirle

| Ürün kaydında ne var? | Ne yapmalı? | Ne zaman durmalı? |
| --- | --- | --- |
| Hiç denenmemiş niyet | Yetki, izin, kapsam, sürüm ve süreyi kontrol et. İşçiyi tekil olarak ata ve denemeyi ağdan önce kaydet | İzin kalktıysa, iptal geldiyse veya son zaman geçtiyse gönderme |
| Deneme kaydı var, geçerli kabul yanıtı yok | Aynı kapsamdaki özgün anahtar ve gövdeyi koru. İzin ve zaman uygunsa sınırlı tekrar yap | İş iptal edildiyse yeni kabul yaratabilecek tekrarı durdur. Belirsizlik çözülmeden alternatif kanala geçme |
| `202` ve doğrulanmış mesaj kimlikleri var | Her alıcının kimliğini ayrı sakla. Durum veya olay oku. Tekrar gelen kabulü aynı niyetle eşleştir | Kuyruğa yeni gönderim ekleme. HodeConnect `retry_wait` durumunu kendisi yönetir |
| Kimlik var ve durum `unknown` | Sağlayıcı sonucu belirsizdir. Olayları izleyip operasyon kaydı aç. İlişkili sonraki işlemleri beklet | Otomatik tekrar, yeni anahtar, farklı adres veya ikinci sağlayıcı kullanma |
| Kimlik var ve son kullanıcı iptal istedi | Ürün iznini hemen güncelle. İptali kalıcı kayda al. İptal edilebilir her mesajı ayrı işle | İptal tamamlanmadan üründe “iptal edildi” gösterme. Bağlantı ve kod geçerliliğini ürün sunucusunda bağımsız kaldır |

### Kayıp makbuzun doğrulanması

`messages.read` ile `POST /v2/submissions/lookup` kullan. Gövde yalnız `{"key":"<özgün-tekilleştirme-anahtarı>"}` içerir. Aynı anahtarı başlığa ekleme. Bu sorgu ilk kabul makbuzunu veya iptal engelini döndürür. Güncel durumu her `messageId` için ayrıca oku. 404 geç gelen ilk kabulü dışlamaz. Yalnız iş hâlâ yetkili, geçerli ve iptal edilmemişse özgün gönderimi aynı anahtarla tekrarla. Süre bitince gönderim yerine yalnız sorgu ve uzlaştırma yap. Keşifteki `retentionDays` dolmadan incelemeyi tamamla.

[Referans istemcide](../../scripts/integration/email.ts) `reader.lookup(job.key, job.body)` çağrısının ikinci parametresi yerel doğrulama içindir. Makbuzdaki alıcı sayıları, rol ve sıra, içerik seçimi ve açıkça belirtilmiş son tarih gibi bilgileri özgün istekle karşılaştırır. Makbuz alıcı adreslerini veya gövdeyi içermez. Bu kontrol hangi adrese hangi metnin gittiğini tek başına kanıtlamaz.

- İlk denemeden önce niyet, anahtar ve sıralı alıcı eşlemesini kaydet. Belirsiz kayıt için gereken şifreli gövdeye yalnız izin verilen süre boyunca eriş. Kabul kesinleşince veya saklama sınırına ulaşınca artık tutulmaması gereken içeriği temizle.
- İçerik silindiyse yapay gövde oluşturma. REST sorgusunu yalnız anahtarla yap ve sonucu önceden saklanmış asgari eşleme ve seçim bilgileriyle karşılaştır. Güvenilir eşleme yoksa alıcıya özel işlemleri durdur ve incelemeye al. Sürenin dolması veya içeriğin silinmesi yeni bir gönderime izin vermez.

### Mesaj iptali ve saklama

Her iki iptal için de `messages.cancel` gerekir. Tek alıcı için gövdesiz `POST /v2/messages/{id}/cancel` kullan. Tüm niyeti durdurmak veya belirsiz kabulü önlemek için `POST /v2/submissions/cancel` çağır. Gövde sorguyla aynıdır. Henüz kabul yoksa `{"cancelled":true}` döner ve aynı anahtar için engel oluşur. Kabul varsa her alıcının sonucunu kontrol et. Bir kısmı aktarılmış olabilir. Toplu iptalde `409 too_late` dönerse makbuzdaki tüm alıcılarla sonuçlar eşleştirilememiş olabilir. Durumları tek tek kontrol et ve eksik olanları incelemeye al. İptal yanıtı kaybolduysa durumları uzlaştır ve gerekiyorsa aynı iptali tekrarla. Yeni anahtar üretme.

**Eski işleri yeniden başlatmadan önce.** [Saklama süresi](../../src/storage/retention.ts) keşifteki `retentionDays` ile belirtilir ve şu anda 32 gündür. Kabul ve son değişiklik üzerinden bu süre tüm alıcılarda geçmeden, her mesaj son duruma ulaşmadan ve geçerlilik bitmeden grup ile makbuzu temizlenmez. Kabul öncesi iptal engelinin süresi oluşturulmasından itibaren hesaplanır. Bu eşikler kalıcı tekilleştirme garantisi vermez. Süreyi aşmış bir işte `404` görürsen gönderimi durdur ve ürün kayıtlarıyla uzlaştır. Aynı anahtarı yeni bir iş için kullanma.

**Örnek** · 10.00’da gönderilen isteğin yanıtı kayboldu. 10.01’de aynı anahtarla sorgula. 10.02’de izin geri çekilirse kabul kimliğini beklemeden niyeti iptal et. Aktarılmış alıcıları ayrı izle. Son geçerlilik 10.10 ise bu saatten sonra yalnız sorgula ve uzlaştır.

## 2. İşleme göre güvenli tekrar

| İşlem | Aynen korunacak bilgi | Kesinti veya yarış olduğunda |
| --- | --- | --- |
| Keşif ve durum okuma | Kapsam, beklenen hak, mesaj kimliği | Sınırlı yeniden oku. Yeni erişimle eski mesajın kapsamını değiştirme |
| Mesaj kabulü | İş anahtarı, `Idempotency-Key`, serileştirilmiş gövde, tüm alıcıların sırası ve son zaman | Sonucu doğrula. İstemci yarım bir `202` aldıysa veya veritabanına yazamadan çöktüyse belirsiz kabul yolunu kullan |
| Tek mesajın iptali | Aynı mesaj kimliği. Gövdesiz POST. `Idempotency-Key` gönderme | Durumu oku. Gerekiyorsa aynı iptali tekrarla. Tekrar iptal `200` olabilir. `409 too_late` sonrasında güncel sonucu izle |
| Olay sayfası | Aynı kapsam, tüketici, nesil, `after` ve `limit` | İşlem tamamlanmadıysa aynı konumdan oku. İlk sayfada `after` yok. Konumu yalnız tam sayfa ile birlikte kaydet |
| Panel bağlantı kontrolü | Denetim kaydı, kapsam, tek yetki ve eşleşmiş sertifika | Kayıp yanıtta önce operatör panelden kontrol eder. Kullanılmış adımı otomatik tekrarlama. [Yeni denetim](network.md) gerekebilir |
| Şablon yönetimi | Kimlik, aynı gövde, varsa `operation` UUID’si ve beklenen revizyon | [Kayıp yanıtı](template-library.md) aynı kimlik ve işlem numarasıyla uzlaştır. Numara yoksa veya kimlik değiştiyse önce liste, geçmiş ve etkin sürümü karşılaştır. Yeni işlemle otomatik üzerine yazma |

## 3. HTTP karar tablosu

HodeConnect’in [v2](../../contracts/v2.openapi.json) hata zarflarında `code`, `requestId` ve bazen `field` bulunur. API yanıtındaki `X-Request-Id` hata gövdesindeki kimlikle aynıdır. Örnek bir geçici ret aşağıdaki gibidir.

~~~http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json
X-Request-Id: req_0123456789abcdefghijklmn
Retry-After: 30

{"code":"throttled","requestId":"req_0123456789abcdefghijklmn"}
~~~

Bu yanıtın [örnek günlük kaydını](observability.md#günlükler-ve-izler) incele. Ağ geçidi hatasında veya zaman aşımında zarf gelmeyebilir. Ham hatayı son kullanıcıya aktarma.

| Sonuç | Uygulama kararı | Sorumlu ve yeniden başlama koşulu |
| --- | --- | --- |
| DNS, rota veya TCP hatası | İstek gönderilip gönderilmediği kesinleşmediyse belirsiz kabulü koru. Yeni işçi sayısını artırma | Ağ ekibi [özel yolu](network.md) doğrular. Okuma testiyle kademeli dön |
| TLS güven, ad veya sertifika hatası | İlgili bağlantıyı durdur. Doğrulamayı gevşetme | Platform ve ürün aynı güven paketini ve doğru kimliği teyit eder |
| `400`, `413`, `415`, aşağıda ayrılmayan `422` | Başlıkları, boyutu, JSON biçimini, süreyi ve keşfedilen şemayı incele. Hatalı işi ayır | Ürün ekibi sözleşme testini düzeltir. Aynı anahtarla değiştirilmiş istek yollama |
| `401`, `403` | İlgili kimliğin tekrarlarını durdur. Kapsamı, eşleşmeyi, süreyi, göndericiyi ve yayın iznini denetle | Platform izin veya yapılandırmayı düzeltir. Yetkili keşif sonrası yalnız hâlâ uygun işleri sürdür |
| `404` | Kaynak bulunamıyor veya bu kapsamda görülemiyor. Başka bir uygulamanın anahtarını deneme | Ürün ekibi kendi eşlemesini ve saklama dönemini araştırır. Yeni mesaj oluşturma |
| `409 conflict` | Gönderimde aynı anahtarla değişen içeriği ayır. Yönetimde ad çakışması, kapasite veya geçersiz geçişi incele. Denetimde makbuzu kontrol et | İlgili işlem sahibi kalıcı kayıtla karşılaştırır. İptal için `too_late` davranışı geçerli |
| `410 cursor_expired` | Normal tüketimi durdur. Geri yükleme olup olmadığını doğrula. Doğru nesilde izlenen kimlikleri sorgula ve saklanan olayları örtüşerek oku | [Olay kurtarması](events.md) sonrası boşlukları ve bekleyen eylemleri karşılaştır |
| `409 cancelled`, `too_late` | Engellenmiş bir niyeti açma. Geç iptalde sonucu durum ve olaylarla uzlaştır | Ürün ve operasyon, aktarılmış alıcıları ayrı izler |
| `409 contract_changed` | Taslakta mevcut sözleşmenin sınıfı veya değişken şeması değiştirilmiş. Yalnız revizyonu güncellemek sorunu çözmez | Editör mevcut sözleşmeyi korur veya kullanılmamış bir `contractVersion` ile yeni taslağı `revision: 0` üzerinden başlatır |
| `422 locale_unavailable`, `template_unavailable`, `sender_unavailable` | Dil, etkin yayın ve gönderici eşleşmesini incele. Şablon hatasında otomatik şablonsuz gönderime geçme | Özgün istek hâlâ geçerliyse ve kullanılabilirlik geri geldiyse aynı anahtar ve aynı gövdeyle yeniden dene |
| `422 invalid_asset`, `asset_unavailable` | Tür, süre, kapsam ve [dosya durumunu](v2.md) incele. Karantina çözülünce süre uygunsa aynı isteği ve anahtarı kullan | Uygunluk doğrulanmadan ekli veya eksik ileti gönderme |
| `422 quota_request_too_large` | İstek etkin sınıra sığmıyor. Otomatik bölme veya tekrar yapma | Yönetici etkin kabul ve maliyet kurallarını inceler |
| `429 quota_exceeded` | Kural penceresi dolu. `Retry-After` süresini bekle | İşçi yalnız hâlâ izinli ve geçerli işi aynı anahtarla tekrarlar |
| `409` şablon revizyon çakışması | Yerel taslağı koruyup güncel revizyonu oku | Editör farkı inceler ve bilinçli olarak tekrar kaydeder |
| `429 throttled` | Zorunlu `Retry-After` saniyesini bekle. Eksik veya bozuksa protokol hatası kaydet, hızlı döngüye girme | Ürün işçisi aynı kapsamda hızı düşürür, izin ve süre devam ediyorsa yeniden dener |
| `503 unavailable` | Varsa `Retry-After` alt sınırına uy. Duraklatma, kapasite veya bağımlılık sorunu olabilir. Yalnız durum kodundan neden çıkarma | Sürekli tekrarda platforma bildir. Sınırlı okuma ve kontrollü açılış kullan |
| Diğer 5xx, yönlendirme, beklenmeyen veya eksik yanıt | Hedefi otomatik değiştirme. Tekrarı işlem tablosuna göre yönet. Başarı varsayma | Uyuşmazlık sürüyorsa entegrasyonu durdur ve son kesin kaydı incele |

Sonraki kesin bir ret, daha önce yanıtı kaybolmuş bir denemenin kabul edilmediğini tek başına kanıtlamaz. Önceki belirsizlikleri işlem geçmişinde koru.

## 4. Bekleme ve yük denetimi

- Tekrarı kalıcı iş kaydını tutan katman yönetir. HTTP istemcisi, ara sunucu ve kuyruk aynı POST’u ayrı ayrı tekrarlamamalı. Aynı kapsamda eşzamanlılık ve gönderim hızı için üst sınır uygula. Ana ve kopya alıcılarını birlikte say.
- Örnek bir politika olarak artan beklemeyi `min(30 sn, 2^n sn)` ile başlat. `n` sıfırdan başlar. Sunucunun verdiği bekleme daha uzunsa onu kullan. Sonra küçük bir rastgele gecikme ekle. Örneğin `Retry-After: 90` geldiyse yerel 30 saniyelik üst sınır beklemeyi kısaltamaz.
- Deneme sayısı ve toplam bekleme bütçesini iş akışı başına belirle. Bir sonraki deneme ile istek zaman aşımının toplamı geçerlilik süresini aşıyorsa yeni kabul denemesini başlatma. `nextAttemptAt` ve deneme sayısını kaydet. Süreç yeniden açılınca beklemeyi sıfırlama.
- Kalıcı hataları ve çözülemeyen belirsizlikleri erişimi sınırlı inceleme kuyruğuna ayır. Kuyruğa şifreli kaydın referansını koy. Toplu “yeniden gönder” işlemi çalıştırma.

## 5. Kesintiyi kapatma

1. Etkilenen ortam, kapsam ve iş akışında yeni kabulü durdur. Yetki uygunsa durum ve olay okumalarını sürdür. Tam erişim iptalinde son güvenilir konumu koru.
2. Son başarılı çağrı, son kaydedilmiş sayfa, açık iptaller ve belirsiz niyetleri belirle. [Güvenli tanı kaydı](observability.md) ile ilgili ekibi bilgilendir.
3. Geri yükleme yaşandıysa `410` bekleme. Eski imleç veri döndürse bile her kapsamda [yeni akış nesline geç ve tüm aboneleri uzlaştır](events.md). Çelişen kayıtları ayrı tut.
4. Kimlik, şablon, ağ ve izin doğrulamalarını tekrar et. Önce okumaları, ardından onaylanan küçük bir iş grubunu aç. En eski işin yaşı, belirsiz sonuçlar ve okuyucu gecikmesi normale dönmeden kapasiteyi artırma.
5. Sonucu zaman, etki, karar, düzeltme ve tekrarını önleyen test ile kaydet. Mevcut niyetlerin sahipliğini değiştirme. Eski gönderim sistemine geri dönülecekse geçişten sonraki yeni işler için tek bir gönderen seç.

## Aktarım sırasında iptal ve teslimat kanıtı

`messages.read` ile `GET /v2/messages/{id}/delivery` çağrısı güncel `id`, `state`, `cancellationRequested` ve kanıt varsa UTC `providerAcceptedAt`, `deliveredAt` döndürür. Aynı alıcı için aynı HodeConnect kimliğini kullan. Sağlayıcı kimliği açılmaz. Kabul makbuzundaki `acceptedAt` platforma kabuldür. Yalnız bağlı denemenin doğrulanmış kabul ve teslim olaylarındaki zamanlar kullanılır. Sırasız geri bildirimle bir alan diğerinden önce görünebilir. Eksik zamanı yerel saatten türetme. Yeni kanıt durum revizyonunu değiştirmeyebilir. Açık kayıtları saklama süresi içinde tekrar sorgula.

Tekil iptalde `dispatching` için `409 too_late` dönebilir. Bu durumda veya toplu sonuçta aktarım sürüyorsa yukarıdaki sorguyla niyeti doğrula. İstek kaydedilince kesin ret nedeniyle beklemeye alınacak bir sonraki deneme durur. Henüz aktarılmamış iş iptal edilebilir. Kabul, belirsizlik veya tamamlanan aktarım geri alınmaz. Kabul edilmiş mesajda `state=cancelled` güncel iptal sonucudur. Sonradan çelişkili kanıt gelebilir. İstek kaydı tek başına revizyonu artırmaz ve olay üretmez. Ağ hatasında aynı iptali yinele, belirsizliği yeni gönderimle çözme.

Önceki bir deneme kesin ret olarak kapanmış ve ardından iptal gerçekleşmiş olabilir. Bu deneme için sonradan çelişkili bir kabul kanıtı gelirse durum `unknown` olarak yeniden değerlendirilir. İptal isteği korunur. Olayları izlemeye devam et, çelişkiyi operasyon ekibine ilet ve yeniden gönderme.

## Bağımsız işleri ve iptali sürdürme

Durum sorgusu, iptal, kabul uzlaştırması ve olay okuma için ayrı ilerleme kayıtları, tekrar zamanı ve sınırlı eşzamanlılık kullanın. Tek bir durum isteği zaman aşımına uğradığında o işin sonucunu belirsiz tutun. Hazır iptalleri ve diğer kapsamları işletmeye devam edin. Ortak yetki veya kayıt bütünlüğü sorunu varsa etkilenen kapsamı durdurun. Çözülemeyen bir işin sonucuna bağlı eylemi serbest bırakmayın.

Henüz kabul edilmeyen niyette doğrulanmış `{"cancelled":true}` sonrasında yeni gönderim yetkisini kalıcı olarak kaldırın. Yeniden gönderim için tutulan gövdeyi ve artık gerekmeyen sırları silin. Asgari iş anahtarını, iptal zamanını, kapsamı ve uzlaştırma sonucunu saklayın. İptal yanıtı kayıpsa gönderimi yasaklı tutun ve aynı iptali doğrulayın. İletim sırasında kaydedilen istek için sonuç ayrıca izlenir.

Yerel saklama süresi daha uzun olabilir. **33. günde** yerel kaydın durması HodeConnect'in makbuzu hâlâ tuttuğunu göstermez. Saklama penceresi dışında `404` alınca yeni kabul başlatmayın. Bu aşamada anahtarla verilen yeni bir iptal de engel oluşturabilir. Dönen `{"cancelled":true}` geçmişte silinmiş veya geri yüklemede kaybolmuş bir iletinin hiç gönderilmediğini kanıtlamaz. [Teslim formuna](template.md) kanıt ve kararı kaydedin.
