# 0023 · Bağımsız öğeler ve olay bildirimi

28 Aralık 2026 · Platform, operasyon ve entegrasyon ekipleri · [M6-01…04 ve M6-06](../roadmap/phases/06-service-mail/README.md). [Ürün sorumlulukları](0021-transport-boundary.md) ve [özel bağlantı](0020-product-fleet.md) korunur. Karar yerel uygulama içindir. Gerçek ortamda devreye alma M4 kabulüne, aynı sürümde M4e ve M4f kanıtına ve ayrı çıkış iznine bağlıdır.

## Mevcut ve hedef akış

Bugün her içerik ayrı bir REST çağrısı gerektirir. Bir çağrıdaki alıcıların kabulü atomiktir. Ürün kendi kalıcı imleciyle olayları okur. Hedefte bu iki yol çalışmaya devam eder.

~~~mermaid
flowchart LR
  Product[Ürünün çıkış kaydı] --> Single[Tekil kabul]
  Product --> Batch[İzinli toplu istek]
  Batch -->|Sırayla| Single
  Single --> Queue[Kapsam ve anahtar başına makbuz]
  Queue --> Events[Olay akışı]
  Events -->|Ürünün imleci| Pull[Ürün okuyucusu]
  Events -->|Ayrı imleç| Relay[Yalıtılmış bildirim işçisi]
  Relay -->|İmzalı POST /hodeconnect/events| Receiver[Onaylı ürün dinleyicisi]
  Receiver -->|Kalıcı kayıt sonrası uyandırma| Pull
~~~

## Kabul

- İstemci uyumu için ayrı keşif çağrısı kullanılır. İki ek özellik de başlangıçta kapalıdır. Kapsam, anahtar yetkileri ve profil kararı tekil yolla aynıdır. Gönderim sınıfı tanımlı profilden gelir. Platform içerikten aciliyet, alıcı tercihi veya doğruluk çıkarmaz.
- Bir dış zarf, ayrı anahtar ve gövdeli sıralı öğeler taşır. Zarf hatası ve yinelenen anahtar ilk yazmadan önce reddedilir. İçeriğe ait hata yalnız o öğeyi etkiler. Bütün listeyi kilitleyen tek işlem, aynı içeriğin çok alıcılı gönderimi ve bağımsız işlemleri paralel başlatmak farklı maliyet ve hata davranışlarına yol açardı. Bunun yerine aynı tekil hizmeti her öğe için ayrı işlemde kullanırız. Bağlantı koptuğunda tamamlanan işlemler kalır.
- Ürün, anahtarı ve gövdeyi önce saklar. Yanıt kaybında her anahtar için sorgular, geçerli ve yetkili niyeti özgün anahtarla tekrarlar. Karar değişirse iptal ve uzlaştırma yapar. Belirsiz aktarım yeni gönderim izni vermez. Teknik işlem sınırları ve isteğe bağlı kota ayrıdır. Dosya yetkisi, tarama ve taşıyıcı koşulları geçerlidir.

## Bildirim

- Ürün, çekme döngüsünü hızlandıracak bir uyandırma alabilir. E-posta işçisinin içinde ağ çağrısı yapmak teslimatı hedefin hızına bağlardı. Yeni bir mesaj kopyası ve ikinci olay deposu yerine her hedef için ayrı süreç, kalıcı imleç ve sınırlı yeniden deneme kullanılır. Bildirimde içerik, başvuru değeri, adres veya teslimat ayrıntısı taşınmaz. Ürün her zaman kendi imleciyle doğrular.
- Operasyon kapsam, nesil, hedef, ağ adresi ve sertifika kimliğini önceden onaylar. Hedef doğrulaması sırasında özel ağ, mTLS ve sabit hedef kullanılır. Ürün mesajı URL belirleyemez. Geçerli anahtarla imzalı olay kimliği ve süre denetimi, bağımsız imza anahtarı değişimi ve tekrarların kalıcı tekilleştirilmesi gerekir. Yeni nesilde ürünün tamamlanmış dış etkileri korunur.
- Yanıt kaybı tekrar üretebilir. Son denemede işçi imleci atlamadan durur ve uyarır. Ürün düzenli çekmeye devam eder. İmleç geçersizse veya geri yükleme yapıldıysa [olay kurtarma](../integrations/events.md) uygulanır. Yedi gün ötesinde tam olay geçmişi vaat edilmez.

## Dönüş ve yeniden inceleme

Önce bildirim sürecini ve yeni toplu istekleri durdurun. Bekleyen bildirimleri ürün okuyucusuyla, kabulleri özgün öğe anahtarlarıyla uzlaştırın. Makbuzları ve ürünün okuma konumunu koruyun. [Eski pakete dönüşte](../runbooks/notifications.md#eski-sürüme-dönüş) yeni izinleri kaldırıp en fazla beş ürün çiftiyle uyumlu yeni bir imzalı bağ oluşturun. Yük altında tekil çağrıların bozulması, hedef sahipliği değişimi, veri kapsamının genişlemesi veya olay saklama süresinin yetmemesi kararı yeniden açar. [T105–109](../roadmap/acceptance.md#ortak-taşıma-kabulü) deneylerini platform ve iki yalıtılmış istemciyle tekrar edin.

## İşletim incelemesi

[İşçi](../runbooks/notifications.md) yalnız bir hedefin kalıcı ilerlemesini SQLite üzerinde tutar. Doğrudan ortak hizmet veritabanı yetkisi vermek ve her ürün için yeni bir kuyruk satın almak yerine mevcut okuma yetkisini, kapsamlı tek satırlık ilerlemeyi ve ürünün ayrı çekme işçisini kullanır. İşçi yalıtımının maliyeti hedef başına süreç, ağ ve durum dizinidir. [Alıcı](../integrations/notifications.md) yalnız imzalı kimlik ve asgari durum bilgisini görür. Bu yolu kapatmak temel gönderimi durdurmaz.
