# Hata yönetimi, tekrar ve kesintiden dönüş

**Aşağıdaki yeniden deneme kuralları v1 içindir.** [v2](v2.md) ile başlayan işi v1 üzerinden yeniden göndermeyin. İlk isteğin API sürümünü, değişmez gövdesini ve anahtarını birlikte koruyun.

[Entegrasyon standardı](product.md) · [HTTP ve durumlar](email.md) · [Olaylar](events.md) · [Alarm ve tanı](observability.md)

Bu kurallar uygulama işçisine aittir. Kararı önce **işlem türüne**, sonra **sonuç hakkında ne bilindiğine** göre ver. HTTP yanıtı, HodeConnect’in kalıcı kabulü ve alıcıya teslim üç ayrı aşamadır.

## 1. Önce kaydın durumunu belirle

| Ürün kaydında ne var? | Ne yapmalı? | Ne zaman durmalı? |
| --- | --- | --- |
| Hiç denenmemiş niyet | Yetki, izin, kapsam, sürüm ve süreyi kontrol et. İşçiyi tekil olarak ata ve denemeyi ağdan önce kaydet | İzin kalktıysa, iptal geldiyse veya son zaman geçtiyse gönderme |
| Deneme kaydı var, geçerli kabul yanıtı yok | Aynı kapsamdaki özgün anahtar ve gövdeyi koru. İzin ve zaman uygunsa sınırlı tekrar yap | İş iptal edildiyse yeni kabul yaratabilecek tekrarı durdur. Belirsizlik çözülmeden alternatif kanala geçme |
| `202` ve doğrulanmış mesaj kimlikleri var | Birincil ve kopya kimliklerini ayrı sakla. Durum veya olay oku. Tekrar gelen kabulü aynı niyetle eşleştir | Kuyruğa yeni gönderim ekleme. HodeConnect `retry_wait` durumunu kendisi yönetir |
| Kimlik var ve durum `unknown` | Sağlayıcı sonucu belirsizdir. Olayları izleyip operasyon kaydı aç. İlişkili sonraki işlemleri beklet | Otomatik tekrar, yeni anahtar, farklı adres veya ikinci sağlayıcı kullanma |
| Kimlik var ve son kullanıcı iptal istedi | Ürün iznini hemen güncelle. İptali kalıcı kayda al. İptal edilebilir her mesajı ayrı işle | İptal tamamlanmadan üründe “iptal edildi” gösterme. Bağlantı ve kod geçerliliğini ürün sunucusunda bağımsız kaldır |

**Örnek** · İşçi 10.00’da isteği yolladı ve yanıt kayboldu. Son geçerlilik 10.10. 10.01’de izin geçerliyse aynı istekle tekrar yapılabilir. 10.02’de izin geri çekilmişse tekrar ilk kabulü yaratabilir. Yeni gönderimi kes, olayları ve operasyon kayıtlarını uzlaştır. Kimlik hâlâ bilinmiyorsa ilk denemenin 30 günlük eşleşme süresi içinde, son geçerlilik geçtikten sonra aynı istekle **yalnız bir kez** kayıt ara. Arama için özgün `POST /v1/messages` kullanılır. Hiç denenmemiş, kesin reddedilmiş veya zaten kimliği bilinen işlerde bu sorguyu yapma. Sorgu hakkını çağrıdan önce kalıcı işaretle. Sonuç kesinleşmezse inceleme açık kalır.

## 2. İşleme göre güvenli tekrar

