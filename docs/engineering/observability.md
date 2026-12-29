# Gözlemlenebilirlik sözleşmesi

**M2b · Yerel uygulama.** [Tasarım kararı](../decisions/0003-observability.md), [faz ve çıkış ölçütleri](../roadmap/phases/02b-observability/README.md), [çalıştırma ve müdahale](../runbooks/observability.md). Varsayılan olarak ağ çıkışı ve tanılama portu kapalıdır. Aşağıdaki kurulum sentetik veriye özeldir.

**REST v2 işlemleri.** Ek izin keşfi `extensions`, toplu kabul `batch` olarak kaydedilir. [HTTP ölçümlerinde](../../src/observability/metrics.ts) niyet sorgusu ile tek mesaj okuması `status`, iki iptal yolu `cancel`, teknik doğrulama `validate`, yükleme ve dosya durum sorgusu `asset` olarak sayılır. Şablon keşfi sayaçta `templates`, süre histogramında `capabilities` altında yer alır. Yönetim işlemleri `library` ve ayrı `template_library_duration_seconds` histogramını kullanır. Bu toplamlardan sürüm veya ürün başına adet çıkarılamaz. [Ürün ölçümlerini](../integrations/observability.md) ayrıca tutun.

[Dosya karantinası uyarısı](../../observability/prometheus/rules.yml) yalnız güncel ölçümde süresi dolmamış en eski bekleyen dosyanın yaşı 30 saniye boyunca 300 saniyenin üzerinde kalırsa tetiklenir. Ölçüm güncelliğini ayrıca izleyin.

```mermaid
flowchart LR
  Product -->|REST| API
  API -->|İş ve iz bağlamı| DB[(PostgreSQL)]
  DB --> Worker
  Worker --> Provider[Sink]
  Worker --> DB
  API -->|OTLP| C[Collector]
  Worker -->|OTLP| C
  C --> Loki
  C --> Tempo
  P[Prometheus] -->|Ayrı port| API
  P -->|Ayrı port| Worker
  P -->|Sağlık| C
  P --> AM[Alertmanager]
  AM --> Receiver[Yerel test alıcısı]
  Receiver -. Bağımsız denetim .-> P
  Receiver -. Bağımsız denetim .-> AM
  G[Grafana] --> P
  G --> Loki
  G --> Tempo
```

## İşlem ve iz sınırları

- [HTTP](../../src/api/http.ts) her istekte sunucunun ürettiği `X-Request-Id` değerini döndürür. Başlıklarla gelen iz, bagaj ve ham rota kaydedilmez. İstekten yalnız işlem adı, sunucu kimliği ve sonuç kodu seçilir. İstek kimliği günlük ve izlerde aranabilir. Prometheus etiketi olmaz.
- [İşlem katmanı](../../src/storage/transaction.ts) aynı işlemde iş ve olayı yazar. Yalnız başarılı COMMIT sonrasında durum sayar. Tekrar ve çakışma yeni kabul oluşturmaz. COMMIT ardından süreç kapanırsa gözlem eksilebilir. Mutabakat ve tekilleştirme için kalıcı kayıtlar esas alınır.
- [İzler](../../src/observability/signals.ts) sunucuda başlar. `trace_parent` yalnız biçimi sınırlandırılmış sürüm, iz, üst span ve örnekleme bitini içerir. `http.submit` köküne `message.queued`, `provider.send` ve `message.delivered` gibi adımlar bağlanır. Her durum span’i kısa bir gözlemdir. Kuyrukta geçen saatleri açık ağ çağrısı gibi göstermez. Tekrar isteği kendi izini alır. İlk işin izi değişmez. İz bağlamı sağlayıcı nesnesinden çıkarılır.
- Günlük olayları `http.completed`, `message.transition`, `provider.result` ve `worker.error` ile sınırlıdır. Adresler, adlar, şablon girdileri, kod, gövde, referans, tam URL, imleç, istemci anahtarı, deneme ve makbuz değerleri, SQL parametreleri ve ham hata nesneleri aktarılmaz. Kaynakta yalnız onaylı alanlar oluşturulur. Ham altyapı günlükleri ayrı erişim ve redaksiyon incelemesi ister.
- `service_id` tam kapsam özetinin ilk 16 onaltılık karakteridir. Tahmin edilebilir ve çakışabilir. Gerçek kapsamla eşlemeyi yalnız yetkili operasyon tutar. Yetkilendirme, faturalama veya anonimlik güvencesi sağlamaz. Etiketler yapılandırılmış ortam, sağlayıcı, sınırlı işlem, profil, sonuç, görev, durum ve süreç rolünden seçilir. Ek boyutlar HTTP kod ailesi (`status_family`), kota penceresi (`window`), neden (`reason`), mali sonuç (`disposition`) ve aktarım türüdür (`signal`). Müşteri panelleri bu ortak veri kaynağına bağlanamaz.

