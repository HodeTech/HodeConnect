# 0016 · Ürün sunucusunun kimliği ve teslimat yetkisi

25 Aralık 2026 · **Yerel uygulama kararı, saha kararı açık** · [M4d-01…12](../roadmap/phases/04d-application-access/README.md) · Ürün, platform, güvenlik, veri, finans ve operasyon. [0013](0013-controlled-release.md), [0014](0014-amazon-console.md) ve [0015](0015-staff-platform.md) önceki kararları kaydeder. 0014’ün sandbox koşulu korunur. Üretim hesabında kullanım kararı yeniden değerlendirmeye açıktır. Bu kayıt özel dağıtım için önerilen değişiklikleri tanımlar.

## Bugün

~~~mermaid
flowchart LR
  Owner[Operatör] --> File[Korumalı uygulama kaydı]
  File --> API[Özel API]
  File --> Worker[İşçi]
  Backend[Ürün sunucusu] -->|mTLS ve Bearer| API
  API --> Ledger[(Hizmet defteri)]
  Portal[Personel paneli] -->|Duraklat ve iptal et| Ledger
  Worker --> Ledger
  Worker --> Route[Önceden bağlı tek rota]
~~~

[Uygulama kaydı](../../src/access/registry.ts) bir kapsam için tek `workload` parmak izi taşır. [HTTPS](../../src/access/tls.ts) istemci sertifikasının süresini 24 saatle sınırlar. [Kurulum planı](../../src/platform/plan.ts) kayıt özetini, [SES profili](../../src/delivery/ses/profile.ts) iş yükünü, [canary incelemesi](../../src/delivery/canary.ts) kayıt ve rol oturumlarını sabitler. Sertifika dosyasını her gün değiştirmek tek başına geçerli bir yenileme sağlamaz. Mevcut geçit ve özel alan adı atamaları [OpenTofu envanterinin](../../infra/hetzner/main.tf) dışındadır.

## Önerilen akış

~~~mermaid
flowchart TB
  Staff[Çalışan] -->|VPN ve OIDC ile MFA| Portal[Mevcut personel paneli]
  Portal --> Draft[(Kapsam, taslak ve karar kaydı)]
  Draft --> Publisher[Bağımsız sürüm yayımlayıcı]
  Publisher -->|İmzalı kapsam ve sürüm| Runtime[(Yerel politika ve iptal kaydı)]
  Stop[Yetkili acil durdurma] --> Runtime
  PKI[Merkezi sır deposu ve özel CA] -->|Sınırlı kimlik teslimi| Client[Ürün sunucusu]
  Client -->|Özel ağ veya VPN| Edge[TCP geçidi]
  Edge -->|TLS aynen iletilir| API[Özel API]
  API --> Runtime
  API --> Ledger[(Kapsamlı mesaj ve maliyet defteri)]
  Worker[İşçi] --> Runtime
  Worker --> Ledger
  Worker -->|Sabit rota| Provider[Yetkili sağlayıcı]
  Provider --> Intake[Geri bildirim]
  Intake --> Ledger
  DNS[Yetkili DNS] -. Gönderici kanıtı .-> Publisher
  Provider -. Kimlik ve sağlık kanıtı .-> Publisher
~~~

Ürün yalnız HodeConnect’in özel adresini bilir. Alan adı sunucuları gönderme yetkisi ve dönüş bilgisi yayımlar. Hangi sağlayıcıya HTTPS çağrısı yapılacağını, kabul anındaki doğrulanmış HodeConnect politikası belirler. Panel veya DNS sunucusu normal gönderimde ara sunucu olmaz.

## Kararlar ve bedeller

