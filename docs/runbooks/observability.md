# Gözlemlenebilirlik işletim rehberi

## M4g rol denetleyicisinin kapanışı

Planlı duruşta önce yeni işi kesin ve bekleyen aktarım sonuçlarını uzlaştırın. [Denetleyici](../../scripts/platform/supervisor.mjs) SIGTERM aldığında bekleme zamanlayıcısını iptal eder ve yeni örnek başlatmaz. Devam eden işlemler için birimlerin gerçek kapanışını ve sağlayıcı kayıtlarını kontrol edin. Eski bir sağlık kaydı teslimat sonucu vermez. Yeniden açmadan önce [güncel nesli, çalışan örnekleri ve bağımsız tanığı](../roadmap/phases/04g-production/runtime.md) karşılaştırın.

## Sentetik laboratuvar

[Kurulum](../engineering/delivery.md) tamamlandıktan sonra depo kökünde Node 22.18+, pnpm, Docker Compose ve çalışan Docker gereklidir. İlk çalıştırmada sabitlenmiş imajlar indirilebilir. Gerçek alıcı, AWS erişimi ve üretim verisi kullanmayın.

```sh
pnpm observe:rules
pnpm observe:check
pnpm observe
```

Yerel prova, yalnız [Compose laboratuvarındaki](../../observability/compose.yaml) sabit hizmetleri ve yerel API’yi HTTP ile sorgular. İstemci yalnız `HC_OBSERVABILITY=demo-network` ile ve `HC_PRIVATE` tanımsızken çalışır. Hedef listesinin dışına çıkmaz ve yönlendirmeleri reddeder. Özel kurulumda bu betiği çalıştırmayın. [Başlangıç kontrolü](../../scripts/observe-proof.mjs), alıcı sıra numarası geçerli ve negatif olmayan bir tam sayıysa `sıra-zaman` değerini üretir. Kontrol başarısızsa alıcıyı doğrulayın ve provayı baştan çalıştırın. Bu kurulumu özel ağdaki TLS dinleyicisinin yerine kullanmayın.

İlk komut [kural testlerini](../../observability/prometheus/rules.test.yml) ağsız promtool ile çalıştırır. İkinci komut [geçici ortamı](../../scripts/observe.mjs) açar, gözlemleri doğrular, işçi ve Collector kesintilerini sınar. Sadece deney için ayrılmış 256 KiB bellek diskinde doluluk ve yazma hatasını ölçer. Prometheus, DNS üzerinden keşfettiği iki işçinin her birinde aynı defter toplamını ve kapsam başına birleştirilmiş değeri doğrular. Prova ikinci işçiyi kaldırdıktan sonra sonraki kesintiye geçmek için tek API, tek işçi, Collector, Alertmanager ve iki arka uç hedefinin sağlıklı görünmesini bekler. Bu dağılım yalnızca laboratuvara aittir. İzleme hedeflerine `role` etiketi verin. İşçi denetimi `worker` veya `all` rolünü kullanır. Veritabanını durdurup API ile hazırlık kontrolünü, ardından Prometheus ve Alertmanager birlikte durduğunda izleyiciyi sınar. Ardından ortamı kaldırır. Üçüncü komut etkileşimli inceleme için ortamı açık tutar. Terminalde görünen `127.0.0.1` adresinden Grafana’ya `admin` ve belirtilen geçici parola dosyasıyla girin. Parolayı kayıtlara veya ekran görüntüsüne almayın.

[Operasyon paneli](../../observability/grafana/dashboards/operations.json) sorguları başlangıçta az örnek nedeniyle boş kalabilir. Prova 34 panelin sorgularını denetler. Ticari kapsam içermeyen laboratuvarda ticari panel boş kalır. Ticari serilerle aynı sorgular promtool ile sınanır. Yüzdelik sorguları gözlem artışı olmayan pencerede NaN döndürebilir. Örnek sayısı olmadan gecikme yorumu yapmayın. Durum, kuyruk yaşı, çalışma döngüleri, talep, taşıyıcı ve aktarım hatalarını kontrol edin. Explore bölümünde Loki ile `{service_name="hodeconnect"} |= "message.transition"` sorgusunu kullanın. İlgili iz kimliğini Tempo’da arayın. İstek araştırırken korumalı `X-Request-Id` alanından başlayın. Örneklenmeyen isteğin tüm izi bulunmayabilir. Kararı her zaman yetkili durum ve olay kaydından doğrulayın.

