# Gözlemlenebilirlik işletim rehberi

## Sentetik laboratuvar

[Kurulum](../engineering/delivery.md) tamamlandıktan sonra depo kökünde Node 22.18+, pnpm, Docker Compose ve çalışan Docker gereklidir. İlk çalıştırmada sabitlenmiş imajlar indirilebilir. Gerçek alıcı, AWS erişimi ve üretim verisi kullanmayın.

```sh
pnpm observe:rules
pnpm observe:check
pnpm observe
```

İlk komut [kural testlerini](../../observability/prometheus/rules.test.yml) ağsız promtool ile çalıştırır. İkinci komut [geçici ortamı](../../scripts/observe.mjs) açar, gözlemleri doğrular, işçiyi ve Collector’ı sırayla durdurup başlatır ve ortamı kaldırır. Üçüncü komut etkileşimli inceleme için ortamı açık tutar. Terminalde görünen `127.0.0.1` adresinden Grafana’ya `admin` ve belirtilen geçici parola dosyasıyla girin. Parolayı kayıtlara veya ekran görüntüsüne almayın.

[Operasyon paneli](../../observability/grafana/dashboards/operations.json) sorguları başlangıçta az örnek nedeniyle boş kalabilir. Durum, kuyruk yaşı, çalışma döngüleri, talep, taşıyıcı ve aktarım hatalarını kontrol edin. Explore bölümünde Loki ile `{service_name="hodemail"} |= "message.transition"` sorgusunu kullanın. İlgili iz kimliğini Tempo’da arayın. İstek araştırırken korumalı `X-Request-Id` alanından başlayın. Örneklenmeyen isteğin tüm izi bulunmayabilir. Kararı her zaman yetkili durum ve olay kaydından doğrulayın.

**Kapatma.** Ctrl+C yalnız bu deneye ait Compose projesini ve geçici dizini kaldırır. Zorla sonlandırma sonrası terminalin yazdığı `hm-lab-` proje adını `docker compose ls` ile doğrulayın. Yalnız eşleşen konteyner, ağ ve hacimleri proje etiketiyle inceleyip kaldırın. Yerel dosyalar `.local/lab-` altında olabilir. Başka deneyleri topluca temizlemeyin. Açığa çıkan geçici sırları yenileyin. Laboratuvarı kalıcı sunucu olarak çalıştırmayın.

## Servis ayarları

| Ayar | Yerel anlam |
| --- | --- |
| `HM_OBSERVABILITY` | Boş veya `off` kapalı. `local` yalnız 127.0.0.1. `demo-network` yalnız `development` ve `sink` içeren izole Compose ağı içindir. |
| `HM_METRICS_TOKEN_FILE` | İzleme açıkken gereken, yalnız servis ve tarayıcı kimliğinin eriştiği dosya. 32 rastgele baytın dolgusu kaldırılmış base64url biçimi, 43 karakter. Ürün anahtarından farklı olmalı. |
| `HM_METRICS_PORT` | API veya birleşik süreçte 9464, işçide 9465. Özel port 1024–65535. |
| `HM_OTLP` | `on` ile yerel Collector’a HTTP üzerinden 4318 portunda iz ve günlük aktarılır. Laboratuvarda hedef sabit `collector` servisidir. |
| `HM_TRACE_RATIO` | 0–1, varsayılan 0,1. Sentetik deneyde 1. Bu oran yalnız iz örneklemesini kontrol eder. |

Uygulama üstünde [003](../../db/003.sql), [004](../../db/004.sql) ve [005](../../db/005.sql) geçişleri izleme kapalıyken de gereklidir. Özel dinleyicide `GET /livez` süreç yanıtını, `GET /readyz` hizmete hazır olmayı 200 veya 503 ile bildirir. Gövdeler yalnız `ok` döndürür. `GET /metrics` ayrı Bearer kimliği olmadan 401 verir. Rotayı, sorgu dizesini veya başlıkları dışarı açmayın. Bu yollar `/v1` kapsamına eklenmedi. Üretim için özel ağ, kimliği doğrulanmış şifreli taşıma, bağımsız erişim kayıtları ve ortam ayrımı kurulmalıdır.

## Alarm geldiğinde