## Ölçümlerin yorumu

[Ölçüm üreticisi](../../src/observability/metrics.ts) aşağıdaki adlara `hodeconnect_` öneki ekler. Sayaçlar süreçle sıfırlanır. Dağılım ölçüleri saniye cinsindendir. [Kayıt ve alarm kuralları](../../observability/prometheus/rules.yml) örnekleri 5 saniyede bir değerlendirir.

| Ölçüm ailesi | Ne gösterir? | Yorum sınırı |
| --- | --- | --- |
| `http_requests_total`, `http_request_duration_seconds` | İşlem, yanıt kodu ve sunucuda yanıt hazırlama süresi. Yetki ve şablon sorguları sayaç ve izlerde `capabilities` ve `templates` olarak ayrılır. Süre histogramı ve p95 iki keşif işlemini `capabilities` altında birleştirir. Yönetim çağrıları `library` olarak sayılır ve süreleri ayrı `template_library_duration_seconds` histogramına yazılır. | İstemcinin yanıtı aldığını, giriş katmanındaki kaybı veya ağ gecikmesini kanıtlamaz. Tanınmayan yol `other`. Kimlik doğrulanmadan önce hizmet, ortam ve sağlayıcı `unknown` olur. Sonrasında bu etiketler onaylı profilden gelir. |
| `batch_items_total` | Tamamlanan toplu öğe kararları. Boyutlar `status` ve `reason`. | Bir öğenin tekrar kabulü de sayılır. 429 dışındaki `normal` etiketi tek başına başarı göstermez. |
| `transaction_duration_seconds`, `pool_acquire_seconds`, `pool_waiting` | Bağlantı dahil işlem, bağlantı bekleme süresi, bekleyen sayısı | Kilit süresini tek başına vermez. Yavaş sorgu incelemesinde parametreleri taşımayın. |
| `transitions_total`, `replays_total`, `sweep_rows_total` | Kaydedilen durum, birebir tekrar, dönüştürülen işler ve silinen olay veya mesaj sayısı | Olay sayısı benzersiz alıcı veya ücretli teslim sayısı değildir. |
| `commercial_expected`, `commercial_ready` | Ticari kapsam etkin hizmet için yapılandırılmış mı, yaşam döngüsü erişimi ve üretim tanığı güncel mi? | Yalnız taze işçi ölçümünü kullanın. Kapalı veya denetimdeki kurulum hizmet beklemez. [Ticari alarmları](../runbooks/observability.md#ticari-erişim-ve-gecikme) ayrı izleyin. |
| `queue_ready`, `queue_oldest_seconds`, `auth_oldest_seconds`, `paused` | Zamanı gelmiş ve süresi geçmemiş iş ile en eski hazır bekleme | Durdurulmuş kapsam dahil. Gelecek işler, süresi geçmişler ve devam eden çağrılar hariç. |
| `queue_wait_seconds` | Güncel `due` anından `dispatching` işlem onayına kadar her denemenin beklemesi | Tekrarda yeni uygunluk zamanından başlar. Hiç seçilmeyen işler için yaş ve süre dolumu da incelenir. |
| `provider_attempts_total`, `provider_duration_seconds` | Bir taşıyıcı çağrısının dönüşü ve süresi | Sağlayıcı kabulü, gelen kutusu teslimi ve alıcının okuması farklı olaylardır. |
| `unknown_messages`, `unknown_oldest_seconds`, `feedback_oldest_seconds` | Belirsiz sayı ve yaş, `submitted` veya `delayed` durumundaki en eski son geçiş | Geri bildirim kuyruğunun gerçek derinliği ayrıca ölçülmelidir. |
| `feedback_total`, `feedback_lag_seconds`, `feedback_time_unavailable_total` | Yeni, yinelenen, eşleşmeyen ve geçersiz kanıtlar. Olay zamanından yerel işlem onayına kadar süre | Yalnız yeni, saati bilinen ve gelecekte olmayan olaylar histogramdadır. [SES alanlarında](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-contents.html) `mail.timestamp` yalnız gönderim zamanı olarak kullanılır. |
| `ready`, `database_up`, `worker_cycles_total`, `worker_last_success_timestamp_seconds` | Süreç, birincil DB ve beklenen döngülerin bağımsız durumları | Başarılı boş tur geçerlidir. Sağlayıcı sağlığı ayrıca değerlendirilir. |
| `class_ready`, `class_oldest_seconds` | Sınıf bazında zamanı gelmiş geçerli iş sayısı ve en büyük yaş | Üç sabit sınıf. Duraklatılan kapsam dahil. |
| `ledger_complete`, `ledger_attempts`, `ledger_usd_micros` | Kapsamın mali görünümü tam mı, kaç deneme ve tahmini kaç mikro USD var | `held` tüm açık rezervasyonlar. `debit` ve `release` içinde bulunulan UTC ayında başlayan denemeler. İade tutarı daha önce harcanmış sayılmaz. |
| `scope_restricted`, `dispatch_configured` | Kapsamda inceleme kaydı veya yerel engel varlığı, etkinlik ve tarife tanımlı olup duraklatılmama | Geçmiş kayıtlar dahil. Tek alıcıya izin, paylaşılan kısıt, güncel rota sağlığı veya son teslim kararı bu göstergelerden çıkarılamaz. |
| `application_utilization_ratio` | Uygulamanın 24 saatlik deneme sayısı veya UTC ayındaki açılış bakiyesi, hizmet içi harcama ve tüm açık rezervasyonların ilgili tavana oranı | Kesin ret de 24 saatlik deneme sayısına dahildir. Kuruluş ve taşıyıcı kotaları ayrıca sınırlayabilir. |
| `template_failure_recent`, `delivery_failure_recent` | [Kapsam sorgusunda](../../src/observability/diagnostics.ts) son 15 dakikada güncellenmiş `failed` zarf varlığı. Yönetilen şablonlar ilk, diğer ve modu eksik kayıtlar ikinci göstergeye girer. | Adet veya hata nedeni vermez. HTTP kabul retlerini içermez. [Müdahale](../runbooks/observability.md#templatefailure) için önce işçi ölçümünün tazeliğini kontrol edin. |
| `snapshot_timestamp_seconds`, `export_failures_total`, `instrumentation_errors_total` | Örnek tazeliği, başarısız aktarım partileri ve ölçüm kaydı hataları | Hata sayacı başarısız aktarımın geri çağrısında artar. İlk taramadan önceki hatalar toplamda görünür. `increase` için en az iki örnek gerekir. Tamponda kaybolan her olay sayılamaz. Collector ve arka uçlar da bağımsız taranır. |

**Canlılık ve tazelik.** [Tanılama](../../src/observability/diagnostics.ts) bağımsız en fazla iki bağlantı kullanır. Beş saniyede bir DB ve işçi görünümü okunur. Aynı örnekleme üst üste binmez. DB başarısız, son başarılı kontrol 15 saniyeden eski, başlangıç eksik, görev ilk turunu tamamlamamış, son görev başarısı 45 saniyeyi aşmış veya kapanış başlamışsa hazır sinyali kapanır. Collector kaybı tek başına hazır sinyalini kapatmaz. Örnekleme hatasında zaman sıfırlanır ve eski değerler kalabilir. En az 20 saniyelik örnekler kuyruk sorgularından çıkarılır. İlk örnek yoksa boş paneli sıfır olarak yorumlamayın.

**Beklenen kapsamlar.** İlk ölçümden sonra oluşan tek bir taşıyıcı yanıtının da artış olarak görülebilmesi için olası sonuçlar sıfırla başlar. Her süreç `scope_expected` ile başlatılan uygulamaları bildirir. Hazır iş, belirsiz deneme ve giriş kodu yaşı için toplu durum kartları ve kuyruk grafikleri her kapsamdan en az bir taze örnek bekler. Ölçüm zamanı SQL ifadesinin başlangıcıdır. Özel modda süreç ile birincil DB arasındaki iki saniyenin üzerindeki fark hazırlık kontrolünü de kapatır. Prometheus ile DB arasında ek tolerans yoktur. Gelecekteki veya 20 saniyeyi dolduran örnek elenir. Saat eşleme hedefi M0 onayı bekler. Bir uygulama tüm süreçlerden silinirse bu envanter bağımsız doğrulama sağlayamaz.

**Çoklu kopya.** Süreç sayaçlarında önce kopya başına `rate` veya `increase` hesaplayın, sonra toplayın. Histogram yüzdeliklerini `le` ve ilgili boyutlarda kova hızlarını birleştirerek bulun. Aynı DB görünümünü okuyan işçilerde taze örnekleri filtreleyip kapsam başına `max` kullanın. İki kopyanın gördüğü 7 iş toplamda 7’dir. Bu yöntem küçük zaman farklarında yüksek tahmin verebilir. Tazelik kuralı geçerli örnekte 1 verir, geçersiz örneği çıkarır. `ledger_complete:min` ve `dispatch_configured:min` her beklenen işçide taze ve olumlu değer ister. Bir işçi eksik mali görünüm bildirirse o kapsamın tutar, deneme ve kullanım serileri gizlenir. Göstergeyi mali kayıt olarak kullanmayın.

**Mali görünüm.** [Örnekleyici](../../src/observability/diagnostics.ts) aynı salt okunur SQL ifadesinde kapsamı belirlenmiş [defter](../../db/006.sql), kuyruk, inceleme ve yerel engel kayıtlarını okur. Geçiş [007](../../db/007.sql) önceki kayıtları UTC gönderim ayına göre özetler. Sonuç kaydı ile aynı işlemde güncellenen özeti uygulama bakiyesiyle karşılaştırır. 24 saatlik sayaç için tam saatler ve en eski kısmi saat kullanılır. Uygulama, kuruluş, proje, sağlayıcı veya herhangi bir gönderici için sabitlenmemiş ya da farklı sınır veya tarife, tutar uyuşmazlığı, farklı para birimi, ileri tarihli deneme veya güvenli tam sayı sınırını aşan toplam varsa mali serileri kaldırır. `ledger_complete=0` yayımlar. Sorgu zaman aşımı tüm örneği geçersiz kılar. Yalnız 0–20 saniye aralığındaki örnekler geçerlidir. Sıfır zaman damgası ve tam 20 saniye geçersizdir. Hesap uygulama düzeyinde tahmindir. Sağlayıcı faturası ayrıca doğrulanır.

**İstek hataları.** Laboratuvar, bilinen işlem başına 5xx yanıtlarını 2xx ve 5xx toplamına böler. 5 dk ve 1 sa pencerelerini ayrı ayrı 0,001 taslak hata bütçesine oranlar. Örnek sayısı sınırları düşük hacimde çağrıyı önler. İlk saat kısmi olabilir. Planlı duraklamanın 503 yanıtı `reason="paused"`, ticari yaşam döngüsü veya aynı birincilde değişen ticari erişim tanığı `reason="commercial"` ile ayrıca sayılır. İkisi de iki orandan çıkarılır. Ticari 503 artışı bağımsız API uyarısı üretir. 429 için kalıcı kota reddi `quota`, süreçteki hız sınırı veya önceki kimliklerin kalıcı alıcı ve dakika sınırı `throttled` olur. Diğer yanıtlar `normal` grubundadır. 4xx yanıtları ve `other` işlemi oranları etkilemez. Uçtan uca erişim ve kaybolmuş istekler için bağımsız sentetik istemci gerekir.

## Hedef, kayıp ve kaynak denetimi

[Başlangıç hedefleri](performance.md) M0 onayı bekler. Yerel panel p95 gösterir. Üretim ölçümüne geçerken aşağıdaki kanıt gerekir.

1. **Erişilebilirlik.** Sözleşmeye uygun istekler içinde beklenmedik 5xx, zaman aşımı ve taahhüt edilen kapasite altındaki retleri sayın. Oran `1 - kötü / uygun`. İstemci yanlışları, planlı duruş ve kota reddini ayrı raporlayın. Payda sıfırsa ya da dış gözlem eksikse durumu bilinmiyor gösterin. 30 günlük %99,9 taslağında tüketim hızı `kötü oranı / 0,001` olur. Kısa ve uzun pencereler aynı anda aşıldığında çağrı açılmasını düşük trafik senaryosuyla sınayın.
2. **Gecikme ve kayıp.** Özel giriş katmanından yanıt alınmasına kadar p95/p99, sınıf bazında kuyruk beklemesi, süresi geçen kodlar, sağlayıcı ve olay zamanı farkını izleyin. Yetkisiz olay, iki kere gönderim ve alıcı engeli ihlali için bütçe beklemeyin. Acil inceleme açın.
3. **Yük sınırı.** Uygulama içindeki her OTLP işlemcisi 512 kayıtlık kuyruk, 64 kayıtlık parti, 1 saniye aralık, 1,5 saniye istemci ve 2 saniye dışa aktarım süresi kullanır. [Collector](../../observability/collector.yml) bellek sınırı, 64 partilik kuyruk ve en çok 15 saniye deneme penceresi uygular. Aşırı yükte sinyal kaybı mümkündür. E-posta gönderimi ihracat yanıtını beklemez.
4. **Maliyet ve güven.** Tek ortamda en çok 16 kapsam, süreç başına 6.000 örnek/tarama, 5 saniye aralıkla 1.200 örnek/sn yerel uyarı bütçesidir. Tarama başına örnek sayısı 30 saniye boyunca 6.000’i aşınca uyarı gelir. Laboratuvar kontrolü bu sınırı ayrıca sınar. M2b-06 ve M2b-09 için aktif seri sayısı, örnek/sn, saklama boyutu, günlük giriş hacmi, sorgu maliyeti, CPU ve p99 farkını açık ve kapalı koşullarda ölçün. Uygulama sayısı ve histogram kovaları için üst sınır belirleyin. Yeni etiket eklemeden seri sayısını projekte edin. Prometheus örnek sayısı yükselirse süreçleri ayırın, kapsam sayısını ve histogram kovalarını inceleyin. İz örneklemesi Prometheus serilerini azaltmaz. Güvenlik kayıtlarını örnekleme ile silmeyin. Gizli içeriğe izin veren otomatik yakalamayı açmayın.
5. **Saklama.** Yerel Prometheus 6 saat veya 128 MB sınırı, Tempo 6 saat blok süresi ve Loki 24 saat yapılandırması kullanır. Laboratuvar kapanınca geçici veriler temizlenir. Canlı ortam için yetki gözden geçirmesi, bölgeler, anahtarlar, geri yükleme ve silme kanıtı gerekir. Denetim kayıtları ayrı korunmalıdır.

API hedefinin kaybolması ayrı alarm üretir. Sürekli 429 yanıtları için [kural ve müdahale adımlarını](../runbooks/observability.md) izleyin. İstek işleyicisi başlamadan oluşan 408 yanıtlarını giriş katmanında ayrıca ölçün. Uygulama sayacına veya sunucu hata bütçesine yapay 408 eklenmez.

### M6-03 · Toplu kabul

HTTP 200 tek başına öğelerin kabul edildiğini göstermez. Yarıda kesilen listelerde bile tamamlanan kararlar `hodeconnect_batch_items_total` sayacını artırır. [Alarm](../../observability/prometheus/rules.yml) her seri için önce artışı hesaplar. Aynı etiketli istek ve öğeleri birleştirirken geçici `rejection_unit` etiketi iki kaynaktan birinin kaybolmasını önler. Eşik neden başına toplamdır. İncelemede [ayrı serileri](../runbooks/observability.md#m6-03--bağımsız-öğeler) ve [örnekleri](../../observability/prometheus/rules.test.yml) kullanın. Öğelerin geçersizliği HTTP sunucu hata bütçesine dahil edilmez.
