# Hata yönetimi, tekrar ve kesintiden dönüş

**İki sürümde de** ilk isteğin API sürümünü, kapsamı, değişmez gövdeyi ve tekilleştirme anahtarını birlikte koruyun. Bir işin API sürümünü tekrar sırasında değiştirmeyin. Aşağıda [v2](v2.md) ve [v1](email.md) ayrımları belirtilmiştir.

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

**v2’de yanıt kaybı.** `messages.read` ile `POST /v2/submissions/lookup` kullan. Gövde yalnız `{"key":"<özgün-tekilleştirme-anahtarı>"}` içerir. Aynı anahtarı başlığa ekleme. Bu sorgu ilk kabul makbuzunu veya iptal engelini döndürür. Güncel durumu her `messageId` için ayrıca oku. 404 geç gelen ilk kabulü dışlamaz. Yalnız iş hâlâ yetkili, geçerli ve iptal edilmemişse özgün gönderimi aynı anahtarla tekrarla. Süre bitince gönderim yerine yalnız sorgu ve uzlaştırma yap. Keşifteki `retentionDays` dolmadan incelemeyi tamamla.

**v2’de iptal.** Tek alıcı için gövdesiz `POST /v2/messages/{id}/cancel` kullan. Tüm niyeti durdurmak veya belirsiz kabulü önlemek için `messages.cancel` ile `POST /v2/submissions/cancel` çağır. Gövde sorguyla aynıdır. Henüz kabul yoksa `{"cancelled":true}` döner ve aynı anahtar için engel oluşur. Kabul varsa her alıcının sonucunu kontrol et. Bir kısmı aktarılmış olabilir. İptal yanıtı kaybolduysa durumları uzlaştır ve gerekiyorsa aynı iptali tekrarla. Yeni anahtar üretme.

**Eski işleri yeniden başlatmadan önce.** [Yerel saklama uygulamasında](../../src/storage/retention.ts) v1 son durumdaki mesajlar kabulden en erken 30 gün sonra temizlenir. v2’de keşifteki `retentionDays` şu anda 32 gündür. Kabul ve son değişiklik üzerinden bu süre tüm alıcılarda geçmeden, her mesaj son duruma ulaşmadan ve geçerlilik bitmeden grup ile makbuzu temizlenmez. Kabul öncesi iptal engelinin süresi oluşturulmasından itibaren hesaplanır. Bu eşikler kalıcı tekilleştirme garantisi vermez. Süreyi aşmış bir işte `404` görürsen gönderimi durdur ve ürün kayıtlarıyla uzlaştır. Aynı anahtarı yeni bir iş için kullanma.

**v1 örneği** · İşçi 10.00’da isteği yolladı ve yanıt kayboldu. Son geçerlilik 10.10. 10.01’de izin geçerliyse aynı istekle tekrar yapılabilir. 10.02’de izin geri çekilmişse tekrar ilk kabulü yaratabilir. Yeni gönderimi kes, olayları ve operasyon kayıtlarını uzlaştır. Kimlik hâlâ bilinmiyorsa ilk denemenin 30 günlük eşleşme süresi içinde, son geçerlilik geçtikten sonra aynı istekle **yalnız bir kez** kayıt ara. Arama için özgün `POST /v1/messages` kullanılır. Hiç denenmemiş, kesin reddedilmiş veya zaten kimliği bilinen işlerde bu sorguyu yapma. Sorgu hakkını çağrıdan önce kalıcı işaretle. Sonuç kesinleşmezse inceleme açık kalır.

## 2. İşleme göre güvenli tekrar

| İşlem | Aynen korunacak bilgi | Kesinti veya yarış olduğunda |
| --- | --- | --- |
| Keşif ve durum okuma | Kapsam, beklenen hak, mesaj kimliği | Sınırlı yeniden oku. Yeni erişimle eski mesajın kapsamını değiştirme |
| Mesaj kabulü | İş anahtarı, `Idempotency-Key`, serileştirilmiş gövde, tüm alıcıların sırası ve son zaman | Sonucu doğrula. İstemci yarım bir `202` aldıysa veya veritabanına yazamadan çöktüyse belirsiz kabul yolunu kullan |
| Tek mesajın iptali | Aynı mesaj kimliği. Gövdesiz ve anahtarsız POST | Durumu oku. Gerekiyorsa aynı iptali tekrarla. Tekrar iptal `200` olabilir. `409 too_late` sonrasında güncel sonucu izle |
| Olay sayfası | Aynı kapsam, tüketici, nesil, `after` ve `limit` | İşlem tamamlanmadıysa aynı konumdan oku. İlk sayfada `after` yok. Konumu yalnız tam sayfa ile birlikte kaydet |
| Panel bağlantı kontrolü | Denetim kaydı, kapsam, tek yetki ve eşleşmiş sertifika | Kayıp yanıtta önce operatör panelden kontrol eder. Kullanılmış adımı otomatik tekrarlama. [Yeni denetim](network.md) gerekebilir |
| Şablon yönetimi | Kimlik, düzenlenen yerel kopya, beklenen revizyon ve hedef sürüm | Yazma yanıtı kaybolduysa başlık kaydını, geçmişi ve sürüm içeriğini oku. Etkin sürümü karşılaştır. Yeni etiketle otomatik üzerine yazma |