Önce ortam, kapsam, son sağlıklı örnek, uyarı sahibi ve son değişikliği kaydedin. Güncel [eşikler](../../observability/prometheus/rules.yml) sentetik test ayarlarıdır. Nöbetçi kişiye bildirim yalnız bağımsız bir kanal üzerinden yapılmalıdır.

| Alarm | Eşik ve ilk eylem | Düzelme kanıtı |
| --- | --- | --- |
| TargetDown, InventoryMissing | Tarama 15 sn başarısız veya HodeMail ya da Collector işi 1 dk eksik. Platform hedef envanterini, bağlantıyı ve çalışma durumunu denetler. | Beklenen her rolün taraması başarılı. Eksik tek kopyayı envanterle ayrıca karşılaştırın. |
| NotReady, PoolPressure | 30 sn hazır değil veya 1 dk DB havuzunda bekleyen var. Başlangıç, şema, rol, paylaşılmış DB, kilit ve görev saatlerine bakın. | Hazır sinyali, bağımsız DB kontrolü ve bekleme sayısı normale döner. |
| SnapshotStale | Örnek yaşı 20 sn üstünde 15 sn kalır. Son geçerli örneği işaretleyip örnekleme havuzu ve SQL zaman aşımını denetleyin. | Yeni örnek gelir. Kalıcı görünüm ve panel sayıları tutarlıdır. |
| AuthQueueOld | Hazır kod yaşı 10 sn üstünde 5 sn kalır. Duraklatma, son tarih, kapasite ve sağlayıcı kısıtını inceleyin. | Yaş normale döner, yeni kod kontrollü uçtan uca ulaşır. Eski kodu yenilemeyin. |
| UnknownHandoff | Belirsizlik yaşı 120 sn üstünde 10 sn kalır. Gönderimi tekrarlamadan deneme ve kanıtı uzlaştırın. | Yetkili sonuç veya kayıtlı inceleme kararı. Alarmı temizlemek için ikinci deneme açmayın. |
| FeedbackOutstanding, UnsafeFeedback, Complaint | Son aşama yaşı 300 sn üstünde 30 sn ya da 5 dk içinde yeni uygunsuz kanıt veya şikâyet. Rota, kuyruk kaynağı, tekrar teslim ve alıcı engelini inceleyin. | Güvenilir kanıt akışı ve ilgili engeller doğrulanır. Güven sarsıldıysa [durdurma](access.md) uygulanır. |
| ServerErrors | 5 dk içinde en az 20 istek ve %5 üzerinde 5xx oranı 1 dk sürer. Operasyon türünü, planlı duraklatmayı ve DB erişimini ayırın. | Kontrollü başarılı istek ve hata oranı birlikte doğrulanır. Düşük hacimde ayrıca dış sentetik kontrol gerekir. |
| SignalLoss | 5 dk içinde ölçüm veya aktarım hatası. Collector, bellek, depolama ve aktarım durumunu kontrol edin. | Yeni örnek, günlük ve iz gelir. Kayıp aralık işaretlenir. Eksik iz için e-posta tekrar gönderilmez. |

**Kapanış ve bağımsızlık.** [Deney alıcısı](../../observability/receiver.mjs) bellekte sadece son 100 alarmın tipini, Collector ayrımını, zamanını ve durumunu tutar. Laboratuvar dışına bildirim yollamaz. Gerçekte bağımsız bir izleyici, tarayıcı ve alarm yönlendiricisinin kalp atışını kontrol etmelidir. Yönlendirme, alındı onayı, yedeğe yükseltme, susturma süresi ve görevli devir kaydı M2b-08 kapsamındadır. Zaman çizelgesini, etkilenen kapsamları, alınan önlemleri, kayıp aralığı ve kalıcı düzeltme işini [kurtarma sürecine](recovery.md) ekleyin.

**Veri sızıntısı şüphesi.** OTLP’yi kapatın, ilgili depoya erişimi kısıtlayın, kopyalamadan güvenlik sorumlusuna aktarın. Etkilenen sırları ve alıcıları korumalı süreçte değerlendirin. Kaynak alanı kaldırılıp temiz sentetik deneme ve erişim incelemesi tamamlanmadan toplayıcıyı tekrar açmayın. [Veri ilkeleri](../engineering/data.md) uygulanır.
