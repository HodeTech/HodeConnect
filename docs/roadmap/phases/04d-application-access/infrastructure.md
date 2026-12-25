# Özel bağlantı ve iş yükü kimliği

M4d-04, M4d-05, M4d-06 · T01, T09, T12, T19, T40, T52–54. 25 Aralık 2026 · Uygulama öncesi plan. [M4c dağıtım sözleşmesi](../04c-platform/delivery.md), [özel çalışma kılavuzu](../../../runbooks/private.md) ve [karar önerisi](../../../decisions/0016-application-access.md) birlikte uygulanacak. Buradaki süreler saha için sınanacak tasarım hedefleridir.

## M4d-04 · CX22’den kuruluma

**Mevcut beyan.** Hesap sahibi bir CX22 oluşturdu. Proje, bölge, boyut, işletim sistemi, bağlı ağlar, disk verisi ve erişim koşulları henüz incelenmedi. Bu plan sunucuya erişmez. [Mevcut modül](../../../../infra/hetzner/main.tf) dört yeni özel düğüm ve önceden hazırlanmış imaj bekler. Eldeki sunucuya doğrudan uygulama.

| Seçenek | Kullanım | Sınır ve maliyet |
| --- | --- | --- |
| Mevcut CX22 | İlk tercih, uygunluğu doğrulanmışsa yalnız geçici test. Korumalı özel erişimden aynı makinedeki ayrı hizmet kullanıcılarıyla panel, API, işçi ve yerel PostgreSQL. Sentetik `sink`. | Aynı arıza ve yönetim alanı. Dış yedek, erişim geçidi ve sır kaynağı ayrıca gerekir. Kapasite veya bağımsız kurtarma kanıtı sağlamaz. |
| Ayrı test projesi | Ağ geçidi, panel, uygulama ve veritabanı için M4c topolojisi. Gerçek VPN, dış kimlik, sır servisi ve gözlem. CX22 uygunsa tek bir özel rol için korunarak dahil edilebilir. | Onaylı dört düğüm, dış erişim, yedek ve izleme maliyeti. Tek makineli denemede atlanan sınırlar burada zorunlu. |
| Ayrı üretim projesi | Ayrı güven kökü, adresleme, veritabanı ve erişim kayıtları. Aynı imzalı paket. Tek üretim kapsamı için ayrı süreçler. | Tek düğüm kaybı hedef süreyi aşıyorsa ikinci geçit, veritabanı yedeği ve bağımsız arıza alanı olmadan açma. |