| İşlem | Aynen korunacak bilgi | Kesinti veya yarış olduğunda |
| --- | --- | --- |
| Keşif ve durum okuma | Kapsam, beklenen hak, mesaj kimliği | Sınırlı yeniden oku. Yeni erişimle eski mesajın kapsamını değiştirme |
| Mesaj kabulü | İş anahtarı, `Idempotency-Key`, serileştirilmiş gövde, tüm alıcıların sırası ve son zaman | Sonucu doğrula. İstemci yarım bir `202` aldıysa veya veritabanına yazamadan çöktüyse belirsiz kabul yolunu kullan |
| İptal | Aynı mesaj kimliği. Gövdesiz ve anahtarsız POST | Durumu oku. Gerekiyorsa aynı iptali tekrarla. Tekrar iptal `200` olabilir. `409 too_late` sonrasında güncel sonucu izle |
| Olay sayfası | Aynı kapsam, tüketici, nesil, `after` ve `limit` | İşlem tamamlanmadıysa aynı konumdan oku. İlk sayfada `after` yok. Konumu yalnız tam sayfa ile birlikte kaydet |
| Panel bağlantı kontrolü | Denetim kaydı, kapsam, tek yetki ve eşleşmiş sertifika | Kayıp yanıtta önce operatör panelden kontrol eder. Kullanılmış adımı otomatik tekrarlama. [Yeni denetim](network.md) gerekebilir |
| Şablon yönetimi | Kimlik, düzenlenen yerel kopya, beklenen revizyon ve hedef sürüm | Yazma yanıtı kaybolduysa başlık kaydını, geçmişi ve sürüm içeriğini oku. Etkin sürümü karşılaştır. Yeni etiketle otomatik üzerine yazma |

## 3. HTTP karar tablosu

HodeConnect’in [hata zarfında](../../contracts/openapi.yaml) `code`, `requestId` ve bazen `field` bulunur. Örnek bir geçici ret için sunucu `429` ve `Retry-After: 30` başlığı ile `{"code":"throttled","requestId":"req_01ABC"}` dönebilir. Ağ geçidi hatasında veya zaman aşımında zarf gelmeyebilir. Ham hatayı son kullanıcıya aktarma.

| Sonuç | Uygulama kararı | Sorumlu ve yeniden başlama koşulu |
| --- | --- | --- |
| DNS, rota veya TCP hatası | İstek gönderilip gönderilmediği kesinleşmediyse belirsiz kabulü koru. Yeni işçi sayısını artırma | Ağ ekibi [özel yolu](network.md) doğrular. Okuma testiyle kademeli dön |
| TLS güven, ad veya sertifika hatası | İlgili bağlantıyı durdur. Doğrulamayı gevşetme | Platform ve ürün aynı güven paketini ve doğru kimliği teyit eder |
| `400`, `413`, `415`, `422` | Başlıkları, boyutu, JSON biçimini, süreyi ve keşfedilen şemayı incele. Hatalı işi ayır | Ürün ekibi sözleşme testini düzeltir. Aynı anahtarla değiştirilmiş istek yollama |
| `401`, `403` | İlgili kimliğin tekrarlarını durdur. Kapsamı, eşleşmeyi, süreyi, göndericiyi ve yayın iznini denetle | Platform izin veya yapılandırmayı düzeltir. Yetkili keşif sonrası yalnız hâlâ uygun işleri sürdür |
| `404` | Kaynak bulunamıyor veya bu kapsamda görülemiyor. Başka bir uygulamanın anahtarını deneme | Ürün ekibi kendi eşlemesini ve saklama dönemini araştırır. Yeni mesaj oluşturma |
| `409 conflict` | Gönderimde aynı anahtarla değişen içeriği ayır. Yönetimde ad çakışması, kapasite veya geçersiz geçişi incele. Denetimde makbuzu kontrol et | İlgili işlem sahibi kalıcı kayıtla karşılaştırır. İptal için `too_late` davranışı geçerli |
| `410 cursor_expired` | Normal tüketimi durdur. İzlenen tüm kimlikleri ayrı durum okuyucusuyla sorgula, tutulan olayları örtüşerek oku | [Olay kurtarması](events.md) sonrası boşlukları ve bekleyen eylemleri karşılaştır |
| `412`, `428` | Şablon yönetiminde eski veya eksik `If-Match`. Taslağı kaybetmeden güncel revizyonu oku | Editör farkı inceler, birleştirir ve bilinçli olarak tekrar kaydeder |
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