**Kapatma.** Ctrl+C yalnız bu deneye ait Compose projesini ve geçici dizini kaldırır. Compose kapanışı başarısız olursa komut geçici dizinin yolunu bildirir ve dosyaları korur. Proje temizlendikten sonra yalnız ilgili dizini silin. Zorla sonlandırma sonrası terminalin yazdığı `hc-lab-` proje adını `docker compose ls` ile doğrulayın. Yalnız eşleşen konteyner, ağ ve hacimleri proje etiketiyle inceleyip kaldırın. Yerel dosyalar `.local/lab-` altında olabilir. Başka deneyleri topluca temizlemeyin. Açığa çıkan geçici sırları yenileyin. Laboratuvarı kalıcı sunucu olarak çalıştırmayın.

## Servis ayarları

| Ayar | Yerel anlam |
| --- | --- |
| `HC_OBSERVABILITY` | Boş veya `off` kapalı. `local` yalnız 127.0.0.1. `demo-network` yalnız `development` ve `sink` içeren izole Compose ağı içindir. |
| `HC_METRICS_TOKEN_FILE` | İzleme açıkken gereken, her modda dosya sahibine özel dosya (0400 veya 0600). Tarayıcıya ayrı, korumalı bir kopya verin. 32 rastgele baytın dolgusu kaldırılmış base64url biçimi, 43 karakter. Ürün anahtarından farklı olmalı. |
| `HC_METRICS_PORT` | API veya birleşik süreçte 9464, işçide 9465, geri bildirim sürecinde 9466. Özel port 1024–65535. |
| `HC_METRICS_TLS_DIR` | `HC_PRIVATE=yes` durumunda zorunlu. `local` modunda ayrı `ca.pem`, `cert.pem`, `key.pem` ile TLS 1.3 ve istemci sertifikası gerekir. Anahtar ve tarama sırrı yalnız dosya sahibine açık olmalı. |
| `HC_OTLP` | `on` için `HC_OBSERVABILITY` etkin olmalıdır. Aksi halde başlangıç reddedilir. Yerel Collector’a HTTP üzerinden 4318 portunda iz ve günlük aktarılır. Laboratuvarda hedef sabit `collector` servisidir. mTLS ile açık metin OTLP kullanılamaz. |
| `HC_TRACE_RATIO` | 0–1, varsayılan 0,1. Sentetik deneyde 1. Bu oran yalnız iz örneklemesini kontrol eder. |

[Güncel şema](../engineering/delivery.md) ve [rol izinleri](../../db/roles.sql) izleme kapalıyken de gereklidir. Özel dinleyicide `GET /livez` süreç yanıtını, `GET /readyz` hizmete hazır olmayı 200 veya 503 ile bildirir. JSON gövdesi başarıda `{"ok":true}`, hazır değilken `{"ok":false}` döndürür. `GET /metrics` ayrı Bearer kimliği olmadan 401 verir. Rotayı, sorgu dizesini veya başlıkları dışarı açmayın. Gösterge, tüm hedeflerin sağlıklı olmasını ve hem API hem işçi rolünün bulunmasını bekler. `all` iki rolü karşılar. Son işçinin keşif listesinden kaybolması da hazırlığı sıfırlar. Bu yollar `/v2` kapsamına eklenmedi. Üretim için özel ağ, kimliği doğrulanmış şifreli taşıma, bağımsız erişim kayıtları ve ortam ayrımı kurulmalıdır.