1. **Devralma.** Yetkili konsolda sahiplik, kaynak kimliği ve bölgeyi korumalı envantere bağla. Kamuya açık IP’ler, güvenlik duvarı, disk/bağlı depolama, mevcut hizmetler, erişim sorumlusu, yedek, veri sınıfı ve silme korumasını kaydet. Kaynağın başka bir amaca hizmet ettiği görülürse olduğu gibi bırak. Mevcut kurulum için tutarlı yedek ve ayrı hedefe geri yükleme kanıtı iste.
2. **Maliyet ve yönetim.** Sunucular, varsa ek genel IP ve geçit, yedek ve depolama, trafik, günlükler, sır servisi, nöbet, vergi ve sağlayıcı maliyetini kalem kalem aylık sınırla karşılaştır. [M0-02…04](../00-scope/README.md) bölge, bütçe, RTO, RPO ve sorumluları kaydeder. Kaynak fiyatlarını uygulama gününde doğrula.
3. **Durum yönetimi.** Önce salt okunur envanter olarak modelle. Sahiplik devri gerekiyorsa ayrı, kilitli ve [şifreli OpenTofu durumu](https://opentofu.org/docs/language/state/encryption/) içinde kaynağı mevcut özellikleriyle eşleştir. Önce sıfır değişiklik gösteren bir plan bekle. Sonraki her değişikliği ayrı incele. Beklenmedik yeniden oluşturma, IP veya disk kaybı, koruma kaldırma ve silme planını reddet. Küçük laboratuvar profili üretim doğrulamasını gevşetmez.
4. **Sistem tabanı.** Desteklenen işletim sistemi, güncelleme ve geri dönüş penceresi, izole hizmet kullanıcıları, salt okunur imaj, kaynak ve disk sınırları, saat eşitleme, özel DNS, yeniden başlatma sonrası politika ve günlük maskelemesi. Yedekler ayrı erişimle şifrelenir. Otomatik yenileme ile yedek ve geri dönüş işlerini aynı anda çalıştırarak CPU, bellek, disk doluluğu, G/Ç beklemesi ve kuyruk yaşını ölç. M0 hedeflerine uymuyorsa sonraki kurulumda kapasiteyi değiştir. Yönetim konsolundan bağımsız kurtarma denenmeden genel erişimi keserek operatörü dışarıda bırakma.
5. **Kurulum.** Ağ ve kurallar → sır kaynağı → hizmet ve personel şemaları → OIDC ve bağımsız denetim → kapalı API → sağlık ve sürüm kanıtı → sentetik işçi. [Teslim prosedürü](../../../engineering/delivery.md) dışında doğrudan sunucuda derleme, Git kimliği veya kişisel AWS oturumu kullanma.

## Özel ağ ve gerçek VPN

[Hetzner Networks](https://docs.hetzner.com/networking/networks/faq/) özel trafiği kendiliğinden şifrelemez. [Cloud Firewall](https://docs.hetzner.com/cloud/firewalls/faq/) özel ağ trafiğine uygulanmaz. Çıkış kuralı tanımlanmamışsa genel ağdan çıkış serbesttir. [Genel IP’si olmayan düğüm](https://docs.hetzner.com/cloud/servers/faq/) dış erişim için ayrı bir yol gerektirir.

~~~mermaid
flowchart LR
  Staff[Kurumsal cihaz] -->|Personel VPN| VPN[Ortamın dış VPN ucu]
  Remote[Uzak ürün sunucusu] -->|Ürün VPN| VPN
  VPN --> GW[Özel geçit]
  Internal[Onaylı yerel ürün] --> GW
  GW -->|HTTPS| Panel[Panel]
  GW -->|TCP ve mTLS| Relay[Uygulama makinesinde TCP aktarımı]
  Relay --> API[Loopback API]
  Panel --> DB[(Özel PostgreSQL)]
  API --> DB
  Worker[İşçi ve intake] --> DB
  Worker --> Exit[Denetimli dış çıkış]
  Exit --> AWS[İzinli bölgesel AWS uçları]
~~~

- Ayrı projelere çakışmayan özel ağ ve tünel adresleri ata. Ev/ofis, ürün ve konteyner adresleriyle çakışmayı önceden denetle. Ortamlar arası varsayılan rota oluşturma. Ortam başına ayrı özel ad çözümleyici ve sunucu sertifikası kullan. Dış posta DNS’i ile özel servis adlarını ayrı yönet.
- Referans çözüm [WireGuard](https://www.wireguard.com/) kullanan bağımsız yönetilen bir uçtur. Mevcut dış geçit yoksa yalnız VPN trafiği için ayrı uç ve maliyet planı oluştur. Dört özel düğümün hiçbirine genel adres ekleme. Dış ucun ilgili özel ağa ulaşabildiğini ve dönüş rotasının doğru olduğunu göster. Yetkisiz geçiş ve ağlar arası iletimi kapat. Ürün ve personel için ayrı arayüz, adres havuzu ve kurallar kullan.
- Her cihaz veya iş yükü kendi anahtar çiftini üretir. Yetkili kayıt, sahibi, bitişi ve dar `AllowedIPs` ile bağlanır. Anahtarı paylaşma. Cihaz kaybı ve ayrılmada eş kaydını iki uçta kaldır, aktif akışı kes, oturumları iptal et. VPN içinde de insan için kurum OIDC ve güçlü ikinci faktör, uygulama için mTLS ve Bearer zorunlu. [Kimlik temelli erişim ilkesi](https://csrc.nist.gov/pubs/sp/800/207/final) geçerlidir.
- Yetkili kişi için ayrı yönetim yolu ve süreli erişim. Genel SSH, demo ve veritabanı portları kapalı. Sunucu erişimi kesildiğinde ikinci sorumlu konsol üzerinden son kurallara dönebilmeli. Yeni bağlantıdan doğrulamadan eski yönetim yolunu kaldırma.

### İzin verilecek akışlar

Örnek portlar hedef tasarımdır. Tüm makinelerde giriş, çıkış ve yönlendirme varsayılan olarak kapalı. Gereken yerel döngü, kurulu bağlantı dönüşleri, ağ yapılandırması ve bağlantı sağlığı için zorunlu kontrol trafiğini ayrıca tanımla. Sunucu `nftables` kuralları özel arayüzleri, IPv4/IPv6’yı, tünelleri ve konteyner yönlendirmelerini de kapsar.

| Kaynak | İzinli hedef ve protokol | Sınır |
| --- | --- | --- |
| İnternet | Sadece dış VPN ucuna seçilen UDP portu | Örnek 51820. Sabit eşler için kaynak kısıtı. Panel, API ve yönetim doğrudan kapalı |
| Personel ağı | Ortama ait panel HTTPS 443 → özel 8443 | [Panel](../../../../src/staff/main.ts) tüm arayüzlerde dinleyebildiğinden yalnız geçit kaynağını kabul et |
| Ürün ağı | Atanmış özel API adı TCP 443 → uygulama makinesi aktarımı → `127.0.0.1:HC_PORT` | TLS [API’de](../../../../src/main.ts) sonlanır. Panel, PostgreSQL ve komşu ürün erişimi yok |
| Ayrı yönetim ağı | Süreli ve kayıtlı işletim erişimi | Yalnız izinli hedef ve rol. Kalıcı ortak yönetici anahtarı yok |
| Panel, API, işçi ve intake | Gerekli veritabanlarına TCP 5432, `verify-full` | Servise özel rol, zorunlu satır politikası, şema sahibi ayrı. Panelin katalog erişimi yalnız development `sink` için özel mTLS |
| Kimlik aracıları | Kendi ortamının sır/sertifika servisine TLS | Sadece tanımlı yollar. API süreci ve tarayıcı bulut yetkisi almaz |
| İşçi, intake ve bağımsız kontrolcü | Denetimli çıkış üzerinden ayrı HTTPS 443 izinleri | İşçi SES, intake SQS, kontrolcü onaylı sağlık sorguları. Geçici rol alma işini ilgili kimlik aracısı yapar |
| Personel sunucusu, gözlem, kurulum | Gereken OIDC, denetim arşivi, özel izleme, imaj ve yedek hedefleri | Her birim için ayrı liste. Ölçüm ucu özel CA ve erişim anahtarıyla korunur |

Özel DNS ve zaman sunucularına gerekli 53 ve 123 trafiğini sınırla. Dış hedefler değişken IP kullanıyorsa alan adı ve TLS kimliğini doğrulayan kontrollü çıkış kullan. Sınırsız HTTPS izni verme. Geçit bağlantı ve hız sınırlarını aktarım öncesi uygular. [Loopback kaynağını paylaşan](../../../../src/api/traffic.ts) istemcileri gerçek geçit üzerinden birlikte ölç. Tarayıcı başlıklarından kaynak kimliği türetme.

## M4d-05 · Sırlar ve ilk kayıt

**Referans.** Ayrı bir güven alanında [OpenBao KV v2](https://openbao.org/docs/secrets/kv/kv-v2/) ve [PKI](https://openbao.org/docs/secrets/pki/). Çevrimdışı kök, ortam ve kullanım amacına ayrılmış ara otoriteler. Sır sunucusunun kendi TLS güveni ve kilit açma materyali kendisine erişmeye bağlı olamaz. Üretimde ayrıca yönetilen hizmet veya bağımsız arıza alanlarında [çoğunlukla çalışan depolama](https://openbao.org/docs/configuration/storage/raft/), şifreli dış yedek, [ayrı kurtarma sorumluları](https://openbao.org/docs/concepts/seal/) ve [iki denetim hedefi](https://openbao.org/docs/audit/) için bütçe gerekir. Tek CX22 üzerinde üretim sır kasası kurma.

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

**Kanıt ve dönüş.** [Ağ plan testleri](../../../../infra/hetzner/network.tftest.hcl), [özel hizmet](../../../../test/private.test.ts), [platform](../../../../test/platform.test.ts) ve [canary](../../../../test/rollout.test.ts) senaryoları genişletilir. Gerçek laboratuvarda iki istemci, iki API örneği, farklı ağlar, iki yenileme, uygulama yeniden başlatma, bağlantı kaybı, kasa kilidi, geri dönüş ve gecikmiş sürüm denenir. Erişim matrisini hem izinli hem reddedilen akışlarla doğrula. Yetkili konsoldan son bilinen ağ kurallarını geri yükle. İptal edilmiş kimliği veya eski yetkili yedeği etkinleştirme. [Kabul](qualification.md) için süre ve başarısızlık kaydı gerekir.
