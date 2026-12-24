# M4c-02, M4c-08…10 · Hetzner, ortamlar ve yayın planı

24 Aralık 2026 · Platform, operasyon ve yayın sorumluları · T12, T16, T17, T39, T40, T46–T48. [0015 önerisi](../../../decisions/0015-staff-platform.md). Bu belge hedef akışı tarif eder. Bugün [CI](../../../../.github/workflows/verify.yml) dağıtım yapmıyor.

## M4c-02 · Ortam sözleşmesi

| Yer | Veri ve yetki | Giriş ve teslimat |
| --- | --- | --- |
| Yerel demo | Geçici kullanıcı ve veritabanı | Loopback, sentetik `sink`. [Mevcut komut](../../../runbooks/staff.md) korunur. |
| PR / CI | Her çalışma için silinen örnekler, sahte kimlik sağlayıcısı | İnternet üzerinden panel yayını, ortam sırrı ve gönderim yok |
| Yerel Amazon denemesi | Ayrı kalıcı test defteri ve süreli roller | [Manuel onaylı deneme](../../../runbooks/amazon.md) otomasyon dışında kalır |
| Hetzner test | Ayrı proje, ad alanı, veritabanı, OIDC istemcisi, anahtar ve gözlem | Özel erişim. Varsayılan `staging` ve `sink`. Editör deneyi gerekiyorsa ayrı `development` ve `sink` kurulumu. SES kanıtı bağımsız M3 ortamında. |
| Hetzner üretim | Ayrı proje ve güven kökü. Her onaylı üretim kapsamı için bağımsız süreç ve veri sınırı | Yalnız imzalı aday, onaylı rota ve özel giriş. Gönderim ayrı kararla açılır. `production` profiline test rotası takma. |

**Yapılandırma.** Sürümlü, bilinmeyen alanları reddeden bir şema tasarla. Proje, ortam, alan adı, kapsam, veritabanı kimliği, veri bölgesi, kimlik sağlayıcı, sır sürümü, geçiş aralığı, imaj özeti ve gözlem hedefini birbirine bağla. Derlenmiş kritik ayarları maskeleyerek planla karşılaştır. İşlem öncesinde beklenen ortamı bağımsız dağıtım kimliğinden doğrula. Eksik ayarda başka ortama, yerel parolaya veya alternatif göndericiye dönme. Uygulama sayfasında yalnız güvenli sürüm, sağlık ve son başarılı kurulum zamanını göster.

**İlk topoloji.** OpenTofu ile ayrı projeler ve kilitli, şifreli uzak durum öneriliyor. Linux hizmetlerini systemd ile, süreçleri ayrı kullanıcı ve sabit özetli OCI imajlarıyla yönet. Ortam başına ağ geçidi, personel ve uygulama iş yükleri ile ayrı PostgreSQL sunucusunun kapasite ve fiyatını ölç. Panel, API, işçi, intake, denetim aktarımı ve geçiş sahibinin sırları ayrıdır. Tek veritabanı düğümü kesinti riski taşır. Onaylı kurtarma hedefi karşılanmazsa üretimden önce ayrı arıza alanında yedek düğüm ve kontrollü geçiş provası gerekir.