**Özel kurulum.** Her ortam için ayrı kayıt dosyası ve ayrı tarama kimliği verin. Aynı süreçte en çok 16 kapsam izlenir. Ürün anahtarını tarama sırrı olarak kullanmayın. Birleşik süreç ve `demo-network` özel dağıtımda kapalıdır. Kısa ömürlü istemci sertifikası en fazla 24 saat geçerli olabilir. TLS etkinse `/livez`, `/readyz` ve `/metrics` bu sertifikayı ister. Yerel bir exec probe ile sunucu adını ve CA zincirini doğrulayın, istemci sertifikasını ve anahtarı sunun. Bearer yalnız `/metrics` için gerekir. İzleme için ayrı güven kökü ve ayrı dosya izinleri kullanın. Kimlikleri yenilerken güvenilir dağıtımla süreci yeniden başlatın. Sertifikasız bağlantının reddini, doğru sertifika ve yanlış tarama sırrıyla 401, iki doğru kimlikle 200 yanıtını sınayın. Yalnız izinli işçi veya yerel birleşik süreç iş ve maliyet tablosunu okur.

## Alarm geldiğinde

Önce ortam, kapsam, son sağlıklı örnek, uyarı sahibi ve son değişikliği kaydedin. Güncel [eşikler](../../observability/prometheus/rules.yml) sentetik test ayarlarıdır. Nöbetçi kişiye bildirim yalnız bağımsız bir kanal üzerinden yapılmalıdır.

