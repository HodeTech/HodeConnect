# M2-11, M2-12, M2-13 · Teknik inceleme sonuçları

**22 Aralık 2026 · 0.3.0 · yerel.** [4e8769e](https://github.com/HodeTech/HodeConnect/commit/4e8769e141cc0029605d08d69b1ac1204ecb4c3f) incelemesindeki deneyler ve öneriler mevcut uygulamayla karşılaştırıldı. Özel deney dosyalarına bağımlılık yoktur. [Regresyon testleri](../../../../test/review.test.ts) ve [ölçüm aracı](../../../../scripts/review.mjs) depoda tekrar çalıştırılabilir. Bu çalışma bağımsız güvenlik onayı sağlamaz.

## M2-11 · Süre dolumu ve saklama

**Önce.** Yeni senaryolar ilk çalıştırmada 28 testin dördünde hata verdi. 101 ve 201 işte bekleyen kimliklerin bir kısmı süre dolumu olayı olmadan silindi. İmleç deneyi eski uygulamanın sınırsız silme yaptığını gösterdi. Bu son davranış yeni parti kuralına uymuyordu. Dördüncü hata yazma kilidi altında okuma zaman aşımıydı.

**Sonra.** [Temizlik](../../../../src/storage/retention.ts) ilk işlemde son tarih ve kimlik sırasıyla en çok 100 kaydın durumunu ve olayını birlikte yazar. Bekleyen iş `expired`, terk edilmiş deneme `unknown` olur. İkinci işlem ilk 100 olayın yedi günlük kesintisiz eski bölümünü siler. İmleç tabanı silinen satırlarla aynı işlemde ilerler. 30 günlük silme yalnız izinli yedi sonuç durumundan en çok 100 kayıt alır. `dispatching`, `unknown`, `submitted` ve `delayed` inceleme veya kanıt bekler. Kapanmamış işlere üst saklama sınırı M2-06’da karara bağlanmalıdır.

**Kanıt.** Yerel paketteki 38 testin tamamı geçti. 99, 100, 101 ve 201 sentetik iş, 30. ve 31. gün, birden fazla tur ve boş ek tur. Her kimliğin tek süre dolumu olayı gözlendi. Aynı imleç ilk turdan sonra kalan sayfaya ulaşır, sonraki turda tabanın gerisine düşerse `410` alır. Saat geri alındığında yeni olayların arkasındaki eski olaylar atlanmaz. Açık denemeler ve geri bildirimi bekleyen satırlar silinmez. Eski sürümde zaten silinen kayıtların geçmişi bu değişiklikle geri getirilemez.

## M2-12 · Sorgu, indeks ve işçi

`pnpm bench:review` kendi geçici PostgreSQL 16 veritabanını açar. ARM64, Node 22, pnpm 12 ve Docker. SQL deneyinde 60.000 mesaj ve 60.000 kanıt kullanılır. İşlem her seferinde geri alınır. İlk tur ısınma, kalan üç turun ortancası aşağıdadır.

| İşlem | Ölçülen değer | Sınır |
| --- | --- | --- |
| 200 teslim edilmiş mesaj ve ilişkili kanıtların silinmesi | [004](../../../../db/004.sql) öncesi 554,304 ms, sonrası 0,994 ms | Aynı deneyde yalnız kanıt indeksi değişir. Canlı temizliğin 100 satırlık iki işleminin toplam süresi değildir. |
| Tek kapsamda sekiz okuyucu | 5.024 okuma/sn, p95 2,19 ms | 10 bağlantı, tur başına 200 doğrudan durum okuması. İnceleme tabanı 1.019 okuma/sn, p95 9,56 ms. |
| Dört kapsamda sekiz okuyucu | 5.186 okuma/sn, p95 2,12 ms | Aynı bağlantı sayısı. Raporda 2.390 okuma/sn, p95 4,64 ms. HTTP ve eşzamanlı yazıcı yükü yok. |
| 24 hazır iş, soğuk işçi ve `sink` | 24 teslim, ilk ve son deneme arası 306 ms, 75,16 deneme/sn, hazır zamandan olaya p95 607 ms | İnceleme tabanı 7,89 deneme/sn ve p95 3.039 ms. Tek kısa tur. Burada olayın işlem içindeki zamanı kullanılır. M2b histogramı ayrıca işlem onayını bekler. |

Yalnız indeks kıyası aynı deneyin kontrollü iki koludur. Diğer tabanlar önceki rapordaki ölçümlerdir. Makine yükü, görev sayısı ve kod sürümü değişebilir. Genel hızlanma oranı, SES kapasitesi veya hizmet taahhüdü çıkarılamaz. M2-07 kapsamında dizin yazma maliyeti, disk, karışık dağılım, 24 saat çalışma, gerçekçi duraklama ve geciken alt öncelikler ayrıca ölçülecek. Kanıtsız ikinci bir bekleyen iş indeksi eklenmedi.

[İşlem katmanı](../../../../src/storage/transaction.ts) durum ve yetenek okumalarında yalnız okuma işlemi açar. Operatörle paylaşılmış sıralama, satır politikası, anahtar, son kullanma ve güncel izin kontrolleri korunur. Akış kaydı yoksa kapalı kalır. Olay sayfası ve taban aynı kilit altında kalır. Şifreli gövde yalnız [iş seçimi](../../../../src/storage/dispatch.ts) için okunur. [İşçi](../../../../src/main.ts) yerelde dolu kuyrukta sabit 100 ms beklemeyi kaldırır, boşta 500 ms’ye kadar bekler. Her uygulama için süreç başına tek deneme korunur. SES simülatörünün 1.100 ms aralığı değişmedi.

## M2-13 · Teslimat ve modüller

| Bulgu | Yerel düzeltme ve kanıt | Kalan sorumluluk |
| --- | --- | --- |
| Geç kesin ret | [Saf kararlar](../../../../src/messages/transitions.ts) yalnız ilgili etkin denemeyi kapatır. Belirsizlikten dönen kesin ret süre dolduysa `expired`, diğer durumda `failed`. Geç hız reddi de yeniden göndermez. Eski deneme ve yinelenen karar etkisizdir. | M2-03 kalıcı deneme geçmişi ve finans mutabakatı, M2-08 çelişkili sonuç inceleme kuyruğu. |
| İlgisiz profil değişimi | [Üretim bağı](../../../../src/messages/render.ts) kullanılan alanlarla sınırlı. [Kanıt](../../../../src/storage/feedback.ts) ayrı rota, alıcı, deneme ve makbuz eşleşmesi ister. Eski kayıtlar geniş bağı kullanır. | M2-04 ortak engel, M5 geçmiş rota okuyucusu, M6 sürümlü içerik. |
| Uyumsuz kayıt sürekli seçilebilir | Kimliği doğrulanarak açılan ama şema kontrolünden geçmeyen içerik tekil `failed / policy` olur. Sıradaki iş ilerler. Anahtar ve bütünlük hatası işlemi durdurur. | M2-06 anahtar kurtarma, M2-08 işlem kaybı ve bağımsız olay kaydı. |
| Olay tipi ve toplu tüketim | [Port](../../../../contracts/provider.ts) iki kimliği de zorunlu tutar. [SES tüketicisi](../../../../src/delivery/ses/poller.ts) tek olaylı zarflarda yalnız kalıcı sonuçtan sonra siler. Depolama veya silme hatasında diğer öğeler ilerler. Turun hatası görünür. İlk silme hatasının yeniden tesliminde tek geçiş doğrulandı. | M3 gerçek yetki, redrive, gecikme, çakışan olay ve DLQ kanıtı. |
| Kural ve dosya ayrımı | [Modül kararı](../../../decisions/0004-module-boundaries.md), ortak gönderici eşlemesi, her iki dilde üç çıktı, temiz derleme, CLI ve otomatik test keşfi. [Kontrol](../../../../checks/roadmap.py) yeni dizinleri kapsar. | OpenAPI ile tiplerin tam üretimi ve eski sürümlerin saklanması M6. Eski testlerin paylaşılan saatini tümüyle ayırmak M2-08’de. |
| Boyut ve etiketler | [İstemci](../../../application-api.md) opsiyonel etiketin saklama sınırını belirtir. Pilot boyut kontrolü ara nesnenin UTF-8 JSON uzunluğudur. | M2-03 muhafazakâr kodlanmış maliyet, M3 sağlayıcı boyut doğrulaması, M4b rapor boyutları. Ek ve yeni gönderi türleri bu kontrollerden önce açılmaz. |
| İzleme | [M2b deneyleri](../02b-observability/implementation.md) başlangıç, eksik zaman, olay sonu, iz bağlamı, alıcı kesintisi ve kopya toplamını ayrı sınar. | Erişim denetimi, üretim alarmı, araç maliyeti ve bağımsız kanıt M2b-06…10. |

## Yayın ve geri dönüş

[Kurulum sırası](../../../engineering/delivery.md) ile mevcut birincili yedekleyin, gönderim ve kabulü durdurun, 003 ve 004’ü uygulayın. Ürün HTTP uçları aynı kalır. [Entegrasyon](../../../integrations/onboarding.md) ve [izleme](../../../runbooks/observability.md) rehberleri geçerlidir. Eski işçi eksik son olay üretebildiği için geri dönüşte trafiği kapalı tutun. Kısıtları, bağları, imleçleri, denemeleri ve kanıtları koruyan uyumlu sürümle yeniden doğrulayın.

**0.3.0 incelemesini izleyen iş** [M2-03](../../../engineering/workflows.md) oldu. [Yerel uygulama kaydı](handoff.md) ve [güncel sıra](../../README.md#sıradaki-işler) ayrı izleniyor. İlk değişiklikte aynı son kapasite için yarışan iki servise tek kalıcı rezervasyon, doğrulanmış kabulde tek harcama, kesin rette tek iade, belirsizlikte bekletme ve geri bildirim önce gelirse tek sonuç kanıtlanır. O zamana kadar canlı paralellik ve ücretli gönderim kapalı kalır. [Fazdaki diğer kontroller](README.md) bağımsız yetki, güvenlik ve geri yükleme kanıtlarını takip eder.

**26 December 2026 · M2-11 · T08, T12.** [PR 5 follow-up](operations.md#main-comparison-for-pr-5) preserves the contiguous event prefix check and its rollback behavior.
