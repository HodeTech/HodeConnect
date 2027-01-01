# Özel bağlantı ve iş yükü kimliği

**31 Aralık 2026 · [İki özel CX23 ile ilk kurulum](two-host.md)** güncel üretim planıdır. Aşağıdaki kayıtlar kendi tarihlerindeki çalışmalar içindir. Yeni ortamda eski sunucu, veri, kimlik veya ortak servis kullanılmaz.

M4d-04, M4d-05, M4d-06, M4d-12 · T01, T09, T12, T16, T19, T40, T52–54, T60. 25 Aralık 2026 · Yerel profil ve saha kurulum sırası. [M4c dağıtım sözleşmesi](../04c-platform/delivery.md), [özel çalışma kılavuzu](../../../runbooks/private.md) ve [karar 0016](../../../decisions/0016-application-access.md) birlikte uygulanır. Buradaki süreler saha için sınanacak tasarım hedefleridir.

## M4d-04 · Tek sunucuyla üretime başlangıç

25 Aralık 2026 · M4d-04, M4d-12 · `a4cb814` üzerine plan değişikliği. Platform, finans ve operasyon. [Kabul deneyleri](qualification.md), [T52 ve T60](../../acceptance.md#m4d-plan). Helsinki’de mevcut CX23 doğrulandı. Devralma, fiyat teklifi, yük ve kurtarma deneyi açık. Gerekirse önceki taslağa dönerken çalışan altyapıyı veya durumu değiştirme.

**Hedef bir CX23.** Düşük hacimli, kritik olmayan ilk bildirim için tek üretim sunucusu planla. Gerekirse önce CX33’e yükselt. Sunucu arızası, bakım ve yeniden boyutlandırma sırasında panel, API, kuyruk işçisi, geri bildirim ve veritabanı birlikte durabilir. Ürün kendi çıkış kuyruğunda özgün niyeti, süreyi ve tekrar anahtarını korur. Süresi geçen işi veya sonucu bilinmeyen teslimi otomatik tekrarlamaz. Giriş kodu gibi kesintiye duyarlı bir iş için [M4-05](../04-rollout/README.md) kabulü ayrıca gerekir.

### Dört sunucu nereden geliyor?

[OpenTofu modülünde](../../../../infra/hetzner/main.tf) `sizes` tam dört rol bekler. `local.hosts` her role ayrı özel IP verir ve `for_each` her biri için bir sanal makine tanımlar. Genel IPv4 ve IPv6 kapalıdır. Bu tasarım rol ve arıza etkisini ayırır. Her rolden yalnız bir örnek olduğu için kendi başına yüksek kullanılabilirlik sağlamaz. Aynı sunucu tipini dört kez seçmek yine dört makine oluşturur. [Çevrimdışı örnekte](../../../../infra/hetzner/network.tftest.hcl) iki CX23 ve iki CX33 kullanılması bir kapasite ölçümü değildir.

| Mevcut rol | Tek CX23’te karşılığı | Korunacak sınır |
| --- | --- | --- |
| `gateway` | WireGuard, sunucu kuralları ve yerel TCP aktarımı | Ayrı ürün ve personel ağları. İnternetten yalnız VPN girişi. |
| `panel` | Ayrı kullanıcıyla personel HTTPS hizmeti | Sadece personel ağından, kurumsal kimlik ve MFA. Üretimde editör anahtarı yok. |
| `application` | API, işçi ve intake ayrı süreç, kullanıcı ve sır dizinlerinde | API’ye AWS yetkisi verilmez. Gönderme ve olay alma rolleri ayrıdır. |
| `database` | Yerel PostgreSQL 16, hizmet ve personel için ayrı yetkiler | Genel veya doğrudan VPN erişimi yok. Yerel TLS, doğrulanan ad, RLS ve ayrı geçiş sahibi. |

**Makine sınırı.** Hizmetler cgroup kaynak sınırları ve ayrı kullanıcılarla çalışır. Aynı çekirdeği ve diski paylaşırlar. Makine yöneticisinin ele geçirilmesi tüm yerel rolleri etkileyebilir. Güven kökü, yayın onayı, sağlayıcıyı durdurma, denetim arşivi, alarm ve kurtarma erişimi makineden bağımsız kalır. Kurumun ortak OIDC, sır ve sertifika hizmetlerini tercih et. Yoksa uygun yönetilen hizmet maliyetini bütçeye ekle. CX23 üzerinde ayrı bir kimlik platformu, OpenBao kümesi, CI derlemesi ve tam izleme yığını çalıştırma. Bir adet HodeConnect üretim VM’i hedeflenir. Harici bağımlılıkların hazır veya ücretsiz olduğu varsayılmaz.

**Yazılım sınırı.** [İmzalı plan](../../../../src/platform/plan.ts) ve [uygulama kaydı](../../../../src/access/registry.ts) üretimde tek kapsamı zorunlu tutar. İlk açılış bir ürünle sınırlıdır. İkinci ürün aynı sunucuya ancak kendi ayrı süreç, port, veri, plan ve kimlik sınırlarıyla ve iki ürünlü kapasite ölçümü geçerse eklenebilir. Düşük trafik, bu sınırları veya [mevcut üretim denemesi koşullarını](../../../runbooks/rollout.md) kaldırmaz.

### Aylık maliyet

25 Aralık 2026 · [Hetzner CX fiyat sayfasında](https://www.hetzner.com/cloud/cost-optimized/) görülen IPv4 dahil, KDV hariç başlangıç tutarlarıyla örnek. CX23 ve CX33 bu kontrolde siparişe açık görünmedi. Seçili konumun gerçek sipariş ve yeniden boyutlandırma teklifini uygulama gününde doğrula. Mevcut makineye veya hesaba ait bir fatura okunmadı.

| Almanya veya Finlandiya, EUR/ay | CX23 | CX33 |
| --- | ---: | ---: |
| Paylaşımlı vCPU / RAM / ilan edilen NVMe | 2 / 4 GB / 40 GB | 4 / 8 GB / 80 GB |
| VM ve bir genel IPv4 | 5,99 | 8,99 |
| Gönderilmeden önce şifrelenen yedekler için örnek [BX11](https://www.hetzner.com/storage/storage-box/) | 3,20 | 3,20 |
| **VM + örnek dış depolama** | **9,19** | **12,19** |
| İsteğe bağlı Hetzner sunucu yedeği de eklenirse yaklaşık toplam | 10,29 | 13,89 |

- Mevcut onaylı dış yedek deposu yeterliyse ikinci depolama paketi alma. [Otomatik sunucu yedeği](https://docs.hetzner.com/cloud/billing/faq/) VM bedelinin %20’sidir. İsteğe bağlı yedek ücretini hesaplarken [IPv4 için 0,50 EUR](https://docs.hetzner.com/general/infrastructure-and-availability/ipv4-pricing/) sunucu bedelinden düşüldü. Bu yedek veritabanı kurtarma planının yerine geçmez.
- Aynı fiyat varsayımıyla iki CX23 ve iki CX33 için genel IPv4 olmadan aylık sunucu bedeli 2 × (5,99 − 0,50) + 2 × (8,99 − 0,50) = 27,96 EUR olur. Harici ağ geçidi ve yedekler ayrıca hesaplanır. Test ortamı ayrı projede, yalnız prova ve terfi süresince çalışır. Saatlik kaynakları ayrıca bütçele. [Kapatılmış ancak silinmemiş sunucu ücretlenir](https://docs.hetzner.com/cloud/billing/faq/). Üretim verisi veya mevcut CX23 otomatik silinmez.
- Ayda 1.500–3.000 tek alıcılı gönderim için [SES](https://aws.amazon.com/ses/pricing/) ücretli birim maliyeti temel tarifede 0,15–0,30 USD, Essentials’ta 0,24–0,48 USD. [KMS](https://aws.amazon.com/kms/pricing/), SNS/SQS, trafik, loglar, alarm, sır ve kimlik hizmetleri, ilave saklama, kur ve vergiler hariç. Toplam harcamayı açılıştan önce ayrı kalemlerle kaydet. Dış harcama yetkisi bu belgeyle verilmez.

### Devralma ve kurulum

**Envanter doğrulandı.** 25 Aralık’ta Helsinki’deki CX23 görüldü. Yeniden makine oluşturma. CX23 sonrasında ayrı projeye taşındı. Devralmadan önce bağımsız kurtarmayı doğrula. Envanteri plan anında tekrar doğrula.

1. **Devralma.** Yetkili konsolda sahiplik, kaynak kimliği ve bölgeyi korumalı envantere bağla. Kamuya açık IP’ler, güvenlik duvarı, disk/bağlı depolama, mevcut hizmetler, erişim sorumlusu, yedek, veri sınıfı ve silme korumasını kaydet. Kaynağın başka bir amaca hizmet ettiği görülürse olduğu gibi bırak. Mevcut kurulum için tutarlı yedek ve ayrı hedefe geri yükleme kanıtı iste.
2. **Maliyet ve yönetim.** Sunucular, varsa ek genel IP ve geçit, yedek ve depolama, trafik, günlükler, sır servisi, nöbet, vergi ve sağlayıcı maliyetini kalem kalem aylık sınırla karşılaştır. [M0-02…04](../00-scope/README.md) bölge, bütçe, RTO, RPO ve sorumluları kaydeder. Kaynak fiyatlarını uygulama gününde doğrula.
3. **Durum yönetimi.** Önce salt okunur envanter olarak modelle. Sahiplik devri gerekiyorsa ayrı, kilitli ve [şifreli OpenTofu durumu](https://opentofu.org/docs/language/state/encryption/) içinde kaynağı mevcut özellikleriyle eşleştir. Önce sıfır değişiklik gösteren bir plan bekle. Sonraki her değişikliği ayrı incele. Beklenmedik yeniden oluşturma, IP veya disk kaybı, koruma kaldırma ve silme planını reddet. M4d uygulamasında ayrı bir tek sunucu profili ve bağımsız durum tanımla. Var olan dört düğümün kaynak adreslerini ve korumalarını koru. Dört düğümlü duruma tek sunucu planı uygulama. Yeni profil bir VM, taşıdığı dört rol ve izinli ağları envantere yazmalı. Var olan makineyi kullanırken ikinci bir VM oluşturma. Yeni kurulum ve devralma ayrı test edilir.
4. **Sistem tabanı.** Desteklenen işletim sistemi, güncelleme ve geri dönüş penceresi, izole hizmet kullanıcıları, salt okunur imaj, kaynak ve disk sınırları, saat eşitleme, özel DNS, yeniden başlatma sonrası politika ve günlük maskelemesi. Yedekler ayrı erişimle şifrelenir. Otomatik yenileme ile yedek ve geri dönüş işlerini aynı anda çalıştırarak CPU, bellek, disk doluluğu, G/Ç beklemesi ve kuyruk yaşını ölç. M0 hedeflerine uymuyorsa sonraki kurulumda kapasiteyi değiştir. Yönetim konsolundan bağımsız kurtarma denenmeden genel erişimi keserek operatörü dışarıda bırakma.
5. **Kurulum.** Ağ ve kurallar → sır kaynağı → hizmet ve personel şemaları → OIDC ve bağımsız denetim → kapalı API → sağlık ve sürüm kanıtı. Yalnız yalıtılmış test projesinde sentetik işçi başlat. Üretimde gönderim yetkisi ayrı açılır. [Teslim prosedürü](../../../engineering/delivery.md) dışında doğrudan sunucuda derleme, Git kimliği veya kişisel AWS oturumu kullanma.

### Kapasite ve yükseltme

Öngörü günde toplam 50–100 iletidir. [M0 ölçüm taslağı](../00-scope/decisions.md) ile kısa süreli yoğunluğu, yeniden denemeleri, yedeği ve geri bildirimleri ayrıca sına. İlk işletim ayarında gönderim eşzamanlılığı bir, veritabanı bağlantı havuzları süreç sayısına göre sınırlı, imaj ve günlük saklama boyutu sınırlı olsun. [Personel hizmetindeki](../../../../src/staff/main.ts) havuz başına 10 bağlantı sınırını süreçler toplamında denetle. Ağır rapor, arşiv ve yedek işlerini mümkün olduğunca farklı saatlerde çalıştır.

**4 GB RAM için ilk ölçüm bütçesi.** İşletim sistemi, VPN ve hafif aracılara 700 MiB, PostgreSQL’in toplamına 900 MiB, panel, API, işçi ve intake süreçlerinin toplamına 1.200 MiB, geçici yedek ve bakım işlerine 300 MiB ayırmayı dene. Toplam 3.100 MiB. Bunlar ölçüm öncesi tahminlerdir. Gerçek kullanılabilir belleği, süreçlerin toplam tüketimini, dosya önbelleğini ve yoğun anları ölç. PostgreSQL bütçesini tek bir önbellek ayarına, Node.js bütçesini yalnız JavaScript yığınına eşitleme. Geri yükleme ve yük üretimini ayrı test hedefinde yürüt.

| Karar | Ölçüm ve işlem |
| --- | --- |
| CX23 ile açılış | Ayrı, eş boyutlu test makinesinde 24 saat [M2-07 iş yükü](../../../engineering/performance.md), iki kat pik, geri bildirim, personel trafiği ve yedek aynı dönemde ölçülür. Bellek tükenmesi ve kayıp yok. Kabul p95 ≤250 ms, p99 ≤750 ms, geri bildirim p95 ≤60 sn. Üretimde gerçek değerleri yeniden izle. |
| CX33 incelemesi | Öneri olarak iki ayrı yoğun dönemde 15 dakika boyunca CPU kullanımı %75’i aşarsa veya kullanılabilir RAM %20’nin altına düşerse kök nedeni belirle. Yerel kaynak yüzünden gecikme hedefi kaçarsa veya bellek tükenirse açılışı ya da genişlemeyi durdur. Sorgu, bağlantı, bellek ve sağlayıcı darboğazlarını ayır. Kapasite sorunu sürüyorsa CX33’e geç. |
| Disk durumu | %70’te büyümeyi ve yedeği incele, %85’te acil müdahale et. WAL, veritabanı, günlük, imaj ve geri dönüş için yer ayır. Arşivlenmemiş WAL veya bekleyen iş silme. Disk sorunu için yalnız CPU ve RAM artırmak yeterli olmaz. |
| İkinci düğüm | Arıza toleransı, veri ayrımı veya kurtarma hedefleri tek sunucuda sağlanamıyorsa doğru hizmeti ayır. CX33 de tek arıza noktasıdır. Yalnız veritabanını taşımak otomatik devralma sağlamaz. |

**CX23 → CX33 bakım sırası.** [Hetzner Rescale](https://docs.hetzner.com/cloud/servers/faq/) için aynı mimari, konumda kapasite, mevcut disk boyutu, fiyat ve koruma özelliklerini kontrol et. Önceki boyuta dönüş gerekebileceğinden ilk tercih yalnız CPU ve RAM yükseltmesiyle 40 GB diski korumaktır. 80 GB’a büyütülürse dosya sistemi genişlemesini doğrula. Hetzner yerinde disk küçültmeyi desteklemez.

1. Ürün sahibine bakım aralığını bildir. Yeni kabulü ve gönderimi durdur, teslim yetkisini kes. Devredilmiş veya belirsiz işleri sakla. Olay tüketimini son güvenli işleme kadar tamamla. Dış kuyrukta kalan olayların saklama süresini doğrula.
2. [PostgreSQL taban yedeği ve WAL](https://www.postgresql.org/docs/16/continuous-archiving.html) makine dışında şifreli tutulmalı. Saklama ve kurtarma anahtarları ayrı yetkide olmalı. Makinenin yedek yazma erişimi eski sürümleri silememeli. Arşiv gecikmesini düşük trafikte de ölç. Son işlem konumu ve dış arşivi doğrula, yalıtılmış geri yükleme kanıtını kontrol et. Yedek ve bağımsız müdahale yolu doğrulanmadan ilerleme.
3. Hizmetleri ve veritabanını temiz kapat, makineyi durdur ve boyutu değiştir. Yeniden açıldığında kimlik, ağ, VPN, güvenlik duvarı, saat, disk, PostgreSQL, sürüm ve iptalleri kontrol et. OpenTofu durumunu uzlaştır. Eski plana dönen beklenmedik küçültmeyi engelle.
4. Intake ve olay birikimini kontrol et, gönderimsiz doğrulamayı çalıştır. [Kurtarma prosedürüyle](../../../runbooks/recovery.md) tutarsızlıkları gider, ardından izinli trafiği kademeli aç. Hata durumunda uyumlu eski boyuta dönüş mümkünse dene. Aksi halde yeni yalıtılmış hedefe geri yükle. Aynı anda iki gönderici başlatma.

**Kesinti kabulü.** VM tümüyle kaybedildiğinde dış gözlem alarm vermeli. Ayrı yetkili operatör AWS gönderimini kesebilmeli ve yedeği temiz hedefte açabilmeli. M0-04 için güvenli okumaya kadar süreyi, güvenli gönderime kadar süreyi ve arşivde eksik kalan veri aralığını ayrı raporla. %99,9 erişilebilirlik ve 15 dakikada okuma yerel taslak hedefleridir. Tek makineyle kanıtlanmış taahhüt sayılmaz. Kabul edilen süre veya veri kaybı sınırı sağlanamıyorsa ilk açılışı beklet.

## Özel ağ ve gerçek VPN

[Hetzner Networks](https://docs.hetzner.com/networking/networks/faq/) özel trafiği kendiliğinden şifrelemez. [Cloud Firewall](https://docs.hetzner.com/cloud/firewalls/faq/) özel ağ trafiğine uygulanmaz. Çıkış kuralı tanımlanmamışsa genel ağdan çıkış serbesttir. [Genel IP’si olmayan düğüm](https://docs.hetzner.com/cloud/servers/faq/) dış erişim için ayrı bir yol gerektirir.

~~~mermaid
flowchart LR
  Staff[Kurumsal cihaz] -->|Personel VPN| VPN
  Remote[Ürün sunucusu] -->|Ürün VPN| VPN
  subgraph VM[Tek CX23]
    VPN[WireGuard ve sunucu kuralları] -->|Personel adresi| Panel[HTTPS panel]
    VPN -->|Ürün adresi| Relay[TCP aktarımı]
    Relay -->|mTLS| API[Loopback API]
    Panel --> DB[(PostgreSQL)]
    API --> DB
    Worker[İşçi ve intake] --> DB
  end
  Worker -->|İzinli çıkış| AWS[SES ve SQS]
  DB -->|Şifreli yedek ve WAL| Backup[Dış arşiv]
  Monitor[Bağımsız izleme] -.-> VPN
~~~

- Ayrı projelere çakışmayan özel ağ ve tünel adresleri ata. Ev/ofis, ürün ve konteyner adresleriyle çakışmayı önceden denetle. Ortamlar arası varsayılan rota oluşturma. Ortam başına ayrı özel ad çözümleyici ve sunucu sertifikası kullan. Dış posta DNS’i ile özel servis adlarını ayrı yönet.
- Tek sunucu profilinde [WireGuard](https://www.wireguard.com/) aynı CX23 üzerinde çalışır. Genel IPv4’ten yalnız izin verilen VPN UDP portlarını aç. Ürün ve personel için ayrı arayüzler, adresler ve erişim kuralları tanımla. Ağlar arası geçişi engelle. Özel servisleri yalnız ilgili arayüzden erişilebilir yap. Hetzner özel ağına bağlanan ilave iş yüklerinde de eşdeğer TLS ve kaynak kısıtlarını uygula. Mevcut dört özel düğüm profili ayrıca yönetilen bir dış geçit gerektirmeye devam eder.
- Her cihaz veya iş yükü kendi anahtar çiftini üretir. Yetkili kayıt, sahibi, bitişi ve dar `AllowedIPs` ile bağlanır. Anahtarı paylaşma. Cihaz kaybı ve ayrılmada eş kaydını iki uçta kaldır, aktif akışı kes, oturumları iptal et. VPN içinde de insan için kurum OIDC ve güçlü ikinci faktör, uygulama için mTLS ve Bearer zorunlu. [Kimlik temelli erişim ilkesi](https://csrc.nist.gov/pubs/sp/800/207/final) geçerlidir.
- Yetkili kişi için ayrı yönetim yolu ve süreli erişim. Genel SSH, demo ve veritabanı portları kapalı. Sunucu erişimi kesildiğinde ikinci sorumlu konsol üzerinden son kurallara dönebilmeli. Yeni bağlantıdan doğrulamadan eski yönetim yolunu kaldırma.

### İzin verilecek akışlar

Örnek portlar hedef tasarımdır. Tüm makinelerde giriş, çıkış ve yönlendirme varsayılan olarak kapalı. Gereken yerel döngü, kurulu bağlantı dönüşleri, ağ yapılandırması ve bağlantı sağlığı için zorunlu kontrol trafiğini ayrıca tanımla. Sunucu `nftables` kuralları özel arayüzleri, IPv4/IPv6’yı, tünelleri ve konteyner yönlendirmelerini de kapsar.

| Kaynak | İzinli hedef ve protokol | Sınır |
| --- | --- | --- |
| İnternet | Sadece CX23’teki VPN uçlarına seçilen UDP portları | Personel 51820, yardımcı sunucu 51822, yönetim 51823. Ürün 51821 yalnız ürün kurulumunda. Her eş için onaylı tek IPv4 kaynağı. Panel, API ve yönetim doğrudan kapalı |
| Personel ağı | Özel DNS TCP/UDP 53 ve HTTPS 443 → SNI ile panel veya kimlik | [Panel](../../../../src/staff/main.ts) tek sunucuda yalnız `127.0.0.1:8443` dinler. HAProxy tünelde `10.238.10.1:443` dinler. Panel için PROXY v2 aktarır. Kimlik adı için TLS bağlantısını yardımcı sunucuya değişmeden iletir. Diğer adları reddeder. Her bağımsız hız kotası için farklı onaylı tünel IP’si gerekir. Mevcut tek eş paylaşıldığında kota da paylaşılır. 8443 dış bağlantılarını engelle |
| Yardımcı tünel | Kimlik 18443, şifreli arşiv 18444 ve açık sertifika dağıtımı 18445, yalnız TCP | Uygulama sunucusundan yalnız eşe. Kasa, SSH ve diğer hizmetler bu bağlantıya açılmaz |
| Ürün ağı | Atanmış özel API adı TCP 443 → uygulama makinesi aktarımı → `127.0.0.1:HC_PORT` | TLS [API’de](../../../../src/main.ts) sonlanır. Panel, PostgreSQL ve komşu ürün erişimi yok |
| Ayrı yönetim ağı | Personel kullanıcılarından ayrılmış, süreli ve kayıtlı işletim erişimi | Yalnız izinli hedef ve rol. Kalıcı ortak yönetici anahtarı yok |
| Panel, API, işçi ve intake | Gerekli veritabanlarına TCP 5432, `verify-full` | Servise özel rol, zorunlu satır politikası, şema sahibi ayrı. Panelin katalog erişimi yalnız development `sink` için özel mTLS |
| Kimlik aracıları | Kendi ortamının sır/sertifika servisine TLS | Sadece tanımlı yollar. API süreci ve tarayıcı bulut yetkisi almaz |
| İşçi, intake ve bağımsız kontrolcü | Denetimli çıkış üzerinden ayrı HTTPS 443 izinleri | İşçi SES, intake SQS, kontrolcü onaylı sağlık sorguları. Geçici rol alma işini ilgili kimlik aracısı yapar |
| Personel sunucusu, gözlem, kurulum | Gereken OIDC, denetim arşivi, özel izleme, imaj ve yedek hedefleri | Her birim için ayrı liste. Ölçüm ucu özel CA ve erişim anahtarıyla korunur |

Özel DNS ve zaman sunucularına gerekli 53 ve 123 trafiğini sınırla. Dış hedefler değişken IP kullanıyorsa alan adı ve TLS kimliğini doğrulayan kontrollü çıkış kullan. Sınırsız HTTPS izni verme. Geçit bağlantı ve hız sınırlarını aktarım öncesi uygular. [Loopback kaynağını paylaşan](../../../../src/api/traffic.ts) istemcileri gerçek geçit üzerinden birlikte ölç. Tarayıcı başlıklarından kaynak kimliği türetme.

## M4d-05 · Sırlar ve ilk kayıt

**Referans.** Ayrı bir güven alanında [OpenBao KV v2](https://openbao.org/docs/secrets/kv/kv-v2/) ve [PKI](https://openbao.org/docs/secrets/pki/). Çevrimdışı kök, ortam ve kullanım amacına ayrılmış ara otoriteler. Sır sunucusunun kendi TLS güveni ve kilit açma materyali kendisine erişmeye bağlı olamaz. Üretimde ayrıca yönetilen hizmet veya bağımsız arıza alanlarında [çoğunlukla çalışan depolama](https://openbao.org/docs/configuration/storage/raft/), şifreli dış yedek, [ayrı kurtarma sorumluları](https://openbao.org/docs/concepts/seal/) ve [iki denetim hedefi](https://openbao.org/docs/audit/) için bütçe gerekir. Bu hizmeti tek üretim VM’inin dışında tut. HodeConnect’e özel yeni bir kasa kümesi varsayılmıyor. Kuruluş hizmetinin kullanılabilirliği veya uygun yönetilen alternatif ve ücreti M4d-05’te doğrulanır.

1. **Yetkilendir.** Kayıt yetkilisi ortam, kapsam, iş yükü, dağıtım kimliği, amaç ve süreyi bağımsız envantere bağlar. Ağ ve makine kimliği önceden doğrulanır. Ürün başına ayrı gönderici, okuma ve olay tüketicisi profilleri oluştur. Sır yazan, politika onaylayan ve çalıştıran yetkileri ayır.
2. **İlk teslim.** Ayrı dağıtım kanalıyla sunucuya sabit güven kökü ve kısa süreli, bir defalık [sarmalanmış](https://openbao.org/docs/concepts/response-wrapping/) kayıt yetkisi sağla. Öneri, kapsama özel [AppRole](https://openbao.org/docs/auth/approle/) ile yalnız ilk kayıt, ardından ayrı [makine sertifikası](https://openbao.org/docs/auth/cert/) ile yenileme. İş yükü kimliğini başvurudaki serbest addan alma. Tüketilmiş veya süresi geçmiş teslimi iptal edip yeni işlem aç. Portal, e-posta, CI günlükleri veya OpenTofu durumundan sır aktarma.
3. **API anahtarı.** Güvenilir aracı [mevcut biçimde](../../../../src/access/registry.ts) rastgele 32 bayt üretir. Hizmette yalnız doğrulayıcı, kapsam, iş yükü, haklar, bitiş ve iptal kaydı bulunur. Değer sadece atanmış makinenin okuyabildiği sürümlü yola yazılır. Kayıp anahtar görüntülenemez. Yenilemede yeni anahtar ve süre, teslim kanıtı, geçiş ve eski anahtar iptali izlenir. Test hedefi 30 günlük azami ömür, 7 gün kala yenileme, en fazla 15 dakika geçiş. Üst politika daha kısa olabilir.
4. **Çalışma.** Ayrı aracı yalnız ihtiyacı olan sırları işlem kullanıcısına ait korumalı geçici diske `0400` veya `0600` düzenli dosya olarak teslim eder. [Dosya ve sahiplik denetimleri](../../../../src/access/tls.ts) korunur. Komut satırına, ortam dökümlerine ve korumasız yapılandırma dosyalarına sır koyma. API ve işçi yük şifreleme ile arama malzemesini, intake yalnız kendi türetilmiş malzemesini alır. Arama anahtarını normal API anahtarı gibi yenileme. Geçmiş kayıtlar ve ortak kısıtlar için [mevcut dönüş prosedürünü](../../../runbooks/private.md) koru.
5. **AWS.** Hetzner için ilk aday [IAM Roles Anywhere](https://docs.aws.amazon.com/rolesanywhere/latest/userguide/introduction.html). Ürün mTLS otoritesinden bağımsız güven kökü, ayrı rol profili ve [güven koşulları](https://docs.aws.amazon.com/rolesanywhere/latest/userguide/trust-model.html) ile hesap, kaynak, veren ve iş yükü kimliğini sınırla. İşçi ve intake farklı süreli oturum alır. Yönetim paneli, API ve tarayıcıya AWS anahtarı verilmez. Bölge, hizmet uygunluğu, yenileme, iptal ve halen geçerli AWS oturumlarının kalan yetki süresi sahada doğrulanır. Kalıcı IAM anahtarına geri dönüş yok.

## M4d-06 · Sertifikalar ve sürekli doğrulama

**İlkeler.** Her örnek kendi özel anahtarını makinesinde üretir ve sertifika imzalama isteğini yollar. Yetkili aracı, onaylanmış kayıttan tam kimlik, ortam, amaç, izinli SAN, EKU ve süreyi belirler. Genel ad, joker karakter veya başka iş yükü talebini reddeder. API sunucusu, ürün istemcisi, personel paneli, veritabanı, izleme ve AWS erişim sertifikaları farklı profillerdedir. Yönetilen personel cihazlarında özel adlar için güvenilir kök dağıtımı gerekir. Tarayıcı doğrulamasını kapatma.

**Önerilen test saatleri.** İstemci sertifikası 12 saat, toplam geçerlilik hiçbir zaman 24 saati aşmaz. Ömrün yarısında küçük zaman farklarıyla yenile. Kalan süre iki saat ve 30 dakikaya düştüğünde bağımsız uyarı üret. Sunucu sertifikalarında başlangıç hedefi yedi gün, yarı ömürde yenileme. Süreyi birincil saatle karşılaştır. Özel kurulumun iki saniyelik saat sapması sınırını ve [TLS 1.3 kontrolünü](../../../../src/access/tls.ts) koru.

1. **Politikayı sabitle.** Bugünkü tek `workload`, SES profil özeti, planın `registry` özeti, canary oturumu ve ortam dışlama kontrollerini sürümle. Yeni onay birincil politikaya kapsam, güven kökü, izinli iş yükü ve hakların üst sınırı, kayıt yetkilisi, sağlayıcı hesabı, oturum profili, dönem ve son geçerlilik bağlar. Mevcut sürüm aynen doğrulanmaya devam eder.
2. **Yeni kimliği hazırla.** Yetkili ayrı yayımcı, yalnız bu sınırlar içinde politika özeti, nesil, iş yükü, anahtar kimliği ve izinli sertifika parmak izini bağlayan süreli bir kayıt imzalar. AWS oturumları için rol, hesap, amaç, oturum özeti ve zamanı ayrıca doğrulanır. İmza işlemlerinde bakımlı kütüphane ve korunan imza anahtarı kullan. Çalışan süreç kendi onayını üretemez. Yeni kanıt koşulları karşılanana dek elle incelenen eski sabitlemeler gereklidir.
3. **Geçiş.** Aynı iş yükü için en fazla eski ve yeni kimlik kümesini eşleştir. Bağımsız anahtar ve sertifika listelerinin tüm birleşimlerini kabul etme. Gerekli bileşenler yeni sürümü okuyunca yeni TLS bağlantısı ve gönderimsiz kontrol başarılı olmalı. Geçiş, 15 dakika ile eski kimliğin kalan süresinden kısa olanı aşamaz. Zamanında tamamlanamazsa yeni kaydı kaldır ve hâlâ güvenliyse eski kaydı kendi bitişine kadar kullan.
4. **Etkinleştir.** Korumalı dosyaları aynı dizinde atomik değiştir. Bellekteki bağlamı da yenile. Desteklemeyen süreçleri sağlıklı ikinci örnekle sırayla değiştir, eski bağlantıları boşalt. Kalıcı HTTP bağlantısı dahil her istekte güncel izin, süre ve iptali denetle. Önceki kimlik süresi bitince veya iptal edilince hemen geçersizdir. Eski oturumdan yeni hak edinilemez. Kök geçişi ayrı güven paketi, çift doğrulama ve eski kökün kaldırılması provası gerektirir.
5. **Kesinti.** Kayıt veya kasa erişilemezse yeni yetki verme. Sadece son doğrulanmış politika, geçerli sertifika, anahtar ve güncel iptal kaydı birlikte yeterliyken hizmet sürer. Süre bitince kapat ve bağımsız uyar. Sızıntıda örtüşme yoktur. Sertifikayı ve ilişkili kayıt yetkisini iptal et, mahremiyet incelemesi aç, oturumları kapat ve yeniden kayıt iste.

**Kanıt ve dönüş.** [Tek VM](../../../../infra/single/single.tftest.hcl), [dört VM](../../../../infra/hetzner/network.tftest.hcl), [özel hizmet](../../../../test/private.test.ts), [platform](../../../../test/platform.test.ts) ve [canary](../../../../test/rollout.test.ts) senaryolarını birlikte çalıştır. Gerçek laboratuvarda iki istemci, iki API süreci, farklı ağlar, iki yenileme, uygulama yeniden başlatma, bağlantı kaybı, kasa kilidi, geri dönüş ve gecikmiş sürüm denenir. Tek makinedeki iki süreç bağımsız donanım kanıtı sağlamaz. Erişim matrisini hem izinli hem reddedilen akışlarla doğrula. Yetkili konsoldan son bilinen ağ kurallarını geri yükle. İptal edilmiş kimliği veya eski yetkili yedeği etkinleştirme. [Kabul](qualification.md) için süre ve başarısızlık kaydı gerekir.

## Yerel uygulama · 25 Aralık 2026 · M4d-04…06

[Tek sunucu](../../../../infra/single/main.tf) yeni kurulumda korumalı tek VM, devralmada salt okunur sunucu sorgusu ve ayrı ağ bağları tanımlar. [11 çevrimdışı senaryo](../../../../infra/single/single.tftest.hcl) ve eski dört sunucu profilini ayrı çalıştır. Kurulum planında placement=single seçildiğinde panel loopback dinler. [WireGuard personel](../../../../infra/host/hc-staff.conf.example), [ürün](../../../../infra/host/hc-product.conf.example), [yerel filtre](../../../../infra/host/hc.nft) ve [TCP aktarımı](../../../../infra/host/haproxy.cfg) hedef şablonlarıdır. Onaylı uçlar ve bağımsız kurtarma olmadan uygulama.

[Hizmet 011](../../../../db/011.sql), [çift imza](../../../../src/access/binding.ts), [yayımlayıcı](../../../../scripts/publish-binding.mjs), [kayıt aracısı](../../../../scripts/machine.mjs) ve [zamanlayıcı](../../../../infra/host/hc-identity@.timer) süreli kimlik kullanır. [Testler](../../../../test/private.test.ts) ayrı PostgreSQL rollerinde eski izin ve karışık çiftleri, [laboratuvar](../../../../scripts/machine.test.mjs) yerel OpenSSL ile iki yenilemeyi doğruladı. macOS arm64, Node 22, PostgreSQL 16, OpenTofu 1.13. Yeni nesli okumayan süreç yetki alamaz. Geri dönüş için önce ağdan ve sağlayıcıdan kapat, eski kaydı geri getirmeden yeni imzalı nesil hazırla. Saha için gerçek kasa, CA, rol oturumları, özel uçlar, bağımsız arşiv, tünel, makine devralma ve kontrollü geçiş açık.

### Envanter ve ilk inceleme · M4d-04…06

25 Aralık 2026 · Yetkili konsoldaki HodeConnect örneği Helsinki’de CX23, x86, 2 vCPU, 4 GB RAM, 40 GB disk olarak doğrulandı. İlk inceleme sırasında aynı projede başka bir iş yükü vardı. Kullanıcının onayıyla yalnız bu sunucunun silme ve yeniden kurma koruması açıldı ve durum tekrar okundu. Bulut güvenlik duvarı, özel IP ve otomatik sunucu yedeği bağlı değildi. Disk içeriği, işletim sistemi, SSH, ücretli hizmetler ve geri dönüş sınanmadı. DNS ve özel ağ değişmedi. Bu sunucuyu tekrar oluşturma. Sonrasında [proje ayrımı ve erişim deneyi](production.md#özel-ağ-deneyi) tamamlandı. Ortak proje belirtecini dağıtım denetleyicisine verme.

**Ağ kurulum sırası.** Bağımsız konsol erişimini ikinci operatörle doğrula. Ayrı test projesinde önce durum, kimlik ve ağ çakışmalarını denetle. Her cihazda ayrı WireGuard anahtarı üret. Sunucuda yalnız o cihazın açık anahtarı, karşı uçta yalnız ilgili sunucu tünel adresi /32 yer alsın. Özel anahtarları /run altında korumalı tut. Personel, [yönetim](../../../../infra/host/hc-admin.conf.example) ve [yardımcı](../../../../infra/host/hc-link.conf.example) arayüzlerini, DNS ve zaman erişimini doğrula. Ürün geçişinde hc-product eklenir. [Kuralları](../../../../infra/host/hc.nft) içeren ayrı dosyada public_if ve private_if için tırnaklı arayüz adları, staff_peer, admin_peer, link_peer, relay, private_dns ve private_ntp için onaylı adresler tanımla. Tam şablona product_peer ekle. [İlk kurulumda](production.md#saha-geçişi) ürün bloğu üretilmez. nft -c -f ile doğrula. Geri yükleme zamanlayıcısını bağımsız konsoldan dene. Yeni oturumdan onay gelmeden önceki güvenli yolu kapatma. İzinli çıkış rölesinde hedef ve hizmet kimliğini ayrıca doğrula. Geniş internet erişimi verme. TCP aktarıcıyı HAProxy yapılandırma denetiminden sonra yalnız tünel adreslerinde başlat. Her iki IP ailesi ve yeniden başlatma için T52 kanıtını ayrı tut.

**İş yükü teslimi.** Ayrı ve onaylı araç paketini /opt/hc-agent altında salt okunur kur. [Zamanlayıcı](../../../../infra/host/hc-identity@.timer) ve [tek seferlik hizmet](../../../../infra/host/hc-identity@.service) için her rolün ayrı kullanıcısı ve tmpfs dizini olmalı. [OpenBao](https://openbao.org/docs/api-docs/secret/pki/) kayıt profilinde origin, role, name ve kind alanlarını hizmet kimliğine sabitle. Kurum içinde yalnız bu tam DNS adını ve kullanım amacını imzalayan özel PKI rolü oluştur. Yetkili aracıya tek seferlik sarmalanmış AppRole SecretID ver. Yenilemede makine kimliğiyle dışarıdan edinilen kısa ömürlü aracı oturumu kullanılır. Yeni sertifika adayı oluşturmak yayına geçmek anlamına gelmez. Sürümü, anahtar haklarını ve sunucu güvenini doğrula. Kasa kesilirse mevcut süre sonunda dur. İlk denemede yerel OpenSSL izinleri dosya sözleşmesini karşılamadı. Yeni anahtar korumalı dizinde 0600 ile önceden oluşturuldu.

**AWS.** [Roles Anywhere aracı](../../../../scripts/role-session.mjs) [AWS yardımcısını](https://docs.aws.amazon.com/rolesanywhere/latest/userguide/credential-helper.html) yalnız sabit komut, onaylı dosya özeti, hesap, ayrı profil/rol, sertifika ve Stockholm sınırıyla kullanır. AWS rolü için en fazla 24 saat geçerli uç sertifikası kullan. HC_ROLE_DIR altında decision, aws.crt, aws.key ve yalnız bu sürece açık sessions dizini gerekir. worker ve intake için birbirinden bağımsız kısa oturum üret. Üretilen pinleri bağımsız canary incelemesine bağla. Hiçbir oturum otomatik gönderim açmaz. Yerel testte yalnız biçim, süre ve pin doğrulanır. Sağlayıcıya erişilmedi. API’ye veya panel kullanıcısına dosya verme.

**İlk inceleme · b3d55fa.** Önceki eşin kalan ömrü, tek aday, yanlış sunucu, ek güvenlik duvarı, ağ çakışması ve bütçe düzeltildi. 186 hizmet testi, iki aracı testi, sekiz tek VM ve üç eski plan testi geçti. Saha aracısında bao-ca.pem kasa için, issuer.pem imzalayan otorite için, ca.pem karşı tarafı doğrulamak içindir. active/status.json denetimli sürüm dizininde ve versions yalnız aracıya açık 0700 olmalıdır. Kesilmiş aday işlemini uzlaştırmadan tekrar başlatma.

**İkinci inceleme · 8a43f5c.** Tek haklı ek çiftler, aynı politika ile örtüşme, yayın tetikleyicisi, AWS aracı dizini, gözlem kurulumu ve geri yükleme düzeltildi. Eski 14 tablo varsayımı yalıtılmış geri yüklemede durdu. 15 korumalı tabloda denetimle tekrar geçti. 186 hizmet ve üç araç testi geçti. Sunucu EKU testi zaten vardı. SES tek sertifika onayını korur. Geçişi durdurup yeni imzalı canary değerlendirmesi gerekir. Otomatik anahtar teslimi tek başına canlı geçiş değildir.

M4d-06 · İkinci tur ek kontrolü. Eski API kaydının açılışta katalog veya limit yazmasını da engelle. İlk kapalı kurulum ve TCP aktarımı için [özel kurulum](../../../runbooks/private.md) sırasını izle.

M4d-04 · İlk salt okunur envanter denetimi bağımsız konsoldadır. İlk devralmada hem ağlar hem güvenlik duvarı listesi boş olmalı. adopt planı ek ağ ve filtre kaynaklarını gösterir. İki bağlantı aynı önkoşulu bekler. İlk kontrollü uygulamadan sonraki ikinci plan tamamen boş olmalıdır.

M4d-05…06 ve M4d-12 · Son işletim incelemesi. İmza isteği yola çıktıktan sonra zaman aşımında aracı yenileme kilidini korur. CA kayıtlarında yeni seri numarasını bul, belirsiz sertifikayı iptal et, geçerli kimliğin ömrünü kontrol et. Operatör doğrulaması ve arşiv kaydı sonrası yalnız ilgili yenileme işaretini kaldır. Eski kimlik kesinlikle doğrulanamıyorsa kapsamı durdur. [Sentetik test](../../../../scripts/machine.test.mjs) başarılı imza ardından kayıp yanıtı kapsıyor.

**PR 4 · M4d-04 ve M4d-06.** [Devralma doğrulaması](../../../../infra/single/main.tf) proje, ortam ve hizmet etiketlerini, genel IPv6 bulunmadığını ve en az 40 GB birincil diski denetler. CX33 yükseltmesinde diski korumak mümkündür. Uyumsuz kaynağı otomatik değiştirme. [Ana makine denetimi](../../../../checks/host.sh) geçici ağ alanında çalışır. Örnek WireGuard eşleri tüneli istemciden başlatır. Yenilemede yalnız onaylı eşe tünelin sabit UDP portunda çıkış tanımlıdır. Gerçek NAT, yeniden başlatma, MTU ve kurtarma erişimini ayrıca dene.