| Alarm | Eşik ve ilk eylem | Düzelme kanıtı |
| --- | --- | --- |
| HodeConnectCommercialHold | Etkin hizmet beklenen ticari kapsamda taze işçi ölçümü bir dakika boyunca hazır değil ve duraklatma yok. Teslimat ekibi bağ, tanık ve yaşam döngüsü haklarını denetler. | Aynı kapsamda taze hazırlık 1, kuyruk ve son sonuçlar uzlaşmış. |
| HodeConnectCommercialRequests | API’de son beş dakikadaki ticari 503 artışı bir dakika boyunca sıfırın üstünde. Arka uç ekibi işçi sağlıklı olsa da API tanığını ve erişimi denetler. | Yetkili denetimler geçer ve artış sıfırlanır. |
| HodeConnectTemplateFailure, HodeConnectDeliveryFailure | Güncel işçi ölçümünde son 15 dk içinde başarısızlık 30 sn sürüyor. Teslimat ekibi yönetilen şablon veya doğrudan gönderim yolunu, sürümü ve durumu karşılaştırır. | Güncel ölçümde son 15 dk değeri sıfır. |
| HodeConnectAssetQuarantine | En eski süresi geçmemiş ek 300 sn üstünde 30 sn bekliyor. Teslimat ekibi tarama hizmetini ve `hodeconnect_asset_quarantine_count` değerini kontrol eder. | Tarama çalışıyor ve bekleme düşmüş. Yalnız süre aşımı düzelme kanıtı sayılmaz. |
| TargetDown, InventoryMissing | Tarama 15 sn başarısız veya HodeConnect, Collector, Alertmanager veya backends işi 1 dk eksik. Platform hedef envanterini, bağlantıyı ve çalışma durumunu denetler. | Beklenen her rolün taraması başarılı. Eksik tek kopyayı envanterle ayrıca karşılaştırın. |
| NotReady, PoolPressure | 30 sn hazır değil veya 1 dk DB havuzunda bekleyen var. Başlangıç, şema, rol, paylaşılmış DB, kilit ve görev saatlerine bakın. | Hazır sinyali, bağımsız DB kontrolü ve bekleme sayısı normale döner. |
| MissingApi | İşçi varken 30 sn boyunca API veya birleşik hedef bulunamadı. API hedeflerini ve rol etiketlerini doğrulayın. | API hedefi keşfedilir ve up değeri 1 olur. |
| RequestRejections | Beş dakikada aynı nedenle HTTP istekleri ve toplu öğeler toplamında en az 30 adet 429 sonucu bir dakika boyunca gözlendi. Kota ve trafik sınırlarını, istemcinin bekleme davranışını inceleyin. | Trafik normale gelir ve tekrarlar azalır. |
| SnapshotStale, ScopeMissing, MissingWorker | Kayıtlı bir kapsamda hiçbir işçiden taze ölçüm gelmezse toplu sayıları gizle. 15 saniye sürerse ScopeMissing uyarısı gelir. Örnek yaşı en az 20 sn, zaman damgası sıfır veya gelecekteyse 15 sn sonra uyarı gelir. API hedefi varken DNS keşfinde 30 sn boyunca `worker` veya `all` hedefi yoksa MissingWorker uyarısı gelir. Önce DNS yanıtlarını ve rol etiketlerini kontrol edin. Erişilen bir işçiden 30 sn örnek gelmediğinde aynı uyarı işçi kimliğiyle gelir. Son geçerli örneği işaretleyip örnekleme havuzu ve SQL zaman aşımını denetleyin. | Yeni örnek gelir. Kalıcı görünüm ve panel sayıları tutarlıdır. |
| AuthQueueOld | Hazır kod yaşı 10 sn üstünde 5 sn kalır. Duraklatma, son tarih, kapasite ve sağlayıcı kısıtını inceleyin. | Yaş normale döner, yeni kod kontrollü uçtan uca ulaşır. Eski kodu yenilemeyin. |
| UnknownHandoff | Belirsizlik yaşı 120 sn üstünde 10 sn kalır. Gönderimi tekrarlamadan deneme ve kanıtı uzlaştırın. | Yetkili sonuç veya kayıtlı inceleme kararı. Alarmı temizlemek için ikinci deneme açmayın. |
| FeedbackOutstanding, UnsafeFeedback, Complaint | Son aşama yaşı 300 sn üstünde 30 sn ya da 5 dk içinde yeni uygunsuz kanıt veya şikâyet. Rota, kuyruk kaynağı, tekrar teslim ve alıcı engelini inceleyin. | Güvenilir kanıt akışı ve ilgili engeller doğrulanır. Güven sarsıldıysa [durdurma](access.md) uygulanır. |
| ServerErrors | Bilinen işlem başına 5 dk içinde en az 20 uygun yanıt ve %5 üzerinde 5xx oranı (2xx ve 5xx toplamında, planlı duraklar hariç) 1 dk sürer. Operasyon türünü, planlı duraklatmayı ve DB erişimini ayırın. | Kontrollü başarılı istek ve hata oranı birlikte doğrulanır. Düşük hacimde ayrıca dış sentetik kontrol gerekir. |
| BudgetBurn | İşlem başına 5 dk ve 1 sa pencerelerinde en az 20 ve 100 uygun yanıt ve her ikisinde tüketim hızı 14,4 katı 1 dk boyunca aşar. Planlı duruş, yetersiz kapasite ve gerçek arızayı ayırın. | Her iki pencereyi ve ayrı istemci denemesini izleyin. Trafik yoksa başarı ilan etmeyin. |
| CapacityWarning | Uygulamanın günlük deneme veya aylık açılış bakiyesi, harcama ve açık rezervasyonların toplamının tavana oranı 30 sn boyunca en az %80. Yeni isteğe bağlı hacmi erteleyin. Ortak hesap ve gönderici kotalarını ayrıca inceleyin. | Sorumlu, miktar ve açık rezervasyonları defterle uzlaştırır. Otomatik tavan artışı yoktur. |
| LedgerIncomplete | Bir işçide bile 15 sn eksik mali görünüm. Tüm işçileri ve sabitlenmiş ortak sınırları denetleyin. Defter ile özetin uyumunu, USD tarifesini, saati ve tam sayı sınırını kontrol edin. | Taze örnek ile `ledger_complete=1` ve defter mutabakatı. İade ve harcamayı ayrı tutun. |
| SeriesBudget | Bir süreçte 30 sn boyunca 6.000 üzeri örnek. Son eklenen etiketleri, kapsam sayısını ve kaynak maliyetini inceleyin. | Serileri azaltın veya ortamları ayırın. Sinyal kaybı ve maliyet kontrolünü tekrarlayın. |
| SignalLoss | 5 dk içinde ölçüm veya aktarım hatası. Collector, bellek, depolama ve aktarım durumunu kontrol edin. | Yeni örnek, günlük ve iz gelir. Kayıp aralık işaretlenir. Eksik iz için e-posta tekrar gönderilmez. |