| Seçim | Gerekçe, alternatif ve maliyet |
| --- | --- |
| Mevcut panel ve ayrı yönetim sözleşmesi | İkinci panel kimlik, oturum ve denetimi çoğaltır. Yeni ekranlar mevcut personel API’sini genişletir. Projede oluşturma ayrı ve dar bir yetkidir. Uygulama yöneticisi kendi kapsamının tüm işlerini yürütür. |
| Ortam başına özel ağ, süreç başına tek üretim kapsamı | Ortak panel deneyimi bütün ortamlarda tek hizmet hesabı gerektirmez. İmzalı envanter ve ortam başına oturum gerekir. Çoklu kapsam maliyeti izlenir. Ürün API’si genel internete açılmaz. |
| Özel ağ, WireGuard, sunucuda trafik kuralları ve uçtan uca TLS | Yalnız IP’ye güvenmek istemciyi ve işlemi tanımlamaz. Uçtan uca sertifika kontrolü ve ayrı anahtar, cihaz kaybında bağımsız iptal sağlar. Erişim, çıkış ve kurtarma geçitleri işletim yükü ekler. |
| Merkezi sır deposu ve özel sertifika otoritesi | OpenBao referans kurulumudur. Uzun ömürlü ortak bulut anahtarı veya portalda gösterilen özel anahtar gerektirmez. Ayrı barındırma, kurtarma, bakım ve nöbet gerekir. Mevcut yönetilen bir hizmet aynı koşulları karşılarsa ikinci altyapı kurmadan karşılaştır. |
| Sürümlü, doğrulanmış yayın ve ayrı kalıcı durdurma | Her istekte panele, DNS’e veya bulut API’sine bağımlılık önlenir. Yeni hak ancak yürürlükteki sürüm doğrulanınca açılır. Daraltma ve iptal, sıradaki dağıtımı beklemeden birincil veritabanında uygulanır. İki kayıt arasında uzlaştırma gerekir. |
| Ayrı DKIM ve dönüş adları, ilk aşamada kontrollü DNS değişikliği | Sağlayıcıyı değiştirmek için tüm bölgeyi devretmek geniş yetki gerektirir. Her yeni alan adı ve sağlayıcı için kimlik ispatı sürer. Aynı anda iki doğrulama mümkünse normal seçimde DNS yazımı gerekmez. |
| İlk aşamada SES, iki sentetik adaptör ile rota provası | Yeni bir iş için tek sağlayıcı seçmek maliyet ve tekrar riskini sınırlar. İkinci gerçek sağlayıcı için [M5](../roadmap/phases/05-portability/README.md) imzalı geri bildirim, veri işleyen incelemesi ve saha kanıtı gerekir. |

## Geçiş ve uyumluluk

1. **M4d-01, 03.** Eski kayıtlar salt okunur içe alınır. Normalleştirilen kapsam, mevcut yetkiler, sürüm, özet, bağlar ve maliyetler karşılaştırılır. Yetkisiz satır veya kayıp iptal varsa durulur. Yeni kayıtlar kapalı başlar. Eski ve yeni yazıcı aynı kapsamı eşzamanlı yönetmez.
2. **M4d-05, 06.** Yeni biçim iki imzalı kaydı birlikte doğrular. Politika kaydı izin verilen iş yükü, kayıt yetkilisi, sertifika profili, rota ve bütçeyi sınırlar. Süreli kayıt yalnız aynı politikanın izin verdiği anahtar, sertifika ve rol oturumlarını bağlar. [Yenileme kuralları](../roadmap/phases/04d-application-access/infrastructure.md) eski kontrolleri yeni kanıtla karşılamadan devreye alınamaz. Eski tek parmak izi yolu onaysız genişletilmez.
3. **M4d-08, 09.** [Mevcut bağlar](../../src/messages/render.ts), idempotency kayıtları ve geçmiş geri bildirimler aynı kalır. Yeni rota yalnız yeni niyetler içindir. Bir sağlayıcının eksik özelliğini sessizce devre dışı bırakma. Birikmiş engeller ve rezervasyonlar geçişte korunur.
4. **M4d-10…12.** Mevcut altı `/v1` çağrısı ve gövdeleri korunur. İş yükünün kurulum ve tanı kanalı operatör yetkisi taşımaz. Eski kullanıcı arayüzüne dönüş yeni durdurmayı kaldıramaz. Eski hizmet sürümü yeni iptalleri okuyamıyorsa geri dönüş yalnız kapalı konumda yapılabilir.

## Tasarım incelemesi

25 Aralık 2026 · `359d440` ile karşılaştırma. Bu bir plan incelemesidir. Bağımsız güvenlik ve üretim kararı açıktır.

