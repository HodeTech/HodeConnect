# M4g-08…09 · Yetki sürekliliği ve üretim gözlemi

31 Aralık 2026 · Güvenlik ve operasyon · [Faz](README.md) · [T125–126](../../acceptance.md#m4g) · [Ürün işletimi](../../../runbooks/product-release.md#etkin-kaydı-yenileme)

## M4g-08 · Süreli yetkiler

Bugün [sağlayıcı gözlemi](../../../../src/access/provider.ts), [bağ denetimi](../../../../src/access/binding.ts), [imzalı kayıt yayını](../../../../scripts/publish-binding.mjs), [rol oturumu](../../../../scripts/role-session.mjs) ve [sertifika aracı](../../../../scripts/machine.mjs) ayrı parçalar. Üretimde gerçek makine hizmetleri, zamanlayıcılar, bağımsız gözlem ve kesintili devir deneyleri gerekir.

**Yetkilerin dağılımı.** İşletmeci ilk kapsamı, hakları, son geçerlilik zamanını ve hangi kimliklerin yenileyebileceğini ayrıca imzalar. B’de salt okunur gözlemci, sınırlı imzalayıcı ve karar defteri ayrı kimliklerdir. A’da yayıncı doğrular ve uygular. Uygulama, panel ve tek bir yenileme hesabı kendi kendine yetki üretemez. Çevrimdışı anahtarlar zamanlayıcılara verilmez. B’nin bütünüyle kaybı veya ele geçirilmesi ayrı risk olarak izlenir. Yetki sınırını iki ayrı süreçle doğrulayamıyorsak otomatik aktarım açılmaz.

| Alan | Döngü ve doğrulama | Kesinti davranışı |
| --- | --- | --- |
| Keycloak dizini ve denetim | [Tam kayıt](../../../runbooks/staff.md) en geç 30 saniyede bir. Yetki, faktör ve iptalleri karşılaştır. Arşiv kuyruğu ve gecikmesini ölç. | Eksik cevabı boş dizin sayma. 60 saniye sonunda korumalı erişim kapanır. Arşiv hatası veya 60 saniyeyi aşan gecikme alarm üretir. Yazmayı güvenli durumda tut. |
| TLS, makine ve izleme sertifikaları | Amaç, ad, zincir, özel anahtar eşleşmesi ve kalan ömrü doğrula. Ömrün ilk üçte ikisi dolmadan aday hazırla. Adayı atomik yükle, bağlantıyı iki uçta doğrula. | Önceki geçerli belge yalnız çakışma penceresinde kullanılabilir. Süre aşımı, iptal veya güvensiz kökte bağlantı durur. |
| AWS geçici oturumları | Kapsama özel işçi ve olay okuyucu için ayrı rol ve sertifika. Oturum sonuna ve yeni oturum denemesinin ölçülen süresine göre erken yenile. | Panel ve API’ye kimlik aktarma. Gönderici oturumu biterse yeni gönderim durur. Olay izni bağımsız sürer. |
| Sağlayıcı ve DNS kanıtı | Geçerlilik en çok 300 saniye ve en kısa ilgili TTL ile sınırlı. Yeni gözlemle hemen sonraki nesli, aynı haklar ve kayıtlı dönem içinde yayınla. | Eski gözlem, saat farkı, kısmi güncelleme ve değişen haklarda yetki uzamaz. Süre bittiyse yeniden kontrol ve ayrı açılış gerekir. |
| Gönderim ve geri bildirim | Aynı rota ve dönem için `hm_lease` en fazla 120 saniye ve en erken bağımlılık bitişine kadar. [Sağlıklı intake](../../../../src/storage/gate.ts) son 30 saniyede görülmeli. | İzin veya sağlık kaybında yeni aktarımı durdur. Başarısız veya bayat intake için uzlaştırma ve daha yüksek dönem uygula. Olağan yenilemeyle geçersiz dönemi açma. |

**Zamanlama.** Her görevde son başarılı gözlem, geçerlilik sonu, bir sonraki deneme, kalan süre ve hata sınıfı kaydedilir. Son biten işin üzerine sabit süre ekleme. En erken sona göre yenileme, dağıtım, doğrulama ve tekrar denemeye pay bırak. Gecikmesi sınırlandırılmış tekrar, aynı kapsam için tek yürütücü ve sıra kilidi kullan. Yeni hak yaratmak, durdurmayı kaldırmak, alıcı eklemek, ilk aktivasyon, kayıp anahtarı değiştirmek ve yetki süresini sahibin kararının ötesine taşımak bu döngünün dışındadır.

**Devir kanıtı.** B’de doğrulanmış yeni kaydı hazırla. A’da API ve işçi dizinlerine atomik yerleştir, önceki bağımsız tanıkla DB’ye yayınla, yeni sıra ve özeti dış kayda işle. İki sürecin yeni nesil ve geçerlilik ölçümünü ayrı görmeden sonraki devri başlatma. [Yerel yenileme](../04f-fleet/renewal.md) ve [testler](../../../../test/renewal.test.ts) yarım yayın, alarm ve yeniden başlatma için genişletilir. Dosya, DB ve dış tanık arasındaki her adımda süreci kes. Uyuşmazlığı uzlaştırana kadar aktarımı açma. İki başarılı yenilemeyi, iptali ve süresi dolmuş yetkinin geri gelmediğini göster. Boş üretimde hiçbir sağlayıcı oturumu veya gönderim izni yenilenmemeli.

## M4g-09 · İzleme ve nöbet

[Mevcut laboratuvar](../../../runbooks/observability.md) ve [yalıtılmış alıcı](../../../../observability/alertmanager.yml) sentetik kalır. B’de ayrı üretim ayarlarıyla Prometheus, Alertmanager ve özel Grafana kur. Kaynak bütçesine göre sınırlı ölçüm saklama ve maskeleme uygula. Denetim arşivini ölçüm saklama süresinden ayır. Günlük ve iz toplamayı örnekleme, disk sınırı ve bellek ölçümüyle boyutlandır. Zorunlu teşhis ve arıza geçmişi kayboluyorsa kapasite kararı almadan geçme.

- B’den A’ya özel ağda ayrı CA, kısa ömürlü istemci sertifikası ve ölçüm için ayrı tarama sırrı. [Özel sağlık yüzeyini](../../../../src/observability/diagnostics.ts) herkese açma. Yetkisiz erişim ve eksik tarama kimliğini dene. Grafana’ya personel VPN’i, SSO ve salt okunur operasyon rolüyle gir. Yönetim erişimi ayrı tutulur.
- Beklenen makine ve süreçleri imzalı envanterden üret. Ölçülen süreçler kendi beklenen sayılarını belirleyemez. A ve B için bağımsız dış yaşam sinyali kullan. B’nin alarmını A izler. İki sunucu da durduğunda dış alıcı eksik sinyali fark edip HodeConnect dışındaki kanaldan nöbetçiye ulaşır. Alıcıyı, maliyeti, birincil ve yedek sorumluyu saha öncesinde kararlaştır.
- [Mevcut alarmları](../../../../observability/prometheus/rules.yml) ve [ana makine kontrollerini](../../../../observability/prometheus/host.rules.yml) koru. Sıfır beklenirken rol yöneticilerinin üçünü de izle. İmzalı taze sıfır kaydı dışında eksik veri sağlıklı kabul edilmez. Beklenen örnekten gelen bütün seriler kaybolduğunda envanterle karşılaştır. [Seri yokluğu](https://prometheus.io/docs/prometheus/latest/querying/functions/#absent_over_time) ve eski örnekler için ayrı test yaz. Başka kapsamın sağlıklı olması sorunu gizleyemez.
- [Ölçümlerde](../../../../src/observability/metrics.ts) kapsam ve sağlayıcı için sınırlı tanımlayıcılar kullan. Alıcı, mesaj kimliği, gövde, başlık, URL, sır ve kullanıcı adı etiket olamaz. Sorgu, iz, alarm metni, ekran görüntüsü ve rapor çıktılarında da maskelemeyi sına. Hizmet maliyetini, sağlayıcı ücretini, test ve ürün kullanımını ayrı göster.

| İzleme konusu | Uyarı ve ilk müdahale | Kapanış kanıtı |
| --- | --- | --- |
| Erişim ve kapsam | Yönetici veya beklenen örnek yok, yanlış nesil, DNS, TLS, kimlik ve yetki bitişi. Etkilenen açılışı durdur. | Yeni yetkili oturum ve iki ardışık sağlıklı örnek |
| Trafik ve taşıma | Kabul süresi, kuyruk yaşı, HTTP ve öğe 429, 5xx, belirsiz aktarım, geri bildirim gecikmesi, hata kuyruğu, ret, şikâyet, maliyet. Rota bazlı durdurma ve uzlaştırma uygula. | Bekleyen fark, kayıp, tekrar ve ücret defteri kontrolü |
| Veri ve kaynak | Disk %70 inceleme, %85 acil. Bellek baskısı, DB havuzu, kilit, WAL zinciri, arşiv yaşı ve geri okuma başarısızlığı | Son doğrulanmış geri yükleme ve yeterli büyüme payı |
| Gözlem kaybı | Tarama, bildirim ve dış sinyal kesilirse bağımsız kanala geç. Bilinmeyen sağlıkla yeni ürün veya yayın açma. | Gerçek bildirim, insan teyidi, giderildi bildirimi ve olay kaydı |

Alarm tek başına otomatik durdurma kanıtı değildir. Otomatik engellerin kaynağı çalışma zamanı yetki ve sağlık kontrolleridir. Her kritik alarm için sahip, işlem bağlantısı, bildirim süresi, teyit gelmezse ikinci yol ve çözüm mesajı zorunlu. Önerilen hedef kritik kayıptan bağımsız kanala en çok 2 dakika, ilk teyit için 5 dakika. Süre aşımını ve tek yetkilinin ulaşılamadığı durumu prova et. İnsan yokluğu için kararlaştırılmış düzen doğrulanmadan sürekli nöbet sözü verme.

**Testler.** [Kural örnekleri](../../../../observability/prometheus/rules.test.yml), [ölçüm kontrolü](../../../../checks/observability.py), [yerel deney](../../../../scripts/observe.mjs) ve [servis testleri](../../../../test/observability.test.ts) birlikte genişletilir. Sıfır, bir, iki kapsam, kaybolan seri, geç gelen ölçüm, sayaç sıfırlanması, tüm izleme kesintisi, hatalı yetki ve toparlanma sınanır. Kural yüklemesi bozulursa önceki doğrulanmış kurallara dön. Dış sinyali kapatma.

## Düzenli işletim ve sorumluluk

| Zaman | Sorumlu ve yapılacak kontrol | Kanıt |
| --- | --- | --- |
| Sürekli | Otomasyon. Hizmet, süre, kuyruk, depolama ve dış alarm sinyallerini izle. | Beklenen ile gözlenen karşılaştırması ve onaylı son durum |
| Günlük | Operasyon. Açık olay, karantina, maliyet sapması, yedek zinciri ve izin yenilemelerini incele. | Sahibi ve kapanma koşulu bilinen sapmalar |
| Haftalık ve kritik değişiklikte | İşletmeci. Çevrimdışı kopya ve geri okuma, güvenlik güncellemeleri, kapasite tahmini, sertifika ve alan süresi | Doğrulanmış geri dönüş noktası ve bakım takvimi |
| Aylık | Platform. Yetkileri, kullanım ve faturayı, bağımsız alarm zincirini ve yalıtılmış veri dönüşünü doğrula. | Erişim farkı, gerçek süre ve başarısız deney için takip görevi |
| Üç ayda bir ve yerleşim değişince | Operasyon. Kasa kapalı açılış, iki makine kaybı ve işletmeci cihazı kaybı provası | Yenilenen kurtarma hedefleri ve eksiklerin sorumlusu |

**Bakım.** Önerilen bu takvimi M0-04 kapsamında kesinleştir. Kritik düzeltmeleri rutin takvimi bekletmeden değerlendir. İşletim sistemi ve hizmet sürümlerini envanterle karşılaştır. Önce eşdeğer ortamda yama, geri dönüş ve yeniden başlatmayı dene. İki makineyi aynı anda bakıma alma. B bakımından önce yetki sürelerini ve kasa açma erişimini doğrula. A bakımında yeni kabul ve aktarımı durdur, sonuçları uzlaştır ve ürünlere kesinti penceresini bildir. Dönüşte yönetim, kimlik, dizin, arşiv, yetki nesli ve alarmı ayrı ayrı kontrol et. İşlem kaydını güncelle.

## Yerel uygulama · M4g-08 ve M4g-09

A'da [tam dizin](../../../../infra/host/hc-sync.service) 20, [denetim aktarımı](../../../../infra/host/hc-audit.service) 10 saniye aralıkla zamanlanır. Dizin ve arşiv dizinlerini [personel prosedürüne](../../../runbooks/staff.md) göre ayrı kur. B'de [gözlemci](../../../../scripts/platform/observer.mjs) bağımsız `committed.json` ve doğruladığı imzalı envanter eşleşince `hc.head.1` üretir. Gözlemci özel anahtarı yalnız bu birime şifreli verilir. A'ya yalnız imzalı sonucu aktar. Sonuç gelmezse 30 saniyeden sonra geçerlilik kalmaz.

[Rotasyon](../../../../scripts/platform/rotate.mjs) aynı amaçlı, önceden açılmış, geçerli işçi veya olay okuyucu oturumunu yeniler. `hc-scope.sh` ile ayrılan uçucu dizinlerde `/run/hc-broker/KİMLİK/ROL` altında imzalı aracın kararını, AWS sertifikasını ve anahtarını kur. `/run/hc-live/KİMLİK/ROL` altında ilk kontrol edilmiş session.json ve review.json çifti gerekir. Uygulama broker dizinini göremez. Kısmi yazımda son onaylı çift ve gerçek süre kontrol edilmeden yeniden başlatma. API’ye bu dosyaları verme. Sertifika aracı için [mevcut birimi](../../../../infra/host/hc-identity@.service) ayrı etkinleştir.

[Yenileme](../../../../scripts/platform/renew.mjs) yalnız kurulu SES kapsamında önceki etkin lease ile çalışır. `/etc/hc/renew/KİMLİK` içinde kurulum güven dosyaları, `inventory.json`, `head.json`, ayrı lease-observer.pub ve lease-signer.pub ile bir `request.json` gerekir. [Örnek](../../../../scripts/platform/renew.test.mjs) içindeki owner, measurement, consent üç farklı yetkiyi gösterir. Önce kayıt yayını ve sonrasında iki süreçte gerçek geri okuma gerekir. Gözlemci ve imzalayıcı bağımsız girdileri sağlayamıyorsa zamanlayıcıyı açma. İlk etkinleştirme, dönem artışı ve duraklatma kaldırma bu araçta yoktur.

[Üretim kuralları](../../../../infra/monitoring/rules.yml) eski deneyden ayrı `pnpm observe:pair` ile sınanır. [Toplayıcı](../../../../scripts/platform/monitor.mjs) A'da yalnız bağlantı tüneli ve B'de yalnız yerel adres üzerinde TLS ile çalışır. İstemci pinini ve ayrı tarama parolasını doğrular. [Prometheus](../../../../infra/monitoring/prometheus.yml) ve [bağımsız bildirim](../../../../infra/monitoring/alertmanager.yml) dosyalarında gerçek hedef veya sır yoktur. Dış alıcı A ve B'den 30 saniyelik ayrı yaşam sinyalini izlemeli. Ulaşmayan sinyali kendi zamanıyla tespit edip iki dakika içinde bildirmeli. Uçlar, erişim, saklama, bağımsız teyit ve gösterge bağlantısı üretimde doğrulanmadan T126 geçmez.