**Kapanış ve bağımsızlık.** [Deney alıcısı](../../observability/receiver.mjs) Prometheus ve Alertmanager hazırlığını ayrı bir zamanlayıcıyla denetler. Alertmanager olay eklemek, prova geçmişi okumak için ayrı geçici Bearer değerleri kullanır. Alıcı en fazla 256 KiB kabul eder ve tüm partiyi doğrulamadan kayıt eklemez. 1,5 sn zaman aşımı ve denemeler arasında 2 sn bekleme kullanır. İki ardışık başarısızlıkta olay açar. İlk başarılı yanıtta aynı olayı kapatır. Bellekte son 100 olayın sınırlı kaynak, ad, sıra, olay başlangıcı, kayıt zamanı ve durum bilgisi kalır. [Tatbikat](../../scripts/observe-proof.mjs) önce sıra numarasını kaydeder, sonra yalnız yeni ve aynı başlangıca ait sıralı açılma ve düzelme bildirimlerini kabul eder. İzleyici de kaybolduysa platform sorumlusu bağımsız durum kanalına geçer. Alındı kanıtı yoksa operasyon yedeğine iletir. Susturma varsa sorumlu, bitiş zamanı ve gerekçeyi kaydeder. Laboratuvar dışına bildirim yollamaz. Gerçekte bağımsız bir izleyici, tarayıcı ve alarm yönlendiricisinin kalp atışını kontrol etmelidir. Yönlendirme, alındı onayı, yedeğe yükseltme, susturma süresi ve görevli devir kaydı M2b-08 kapsamındadır. Zaman çizelgesini, etkilenen kapsamları, alınan önlemleri, kayıp aralığı ve kalıcı düzeltme işini [kurtarma sürecine](recovery.md) ekleyin.

**Veri sızıntısı şüphesi.** OTLP’yi kapatın, ilgili depoya erişimi kısıtlayın, kopyalamadan güvenlik sorumlusuna aktarın. Etkilenen sırları ve alıcıları korumalı süreçte değerlendirin. Kaynak alanı kaldırılıp temiz sentetik deneme ve erişim incelemesi tamamlanmadan toplayıcıyı tekrar açmayın. [Veri ilkeleri](../engineering/data.md) uygulanır.

## M4d-12 · Bağımsız kurulum gözlemcisi

[Sunucu kurallarını](../../observability/prometheus/host.rules.yml) her kurulum için ayrı dış gözlemcide yükleyin. Yerel uygulama laboratuvarı bu hedefleri üretmez. Tüm sinyaller eksiksiz ve aynı gözlemden geliyorsa 30 saniyede bir `hc_host_sample_timestamp_seconds` yazın. Eksik ölçümde zamanı ilerletmeyin. `HostEvidenceMissing` veya `HostHold` durumunda terfiyi durdurun. Aşağıdaki başlangıç eşiklerini saha provasında doğrulayın.

- Süresi en uzun `.renew-*` beklemesi 10 dakikayı veya bekleyen yayın 65 dakikayı geçerse, defterde `held` varsa ya da sertifika ömrü iki saatten azsa dış arşiv, son işlem ve makbuzları inceleyin. Belirsiz sertifika isteğini tekrarlamayın.
- Arşivlenmemiş en eski WAL beş dakikayı geçerse veya diskte %15’ten az yer varsa yedekleme ve geri yüklemeyi doğrulayın.
- Sürekli bağlı olması gereken tünelde son el sıkışma üç dakikayı geçerse erişimi bağımsız kanaldan doğrulayın. İsteğe bağlı, boşta kalan istemciyi sürekli bağlı olarak işaretlemeyin.
- Son gözlem aralığında `Staff login throttled` görülürse kaynağı panel ağ geçidinde inceleyin. Kimlik veya IP etiketi yayınlamayın. API bütçe retleri `reason="budget"` ile SLO hesabına girer. Planlı duraklatma `reason="paused"` olarak kalır.

[Kuralların açılma ve kapanma testleri](../../observability/prometheus/rules.test.yml) sentetiktir. Dış veri toplama, kayıp gözlemci bildirimi ve nöbetçi teslimi sahada kanıtlanmadan geçiş yapmayın.