| Kurulum sırası | Kanıt ve hata davranışı |
| --- | --- |
| 1. Envanter ve maliyet | Bölge ve veri işleme onayı, normal/pik yük, disk ve yedek büyümesi, trafik, izleme, lisans ve vergi dahil aylık tahmini M0-02…04 ile karşılaştır. Sorumlu, üst sınır ve test ortamının kaldırılacağı tarih kayda geçmeden kaynak açma. Testte bütçe aşımında büyümeyi durdur. Üretim verisini otomatik silme. |
| 2. Erişim ve ağ | Personel için yönetilen özel erişim ve HTTPS. Uygulama API’sinde [mTLS sonlandırmasını](../../../runbooks/private.md) koru. Veritabanı, yönetim portları, metrikler ve arşiv internete kapalı. [Hetzner özel ağında](https://docs.hetzner.com/cloud/networks/faq/) TLS zorunlu. [Cloud Firewall](https://docs.hetzner.com/cloud/firewalls/faq/) kapsamı dışında kalan özel ağ için makine üzerinde de kuralları doğrula. DNS, saat, sertifika yenileme ve dış bağlantıları rol bazında tanımla. |
| 3. Kimlik ve sırlar | [Hetzner proje yetkisi](https://docs.hetzner.com/cloud/api/getting-started/generating-api-token/) yalnız ayrı altyapı işinde kullanılır. İmaj derleme ve panelin bulut yönetim yetkisi yoktur. Korumalı sır deposundan sürümlü dosya bağla. Koda, imaja, CI çıktısına ve altyapı planlarına açık sır koyma. Döndürme, iptal ve eski sürümle çalışmanın durmasını sına. AWS gerekiyorsa makine başına kısa ömürlü rol edinimini ayrıca doğrula. [IAM Roles Anywhere](https://docs.aws.amazon.com/rolesanywhere/latest/userguide/introduction.html) bir adaydır. CI veya kişisel CLI oturumunu sunucuya taşıma. |
| 4. Tekrarlanabilirlik | Boş projede kur, ikinci planda fark olmadığını kanıtla. Üretim veritabanı ve yedek için silme koruması uygula. Günlük sapma kontrolü değişikliği raporlar, otomatik düzeltmez. Değişiklik ve bakım penceresinde bağımsız kontrol yolu çalışır. |

## M4c-08 · Derleme ve doğrulama

1. **PR ve development.** [Mevcut kontrolleri](../../../engineering/delivery.md) koru. Personel sözleşmesi, rol matrisi, çoklu oturum, erişilebilirlik, ortam şeması, altyapı doğrulaması, geçiş ve geri uyumluluk testlerini ekle. Katkı kodu yalnız salt okunur, yalıtılmış ve geçici çalıştırıcıda işlenir. Yayın yetkisi, özel ağa erişim ve kalıcı önbellek paylaşımı yoktur. Gerekli kontrollerin atlanmadığını kanıtla. M2-09’daki iptal edilen analizi ve üç action’ın Node 20 uyarısını kapat. Zorunlu bir kontrol iptal edildiyse terfi bekler.
2. **Korumalı main.** Tam commit’e sabitlenmiş action’lar, kilitli bağımlılıklar ve temiz kaynak kullan. Uygulama, personel sunucusu, statik varlıklar, geçişler, izinler ve yapılandırma şemasının envanterini çıkar. Demo başlatıcıyı, test hesaplarını ve yerel konsolları dışarıda tut. Paketi sıfırdan başlatıp varlıkların eksiksiz olduğunu doğrula. Kaynak, test sonuçları, bileşen listesi, imaj özetleri ve uyumlu önceki sürümü tek sürüm kaydına bağla.
3. **Bağımsız doğrulama.** [GitHub kaynak kanıtını](https://docs.github.com/en/actions/concepts/security/artifact-attestations) kurulum hedefinde beklenen depo, iş akışı, dal, commit ve özete karşı doğrula. Ayrı inceleyen, süreli ortam kararını aynı özete ve ortam yapılandırma sürümüne bağlar. [Geçici imzalı yerel prova](../../../../scripts/release.mjs) yayın yetkisi vermez. Bozuk, iptal edilmiş, eski veya yanlış ortam için verilen onayı reddet.

## M4c-09 · Aynı paketi taşıma

~~~mermaid
flowchart LR
  PR[PR ve development] --> Test[Salt okunur CI]
  Main[Korunan main] --> Check[Zorunlu kontroller]
  Check --> Build[Bir kez derle ve imzala]
  Build --> Registry[Korumalı imaj deposu]
  Registry --> Stage[Otomatik sentetik test kurulumu]
  Stage --> Proof[Sağlık ve geri dönüş kanıtı]
  Proof --> Gate[Bağımsız ortam onayı]
  Gate --> Deploy[Üretime aynı özet]
  Deploy --> Observe[Gözlem ve karar]
  Observe -->|Uyumsuzluk| Stop[Dondur ve uzlaştır]
~~~

- **Yetki sınırı.** GitHub’da ayrı test ve üretim [ortamları](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments), dal sınırlaması ve kendi yayınını onaylama yasağı. Birden çok inceleyen tanımlamak çoklu onay sağlamaz. İkinci kişiyi dağıtım kaydında da doğrula. [OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect) destekli aracıda yalnız doğru depo, ortam ve korumalı iş akışına süreli yetki ver. Önerilen akışta ortamdaki kısıtlı ajan izinli sürümü çeker. GitHub’dan sunucuya genel SSH, sürekli yönetici anahtarı veya genel amaçlı komut çalıştırma yoktur.
- **Kurulum öncesi.** Ortam ve veritabanı başına tek kurulum kilidi, monoton yayın sırası ve değişmez işlem kimliği. Kuyrukta eskimiş bir iş yeni sürümün üzerine yazamaz. Çalışan geçişi yeni push ile kesme. Kilit, disk, bağımlılıklar, sertifikalar, yedek geri okuması, mevcut sürüm, panel yazmaları ve bekleyen işlemleri doğrula.
- **Geçiş.** [Geçiş ve rol sırasını](../../../engineering/delivery.md#deployment-order-through-schema-010) izle. İlgili yazıcıları durdur. Sahip rolüyle yalnız eksik geçişleri defter ve özet kontrolüyle bir kez uygula. Eski ve yeni süreçlerin birlikte çalışması kanıtlanmadıysa bakım penceresi kullan. Rol sınırlarını, RLS’yi, oturum deposunu ve eski uygulama uyumunu yeniden doğrula. Belirsiz sonuçta tekrar çalıştırmadan önce defteri oku.
- **Açılış.** API ve sağlık, geri bildirim, kapalı gönderim işçisi, personel salt okuma ve yetkili yazma sırasını [özel prosedürle](../../../runbooks/private.md) eşleştir. Testte sentetik giriş, mesaj, iptal, olay ve rol reddi çalıştır. Üretimde veri değiştirmeyen kontroller kullan. Dağıtım görevi gönderim izni veya yeni sağlayıcı oturumu üretemez.
- **Karar ve geri dönüş.** İlk 15 dakikayı ve en az bir tam gözlem penceresini izle. Yanlış kapsam, iptal edilmiş oturumun kabulü, eksik denetim, yanlış paket veya izinsiz gönderimde hemen dur. Sağlık, hata, gecikme ve kuyruk eşiğini onaylı M0 profilinden al. Paneli gerektiğinde salt okumaya al. Uyumluysa önceki imzalı özete dön, aksi durumda kapalı tutup ileri düzeltme uygula. Sonraki iptalleri, maliyetleri, sürümleri ve gönderim kararlarını geri saran otomatik veri geri yüklemesi yapma.

## M4c-10 · Kurtarma ve saha kararı

[Hetzner disk yedekleri](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/) bağlı Volume’ları içermez. PostgreSQL için [taban yedeği ve kesintisiz WAL arşivi](https://www.postgresql.org/docs/16/continuous-archiving.html), ayrı anahtar sahipliği, bağımsız şifreli saklama ve temiz ortamda zamana bağlı geri yükleme planla. Sır sürümleri, yapılandırma, erişim iptalleri ve denetim arşivi için ayrı kurtarma kanıtı tut. Yedek yaşı, arşiv kopukluğu, disk, sertifika ömrü, kimlik eşitleme gecikmesi ve eksik denetim için dışarıdan izleme ve e-postadan bağımsız nöbet kanalı gerekir.

1. Testte düğüm kaybı, kimlik sağlayıcı kesintisi, hatalı geçiş ve kesilen dağıtımı ayrı ayrı prova et. İki yayın aynı anda ilerleyemez. Acil durdurmayı panel çalışmadan da doğrula.
2. Gönderim ve personel yazma izni olmayan temiz hedefe dön. [Kurtarma prosedürüyle](../../../runbooks/recovery.md) yeni iptalleri, üyelikleri, onayları, eski oturumları, müşteri tercihlerini, belirsiz gönderimleri ve abone nesillerini uzlaştır. Uygulama, kimlik ve denetim verisini birlikte kontrol et.
3. Son güvenilir kayıt ile olay arasındaki veri kaybını, salt okunur dönüş ve güvenli yazmaya dönüş sürelerini ayrı ölç. M0-04 hedefleri ve M2-07 dayanım kanıtı yoksa üretim kararı açık kalır. Bağımsız kişi [UX sonuçlarını](experience.md), toplam maliyeti, revizyonu, olay kaydını, geri dönüş süresini ve açık riskleri inceler. İzin verilen kapsamı ve geçerlilik süresini kaydeder.

## Yerel altyapı kaydı · M4c-02

24 Aralık 2026 · Platform · T39, T40. [Plan doğrulaması](../../../../src/platform/plan.ts) her uygulama ve rota için tam eşleşme, ayrı etki alanları ve bağımsız makine kaydı ister. [OpenTofu modülü](../../../../infra/hetzner/main.tf) yalnız özel IP kullanan dört korumalı düğüm ve bir alt ağ tanımlar. [Çevrimdışı örnek](../../../../infra/hetzner/network.tftest.hcl) varsayımsal maliyet içerir. Gerçek fiyat teklifi değildir. Toplam aylık maliyete dört sunucu, özel erişim, IP, izleme, lisans, durum deposu, PITR, dış arşiv, trafik ve vergi dahildir. Her kalemi güncel teklifle ve kaldırma tarihiyle onaylat. Girdi değerleri kuruş cinsindedir.

- macOS arm64, OpenTofu 1.13.13 ile `tofu -chdir=infra/hetzner init -backend=false -lockfile=readonly`, `validate` ve `test` kullan. İlk prova sağlayıcıdaki küme ve sayısal kimlik varsayımını düzeltti. Test sağlayıcısı gerçek proje açmaz. [Ortam testleri](../../../../test/platform.test.ts) yanlış proje, sır sürümü, imaj, veri tabanı ve ortak güven kökünü reddeder.
- Platform sorumlusu ilgili proje için ayrı kilitli HTTP arka ucunu, zorunlu `TF_ENCRYPTION` ayarını, korumalı proje bağını, yönetilen ağ geçidini ve sertleştirilmiş özel imajı sağlar. Proje etiketi bulut kimliği kanıtı sağlamaz. İmaj ilk açılışta güvenilir kayıt olmadan erişim açamaz. Özel ağda da varsayılan ret uygula. Yönetilen erişimden yalnız HTTPS, API için uçtan uca mTLS, PostgreSQL için uygulama ve personel düğümlerinden TLS, yönetim için ayrı özel kanal kullan. Çıkışta yalnız role ait zaman, DNS, kimlik, arşiv ve sürüm adreslerini aç. Gönderimi kapalı tut.
- Ayrı ortam çalıştırıcısında depo kökünde `pnpm build` sonrasında günlük [sapma denetimini](../../../../scripts/platform-plan.mjs) `node scripts/platform-plan.mjs /protected/node /protected/install.tfvars.json /protected/test /protected/prod` ile çalıştır. Makine kaydı `environment, project, inventory, plan, state` içerir. `state` sırasıyla HTTPS adresi, kilit ve kilit açma adreslerinden oluşan normalleştirilmiş dizinin özetidir. `inventory` ve `plan` bağımsız olarak onaylı iki dosyanın kanonik JSON SHA-256 özetleridir. Çıkış 0 değişiklik yok, 2 inceleme, 1 hata. Günlükleri yalnız yetkili operatör görür. Otomatik uygulama ve silme yoktur. Sapmada terfiyi durdur ve son onaylı ayarı karşılaştır.
- Kalan T40 kanıtı gerçek iki plan, proje ve ücret, sır iptali, ağ reddi, drift uyarısı ve bağımsız geri yüklemedir. [M0 koşulları](../00-scope/README.md) tamamlanmadan kurulum yok.

**24 December 2026 · M4c-02** · First review of 6aa7c32 tightened registry, scope, generation, inventory and state binding checks and included infrastructure in documentation checks.

Komut her çalışmada ayrı geçici dizinde `tofu -chdir=infra/hetzner init -reconfigure -lockfile=readonly -input=false` çalıştırır. Onay süresi plan zamanında kontrol edilir. Herhangi bir onaylı uygulamanın hemen öncesinde operatör süreyi, envanteri ve proje kimliğini yeniden denetler.

**24 December 2026 · M4c-02** · Second review of 0a4112f isolated each drift run and verified workload fingerprints with independently pinned fixtures.
