# M4d-14 · İki özel CX23 ile ilk kurulum

31 Aralık 2026 · **Planlandı** · Platform ve operasyon · [Karar 0025 ve mimari](../../../decisions/0025-two-cx23.md) · [Kabul](../../acceptance.md#iki-özel-cx23) · [Yayın prosedürü](../../../engineering/delivery.md#manual-management-publication)

İki temiz makine, tek üretim projesi, yeni güven kökü ve boş veritabanları. Mevcut bir kurulum, başka bir projenin ağı veya ortak CX33 kullanılmaz. Eski anahtar, kullanıcı, sertifika, kurulum defteri veya uygulama verisi içeri alınmaz. Bu plan mevcut kaynaklarda değişiklik yapmaz. Altyapı kodu, saha kurulumu ve gerçek teslimat onayları açık.

## Kaynak ve maliyet

| Sunucu | Servisler | İlk ölçüm için bellek bütçesi |
| --- | --- | --- |
| A · Uygulama | WireGuard, özel DNS, HAProxy, panel, eşitleme ve denetim, REST v2, gönderim, geri bildirim, PostgreSQL 16 ve kalıcı kuyruk | Sistem ve ağ 650 MiB, PostgreSQL 850 MiB, panel ve çalışma süreçleri 1.300 MiB, bakım 300 MiB. Toplam 3.100 MiB. |
| B · Kimlik ve işletim | Keycloak, kendi PostgreSQL 16 örneği, iç HTTPS, OpenBao, özel sertifika hizmeti, izleme, alarm, şifreli arşiv ve yetki yenileme | Sistem ve ağ 600 MiB, Keycloak ve verisi 1.300 MiB, kasa 420 MiB, izleme ve yenileme 450 MiB, arşiv 240 MiB. Toplam 3.010 MiB. |

Bütçeler başlangıç tahminidir. Kullanılabilir RAM’i iki makinede ayrı ölçün. İki sunucuda da 40 GB disk işletim sistemi, güncelleme, günlük, veri ve geçici alan dahil toplam kapasitedir. B’de sınırlı saklama ile başlayın. Yük deneyi olmadan tam gözlem yığınının veya belirli sayıda ürünün sığacağını varsaymayın.

**Helsinki maliyet örneği.** [CX23](https://www.hetzner.com/cloud/cost-optimized/) başına 2 paylaşımlı vCPU, 4 GB RAM, 40 GB NVMe. [Finlandiya birim fiyatı](https://northflank.com/blog/hetzner-cloud-server-price-increases) 5,49 €, [IPv4](https://docs.hetzner.com/cloud/servers/primary-ips/overview/) 0,50 €, [Backup](https://docs.hetzner.com/cloud/billing/faq/) makine bedelinin %20’si varsayıldı. Her makine bağımsız yönetim VPN’i için bir genel IPv4 alır. Yuvarlama toplam üzerinden yapılır.

| Kurulum | VM ve IPv4 / ay | Backup / ay | Toplam / ay |
| --- | ---: | ---: | ---: |
| İki CX23, yedeksiz karşılaştırma | 11,98 € | 0 € | 11,98 € |
| **İki CX23, ikisi de yedekli** | 11,98 € | 2,20 € | **14,18 €** |
| Üç CX23, üçü de yedekli | 17,97 € | 3,29 € | 21,26 € |

Tutarlar KDV, mevcut kaynaklar, geçici prova kapasitesi, ek depolama, ücretli trafik, dış alarm ve e-posta sağlayıcısı giderlerini içermez. Hesap teklifi alınmadı. Siparişten önce stok, aylık sınır, vergi ve iki Backup ücretini doğrulayın. Hesapta yalnız iki boş yer varsa iki kalıcı makine bu yerleri doldurur. Kurtarma denemesinde ek sunucu gerektiğinde kota ve maliyeti önceden çözün. Canlı makinenin üzerine kurulum yaparak yer açmayın.

## Ağ ve güven sınırları

A ve B aynı özel ağda, mümkünse [Spread yerleşim grubunda](https://docs.hetzner.com/cloud/placement-groups/faq/) farklı fiziksel makinelerde çalışır. [Özel ağ](https://docs.hetzner.com/cloud/networks/faq/) trafiği kendiliğinden şifrelenmez. [Cloud Firewall](https://docs.hetzner.com/cloud/firewalls/faq/) özel ağ trafiğini süzmez. Her iki makinede kaynak, arayüz, hedef ve servis bazlı yerel kurallar, WireGuard ve hizmete özel TLS doğrulaması kullanın. Kamuya açık HTTP, HTTPS, SSH, veritabanı, kasa ve ölçüm dinleyicisi yok.

| Kaynak → hedef | İzin | Sınır |
| --- | --- | --- |
| Yönetici → A ve B | Ayrı yönetim VPN eşleri, UDP 51823, tünel içinde SSH | Makineye özgü anahtarlar. A kapalıyken doğrudan B yönetilebilmeli. |
| Personel → A | UDP 51820, tünelde özel DNS ve HTTPS | HAProxy paneli A’ya ve yalnız izinli OIDC yollarını B’ye yönlendirir. OIDC, geçiş anahtarı ve panel rolü ayrı denetlenir. |
| Ürün → A | Yalnız kapalı ürün kurulumuyla UDP 51821, tünelde atanmış özel ad ve HTTPS | Uygulama başına eş, uçtan uca mTLS ve işlem anahtarları. Personel ve diğer ürünlere yönlendirme yok. |
| A ↔ B | Özel ağ arayüzünde iki sabit eş arasında UDP 51822 | Tünelde A’dan B’ye kimlik, kısıtlı sertifika, süreli iş yükü kimliği ve arşiv. B’den A’ya yalnız izinli ölçüm, sınırlandırılmış karar teslimi ve ayrı şifreli arşiv. |
| A ve B → dış hizmetler | İzinli DNS, zaman eşitleme, bakım kaynakları, gerekli sağlayıcı ve alarm hedefleri | İki makinede ayrı, hizmet kimliğine ve hedefe göre sınırlı çıkış planlayın. Hedef sertifikasını istemci doğrular. A’nın sağlayıcı erişimi B üzerinden geçmez. Genel vekil veya ağlar arası geçiş yok. B kendi başlangıcında A’ya bağımlı olamaz. |

**İlk açılış bağımlılıkları.** İki makinenin temel saat, ağ ve kurtarma erişimini kasa, VPN içi uygulama DNS’i ve OIDC’den bağımsız hazırlayın. İlk güven kökü ile yayın ve kurtarma anahtarları ayrı amaçlar içindir. Kök özel anahtarı sunucuya yüklemeyin. B’de kasayı ve sınırlı ara otoriteyi kurun. Kasa kapalıyken yerel yönetimden açılışı sınayın. Yönetici oturumu, ürün iş yükü ve yeni yayın için ayrı güven kararları kullanın.

**Bağımlılık testi.** İzinli hedefleri içeren temiz envanteri doğrulayın. İki sunucu, işletmecinin yönetim cihazı ve onaylı dış hizmetler dışında ağ erişimi vermeden soğuk açılışı sınayın. B kapandığında A’daki bağımsız alarm yolu çalışmalı. Gönderim için süreli yetkiler yenilenemiyorsa yeni denemeler durmalı. A kapandığında B alarm verebilmeli ve kurtarma arşivine erişim sürmeli. İki sunucuyu birlikte izlemek için dışarıda, posta akışından bağımsız bir sağlık sinyali alıcısı belirleyin. Harici alarm hizmeti ve bedeli henüz seçilmedi.

## Uygulama ve doğrulama planı

Bu sıra hedef bileşenleri gösterir. [M4g saha sırası](../04g-production/qualification.md) uyarınca ek prova makinesi ayrılmaz. 1–2 yalnız yeni saha onayıyla mevcut iki temiz üretim makinesine uygulanır. Yıkıcı deneyleri üretime taşıma.

| Sıra | Sorumlu ve kapsam | Tamamlanma kanıtı |
| --- | --- | --- |
| 1 | **Platform · M4d-04, 14.** İki temiz işletim sistemi imajı için ayrı OpenTofu tanımı, toplam maliyet kararı, ağ, iki firewall, makine kimlikleri, disk korumaları, Backup ve hizmet tanımları. | Sahte sağlayıcıyla iki VM, aynı özel ağ, sınırlı çıkış, yalıtılmış durum dosyası. Saha planında yalnız onaylı yeni kaynaklar. Kurulum sonrasında ikinci plan boş. |
| 2 | **Operasyon · M4d-05, 06, 12.** B’nin kasa, dizin, sertifika, bağımsız alarm ve arşiv hizmetlerini, ardından A’nın yönlendirme, PostgreSQL ve yedekleme hizmetlerini kurun. | İki makinenin yeniden başlatılması, kasa açma, sertifika devri, izin iptali, yedek geri okuma ve alarmın diğer makine kapalıyken ulaşması. |
| 3 | **Platform · M4g-08…11.** Önce yerel sentetik [yük, kesinti ve kurtarma](../04g-production/qualification.md) kontrolleri. Ardından temiz üretim hedefinde CI, Sonar, imza, doğrulanmış yedek, boş kapsam ve gözetmenlerle platform yayını. | İki makine, üç rol yöneticisi, sıfır ürün, gerçek VPN üzerinden en az 900 saniye gözlem, yönetici erişimi ve kapalı ürün ağı. T117 saha kanıtı. |
| 4 | **Sağlayıcı ve operasyon · M4g-12.** Platform kabulünün ardından ayrı izinli, geçici test kapsamı. | [T129](../../acceptance.md#m4g) gerçek teslimat ve maliyet kanıtı, uzlaştırma ve boş duruma dönüş. |
| 5 | **Ürün ve platform · M4f, M4.** M4g’den sonra her ürünün kendi [CI sonucunu](../../../integrations/compatibility.md), ağını, kimliğini, sağlayıcısını ve kapalı kurulum kararını doğrulayın. | Gönderimsiz kontrol, mTLS, 900 saniye gözlem, iptal ve geri dönüş. Gerçek ürün gönderimi için ayrıca ürün ve yayın sorumlusu kararı gerekir. |

**Kodda gereken çalışmalar.** [Tek VM modülü](../../../../infra/single/main.tf) yeni sunucuda snapshot ister. [Dört VM modülü](../../../../infra/hetzner/main.tf) burada kullanılmaz. [Envanter](../../../../src/platform/plan.ts), [ağ kuralları](../../../../infra/host/hc.nft) ve kurulum kontrolleri için iki makine, özel tünel uçları, tek ağ, makineye özel sınırlı çıkış hizmetleri ve iki yönlü arşiv akışlarını modelleyin. Genel adrese bağlı `link` ve `egress` varsayımlarını özel ağa aynı biçimde uygulamayın. Ayrı ağ ad alanı ve yerel çıkış aracısı için hedef izinlerini, sağlayıcı istemcilerinin bu yolu kullandığını ve doğrudan çıkışın kapalı olduğunu sınayın. [İşletim denetleyicisi](../../../../scripts/pull.mjs) gözlemleri gerçek servislerden toplamalı. [İmza aracı](../../../../scripts/manual.mjs) ve [kurulum defteri](../../../../scripts/deploy.mjs) ilk ürün kararı için gözlenmiş yönetim yayını gerektirir. Bu sınır mevcut araçlara aittir. [M4g-10](../04g-production/qualification.md) için ayrı karar türünü ve kapalı kurulum yolunu aynı güncel paketle sınayın.

**Otomasyon.** [Sağlayıcı gözlemi](../../../runbooks/product-release.md#etkin-kaydı-yenileme) en çok 300 saniye, gönderim izni en çok iki dakika, geri bildirim sağlık kaydı en çok 30 saniye eskidir. B’de gözlem ve denetimi, A’da doğrulama ve uygulamayı ayrı hizmet kimliklerine bağlayın. İmzaları ve bağımsız karar geçmişini aynı tek hizmete vermeyin. İşletmecinin cihazı kapalıyken izinli AWS oturumu, DNS kanıtı, sertifika, imzalı kayıt ve gönderim izni yenilenmelidir. Hak değişikliği veya ilk yetki verme bu yolun dışındadır. Yenileme kesildiğinde yeni aktarım durmalı, sonuç ve geri bildirim uzlaştırılmalıdır. B’nin arızasını A’dan veya dışarıdan, A’nın arızasını B’den izleyin.


## Yedekleme ve kurtarma

1. **Makine yedeği.** İki sunucu için [Hetzner Backup](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/) önerilir. Günlük disk kopyaları için sunucu başına yedi yuva bulunur. Sunucuyla birlikte silinirler. Bağlı Volume’lar dahil değildir. Çalışırken alınan görüntünün veri tutarlılığı garanti edilmez. Aynı konumda saklanan bu kopyalarda sistem kimlikleri de bulunabileceğinden proje erişimlerini sınırlandırın.
2. **A’dan B’ye.** [PostgreSQL 16 fiziksel taban yedeği ve sürekli WAL arşivi](https://www.postgresql.org/docs/16/continuous-archiving.html) ile belirli bir ana dönüş planlayın. Başlangıç hedefi haftalık taban, en az iki geçerli taban ve en eskisinden beri eksiksiz WAL. Yayın öncesi ve sonrası ayrıca doğrulanmış dönüş noktası alın. Yedekleri kaynakta şifreleyin. Üretim yazıcısı eski yedekleri silememeli.
3. **B’den A’ya.** Keycloak PostgreSQL’i için ayrı taban ve WAL, OpenBao için kullanılan depolama yönteminin desteklediği tutarlı yedek, ayrıca denetim kayıtları ve yapılandırmalar. Kritik değişiklikten sonra yeni kopya alın. A’nın okuyamadığı ayrı şifreli, yalnız eklemeye açık depoda tutun. B’den A’ya kasa açma anahtarı veya açık özel anahtar taşımayın.
4. **İki makinenin dışına.** İşletmeci, ilk açılışta, her kritik değişiklikten sonra ve önerilen haftalık aralıkta başka konumdaki şifreli çevrimdışı kopyayı doğrular. Kurtarma için gerekli anahtarlar arşivden ayrı saklanır. Bu kopyanın yaşını ayrıca raporlayın. Proje veya bölge kaybında son doğrulanmış dış kopyadan sonraki kayıtlar kaybolabilir.
5. **Kapasite ve saklama.** A ve B’de iki taban, WAL, günlükler, ölçümler, uygulama verisi ve geçici yedek alanını gerçek sıkıştırılmış boyutlarla hesaplayın. Arşiv gecikmesi, kesilen zincir, başarısız geri okuma ve tahmini dolma zamanı için uyarı kurun. %70 disk kullanımında büyümeyi inceleyin, %85’te acil müdahale edin. Gereken WAL veya tek kurtarma kopyası silinmez. Saklama, silme, konum ve maliyet kararını M0-02…04 kapsamında kaydedin.

**Kurtarma deneyi.** Temiz ve dış bağlantıları kapalı hedefte makine yedeğini ayrıca, PostgreSQL’i belirli bir ana ayrıca geri yükleyin. A için [bekleyen işlemleri ve iptalleri](../../../runbooks/recovery.md#controlled-restore-for-m2-09-and-m4-03) doğrulayın. B için kasayı bağımsız açın, dizini, erişim iptallerini ve sertifika kayıtlarını karşılaştırın. Güncel oturum veya yetkiyi yedekten varsaymayın. [Personel kilidini](../../../runbooks/recovery.md#staff-recovery-lock) ve tek yazıcı koşulunu koruyun. Sağlayıcıya aktarılmış olabilecek belirsiz iletileri yeniden göndermeyin. Hata halinde kapalı kalın, kanıtları koruyun, temiz bir hedefte yeniden deneyin.

**İşletmeciye önerilen hedefler.** Tek makine kaybında PostgreSQL için en çok 5 dakikalık veri kaybı penceresi, güvenli yalıtılmış okuma için 15 dakika, kontrollü hizmete dönüş için 60 dakika. Makine temin süresini de ölçün. Bunlar kanıtlanmış SLA değildir. Kasa, anahtar ve izin değişikliklerinde dış kayıtla uzlaştırılmamış fark kalmamalıdır. İki makinenin birlikte kaybı için ayrı kayıp ve kurtarma hedefi belirleyin. Tamamlanmayan uzlaştırmayı süre hedefi uğruna atlamayın.

## İki makine yeterli mi?

- Ayrı ve yalıtılmış eş boyutlu deneyde iki sentetik kapsamla başlayın. [M4f ölçümüne](../04f-fleet/step1.md) uygun şekilde 2, 5 ve 10 kapsamı ayrı deneyin. Satın alınan iki makineyi eşzamanlı test ve üretim hedefi olarak kullanmayın. Yalnız iki sunuculuk kota varsa önce ayrı test projesinde aynı boyutlarla deneyin. Kanıtları aldıktan sonra test kaynaklarını kapatma kararı ve stok denetimiyle üretim için iki temiz makine ayırın. Yeniden sipariş ve geçici kapasite maliyetini ayrıca değerlendirin.
- [Bağlantı bütçesi](../../../../src/platform/resources.ts) API + işçi + olay alıcı başına en çok 8 uygulama ve 6 tanılama bağlantısıdır. İki kapsamda 28 bağlantıya ayrıca panel, eşitleme, arşiv, yedekleme ve bakım payı eklenir. Hedef kapsam sayısında iki kat pik yük, TLS, panel, gerçek servis yapısı, sentetik teslimat, geri bildirim ve yedek eşzamanlı sınanır. Kabul p95 ≤250 ms, p99 ≤750 ms, geri bildirim p95 ≤60 saniye. Bellek tükenmesi, açıklanamayan kayıp ve yinelenen teslimat olmamalı.
- İki yoğun dönemde 15 dakika CPU >%75, kullanılabilir bellek <%20 veya gecikme hedefi aşımı inceleme başlatır. Önce sorgu, süreç, bağlantı, disk ve sağlayıcı beklemelerini ayırın. 40 GB disk yetersizse önce yedek ve depolama kapasitesini ele alın.
- **Üçüncü özel CX23** ancak ölçümle seçilir. A kaynak sıkıntısı yaşıyorsa uygulama veritabanını ayrı sunucuya taşıma seçeneğini, B’de kasa yalıtımı veya kaynak sınırı sorunluysa izleme ve arşivi ayırmayı değerlendirin. Kurtarma süresi sağlanamıyorsa öncelik yedek çalışma kapasitesidir. Bir makineyi aynı anda bu üç ihtiyaca tahsis etmeyin.

**Doğrulama sınırı.** Bu kayıt bir plan incelemesidir. [Plan testleri](../../../../test/platform.test.ts), [kurulum provası](../../../../scripts/deploy-check.mjs) ve [ağ testleri](../../../../scripts/product-network.test.mjs) yeni yerleşimle genişletilmelidir. Ücretli kaynak açılmadı, sunucuya erişilmedi. Plan geri çekilirse otomatik uygulama yapılmaz. Kurulum sırasında sorun çıkarsa yeni erişim ve gönderim kapalı tutulur, bağımsız konsol ve yedekler korunur. Silme veya yeniden kurma ayrı karar gerektirir.

**M4d-14 · 1 Ocak 2027.** [M4g kurulum kaydı](../04g-production/hosts.md) ve [çift kökü](../../../../infra/pair/main.tf) T117’nin yerel kısmını başlattı. Hedefte iki ayrı makine kanıtı bekleniyor.