**M4d-12 · Sunucu sinyali.** `HodeConnectHostEvidenceMissing` örnek zamanı yoksa veya 90 saniyeyi aşarsa, `HodeConnectHostHold` son örnekte zorunlu sekiz ölçümden biri eksikse ya da sınırı geçerse yayını durdurur. Aynı kurulumun tüm ölçümlerinde aynı etiket kümesini kullan. Zamanı ve eksik seriyi bağımsız doğrulayıp iki alarmın da temizlenmesini bekle.

## TemplateFailure

Son 15 dakikada güncellenmiş `failed` durumundaki bir zarf kapsama özel göstergeyi açar. [Ölçüm sorgusu](../../src/observability/diagnostics.ts) yönetilen şablonları `TemplateFailure` altında, doğrudan içerik ve modu bulunmayan geçmiş kayıtları `DeliveryFailure` altında toplar. Önizleme ve kabul retleri için HTTP ölçümlerine bakın. Güncel işçi ölçümüyle 30 saniye sürerse teslimat ekibine uyarı üretir. Etiketler şablon adı, adres veya dil içermez. **Kullanım → Kabul edilen grup → Şablonlu** seçin. Zamanlanmış işlerde kabul tarihini önceki günlere genişletin. Başarısız sayısını aile, sözleşme, içerik ve dil satırlarıyla karşılaştırın. Bu sayı durdurulanların alt kümesidir. Adres, rota, izin veya süresi biten bir karar da etkili olabilir. Şablonu kendiliğinden kapatmayın. Yetkili mesaj takibinden doğrulayın, gerekirse yalnız ilgili yayını durdurun. İşçi ölçümü eskidiğinde bu uyarı çekilir. SnapshotStale veya ScopeMissing sürerken iyileşme kararı vermeyin.

## BindingExpiring

