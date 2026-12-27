# Doğrulama, geçiş ve geri alma

**M4e-16 ve M4e-17 · 26 Aralık 2026 · Kanıt planı.** [Faz](README.md) · [T61–85](../../acceptance.md#m4e-plan). İlk iki bölüm hedef senaryoları tanımlar. [Yerel sonuçlar](#yerel-sonuçlar) ve [PR 7 incelemesi](review-7.md) uygulama kanıtıdır. Canlı kullanım için kalan şartlar ayrıca izlenir.

## Tek ürün API’si

**27 Aralık 2026 · Codex · M4e-01, 08, 13, 16, 17 · T62, T74, T83, T85 · taban `10d0732`.** [Karar 0019](../../../decisions/0019-common-messaging.md) güncellendi. Bu kayıt önceki paralel sürüm hedefini ve uygulama rehberlerindeki eski yöntemleri geçersiz kılar.

- [Sunucu](../../../../src/api/http.ts) yalnız `/v2/` yollarında güncel kimlik ve kapsam kabul eder. [Kapanış testi](../../../../test/messaging.test.ts) önceki yolları iki kimlik türüyle sınar. [Geçmiş test bağdaştırıcısı](../../../../test/retired/http.ts) yalnız izole senaryolardadır. [İmaj kontrolü](../../../../scripts/image-smoke.mjs) testlerin ve eski uç modülünün paket dışında kaldığını denetler.
- [İstemci](../../../../scripts/integration/email.ts), [yerel örnek](../../../../scripts/example.mjs), [konsol](../../../../scripts/explorer/server.ts), [uygulama taslağı](../../../../staff/applications.js) ve [şablon stüdyosu](../../../../src/staff/work.ts) aynı sözleşmeyi kullanır. [Şema kontrolü](../../../../checks/contract.py) rehberleri ve OpenAPI örneklerini karşılaştırır. Etkin [ürün standardı](../../../integrations/README.md) bu dizindeki geçmiş planlardan önceliklidir.
- Yerel Node 22.23, pnpm 12.18, Docker PostgreSQL 16, Chromium ve Python. `pnpm verify`, [iki istemcili mTLS provası](../../../../test/integration.test.ts), `pnpm test:console`, `pnpm test:portal`, `pnpm test:staff`, `pnpm test:amazon`, yerel teslim ve iptal, `pnpm bench:load` kısa koşusu ve `pnpm observe:check` sentetik ortamda sınandı. Gerçek sağlayıcı kullanılmadı. `pnpm test:integration` üç ana senaryoyu ve iki alt testi, `pnpm bench:portal` iki ayrı 1.000 okuma denemesini tamamladı.
- **Etki ve geçiş.** Anahtar, şablon veya erişim otomatik taşınmaz. Ürün girişini kapalı tutun. Önceki bekleyen işler ve iptalleri uzlaştırın. Uyumlu kimlik, `messaging` ayarları, göndericiler ve gerekiyorsa yayınları aynı kapsamda doğrulayın. [Ağ kabulü](../../../integrations/network.md), gerçek yük, yetkili sağlayıcı ve saha onayı ayrı gereklidir. Yerel Amazon gönderim konsolu devre dışıdır.
- **Geri alma.** Yeni niyetleri durdurun. Uygulama, veritabanı ve işçi sürümlerini birlikte doğrulayın. Önceki paketin yalnız veriyi kayıpsız okuyabildiği kanıtlanırsa ürün girişi kapalı olarak geri alın. İmzalı karar olmadan canlıya geçmeyin. Kayıtlı niyetleri başka yola yönlendirmeyin.

## M4e-16 · Kabul için deney düzeni

Her deneyde aday revizyon, ortam, veri kümesi, test saati ve saat dilimi, tekrar sayısı, beklenen ve gözlenen sonuç, hata halinde etkilenen kayıtlar ve sorumlu tutulur. Özel ad, gerçek alıcı, sır ve ham içerik kanıta girmez. [Geliştirme kaydı](../../../engineering/change-template.md) her teslim adımında güncellenir.

| Deney | Yöntem ve başarı ölçütü |
| --- | --- |
| Sıfırdan entegrasyon | Bağımsız iki geliştirici iki farklı dilde istemciyle, hazır sentetik ağ ve kimlikten başlayarak genel rehberle keşif, ilk ileti, tekrar ve olay adımlarını kişi başı 15 dakika içinde tamamlar. Hazırlık süresini, yardım ve düzeltme sayısını ayrıca kaydet |
| Ürün bağımsızlığı | A yalnız tek dilli yönetilen içerik, B katalog ve editör olmadan kendi HTML’i ve izinli kopyaları, C aynı anahtarla bambaşka parametreler ve sağdan sola düzen kullanır. Aynı imajla kod, elle SQL veya yeni dağıtım olmadan yeni iş türü eklenir |
| Şablonsuz iletim | T83–85 için [üç hazır gövde örneğini](delivery.md#şablonsuz-gönderim) çalıştır. Şablon deposuna ve motora hiç çağrı yapılmadığını ölç. Sağlayıcıya hazırlanan tekil ve kopyalı iletilerde kodlamayı çöz. Yalnız iletim kaynaklı satır sonu farklarını eşitleyerek özgün parçalarla karşılaştır. Boş veri, tekrar, kaynak çakışması ve iptal de sınanır |
| Tek sözleşme | Kapalı yolları eski ve güncel kimliklerle, yeni yolları ayrı haklarla dene. Eski kayıttan ikinci kabul çıkmasın. Konsol ve ürün istemcisi yalnız güncel sözleşmeyi kullansın |
| Panel ve editör | İki tur bağımsız kullanıcı deneyi. İkinci turda her görevde en az %90 yardımsız tamamlama, yanlış kapsam, kayıp taslak ve istemsiz yayın sayısı sıfır. [M4c performans ve erişilebilirlik yöntemi](../04c-platform/experience.md) ile klavye, ekran okuyucu, dar görünüm, açık/koyu görünüş ve iki panel dilini ölç |
| E-posta görünümü | Uzun metin, çok baytlı karakterler, tarih ve para, çoğullar, erişilebilir link, engelli görsel ve düz metin. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) AA ölçütlerini portal için uygula. Posta okuyucusunda masaüstü, mobil, web ve yardımcı teknoloji kanıtı ayrıca tutulur |
| Kotasız ve kurallı çalışma | Kural girmeden eski sentetik sınırların iki tarafında başarılı kabul ve gönderim göster. Yönetici yalnız bir şablona uyarı, sonra uygulama sınırı ekler. Aynı anda iki işçi, gecikmiş sonuç, dönem ve saat dilimi değişimiyle aşım ve çift sayım sıfır. Kapatıldığında aynı imaj üzerinde ilerle |
| Rapor doğruluğu | Bilinen dağılımlı sentetik defterde uygulama → şablon → sürüm toplamı, zaman grafiği, dışa aktarma ve gerçek alıcı kayıtları bire bir eşleşir. Düzeltme, silinmiş şablon, doğrudan gönderim, eksik zaman ve eski kayıt ayrı görülebilir. [Örnek ekran verisini](usage.md#örnek-ekran-sonucu) sabit test yap. A için 225, B için 40 gönderim ve toplam 261 teslim kanıtı beklenir |
| Süreklilik | Kimlik yenileme, bir kapsamı durdurma, süreç sonlandırma, bağlantı kaybı, eski işçi, rapor işçisi kesintisi ve yalıtılmış geri yüklemeyi sırayla dene. Açıklanamayan kabul, izinsiz yeniden açılma, yinelenen ücret veya devir yok |

**Yük hedefleri.** [M2-07 protokolü](../../../engineering/performance.md) ile aynı makine ve veri kümesinde yönetilen, doğrudan, görsel/ek, rapor açık/kapalı ve kota açık/kapalı varyantlarını karşılaştır. Bir, iki ve dört sentetik uygulamada soğuk başlangıç, ısınma, onaylı tepe hız, kısa süreli iki kat yük ve 24 saatlik dayanım deneyi uygula. Anlık ve planlı iletiler birlikte çalışsın. Tek bir uygulama yoğunken diğerinin süre hedeflerini ölç. Gerçek sağlayıcıya yük verme.

- Önerilen ilk mühendislik hedefleri 10.000 şablonda ilk sayfa p95 ≤400 ms, 1 milyon sentetik alıcı kaydında 30 günlük önceden özetlenmiş kullanım sorgusu p95 ≤1 sn, normal koşulda rapor güncelliği ≤60 sn. Sayfa büyüklüğü, 20 eşzamanlı okuyucu, en az 1.000 ölçüm ve sorgu planı ile raporla. Büyük indirmeler çevrimiçi işlemleri bloke etmemeli.
- Aynı karşılaştırılabilir iş yükünde portal raporu açıldığında kabul ve kuyruk p95 gecikmesinin raporsuz koşula göre %10’dan fazla artmasını inceleme nedeni say. Mutlak hizmet hedeflerini M0-02 ile karşılaştır. Bunlar işletme kotası veya verilmiş hizmet taahhüdü oluşturmaz.
- p50/p95/p99, sorgu ve kilit bekleme, CPU, bellek, bağlantı havuzu, boşta tüketim, çıktı boyu, kalıcı disk büyümesi, yedek boyutu, saklama maliyeti ve kuyruk boşalma süresi ölçülür. Kapasite yetersizse indeks, sorgu, derlenmiş sürüm önbelleği, süreç ve havuz ayarlarından başla. Yeni kaynak ihtiyacını maliyet ve alternatiflerle sahibine sun.

**Yerel doğrulama.** [Teslim kontrol listesi](../../../engineering/delivery.md#reproducible-checks) geçerlidir. Her adımda `pnpm verify`, `pnpm docs:change --base HEAD` ve etkilenen ek testler çalıştırılır. Commit sonrasında karşılaştırma için adımın başlangıç revizyonunu kullan.

| Adım | Genişletilecek kontroller |
| --- | --- |
| 1 | `pnpm test:integration`, eski sözleşme ve [ileri geçiş](../../../../scripts/upgrade-check.mjs), rol ve eski kayıt örnekleri |
| 2 | `pnpm catalog:preview`, `pnpm catalog:archive`, `pnpm test:portal`, yeni dil, doğrudan içerik, dosya ve kapatma örnekleri |
| 3 | `pnpm test:integration`, `pnpm ses:drill`, `pnpm bench:quota`, tekrarlı olay, belirsiz kabul, kota yarışı ve iptal |
| 4 | `pnpm test:console`, `pnpm test:staff`, `pnpm test:portal`, `pnpm observe:rules`, `pnpm bench:browser`, dönem ve sürüm raporları |
| 5 | `pnpm bench:load`, `pnpm bench:portal`, `pnpm drill:restore`, `pnpm drill:pitr` ve `pnpm release:check`, bağımsız kullanıcı ve yalıtılmış kurulum provaları |

Bu komutlar bugünkü testlerin başlangıç noktasıdır. Yeni davranışları, beklenen negatif sonuçları ve örneklerin otomatik çalıştırılmasını aynı değişikliklerde testlere ekle.

## M4e-17 · Sürüm ve işletim kararı

| Aşama | Açılabilen yetenek | Durdurma nedeni ve karar sahibi |
| --- | --- | --- |
| Yerel geliştirme | Sentetik posta kutusu, sahte sağlayıcı ve yalıtılmış veri | Uyumluluk, yanlış kapsam veya tutarsız rapor. Geliştirme ve test |
| M4e teknik kabulü | Ayrı test ortamında iki istemci, geçiş ve geri dönüş kanıtı | Karşılanmayan T61–85, açık veri kaybı, ölçülmemiş kapasite veya kullanıcı hatası. Platform, UX ve operasyon |
| Sağlayıcı uygunluğu | M0, M2, M2b ve M2c kararlarıyla [M3](../03-ses/README.md) kapsamında yalnız onaylanan yol ve özellikler | Eksik bölge, izin, gönderici, kota, içerik türü, geri bildirim veya maliyet kanıtı. Sağlayıcı ve veri sahibi |
| Ürün kurulumu | M4d saha kabulü ve geçerli ürün yayın kararıyla kapalı kapsam, sonra gönderimsiz özel bağlantı | Ağ, kimlik, yeni sürüm, kurtarma ve bağımsız durdurma kanıtı eksik. Altyapı ve yayın sorumlusu |
| Sınırlı deneme ve sürekli kullanım | [M4-01…04](../04-rollout/README.md) ile tek uygun sınıfta onaylı kullanıcılar. Devam kararı ayrı. Kimlik M4-05 ile değerlendirilir | İkinci gönderici, açıklanamayan deneme, hatalı alıcı, geri bildirim kaybı veya son tarih aşımı. Ürün ve operasyon |

Şablonsuz v2 uygulaması için kendi içeriğinin uygunluğunu ürün ekibi doğrular. Platform, gönderici, rota, desteklenen gövde biçimleri ve teslimat kanıtını sentetik örneklerle sınar. Uygulama başına şablon, çeviri, marka paketi veya gerçek metin onayı aranmaz. Yönetilen şablon seçilirse yalnız yayımlanacak sürüm ve diller için motor uyumluluğu sınanır. Önceki iki dilli örnekler arşiv testlerinde korunur. Mevcut [deneme rotası](../../../../src/delivery/canary.ts) belirli bir şablonla sınırlıdır. v2 için ayrı sürümlü deneme kaydı ve taşıma kanıtı ekle. Şablonsuz yolun deneme kaydı katalog özeti istemez. Deneme süresi, izinli hedef, adet ve harcama kararı yalnız bu geçişe aittir. Sürekli uygulama kotasına dönüştürme. Sağlayıcı hesabının fiilî sınırını devreye almadan yeniden doğrula. Tek bir özellik doğrulanmadıysa o özelliği kapalı ve açıklamalı tut.

**Saha kararları açık.** [Yönetim imzası](../../../decisions/0018-manual-management.md) ürün kurulumuna taşınamaz. Ürün yayın yolu, imza ve mevcut GitHub tercihleriyle uyumu ayrıca karara bağlanır. Otomatik yedekleme kapalıyken veri kaybı hedefini ve geri yükleme kanıtını işletme sorumlusuyla değerlendir. Bu plan ayar değiştirmez. Gerçek veri için M0-03 saklama ve silme süreleri, M0-04 kurtarma ve alarm sorumluları, M0-02 kapasite ve maliyet risk kararı açıkça kaydedilir. Uygulama başına zorunlu bir işletme limiti gerekmez.

### Geri dönüş sırası

1. Hatalı sürüm, işlem veya kapsam için yeni kabulleri ve riskli devirleri durdur. Geri bildirim, durum okuma, iptal, denetim ve rezervasyon takibini koru.
2. Son güvenilir kuralı veya içeriği güncel haklar altında yeni sürüm olarak yayımla. Eski anahtarı, kaldırılmış dili, geri çekilen dosyayı ve kapatılan hesabı otomatik açma.
3. Eski ve yeni kayıtları okuyabilecek son uyumlu süreçleri kullan. Yeni veri biçimini kaybeden şema geri alma veya başka bir API’ye sessiz tekrar yapma. Uyum yoksa yeni gönderim kapalı kalır.
4. [Geri yüklemede](../../../runbooks/recovery.md) onaylı yedeği yalıtılmış ortamda aç. Daha yeni iptalleri, bekleyen denemeleri, maliyeti, kotaları, içerik izinlerini ve rapor düzeltmelerini bağımsız kanıtla karşılaştır. Yeni akış nesliyle tüketicileri uzlaştır.
5. Yalnız tutarlı hesap, ölçülmüş kayıp ve dönüş süresi, yetkili karar, çalışan alım ve gönderimsiz kontrol sonrasında kademeli aç. Tekrar üretilemeyen sonuçları açık vaka olarak bırak.

**Teslim paketi.** Sürüm ve şema kimlikleri, kapsama göre özellik matrisi, geçiş raporu, kullanıcı ve kapasite kanıtı, kalan kararlar, [genel rehber](../../../integrations/README.md), personel işletim kılavuzu, OpenAPI örnekleri, değişiklik notları ve geri dönüş provası birlikte verilir.

## Yerel sonuçlar

**26 Aralık 2026 · M4e-16 ve M4e-17 · `development` · `5f8220b` sonrası.** İnceleyen Codex. Yerel macOS arm64, Node 22.23.1, Python 3, geçici PostgreSQL 16.15, Docker ve Chromium. Her komut ayrı yalıtılmış ortamda, sentetik veri ve kapalı dış gönderimle çalıştırılır. Sonuçları aynı imajla ikinci bağımsız ortamda doğrulama ve insan kabulü ayrıca gerekir. Aşağıdaki satırlar [kabul sorularını](../../acceptance.md#m4e-plan) hangi testin ne ölçüde karşıladığını gösterir.

| Senaryo | İş | Yerel kanıt | Yayın öncesinde ayrıca |
| --- | --- | --- | --- |
| T61–63 | M4e-01…03 | [Kapsam ve gönderici](../../../../test/v2access.test.ts), [karma anahtar ve iptal](../../../../test/messaging.test.ts), [ayrık roller](../../../../test/messaging-roles.test.ts), [geçiş](../../../../scripts/upgrade-check.mjs) | Hedef veriyle ileri yükseltme ve uyumlu dönüş paketi |
| T64–67 | M4e-04…07 | [Parametre, dil, görünüm ve çıktı sınırları](../../../../test/v2engine.test.ts), [taslak ve sürüm](../../../../test/messaging.test.ts) | İstemci görünümü ve yardımcı teknoloji testi |
| T68 | M4e-06 | [Dosya ve karantina](../../../../test/v2asset.test.ts), [MIME](../../../../test/v2mime.test.ts) | Gerçek tarayıcı ve dosyalı sağlayıcı yolu onaylanmadı. SES için ekler kapalı |
| T69 | M4e-07, 13 | [Düzenleyici yetkisi](../../../../test/studio.test.ts) ve [tarayıcıda çeviri, önizleme ve yayın](../../../../scripts/portal-check.mjs) | Hedef ortamda yetkili tekrar yayın ve iptal |
| T70–71 | M4e-08…09 | [Makbuz, zaman, kopyalar ve iptal](../../../../test/messaging.test.ts), [istemci sözleşmesi](../../../../test/v2contract.test.ts) | Gerçek gönderici ve alıcı sınıfları |
| T72–73 | M4e-10, 15 | [İşçi sırası ve bütçe](../../../../test/v2quota.test.ts), [kanıt ve maliyet](../../../../test/accounting.test.ts), [tüketici kurtarması](../../../../test/rollout.test.ts) | Gerçek uygulamada bağımsız olay ve etki uzlaştırması |
| T74 | M4e-13, 16 | [İki istemci ve ortak rehber](../../../../test/integration.test.ts), portalın altı rolü ve iki dili | Bağımsız geliştiricilerin 15 dakika, kullanıcıların %90 başarı deneyi |
| T75 | M4e-14 | [Üç planın doğrulanması](../../../../test/platform.test.ts), [yetki kesme](../../../../test/private.test.ts) | Aynı sunucuda gerçek eş, sertifika, port ve yeniden başlatma |
| T76 | M4e-12, 15 | [Gözlemlenebilirlik](../../../../test/observability.test.ts), [zamanı eksik veri](../../../../test/usage.test.ts), `pnpm observe:rules` | [Yönetilen içerik sinyali](../../../runbooks/observability.md#templatefailure) sahada doğrulanmalı, bağımsız alarm teslimi açık |
| T77 | M4e-16 | [Kurtarma](../../../../scripts/restore.mjs), `pnpm drill:pitr` ve dört kapsamlı `pnpm bench:load` kısa koşusu | 24 saatlik karma yük, tek kapsamda milyon kayıtla tam teslimat defteri ve gerçek kayıp hedefleri |
| T78 | M4e-17 | [İmza ve tekrar kullanma sınırları](../../../../scripts/manual.test.mjs), [paket](../../../../scripts/release.mjs) | Ürün yayını ve sağlayıcı kararı |
| T79–80 | M4e-11…12 | [Eşzamanlı kural değişimi](../../../../test/usage.test.ts), kota yarışları ve panelde uyarı | İşletmeci ile uyarı ve geri dönüş senaryosu |
| T81–82 | M4e-12, 16 | [İki kapsam dağılımı](../../../../test/messaging.test.ts), dönem, yaz saati, eksik geçmiş ve maliyet | Uzun tarih aralığı ve büyük dışa aktarma yükü |
| T83–85 | M4e-06, 08…10, 16 | [İki gövde yolu](../../../../test/integration.test.ts), [MIME ayrıştırma](../../../../test/v2mime.test.ts), şablonsuz değişmez içerik ve tekrar | Sağlayıcıya özgü aktarım ve geri bildirim |

### Tekrarlama ve karar

1. [Geliştirme ortamını](../../../engineering/delivery.md) kurun. `pnpm verify`, `pnpm test:integration` ve `pnpm test:portal` çalıştırın. Python örneği yalnız geçici döngü adresinde, ayrı haklarla çalışır. TypeScript ve Python aynı sürümü kullanır. Hatalı kapsamı düzeltmeden tekrar açmayın.
2. [Örnek dağılım](usage.md#örnek-ekran-sonucu) testinde gerçek saat etrafındaki bir aralıkta iki bağımsız uygulama, dört tekrar edilen niyet ve 265 sentetik zarf kullanıldı. A’da 120 + 80 + 25, B’de 40 sağlayıcı kabulü, toplam 261 teslim ve dört bekleyen sonuç doğrulandı. Gündelik kullanım için [panel adımları](../../../runbooks/staff.md#m4e) ve [istemci](../../../integrations/v2.md) birlikte izlenir.
3. `pnpm drill:restore` ile v2 taslağı, kota revizyonu, şifreli kuyruk, anahtar engeli ve makbuz geri okundu. İkinci ürünün muhasebe girdileri imzalanan özetten önce yazılmalıdır. Bir koşuda güvenli okuma 470 ms, örnek fark penceresi 191 ms oldu. Testte eski bekleyen kayıt ve iki eksik karar bulundu. Gönderim kapalı kaldı. Bunlar üretim kurtarma hedefi değildir.
4. `pnpm bench:quota`, `pnpm bench:browser`, `pnpm bench:portal`, `pnpm catalog:preview`, `pnpm catalog:archive` ve `pnpm ses:drill` yerel kontrollerdir. Tarayıcı ve personel ölçümlerini [deneyim kaydında](experience.md) saklayın. Uzun dönem ve gerçek kullanıcı ölçümlerini bunlardan türetmeyin.
5. Temiz commit üzerinde `pnpm release:check` ile paket ve bozulma kontrollerini çalıştırın. [Şema sırası](../../../engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) güncel adayda servis 013 ve personel 004 gerektirir. M4e için 012 tarihsel geçişidir. [M4f uyumluluk provasında](../04f-fleet/step6.md) aday sürüm ve tüketici değişikliklerini izleyin. Uygulama ve e-posta rotası için ayrı onay, geçerli yedek, izole kurtarma ve [saha koşulları](#m4e-17--sürüm-ve-işletim-kararı) olmadan ürünü açmayın. Aksilikte [geri dönüş sırasını](#geri-dönüş-sırası) uygulayın. Otomatik yedekleme, GitHub ayarları, DNS ve canlı erişimler bu doğrulamanın dışındadır.

**26 Aralık 2026 · M4e-16.** İlk incelemede 15 entegrasyon belgesi güncellendi ve yayın, geri yükleme, alarm ile yük sınamaları güçlendirildi. `0910900` üzerinde `pnpm release:check` temiz paket ve 34 ret senaryosuyla geçti. Ardından raporlama modülünün kaybı da eklendi. [İstemci](../../../../test/integration.test.ts) taslak, önizleme, yayın ve yanlış yetkiyi mTLS üzerinden doğrular. [Kurtarma provası](../../../../scripts/restore.mjs) ayrı ürün için de imzalı özetle eşleşti. Güncel koşuda okuma 525 ms, fark penceresi 202 ms. Yerel 254 servis ve 7 ek test, portal ve 21 uyarı kuralı doğrulandı. [Yük verisi](../../../../scripts/messaging-data.mjs) 100 kapsamda 10.000’er iptal edilmiş zarf içerir. [Ölçüm](../../../../scripts/bench-messaging.mjs) için `pnpm bench:messaging` ile 20 okuyucu ve her senaryoda 1.000 çağrı kullanıldı. 10.000 yayımlanmış tasarımda ilk 50 için p50/p95/p99 187/264/306 ms, kapsam başına 10.000 kayıtlık yaklaşık 30 günlük kabul raporunda 132/164/180 ms. Tek kapsamda milyon satır, gerçek teslim defteri, tepe yük ve 24 saatlik ölçüm bu sonuca dahil değildir.

<a id="ikinci-inceleme-ve-teslim"></a>

### İkinci inceleme ve teslim

**26 Aralık 2026 · M4e-14, M4e-16, M4e-17 · Codex · `fe92c1e` sonrası.** Aynı yerel macOS arm64, Node 22.23.1, PostgreSQL 16.15, Docker ve Chromium ortamı kullanıldı.

- [Gönderim](../../../../src/messaging/submission.ts) ile [ölçümler](../../../../src/observability/metrics.ts) artık trafik sınıfını gönderenin adresinden bağımsız seçiyor. [Rapor testi](../../../../test/usage.test.ts) taşıma profili ve sınıf farklı olduğunda da sırayı ve toplamı doğrular. [15 belgenin](../../../integrations/README.md) ikinci incelemesinde gönderici seçimi, şablon yetkisi, dosya durumu, kurtarma ve hata yönetimi netleştirildi.
- [Kurtarma provasında](../../../../scripts/restore.mjs) imzalı v2 özeti ve şifreli, karantinadaki ek geri okundu. Güvenli okuma 439 ms, gözlenen fark penceresi 175 ms. Eski kuyruktaki bir iş ve iki eksik kontrol kararı nedeniyle gönderim kapalı kaldı. Bu süreler sentetik tek koşuya aittir.
- [Üç uygulamanın HAProxy ayarları](../../../../test/platform.test.ts) ağsız Docker içinde HAProxy 3.0.33 ile `haproxy -c` denetiminden geçti. [Linux doğrulaması](../../../../checks/host.sh) da bu örneği üretiyor. Bu Mac’te tam nftables, systemd ve OpenTofu denemesi yapılmadı. Gerçek VPN, DNS, sertifika ve tek ürünün durdurulup yeniden başlatılması sahada doğrulanmalı.
- `pnpm observe:check` ile iki işçi, ölçümler, izler, veritabanı, alarm ve toplayıcının geri gelmesi sınandı. `pnpm test:keycloak` yerel sanal WebAuthn ve erişim iptalini, `pnpm test:portal` rol ve dil ayrımını sınar. `pnpm test:amazon` benzetim kullanır. SES’e posta gönderilmedi.

[Ölçüm](../../../../scripts/bench-messaging.mjs) `pnpm bench:messaging` ile her senaryoda 20 eşzamanlı okuyucu ve 1.000 çağrı kullandı. [Karma veride](../../../../scripts/messaging-data.mjs) 100 kapsamda 10.000’er iptal edilmiş zarf vardı. Kapsamların yarısı yalnız şablonsuz gönderim içerdi. Kalanlarda şablonsuz gönderim ve 10 şablonun ikişer sürümü ile ikişer dili birlikte sayıldı.

| Sorgu | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Yayımlanmış 10.000 şablonun ilk 50 kaydı | 154 ms | 183 ms | 200 ms |
| Bir uygulamanın yaklaşık 30 günlük kabul raporu, 10.000 zarf | 134 ms | 172 ms | 190 ms |

Veri kümesinin tamamında bir milyon zarf vardı. Bu deney tek uygulamanın bir milyon kaydını, tam teslimat ve geri bildirim defterini veya 24 saatlik yükü ölçmez. Bağımsız geliştirici ve kullanıcı deneyi, hedef kapasite, saha yedeği, sağlayıcı ve ürün onayı bekleniyor.

**Geri dönüş.** [Geçiş sırasını](../../../engineering/delivery.md#m4e-17--upgrade-from-service-011-and-staff-004) izleyin. Tutarsızlıkta ilgili kabul ve gönderimi durdurun. M4f ile şema 013 uyumlu okuyucuları, taslakları, anahtarları, makbuzları ve iptal kayıtlarını koruyun. Yalıtılmış kopyada geri okuyup daha yeni olay ve kararlarla uzlaştırmadan teslimatı açmayın. Yönetim yayını onayı ürün yetkisi sağlamaz.

### Entegrasyon rehberlerinin doğrulanması

27 Aralık 2026 · Codex · M4e-16 · `0a22647` sonrası. [Ortak rehber](../../../integrations/README.md) ve doğrudan başvuruları [kimlik bağlama](../../../../src/access/binding.ts), [içerik](../../../../src/messaging/content.ts), [makbuz ve iptal](../../../../src/messaging/submission.ts), [temizlik](../../../../src/storage/retention.ts) ve [ölçümler](../../../../src/observability/metrics.ts) ile karşılaştırıldı. Örneklerin [OpenAPI denetimi](../../../../checks/contract.py) ve [yerel mTLS testi](../../../../test/integration.test.ts) çok dilli yayın, alternatif dil, kapatma, görünür kopyalar ve kabul öncesi iptal engelini kapsar.

macOS, Node 22, PostgreSQL 16, sentetik sağlayıcı. `pnpm verify`, `pnpm test:integration` (güncel koşuda 5 test), `pnpm test:portal` ve `pnpm test:staff` geçti. Yerel eski katalog örneği de iki dilde ikinci sürümü keşfetti. Servis ve şema değişmedi. Geri dönüş bu belge ve kontrol değişikliğini geri almaktır. Ürün ortamı, yük, uzun süreli çalışma ve canlı teslimat kanıtları ayrı kalır.

### Rehber ve bağlantı incelemesi

27 Aralık 2026 · Codex · M4e-16 · `development` · `b18a99d` sonrası. [Entegrasyon dizinindeki](../../../integrations/README.md) 15 rehber ve doğrudan başvurulan 12 belge, sözleşme, uygulama ve testlerle karşılaştırıldı. [API özeti](../../../application-api.md) ve ikinci düzey başvurulardaki ilgili işlemler de denetlendi.

| Alan | Düzeltme ve doğrulama |
| --- | --- |
| Ağ ve izinler | [Keşif aracının](../../../../scripts/integration/check.ts) çıktısı, [panel denetimi](../04d-application-access/qualification.md), [stüdyo dosyaları](../../../runbooks/staff.md) ve üretime açma ayrı anlatıldı. [Sözleşme üreticisi](../../../../scripts/v2-contract.mjs) işlem hakkını standart açıklamaya yazar. [Belge denetimi](../../../../checks/contract.py) bölüm bağlantılarını, iki tablodaki 13 işlemi, izinleri ve örnek yanıtları doğrular. |
| Şablon ve gönderim | [mTLS testi](../../../../test/integration.test.ts) üç doğrudan gönderim örneğini, isteğe bağlı alanı iki dilde, taslak ve etkin sürüm farkını, yönetim komutunun tekrarını ve yanlış alıcı sayısıyla makbuz kontrolünü çalıştırır. [Yerel örnekte](../../../../scripts/example.mjs) tekilleştirme anahtarı dış referansa yazılmaz. |
| Kurtarma ve izleme | [İşletim](../../../integrations/operations.md) gövde saklama süresiyle gönderim süresini ayırır. [Akış kurtarma](../../../integrations/events.md) örneği makbuzla eşleşir. [Alarm açıklamaları](../../../runbooks/observability.md#templatefailure) güncel ölçüm ve geçmiş kayıt ayrımını içerir. |

Yerel macOS, Node 22.23.1, Python 3.12, Docker PostgreSQL 16, Chromium ve sentetik teslimat. `pnpm verify` 270 servis ve 7 yardımcı testle, `pnpm test:integration` 7 testle geçti. `pnpm docs:change` hem `b18a99d` hem de yerel `origin/main` karşısında geçti. `pnpm demo:ui` ile iki kimliğin keşfi, teslimat, zamanlanmış iptal, şablon yaşam döngüsü ve yanıt şemaları denendi. `pnpm test:console` 320, 390 ve 1440 pikselde, `pnpm test:portal` altı rol ve iki dilde geçti. `pnpm observe:rules` ve `pnpm drill:restore` başarılı. Yalıtılmış provada v2 kayıtları doğrulandı ve gönderim kapalı kaldı.

**Kapsam ve geri dönüş.** Gerçek ürün ağı, sağlayıcı uygunluğu, bağımsız tüketici kurtarması, uzun yük ve üretim onayı ayrı kalır. Servis davranışı, izinler ve veri şeması değişmedi. Gerekirse rehber, üretici, üretilmiş sözleşme, örnek, kontroller ve alarm açıklamasını aynı değişiklikle geri alın. Kural metnini geri yüklerken `pnpm observe:rules` çalıştırın.
