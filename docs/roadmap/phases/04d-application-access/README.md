# M4d · Uygulama Kimliği, Güvenli Bağlantı ve Entegrasyon Yönetimi

**25 Aralık 2026 · Uygulama kaydı · 12 görev.** Başlangıç revizyonu `359d440`. Bu faz, bir ürün ekibinin sağlayıcı hesabına erişmeden kendi sunucusunu HodeConnect’e bağlaması için gerekenleri tanımlar. [Karar 0016](../../../decisions/0016-application-access.md) yerel geliştirme için incelendi. Saha kabulü açık. İlk gerçek ürün bağlantısı bu fazın çıkışını bekler.

**Üretim tercihi · M4d-04.** [Tek CX23, maliyet ve CX33’e geçiş](infrastructure.md) düşük hacimli ilk ürünün hedefidir. Önceki dört VM yerleşimi alternatif olarak kalır. Tek sunucu arızasının etkisi, saha ölçümleri ve geri yükleme süresi M4d-12’de değerlendirilir. [Tek VM profili](../../../../infra/single/main.tf) bağımsız durumda çalışır.

[Mimari karar önerisi 0016](../../../decisions/0016-application-access.md) · [Panel ve API](portal.md) · [Hetzner, VPN ve kimlik](infrastructure.md) · [DNS ve sağlayıcı seçimi](providers.md) · [Bağlantı, durdurma ve kabul](qualification.md) · [T49–60](../../acceptance.md#m4d-plan)

## Hangi sorunu çözüyoruz?

Bugün [özel API](../../../runbooks/private.md) açılışta dosyadan yüklenen kimlikleri denetler. [Panel](../../../../staff/tasks.js) kayıtlı kapsamın durumunu gösterir, duraklatabilir ve anahtar iptal edebilir. Yeni uygulama kurmak, sertifika değiştirmek ve yetkili göndericiyi seçmek birden çok işletim adımı gerektirir. Kısa ömürlü istemci sertifikası yenilendiğinde mevcut üretim onayının nasıl doğrulanacağı da çözülmelidir.

**Hedef deneyim.** Yönetici mevcut portalda **Uygulamalar → Yeni uygulama** ile başlar. Kapsamı, göndericiyi, şablonu, izinleri, bütçeyi ve uygun sağlayıcıyı seçer. Ürün sunucusu kendi kimliğini edinir. Yönetici gerçek istemciden gelen son denetimi görür. Gönderim açılmadan önce eksik koşullar tek ekranda görünür. Durdurma durumunda hangi yetkinin kesildiği ve daha önce devredilen iletiler açıkça izlenir.

**İlk örnek.** UptimeFinch için kritik olmayan `alerts` bildiriminin sentetik kopyası. Relavium bağımsız ikinci kapsam ve yalıtım kontrolü. Bu seçim [M0-01 ürün kararını](../00-scope/README.md), gerçek giriş kodu veya yenileme onayını karşılamaz.

## İncelemede verilecek kararlar

| Karar | Öneri | En geç ne zaman? |
| --- | --- | --- |
| Uygulama oluşturma | Mevcut `admin` rolüne yalnız yetkili olduğu proje ve ortamda oluşturma izni ver. Kapsam içindeki rutin işlerinde ikinci çalışan onayı arama. | 1. adımın tasarım onayı |
| Üretim boyutu | Bir CX23 ile başla. İhtiyaç ölçülürse CX33’e geç. Mevcut CX22’nin tipini ve geçiş seçeneğini doğrula. | İlk sunucu değişikliğinden önce |
| Ağ ve sır hizmeti | Mevcut kurumsal altyapı varsa koşulları karşılaştır. WireGuard aynı sunucuda. Kurumsal kimlik, kasa, bağımsız alarm ve yedek dışarıda. Ortak hizmetlerin maliyetini ayrıca doğrula. | 2. adımın saha kurulumu |
| Gönderici adresi | Kök alanlardaki `info@…` isteğini korumak için gelen posta ve mevcut alt alan şartını çöz. İlk deneme için yanıta açık ayrı alt alan önerisini incele. | M3 gönderici kararı |
| AWS hesabı ve kapsamı | Mevcut onay staging geçmişi olan hesaba ait. M4 bağımsız hesap kuralını koru. Yeni hesabın uygunluğunu ayrıca doğrula. | Üretim planını bağlamadan önce |
| Sağlayıcı değişimi | DNS kayıtlarının yönetimi ve gönderici yetkisi ayrı. M4d’de seçim ve sentetik geçiş, M5’te gerçek Zoho CPaaS. | 3. adımın rota tasarımı |

## İş listesi

| ID | State | Teslimat ve sorumlu | Cases | Plan |
| --- | --- | --- | --- | --- |
| M4d-01 | blocked | Platform ve erişim. Proje içinde oluşturma yetkisi, uygulama ve ortam kaydı, taslak, değişmez sürüm, geçiş ve geri dönüş | T09, T39, T49 | [Kayıt ve yetki](portal.md) |
| M4d-02 | blocked | Ürün ve UX. Mevcut panelde liste, kurulum, ayrıntılar, izinli rol görünümleri, iki dil ve erişilebilirlik | T44, T45, T50 | [Panel akışları](portal.md) |
| M4d-03 | blocked | Backend ve katalog. Gönderici, yanıt profili, izinli şablon ve sürüm, anahtar başına en dar API yetkisi, yayın farkı | T03, T32, T34, T51 | [Sözleşme](portal.md) |
| M4d-04 | blocked | Altyapı. Tek CX23 üretim profili, mevcut makinenin devri, özel ağ, VPN, trafik kuralları, maliyet ve CX33 geçişi | T16, T40, T52, T60 | [Ağ ve kurulum](infrastructure.md) |
| M4d-05 | blocked | Platform ve güvenlik. Merkezi sır yönetimi, ilk kimlik teslimi, süreli API anahtarları ve Hetzner iş yüklerine geçici AWS rolleri | T12, T19, T53 | [Sır yaşam döngüsü](infrastructure.md) |
| M4d-06 | blocked | Kimlik ve backend. İstemci ve sunucu sertifikası, otomatik yenileme, sürümlü kimlik doğrulaması ve süre sonu | T01, T09, T54 | [Sertifika yenileme](infrastructure.md) |
| M4d-07 | blocked | Alan adı sahibi ve teslimat. Hostinger kayıt farkı, doğrulama, DKIM, SPF, DMARC, dönüş ve gerçek yanıt yolu | T14, T15, T55 | [DNS seçenekleri](providers.md) |
| M4d-08 | blocked | Backend ve operasyon. Uygulama ve ortam için sürümlü sağlayıcı seçimi, uygunluk, geçmiş bağlar ve geri alma | T06, T18, T19, T56 | [Sağlayıcı seçimi](providers.md) |
| M4d-09 | blocked | Finans, platform ve operasyon. Eşzamanlı kota, bütçe, SES hesap sınırları, geri bildirim ve sandbox sonrası test ayrımı | T11, T13, T15, T57 | [SES ve maliyet](providers.md) |
| M4d-10 | blocked | Ürün entegrasyonu. Gerçek istemci yolunu gönderimsiz doğrulama, kurulum çıktısı, bağlantı durumu ve tanı | T09, T23, T58 | [Ürün bağlantısı](qualification.md) |
| M4d-11 | blocked | Operasyon ve güvenlik. Kalıcı durdurma, anahtar ve sertifika iptali, erişim geçmişi, bağımsız alarm ve yeniden açma | T05, T12, T16, T59 | [Olay yönetimi](qualification.md) |
| M4d-12 | blocked | Yayın, veri, UX ve bağımsız inceleyen. Kapalı kurulum, kesinti, yedekten dönüş, iki ürün provası ve entegrasyon kararı | T17, T46, T47, T48, T60 | [Saha kabulü](qualification.md) |

## Dört teslim adımı

Aynı adımın görevleri birlikte teslim edilir. Her adımda sözleşme, kod, geçiş, olumsuz durumlar, ölçüm ve kılavuz birlikte incelenir. Uygulama commit’inin ardından iki ayrı inceleme turu, doğrulanan bulguların düzeltmeleri ve [kanıt kaydı](../../../engineering/change-template.md) gerekir. Saha yetkisi yoksa yalnız yerel kapsam doğrulanabilir.

| Sıra | Kapsam | Denenecek sonuç | İlerlemeyi durduran bulgu |
| --- | --- | --- | --- |
| 1 | 01–03 | Yetkili yönetici iki üründen birine taslak açar, kapalı ortam oluşturur, yalnız kendi gönderici ve şablonunu seçer. Boş, eski ve çakışan kayıttan dönülür. | Yanlış kapsama erişim, sessiz yetki artışı, kayıp düzenleme |
| 2 | 04–06 | Yetkili özel istemcilerden kimlik edinme, yeni bağlantıya geçiş ve iptal. Önce yalıtılmış laboratuvar, sonra onaylı test ağı. | Açık hizmet portu, kilitlenme halinde bağımsız kurtarma yokluğu, yeniden yetkilenen eski kimlik |
| 3 | 07–09 | İki sentetik sağlayıcı ile seçim ve dönüş, iki ürünle eşzamanlı bütçe, SES durum değişikliği ve eksik geri bildirim provası | Çakışan DNS, tekrar teslim, paylaşılan kotanın aşılması, yetkisiz canlı yol |
| 4 | 10–12 | Gerçek ağda iki sentetik istemci, tek CX23 ile yük ve kesinti, CX33 geçiş provası, yalıtılmış geri yükleme ve imzalı karar | Kaybolan iptal, belirsiz teslimin tekrarı, ölçülmemiş kurtarma veya kritik kullanıcı hatası |

**Başlangıç.** Plan incelemesinden sonra [M4c yerel çıktıları](../04c-platform/README.md) ile çevrimdışı geliştirme yapılabilir. M0-02…04 bütçe, veri ve operasyon kararları, envanter ve kurtarma erişimi doğrulanmadan ücretli veya mevcut harici kaynakları değiştirmeyin. Önceden bildirilen CX22 ile hedef CX23’ün envanterini kurulum öncesinde ayırt et.

**Çıkış sırası.** M0, M2, M2b, M2c ve M3 kabulü ile [M4d-12 saha kanıtı](qualification.md) gerekir. M4c’nin kimlik, ortam ve yayın kontrolleri aynı ortamda fiilen doğrulanır. M4c’nin tüm faz olarak kapanması M4b’ye bağlı olduğundan ön koşul yapılmaz. M3 sağlayıcı testleri ve M4d provaları gerçek ürün bağlamadan, sentetik istemciyle yapılır. Ardından [M4-01…03](../04-rollout/README.md) kapsamında ilk gerçek uygulama bağlanır. M4-04 ayrı süre, alıcı ve harcama kararı gerektirir.

**Kapsam sınırı.** [Stockholm erişimi](../03-ses/qualification.md#production-access-granted) açıldı. Genel gönderim kapalı kalır. İkinci gerçek adaptör ve canlı taşıma [M5](../05-portability/README.md), gelen posta [M8](../08-conversations/README.md) kapsamındadır. MX işletimi, DNS sunucusu barındırma, serbest SMTP ve toplu harici alıcı gönderimi eklenmez.

**Geri dönüş.** Bir adım başarısızsa yeni erişimi ve gönderimi durdur, kanıt alımını sürdür, iptallerle uyumlu son doğrulanmış sürüme dön. Uyum kanıtlanamıyorsa kapalı kal. Planın kendisi yalnız belge değişikliğidir.

## Plan doğrulaması

25 Aralık 2026 · M4d-01…12 · `development`, temel sürüm `359d440`, macOS arm64, Node 22.23.1, pnpm 12.18.0 ve yalıtılmış PostgreSQL. [Yol haritası denetimi](../../../../checks/roadmap.py) 15 faz, 97 görev ve 60 senaryoyu eşleştirir. `pnpm verify` mevcut 184 hizmet testi ve bir gözlem alıcısı testinde geçti. `pnpm test:integration` iki testte üç sentetik ürünün mevcut istemcisini, `pnpm test:amazon` sentetik SES ile mevcut başlatıcıyı doğruladı. Yeni senaryolar bu testlerin kapsamında değildir. [M3 gözlemi](../03-ses/qualification.md#production-access-granted) yalnız hesap ve DNS okumasıdır. M4d uygulaması, envanter incelemesi ve bağımsız kabul açık.

[Genel sıra](../../README.md) · [Kabul kaydı](../../acceptance.md) · [Sürüm notları](../../../../CHANGELOG.md)