Etkin SES üretim bağını izleyen API veya işçinin bellekte tuttuğu kaydın süresi 30 saniyeden az kaldığında `HodeConnectBindingExpiring` oluşur. Bu son uyarıdır. [Yenilemeyi](product-release.md#etkin-kaydı-yenileme) daha erken başlat. Kısa TTL için gözlem aralığını ve bildirim gecikmesini ayrıca sına. Süre dolunca o süreç hazır sayılmaz. API izleyicisi başarısız olduğunda başarılı bir denetime kadar API de hazır sayılmaz. Eksik hedefleri ve güncel örnekleri denetle. Kapsam başına iki rolün her kopyasındaki `hodeconnect_binding_generation` ve `hodeconnect_binding_expiry_timestamp_seconds` değerlerini yeni karar ile karşılaştır. Eksik seriyi veya veritabanındaki nesli tek başına başarı sayma. Uyuşmazlıkta yeni işleri durdur ve dış defterle uzlaştır.

## M6-03 · Bağımsız öğeler

[Toplu istek](../integrations/batch.md) yanıtında 200 tüm işlerin kabul edildiğini göstermez. `sum by (status) (increase(hodeconnect_batch_items_total[5m]))` ile öğe sonuçlarını karşılaştırın. Tekrarlar bu sayıya dahildir. HTTP hatalarını ve `operation="batch"` gecikmesini ayrıca izleyin. 429 artarsa kaynak ve anahtar hız sınırlarını, kullanım kurallarını ve ürünün bekleme davranışını denetleyin. 5xx veya bağlantı kaybında ürün her anahtarı ayrı uzlaştırır. Önce toplu gönderim yapan istemcilerin yeni isteklerini durdurun. Kapsamı duraklatmadan önce ilgisiz uygulama akışlarını değerlendirin.

`HodeConnectRequestRejections` kuralı HTTP 429 yanında HTTP 200 içinde dönen öğe bazlı kota ve hız retlerini de sayar. Alarmı işlemin tamamını tekrarlama gerekçesi olarak kullanmayın.

`hodeconnect_batch_items_total` içinde `status="429"` için `reason="quota"` ve `reason="throttled"` ayrı ayrı sıfırdan başlar. İlki öğe bazlı kota reddini, ikincisi öğe bazlı hız reddini sayar. Önceki kurulumdan kimlikler kalan bir kayıtta alıcı veya dakika sınırı ikinci seriyi artırabilir. Yalnız güncel kimliklerle bu seri sıfır kalabilir. İkisi de hız penceresinin anlık doluluğunu göstermez. `hodeconnect_http_requests_total{operation="batch",status="429"}` serisini de inceleyin. İstek sınırı hiçbir öğe sayılmadan tüm listeyi reddedebilir. Önce istemcinin tekrar ve bekleme davranışını kontrol edin.

### Ticari erişim ve gecikme

Yalnız taze işçi gözlemini kullanın. `hodeconnect_commercial_expected` etkin hizmet için 1, kapalı veya denetim aşamasındaki kurulum için 0 olur. Duraklatma bunu değiştirmez. Eksik veya 20 saniyelik ölçümü hazır saymayın. Çok kapsamlı yerel gözlem sıralıdır. Tarama gecikmesinde kapsamları bölün ve bağımsız veritabanı sağlık kontrolünü izleyin. `hodeconnect_commercial_ready` ticari kapsamda etkin yapılandırma, duraklatma, üretim tanığı ve durum, iptal, olay kimliklerinin kullanılabilirliğini gösterir. Tek başına teslimat yetkisi vermez. `HodeConnectCommercialHold` planlı duraklatma olmadan bir dakika kapalı kalan erişimi bildirir. `reason="commercial"` ile dönen 503’ler ayrı izlenir ve genel sunucu hata oranına girmez. Aynı birincilde değişen ticari tanık da API uyarısı oluşturabilir. `validate` ve `submit` dahil her işlemde ilk ölçümden sonraki tek ticari 503 izlenir. İlk taramadan önceki artışı görmek için istek kayıtlarını da kontrol edin. Doğrulama hatasını kuyrukta bekleyen ileti olarak saymayın. Birincil değişimi ve genel veritabanı hataları olağan bekleme sayılmaz. [Kurtarma sırasında](commercial.md#tanığı-uzlaştırma) kapsam kimliğiyle kuyruk yaşı, bekleyen tutar, iptal olayları ve son aktarımı karşılaştırın. `423 publication` sürmekte olan bir bağın ayar kilididir. SES’in kesin 429 reddinde geçerli `Retry-After` ile geri çekilmenin uzun olanı uygulanır. Süre yetmezse veya üç deneme tükenirse denemeler sonlanır.

## M4g

**Özetten ayrıntıya.** [Platform sağlığı](../../infra/monitoring/dashboard.json) açılış ekranıdır. “Ayrıntılara git” ve “Özete dön” seçili aralığı korur. Varsayılan aralık son 12 saat, zaman dilimi UTC. Sayaçlar seçili aralığın sonunu, grafikler aralığın tamamını gösterir. Olayı incelerken göreli zamanı sabitleyin. Canlı durumu kontrol etmek için bitişi tekrar şimdiye alın.

| Gözlem | [Platform ayrıntılarında](../../infra/monitoring/detail.json) kontrol |
| --- | --- |
| A veya B için tarama hatası ya da kayıp hedef | A uygulama, B kimlik ve izleme sunucusudur. Beş dakikalık başarı oranını deneme sayısıyla okuyun. 10 saniyede bir taramada yaklaşık 30 deneme beklenir. Eksik dönemler oranı yükseltebilir. Hedef kaybında tanım ve tüneli, uzun isteklerde TLS ve toplayıcıyı kontrol edin. |
| Disk veya bellek baskısı | Özet kullanılan, ayrıntılar kullanılabilir oranı gösterir. /var/lib büyümesini ve yedekleri inceleyin. Bellekte MemAvailable değerinin payı izlenir. |
| Envanter yok veya güncel değil | İlk yayın öncesi kayıt eksik olabilir. İmzalı boş kurulumda kapsam sayısı 0 ve üç gözetmen günceldir. Zaman damgası, kesinleşme ve her rolün sürecini karşılaştırın. Beklenen ve çalışan sayıları eşit olsa bile farklı kapsamlar çalışıyor olabilir. |
| Etkin alarm veya sessiz izleme | Bekleyen ve etkin kural adlarını karşılaştırın. PairWatchdog yalnız yerel kural değerlendirmesini gösterir. Son başarı zamanı olmayan görevler grafikte boş kalır. Sağlayıcı gözlemi ürünsüz kurulumda aranmaz. Dış teslimatı ayrıca teyit edin. |

**Pano sürümleri.** [İlk kurulum](../../infra/host/dashboards.sh) iki panoyu birlikte hazırlar. Çalışan B sunucusundaki değişiklik ve geri dönüş için ayrı IT-Devops deposunda `products/hodeconnect/operations.md` içindeki T126 prosedürü geçerlidir. Grafana dosyası kaldırıldığında `disableDeletion: true` nedeniyle kayıtlı pano kalabilir. İki pano kimliğini ve salt okunur erişimi doğrulayın.

[Alarm profili](../roadmap/phases/04g-production/operations.md#t126--bağımsız-alarm) etkinse ilk iki dakikada etkilenen sinyali belirleyin. A veya B kaybında yönetim tünelinden makinenin saatini, `hc-alarm.service` durumunu, onaylı çıkış IP’lerini ve TLS adını doğrulayın. Yalnız PairWatchdog eksikse B’de Prometheus kuralını, Alertmanager yönlendirmesini, `hc-alarm.socket` birimini ve yerel kimlik bilgisinin uyumunu kontrol edin. Hepsi eksikse ortak ağ, alıcı, zamanlayıcı, posta kotası ve gereksiz posta klasörünü ayrı inceleyin. Genel HTTPS izni eklemeyin.

Alarm seri numarası aynıysa yeniden teslim olasıdır. Aynı bildirimde açılış ve kapanış bulunabilir. Zaman sırasını ve yerel ölçümü kontrol edin. Kapasite uyarısında olay geçmişi eksik olabilir. Etkin grupları ve kurtarma durumunu yerelde uzlaştırın. Teyit yoksa ayrı nöbet yoluna geçin. Bu yol veya gelen kutusuna erişim doğrulanmamışsa yayını bekletin.

Özel çiftte [platform toplayıcısını ve bağımsız dış kalp atışını](../roadmap/phases/04g-production/operations.md) birlikte izleyin. `pnpm observe:rules` ve `pnpm observe:pair` çalıştırın. Eksik ölçümde önce toplayıcı, zaman eşitlemesi, üç gözetmen ve B gözlemcisini doğrulayın. İmzalı boş envanterde de gözetmenler çalışır. Eksik ölçümü sıfır uygulama olarak yorumlamayın.

T126 için [Grafana üyeliği, hedef kimlikleri ve dış bildirim](../roadmap/phases/04g-production/operations.md) ayrı ayrı doğrulanır. `pnpm observe:pair` her iki ekranın sorgularını ve alarm yapılandırmasını yalıtılmış ortamda denetler. 7. panelde [PromQL karşılaştırması](https://prometheus.io/docs/prometheus/latest/querying/operators/) `bool` olmadan zaman damgasını korur. Dış alıcı kendi varış zamanıyla kesintiyi saptamalıdır. Alertmanager kapalıyken de nöbetçiye ulaşmayı gerçek alıcıda ayrıca sınayın.

Kritik alarmda ilk iki dakikada sorumluya ulaşın. Ölçüm kaybı, eski yetki veya yedek boşluğu sürüyorsa yeni aktivasyonları durdurun ve son bağımsız kaydı doğrulayın. Disk uyarısında beş dakika içinde büyüme hızını, geçici alanı ve son arşiv makbuzunu inceleyin. Kritik dolulukta geri yükleme zincirini silmeden yazma yükünü azaltın. Alarmın düzelmesi için hem ölçümün dönüşünü hem alıcının kapanış bildirimini denetleyin.

**Kurulum ve deneme.** Denetim kaydı eksikse panelde “Kanıt bekleniyor”, zaman aşılmışsa “Eski ölçüm” görünür. [Aşamaları](../../infra/host/inventory.sql) atlayarak sağlıklı görünüm üretmeyin. Gözetmen bağlantısını, envanter neslini ve onay süresini doğrulayın. [Tek deneme](../roadmap/phases/04g-production/qualification.md) başlamıyorsa işçi kimliğinin bitiş tarihini kontrol edin. Tarih eksik, geçersiz veya onay sonrasındaysa işçi bu yapılandırmayı reddeder. Hak harcanmışsa yeniden gönderim yapmadan kaydı uzlaştırın.
