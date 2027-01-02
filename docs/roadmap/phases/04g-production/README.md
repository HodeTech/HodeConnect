# M4g · Production Readiness ve Bağımsız Servis İşletimi

1 Ocak 2027 · **[12/12 yerel geliştirme doğrulandı](implementation.md) · Saha kabulü açık** · [Karar 0026](../../../decisions/0026-independent-operation.md) · [Yerleşim ve kapasite](../04d-application-access/two-host.md) · [T118–129](../../acceptance.md#m4g) · [İş sırası](../../README.md#sıradaki-işler)

**Hedef.** İki yeni ve yalnız HodeConnect’e ayrılmış CX23 üzerinde sıfır bağlı uygulamayla üretime çıkabilmek. Yönetici panele girer, veri ve servis sağlığını görür, kesintiden dönebilir. Bir ürünü daha sonra aynı sürüme ekler, ayrı sınar ve yetkilendirir. İlk kurulum eski makinelerden bağımsızdır. Saha işlemi, gerçek alıcıya gönderim ve satın alma bu planla onaylanmaz.

[PR #11 inceleme kaydı](implementation.md#pr-11) · [Bulgu ve kararlar](review.md) · [Sonar takibi](review.md#sonarcloud--c3234d9) · Kurulumda [yeni Keycloak dosya konumunu](hosts.md) kullanın. Süreç kapanışında T119 kontrolünü tekrarlayın.

## Hangi durumda ne hazır?

| Aşama | Görülebilir sonuç | Açılmayan yetki |
| --- | --- | --- |
| Yerel aday | Temiz derleme, yalıtılmış yerel Linux kontrolü, iki sentetik kapsam, geri dönüş kanıtı | Production erişimi |
| İmzalı kapalı yayın | Onaylı sürüm A’da, B bağımsız çalışıyor. Personel VPN’i ve panel doğrulandı. Gözlem sürüyor. | Ürün, gerçek gönderim, kabul beyanı |
| **Platform kabul edildi** | T117 ve T118–128 geçti. Üç servis yöneticisi hazır, imzalı envanter boş, gerçek alarm ve geri yükleme sınandı. | Sağlayıcı yeterliliği, herhangi bir müşteri trafiği |
| **İşlemsel e-posta hazır** | T129 ilk sağlayıcı için geçti. Platformun kendi denemesi uzlaştırıldı. Envanter tekrar boş. M4g kapanabilir. | Herhangi bir ürüne erişim, ikinci sağlayıcı veya ticari gönderim |
| Ürün bağlı, gönderim kapalı | Daha sonra ilgili ürün ve ortamın sürümü, ağı, kimliği, sağlayıcı kaydı ve `KUR` kararı doğrulandı | Gerçek ürün gönderimi |
| Ürün canlı | M4 ve ilgili yetenek kanıtı, ürün sahibi ve yayın sahibinin ayrı kararı, ölçülmüş kontrollü teslimat | Diğer ürünler, profiller ve ek yetenekler |

Hiçbir satır bir sonrakini otomatik başlatmaz. Sağlayıcı onayı beklerken platform yayında kalabilir. T129 eksikken M4g ve gerçek posta hazırlığı açık görünür. T129 bir ürüne ait alan adı, kuyruk veya kullanıcıya bağımlı olamaz. İkinci sağlayıcı ve ticari akış kendi kabulünü bekler.

## İş listesi

2 Ocak 2027 · M4g-06 ve M4g-09 için [bağımsız alarm ve sınırlı HTTPS](../../../decisions/0027-pair-alerts.md). Alarm hesabı, yalnız onaylı hedef, kayıp sinyal ve düzelme deneyleri T123 ile T126 kapsamında izlenir. [İnceleme sonrası kayıt](implementation.md#m4g-06-ve-m4g-09--bağımsız-alarm) gecikmeli uyarıların sırasını, eşzamanlı bağlantı hatalarını, gövde boyutu kontrolünü ve kapalı kurulumun sınırlarını kapsar. Gerçek sunucu bağlantısı ve nöbetçiye zamanında ulaşma kabulü açık.

| Kimlik | Durum | Sorumlu ve teslim | Kabul | Kayıt |
| --- | --- | --- | --- | --- |
| M4g-01 | local | Platform ve güvenlik. Boş envanter, yayın ve yetki sınırı, bağımlılık ve risk kararı | T118 | [Durum ve yetkiler](implementation.md) |
| M4g-02 | local | Backend. Sürekli API, worker ve intake yönetimi, görev yalıtımı ve güvenli kapanış | T119 | [Servis yaşam döngüsü](runtime.md) |
| M4g-03 | local | Platform. Mevcut imaja kapsam ekleme, güncelleme, iptal ve çıkarma | T120 | [Envanter değişikliği](runtime.md) |
| M4g-04 | local | Panel ve UX. Boş başlangıç, hazırlık, yönlendirmeli kurulum ve kurtarılabilir işlemler | T121 | [Yönetici deneyimi](runtime.md) |
| M4g-05 | local | Altyapı. M4d-14 iki sunuculu OpenTofu çıktısını işletim servislerine bağlama ve yeniden kurma | T117, T122 | [Kurulum](hosts.md) |
| M4g-06 | local | Ağ ve güvenlik. Makine ve anahtar ayrımı, sertifika bakımında imza duruşu, VPN, özel DNS, HAProxy, IPv6 çıkış rotaları, Keycloak, OpenBao ve erişim iptali | T123 | [Erişim](hosts.md) |
| M4g-07 | local | Veri ve operasyon. İki PostgreSQL, otomatik arşiv, çevrimdışı kopya ve bağımsız dönüş | T124 | [Veri sürekliliği](hosts.md) |
| M4g-08 | local | Güvenlik ve operasyon. Sertifika, dizin, sağlayıcı kaydı, oturum ve izin yenileme | T125 | [Sürekli yetki](operations.md) |
| M4g-09 | local | Operasyon. Üretim izleme, Grafana panolarının birlikte kurulumu ve süre sınırlı çevrimdışı sorgu ölçümü, dış alarm, bağımsız yaşam sinyali ve müdahale | T126 | [İzleme](operations.md) · [Özet ve ayrıntılar](2027-01-02-m4g-09.md) |
| M4g-10 | local | Yayın sahibi. [Alarm profiliyle boş kurulum](qualification.md#alarm-profiliyle-ilk-kurulum). CI içinde yalıtılmış BuildKit ile paket karşılaştırması, imzalı ilk kurulum, tekrar yayın, sürüm gözlemi ve geri dönüş | T127 | [Yayın denetimleri ve inceleme](review.md) · [İmzalı boş başlangıç ve CI kanıtı](2027-01-02-m4g-10.md) · [Yayın komutu](2027-01-02-m4g-10-cli.md) |
| M4g-11 | local | Performans ve operasyon. Kapasite, kesinti, kurtarma, hedefte panel ve boş platform kabulü | T128 | [Deneyler](qualification.md) |
| M4g-12 | local | Sağlayıcı ve operasyon. Süreli taşıma deneyi, kanıt, kapatma ve ürünlere teslim formu | T129 | [Sağlayıcı kabulü](qualification.md) |

## Dört geliştirme adımı

1. **01–04 · Ürünsüz çalışma ve yönetim.** Önce imzalı durum modeli, sonra servisler, değişikliklerin uygulanması ve yönetim ekranını birlikte teslim et. Aynı imajla 0 → 1 → 2 → 1 → 0 sentetik kapsam ve kesintili geçişler geçmeli. Henüz ücretli kaynak gerekmez.
2. **05–07 · Tekrarlanabilir kurulum.** [M4d-14](../04d-application-access/two-host.md) fiziksel yerleşim ve T117’nin kaynak kaydıdır. Altyapı tanımlarını bir kez geliştir. Bu adımda işletim servislerini, kimlikleri, yedekleri ve hata senaryolarını aynı tanımlarla kur. Önce sahte sağlayıcı ve yalıtılmış Linux deneyi yap. Hazır iki sunucuya bu aşamada dokunma.
3. **08–10 · Kesintisiz işletim hazırlığı.** Yenileme, izleme, alarm ve yayın araçlarını aynı ortamda sınayarak sürüm adayını üret. İmzalı kurulumun durum geçişlerini yerelde sına. Üretim imzasını kullanma.
4. **11–12 · Saha kabulü.** Deney araçları ve teslim kayıtlarını tamamla. Ayrı kapasite provası iptal edildi. Yerel sentetik kontrollerden sonra, yalnız yeni onayla yeni üretim hedefinde kurulum, ayrı yayın imzası, hizmet doğrulaması ve son olarak izinli sağlayıcı deneyi. Her gerçek ürün bundan sonra ayrı bir iş.

Her adımda görev kimliğiyle kod, test ve belgeyi birlikte kaydet. İlk incelemede doğrulanan bulguları düzelt, ikinci bağımsız incelemede sonuçları ve bitişik süreçleri tekrar sına. Özellikle yetki ayrımı, veri tutarlılığı, performans, kullanıcı hatası ve geri dönüşü değerlendir. Otomatik inceleme ve saha onayını ayrı kaydet. [Değişiklik şablonu](../../../engineering/change-template.md) ve [kontroller](../../../engineering/delivery.md#reproducible-checks) her teslim için geçerli.

## Başlama ve durma koşulları

- Yerel geliştirme mevcut birleşmiş kod ve sentetik ortamla başlayabilir. [M0-02…04](../00-scope/README.md) kapsamındaki **platform** kararları üretim kabulünden önce tamamlanır. Ücretli işten önce aylık toplam, geri yükleme bütçesi, veri yazmadan önce konum, süre, silme, şifreleme ve sorumlular, yayından önce hizmet hedefi, müdahale ve yedek sorumluluk onaylanır. Tek yetkilinin yokluğunda neyin duracağı kaydedilir.
- M4d-14/T117 kanıtını aynı kurulumda bir kez topla ve iki kayda bağla. M4d’nin tamamı, M0-01 ürün sahibi, M4f’nin iki ürün CI’ı ve M4 canlı geçişi M4g giriş koşulu olmaz. Mevcut M2, M2b, M3, M4c, M4d ve M4f kontrollerinin uygulanabilir teknik koşulları bu hedefte tekrar sınanır. Önceki fazlar kendiliğinden kapanmaz.
- [Ürün sorumlulukları](../../../engineering/product-architecture.md), [entegrasyon sözleşmesi](../../../integrations/README.md), [olay kurtarma](../../../integrations/events.md) ve [ürün kurulum kararı](../../../runbooks/product-release.md) korunur. İş kuralı, içerik incelemesi, alıcı tercihi, ürün özelinde doğrulama, SMS, gelen posta, otomatik devralma ve müşteri taşıma kapsam dışı.
- **Kabul kaydı** her T numarası için tarih, sorumlu, inceleyen, ortam, imaj ve yapılandırma özeti, beklenen ve gözlenen sonuç, kanıt bağlantısı, geçerlilik ve geri dönüş bilgisi içerir. Kapalı kanıttan yalnız hassas olmayan özeti depoya koy. Kanıt yoksa bekleyen işi, sahibini ve yeniden sınama koşulunu açık bırak.

## Hangi karar ne zaman gerekiyor?

| Karar | Sorumlu | En geç | Açık kalırsa |
| --- | --- | --- | --- |
| Ölçülecek pik, gecikme, kesinti ve kapasite hedefi | Platform ve işletmeci | Ürün trafiği açılmadan önce | Deney keşif amaçlı kalır. |
| İki makine, Backup, dış alarm ve geçici kurtarma kapasitesi | İşletmeci ve finans | Kaynak açılmadan önce | Yerel ve sahte sağlayıcı deneyleri sürer. |
| Veri bölgesi, kayıt türü, günlük ve yedek saklama, silme ve erişim | Veri sorumlusu ve güvenlik | İlk operasyonel veri yazılmadan önce | Gerçek kimlik ve içerik kullanılmaz. |
| Nöbet kanalı, asıl ve yedek sorumluluk, tek yetkili yokluğunda kurtarma | Operasyon ve işletmeci | Yayın imzasından önce | Sürekli işletim kabul edilmez. Yetki paylaşımı kendiliğinden yapılmaz. |
| İmzalı aday, inceleme, dış geri yükleme ve yayın penceresi | Yayın sahibi | Hedefe yüklemeden önce | Uygulama kurulumu başlamaz. |
| Ayrı hesap, alan, iletişim ve yanıt politikası, deneme alıcısı, tutar ve süre | Hesap, alan ve yayın sahipleri | Sağlayıcıya bağlanmadan önce | Platform kapalı gönderimle kalır. T129 açık. |

## İnceleme ve devir

[Uygulama kaydı](implementation.md) dört geliştirme adımını, her adım için iki ayrı otomatik inceleme turunu ve doğrulanan düzeltmeleri içerir. [Kabul kaydında](../../acceptance.md#m4g) yerel sonuçlar ve açık saha kanıtları ayrı izlenir. Yönetim ekranı, ilk sağlayıcı ve ürün trafiği birbirinden bağımsız karar gerektirir.

İlk işlem, onaylı kaynak ve veri kararlarıyla iki hazır CX23'ü salt okunur karşılaştırmaktır. [Kurulum](hosts.md), [işletim](operations.md) ve [yayın](qualification.md) sırasını izle. Yeniden kurulum, ek kaynak, otomatik yayın veya gerçek gönderim başlatılmadı. Ayrı uzun prova iptal edildi.