- **M4d-01, 02.** Yeni uygulama henüz bir personel kapsamı taşımıyor. Oluşturmayı mevcut herhangi bir `admin` kaydına bağlamak komşu projelere hak verir. Proje yetkisi, ilk yönetici ataması ve uygulama seçimi ayrı denetlenir.
- **M4d-04…06.** İlk taslaktaki dört özel VM ve harici VPN geçidi varsayımı düşük başlangıç hacmi için aşağıdaki tek VM önerisiyle güncellendi. Kök güveni ve acil kurtarma aynı düğüme emanet edilmez.
- **M4d-07…09.** AWS erişim durumu değiştiği için 0014 yeniden açıldı. Eski sandbox koşulu korunur. Birincil adresteki Null MX ve mevcut `ses-canary` alt alan adı şartı, ürün sahibi seçiminden önce çözülmelidir. [Sağlayıcı değerlendirmesi](../roadmap/phases/04d-application-access/providers.md) bu farkı açılış engeli sayar.
- **M4d-10…12.** Panelden yapılan sunucu kontrolü ürünün kendi bağlantısını kanıtlamaz. Başarılı API erişimi de gönderim onayı sağlamaz. İptal öncesi devredilmiş iş, belirsiz teslim ve yedekten dönen izinler ayrı sınanır.

**Yeniden açma koşulları.** Genel internetten ürün erişimi, dış müşteriler, DNS yazma yetkisi, yeni veri bölgesi, farklı güven kökü, ikinci gerçek adaptör, otomatik sağlayıcı geçişi, daha yüksek erişilebilirlik gereksinimi veya birden fazla üretim kapsamının birleştirilmesi. Sorumlular ilgili veri akışı, maliyet, bağımsız denetim ve geri dönüşü kayda geçirir.

## 25 Aralık 2026 · M4d-04 ve M4d-12 · Üretim yerleşimi

**Plan tercihi.** Hesap sahibi düşük hacim ve maliyet nedeniyle tek CX23 ile başlamayı, ihtiyaçta CX33’e geçmeyi seçti. [Fiziksel yerleşim ve geçiş](../roadmap/phases/04d-application-access/infrastructure.md) dört mantıksal görevi bir sunucuda toplar. [0015](0015-staff-platform.md) kapsamındaki ortam, oturum ve yayın ayrımları korunur. Mevcut dört özel sunucu profili alternatif olarak kalır.

**Bedel.** Aynı arıza alanı ve makine yöneticisine bağımlılık kabul öncesi raporlanır. Tek VM’in genel adresi yalnız VPN’e hizmet eder. Özel sunucular arasına konan fiziksel ağ sınırları yerelde ayrı süreç, rol, dinleme adresi ve güvenlik duvarı kurallarıyla uygulanır. Yedekleme, yetki iptali ve alarmın sunucu dışında çalışması gerekir. Kurtarma hedefleri veya hizmet ayrımı sağlanmazsa ek kaynak maliyetini tekrar değerlendir. Bu tercih üretimi açmaz.

## Uygulama incelemesi · 25 Aralık 2026 · M4d-01…12

[Mevcut oturum](../../src/staff/session.ts), [ilk atama](../../src/staff/sync.ts), [yazma sırası](../../src/staff/service.ts) ve [kapsam kilidi](../../src/storage/transaction.ts) incelendi. Kararlar şu sırayla uygulanır.

1. Oluşturma yetkisi yalnız seçili yönetici üyeliği, dizin faktörü, kurulum nesli, proje ve ortamla geçerlidir. Hedefte iki başlangıç yöneticisinin tanımlanması ayrı dizin işlemidir. Yeni hedefin kataloğu yoksa izinler boş kalır. Komşu uygulamanın içeriğini kopyalama.
2. Tek VM için ayrı durum, salt okunur devralma ve sürümlü kimlik gerekir. Kısa ömürlü kimlik mevcut canary sabitlemelerini genişletemez. Kapalı hazırlık ve üretim gönderimi ayrı değerlendirilir.
3. Politika önerisi bir dağıtım talebidir. Hizmette ölçülen sürüm, denetlenmiş imza ve geçerli kanıt olmadan uygulanmış sayılmaz. Yönlendirme ve limitler yalnız yetkili üst sınır içinde değişebilir.
4. Acil durdurma normal yayın ve bekleyen işlem kuyruğundan bağımsız çalışır. Birincil hizmet kilidi kalıcı kararın sırasını belirler. Bağımsız müdahale yolu, geri bildirim ve arşiv korunur.

Saha kararı için [T49–60](../roadmap/acceptance.md#m4d-plan) açık. Doğrulanmış fiziksel erişim ve geri dönüş yolu olmadan mevcut sunucu veya DNS değiştirilmez.