## 3. HTTP karar tablosu

HodeConnect’in [v1](../../contracts/openapi.yaml) ve [v2](../../contracts/v2.openapi.json) hata zarflarında `code`, `requestId` ve bazen `field` bulunur. Örnek bir geçici ret için sunucu `429` ve `Retry-After: 30` başlığı ile `{"code":"throttled","requestId":"req_01ABC"}` dönebilir. Ağ geçidi hatasında veya zaman aşımında zarf gelmeyebilir. Ham hatayı son kullanıcıya aktarma.

| Sonuç | Uygulama kararı | Sorumlu ve yeniden başlama koşulu |
| --- | --- | --- |
| DNS, rota veya TCP hatası | İstek gönderilip gönderilmediği kesinleşmediyse belirsiz kabulü koru. Yeni işçi sayısını artırma | Ağ ekibi [özel yolu](network.md) doğrular. Okuma testiyle kademeli dön |
| TLS güven, ad veya sertifika hatası | İlgili bağlantıyı durdur. Doğrulamayı gevşetme | Platform ve ürün aynı güven paketini ve doğru kimliği teyit eder |
| `400`, `413`, `415`, `422` | Başlıkları, boyutu, JSON biçimini, süreyi ve keşfedilen şemayı incele. Hatalı işi ayır | Ürün ekibi sözleşme testini düzeltir. Aynı anahtarla değiştirilmiş istek yollama |
| `401`, `403` | İlgili kimliğin tekrarlarını durdur. Kapsamı, eşleşmeyi, süreyi, göndericiyi ve yayın iznini denetle | Platform izin veya yapılandırmayı düzeltir. Yetkili keşif sonrası yalnız hâlâ uygun işleri sürdür |
| `404` | Kaynak bulunamıyor veya bu kapsamda görülemiyor. Başka bir uygulamanın anahtarını deneme | Ürün ekibi kendi eşlemesini ve saklama dönemini araştırır. Yeni mesaj oluşturma |
| `409 conflict` | Gönderimde aynı anahtarla değişen içeriği ayır. Yönetimde ad çakışması, kapasite veya geçersiz geçişi incele. Denetimde makbuzu kontrol et | İlgili işlem sahibi kalıcı kayıtla karşılaştırır. İptal için `too_late` davranışı geçerli |
| `410 cursor_expired` | Normal tüketimi durdur. İzlenen tüm kimlikleri ayrı durum okuyucusuyla sorgula, tutulan olayları örtüşerek oku | [Olay kurtarması](events.md) sonrası boşlukları ve bekleyen eylemleri karşılaştır |
| v2 `409 cancelled`, `too_late` | Engellenmiş bir niyeti açma. Geç iptalde sonucu durum ve olaylarla uzlaştır | Ürün ve operasyon, aktarılmış alıcıları ayrı izler |
| v2 `409 contract_changed` | Taslakta mevcut sözleşmenin sınıfı veya değişken şeması değiştirilmiş. Yalnız revizyonu güncellemek sorunu çözmez | Editör mevcut sözleşmeyi korur veya kullanılmamış bir `contractVersion` ile yeni taslağı `revision: 0` üzerinden başlatır |
| v2 `422 locale_unavailable`, `template_unavailable`, `sender_unavailable` | Dil, etkin yayın ve gönderici eşleşmesini incele. Şablon hatasında otomatik şablonsuz gönderime geçme | Ürün uygun kayıt ve sürümü doğrular |
| v2 `422 invalid_asset`, `asset_unavailable` | Tür, süre, kapsam ve tarama durumunu incele | Uygunluk doğrulanmadan ekli veya eksik ileti gönderme |
| v2 `422 quota_request_too_large` | İstek etkin sınıra sığmıyor. Otomatik bölme veya tekrar yapma | Yönetici etkin kabul ve maliyet kurallarını, karma geçişte v1 sınırını da inceler |
| v2 `429 quota_exceeded` | Kural penceresi dolu. `Retry-After` süresini bekle | İşçi yalnız hâlâ izinli ve geçerli işi aynı anahtarla tekrarlar |
| `412`, `428` | v1 şablon yönetiminde eski veya eksik `If-Match`. Taslağı kaybetmeden güncel revizyonu oku | Editör farkı inceler, birleştirir ve bilinçli olarak tekrar kaydeder |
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
3. Geri yükleme yaşandıysa `410` bekleme. Eski sıra korunamadıysa [yeni nesil ve abone uzlaştırmasını](events.md) tamamla. Çelişen kayıtları ayrı tut.
4. Kimlik, şablon, ağ ve izin doğrulamalarını tekrar et. Önce okumaları, ardından onaylanan küçük bir iş grubunu aç. En eski işin yaşı, belirsiz sonuçlar ve okuyucu gecikmesi normale dönmeden kapasiteyi artırma.
5. Sonucu zaman, etki, karar, düzeltme ve tekrarını önleyen test ile kaydet. Mevcut niyetlerin sahipliğini değiştirme. Eski gönderim sistemine geri dönülecekse geçişten sonraki yeni işler için tek bir gönderen seç.
