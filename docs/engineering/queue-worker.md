# HodeConnect kuyruğu ve işçi süreçleri

**REST v2.** [Kabul sırasında](../../src/messaging/submission.ts) niyet ile alıcı mesajları birlikte yazılır. İçeriği ürün hazırlayabilir veya etkin bir [şablon](../integrations/template-library.md) seçebilir.

Gönderim kuyruğu PostgreSQL’deki `hm_message` tablosudur. Mesajın durumu ve zamanı, gönderim için seçilip seçilemeyeceğini belirler. Ayrı bir broker’a ikinci bir yazma gerekmiyor. Uygulamanın kendi veritabanı ile HodeConnect arasında ortak işlem yoktur. Ürün, iş kararı ile e-posta niyetini kendi çıkış tablosunda birlikte saklar ve aynı niyeti sabit bir anahtarla gönderir.

[Her alıcı](../integration.md#uygulama-ve-kopyalar) ayrı bir iş ve olay dizisi alır. Kabul makbuzundaki `recipients[].messageId` bu işin kimliğidir.

## Üç ayrı akış

| Akış | Depo ve tüketici | Güvence |
| --- | --- | --- |
| Gönderilecek iş | `hm_message` → HodeConnect worker | Mesaj ve ilk olay tek işlemde. Kabulün ardından API kapanırsa iş birincil veritabanında kalır. |
| Ürün olayları | `hm_event` → ürün sunucusunun `GET /v2/events` tüketicisi | Her servis ve ortamın sıralı günlüğü var. Her tüketici kendi imlecini tutar. Bir okuyucu başka bir okuyucunun olayını tüketmez. |
| Sağlayıcı geri bildirimi | Yerel `sink` için işçi aynı işlemde teslimatı kaydeder. SES → SNS → SQS → [geri bildirim işçisi](../../src/delivery/ses/poller.ts) | Kaynak, kapsam, deneme, alıcı ve makbuz uyumu kontrol edilir. Kalıcı kayıt sonrası silme yapılır. AWS bağlantısı varsayılan olarak kapalıdır. |

## Kabulden teslimata

```mermaid
sequenceDiagram
    participant U as Ürün sunucusu
    participant A as REST API
    participant D as PostgreSQL
    participant W as İşçi
    participant P as Sağlayıcı
    participant I as Kanıt alıcısı
    U->>A: POST /v2/messages ve sabit anahtar
    A->>D: Kapsam, yetki, tekrar ve kota
    alt Yeni uygun niyet
        A->>D: İş, şifreli içerik, sürüm bağı ve olay
        D-->>A: COMMIT
    else Birebir tekrar
        D-->>A: Mevcut kimlik ve durum
    end
    A-->>U: 202 ve mesaj kimliği
    W->>D: Kapsamı kilitle ve uygun işi seç
    W->>W: Yetki, engel, süre, içerik ve rota kontrolü
    W->>D: dispatching, deneme kimliği ve olay
    D-->>W: COMMIT ve kilit bırakma
    W->>D: Özel modda son izin, engel, süre ve kanıt kontrolü
    W->>P: Tek ağ denemesi
    P-->>W: Kabul, kesin ret veya belirsizlik
    W->>D: İlgili denemeyi sonuçlandır
    P-->>I: İlişkili teslimat kanıtı
    I->>D: Kanıt, engel ve durum olayı
    U->>A: Durum veya imleçle olaylar
```

1. [Kabul](../../src/messaging/submission.ts) aynı kapsam ve niyet için kayıtlı makbuzu denetler. Gövde uyuşmazsa çakışma döner.
2. Yeni istek için izin, içerik kaynağı, gönderici, süre ve etkin kota kuralları denetlenir.
3. [Seçim](../../src/storage/dispatch.ts) sırasında aynı uygulama ve ortamın `hm_stream` satırı kilitlidir. `due <= now < deadline` koşulunu karşılayan `queued`, `scheduled` ve `retry_wait` işleri arasından önce `accounts`, sonra `alerts`, sonra `billing` seçilir. Eşit öncelikte uygunluk zamanı ve ardından mesaj kimliği sıralamayı belirler. Katı FIFO yoktur.
4. İşçi duraklatma ve alıcı engelini, [katalog neslini](catalog.md), gövdeyi ve gönderici bağını kontrol eder. v2 içeriği kabul sırasında hazırlanır ve şifreli zarfta saklanır. Her denemeye yeni kimlik verir. Gönderim öncesi `dispatching` kaydını ve olayını aynı işlemde kesinleştirir. İkinci işlemde duraklatmayı, engelleri, katalog neslini ve çelişkili kanıtı yeniden denetler. Özel modda rota yetkisini ve zamanı da doğrular. Son kontrol tamamlandıktan sonra gelen kanıt o çağrıyı durduramayabilir. Sağlayıcı tekilleştirmesi doğrulanana dek çift gönderim riski sürer. Kilit bırakıldıktan sonra [adaptörü](../../src/delivery/worker.ts) çağırır. Bekleyen ağ çağrısı boyunca PostgreSQL kilidi tutulmaz.
5. Geri bildirim SDK yanıtından önce ulaşabilir. [Kanıt işleme](../../src/storage/feedback.ts) aynı olayı iki kere uygulamaz. Sağlayıcı kabulü `submitted`, doğrulanmış teslimat `delivered` olur. Gecikme, geri dönme, engel ve şikâyet ayrı işlenir. Geç şikâyet teslimat kaydından sonra da engel oluşturabilir.
6. [Ürün tüketicisi](../integrations/events.md) yerel etkisini ve imleci birlikte kaydeder. Yedi günlük pencereyi kaçırırsa veya yedekten dönüşte imleci mevcut dizinin ilerisinde kalırsa `410` üzerine açık işlemleri durum uç noktasıyla uzlaştırır. Geri yüklemede 410 gelmese bile yeni akış nesli oluşturulur ve tüm aboneler yeniden uzlaştırılır. Tek başına teslimat bir ödeme veya oturum açma işlemini tamamlamaz.

## Çalışma ve kapasite

[Başlangıç kodu](../../src/main.ts) `HC_MODE=api` ile yalnız HTTP, `worker` ile gönderim ve bakım, `intake` ile sağlayıcı geri bildirimi, `all` ile aynı süreçte HTTP ve yerel işçi çalıştırır. Varsayılan `all` yerel deneme içindir. SES simülatörü [özel çalışma modunda](../runbooks/private.md) ayrı `api`, `worker` ve `intake` süreçleri, açık izin, güncel geri bildirim ve kısa süreli rota yetkisi gerektirir. Gönderim ve bakım işçide, sağlayıcı kanıtı yalnız `intake` içinde çalışır.

| Döngü | Sıklık ve kapasite |
| --- | --- |
| Gönderim | Etkin uygulama başına süreçte tek çağrı. Dolu yerel kuyrukta ek sabit bekleme yoktur. Boşta bekleme 500 ms’ye kadar artar. SES simülatöründe tur sonrasında 1.100 ms beklenir. |
| Bakım | Turdan sonra 5 saniye. [Süpürücü](../../src/storage/retention.ts) en çok 100 süresi geçmiş veya terk edilmiş işi dönüştürür. Ayrı işlemde en çok 100 eski olay ve 100 sonuçlanmış mesajı siler. Özel modda bir turda en fazla 50 bekleyen iş yeni anahtara taşınır. |
| Sağlayıcı kanıtı | SES simülatöründe SQS’den en çok 10 zarf alınır. Uzun yoklama süresi 10 saniyedir. Turdan sonra 1 saniye beklenir. Her zarf tek olay taşır. Başarısız öğe yeniden işlenebilir. |
| İzleme | İsteğe bağlı ayrı bağlantı havuzuyla 5 saniyede bir görünüm alınır. [Ölçümler](observability.md) bekleyen iş yaşını, döngülerin son başarısını, denemeleri ve geciken kanıtları gösterir. |

Farklı kapsamların döngüleri paralel çalışabilir. Birden fazla işçi aynı kapsamda farklı işleri üstlenebilir. Akış kilidi aynı işi eşzamanlı seçmelerini önler. Ağ çağrıları kilit dışında olduğu için süreç başına sınır tüm filonun sağlayıcı kotasını garanti etmez. Salt v2 kurulumunda işletme kotası isteğe bağlıdır. Önceki kayıtların dakikalık ve saatlik sınırları ortak taşıyıcı bütçesinden ayrıdır. [Ortak kapasite](workflows.md) her denemede ayrılır. Yerel sonuçlar canlı trafik yetkisi vermez.

## Hata ve tekrar kararları

| Durum | Uygulanan davranış |
| --- | --- |
| İşçi seçim işlemi tamamlanmadan kapanır | İşlem geri alınır. Hâlâ geçerliyse bir sonraki işçi seçebilir. |
| İptal veya duraklatma önce kesinleşir | İptal edilen iş seçilmez. Duraklatma yeni kabulleri ve seçimleri durdurur. Süre hedefleri işlemeye devam eder. Başlamış bir deneme geri alınamaz. |
| Gönderim öncesi son denetim reddedildi | Sağlayıcı çağrısı başlamadıysa yalnız güncel denemenin rezervasyonu bırakılır. Bakımın gövdesini sildiği iş yeniden gönderilmeden kapanır. Diğer süresi geçmemiş ve ihtilafsız işler gövdeleri korunarak `retry_wait` durumuna döner ve iptal edilebilir. Yeni seçim tüm denetimleri tekrarlar. |
| Kesin hız reddi | Yalnız `not_accepted / throttled` ve geçerli süre için üstel bekleme, 0–499 ms rastgele ek ve varsa daha uzun sağlayıcı bekleme süresi uygulanır. İlk çağrı dahil üst sınır hesapta 2, diğerlerinde 3 denemedir. |
| Zaman aşımı, yanıt kaybı veya kesinleşmiş denemenin yarıda kalması | `unknown` olur. Terk edilmiş `dispatching` işi 60 saniye sonra veya son tarihte bakımda bu duruma geçer. Otomatik yeniden gönderim ve sağlayıcı değiştirme kapalıdır. Kanıt veya operasyon incelemesi gerekir. |
| Geç kesin ret | Aynı deneme `failed` veya süresi dolmuşsa `expired` olur. Yeni deneme başlatılmaz. |
| Katalog eski veya izin kaldırılmış | Eski süreç iş alamaz. Güncel süreç artık izinli olmayan sürümü `failed / policy` ile kapatır. Başka marka veya sürümle göndermez. |
| Alıcı engeli veya birim bazlı şema uyumsuzluğu | Engel `suppressed`, doğrulanarak açılan ancak artık geçersiz olan içerik `failed` olur. Anahtar ve bütünlük hataları işlemi geri alır. |

**Tasarım sınırı.** Harici sağlayıcıya tam bir kez teslim garantisi yoktur. Belirsiz bir durumda tekrar gönderimden kaçınmak, hiç gönderilmemiş bir işin incelemede kalmasına yol açabilir. [M2](../roadmap/phases/02-hardening/README.md) ortak kapasite, işçi yetkilerinin ayrılması, gerçek süreç kaybı ve yoğunlukta alt önceliklerin beklemesini sınar. Ayrı bir broker kararı için kuyruk yaşı, birincil DB yükü, kilit beklemesi, adalet ve geri kazanım sonuçları gerekir. Gelecekte broker kullanılırsa yalnızca iş referansı taşımalı ve kalıcı tekilleştirme kaydı korunmalıdır.

[İş akışları](workflows.md) · [Alarm müdahalesi](../runbooks/observability.md) · [Duraklatma](../runbooks/access.md) · [Kurtarma](../runbooks/recovery.md)

Sürekli SES üretim rotasında iş varken bekleme yoktur. Boşta bekleme 100 ms ile 1100 ms arasında artar. Ortak rezervasyon ve kimlik iletisi önceliği geçerlidir. Oturum yenileme hatasında 30 saniyeye kadar geri çekilir.
