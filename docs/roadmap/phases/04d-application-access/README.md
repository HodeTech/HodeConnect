# M4d · Uygulama Kimliği, Güvenli Bağlantı ve Entegrasyon Yönetimi

**27 Aralık 2026 · M4d-13.** [M4f ürün kurulumu](../04f-fleet/step5.md) ve [tüketici uyumluluğu](../04f-fleet/step6.md) güncel adayın yerel kanıtlarını içerir. Saha kabulü açık.

**27 Aralık 2026 · M4d-10.** [Ürün bağlantı kontrolü](qualification.md) için [güncel v2 ağ adımlarını](../../../integrations/network.md) izleyin. Eski konumsal komut satırı parametreleri kaldırıldı.

**25 Aralık 2026 · [PR #4 birleşti](../../acceptance.md#pr-4-merge).** M4d-01…12 için geliştirme ve yerel testler `main` dalında tamamlandı. T49–60 için [saha kabulü](../../acceptance.md#m4d-plan) bekleniyor.

[Karar 0016](../../../decisions/0016-application-access.md) yerel uygulamayı kapsar. Ürün ekibinin sağlayıcı hesabına erişmesi gerekmez. İlk gerçek ürün bağlantısı bu fazın çıkışını bekler.

**1 Ocak 2027 · M4d-14.** [İki özel CX23 ile sıfırdan kurulum](two-host.md) güncel hedeftir. A uygulama ve kendi veritabanını, B kimlik, kasa, izleme ve yedekleri çalıştırır. Ortak makine kullanılmaz. [Karar 0025](../../../decisions/0025-two-cx23.md) ve [T117](../../acceptance.md#iki-özel-cx23) planı tanımlar. Aşağıdaki önceki teslimatlar yeni hedefin saha kanıtı sayılmaz.

[Mimari karar 0016](../../../decisions/0016-application-access.md) · [Panel ve API](portal.md) · [Hetzner, VPN ve kimlik](infrastructure.md) · [DNS ve sağlayıcı seçimi](providers.md) · [Bağlantı, durdurma ve kabul](qualification.md) · [T49–60](../../acceptance.md#m4d-plan)

## Hangi sorunu çözüyoruz?

[Uygulamalar](../../../../staff/applications.js) ekranı yetkili yöneticinin kapalı kayıt oluşturmasını, izinleri sürümlemesini ve arşivlenecek talebi hazırlamasını sağlar. [Özel API](../../../runbooks/private.md) imzalı yapılandırmayı, güncel erişim neslini ve anahtar ile sertifika eşleşmesini denetler. Yeni kayıt tek başına kaynak oluşturmaz ve erişim vermez. [Ürün sunucusundaki denetim](../../../integrations/email.md) sağlayıcıya ileti göndermeden yapılır.

**Hedef deneyim.** Yönetici mevcut portalda **Uygulamalar → Yeni uygulama** ile başlar. Kapsamı, göndericiyi, şablonu, izinleri, bütçeyi ve uygun sağlayıcıyı seçer. Ürün sunucusu kendi kimliğini edinir. Yönetici gerçek istemciden gelen son denetimi görür. Gönderim açılmadan önce eksik koşullar tek ekranda görünür. Durdurma durumunda hangi yetkinin kesildiği ve daha önce devredilen iletiler açıkça izlenir.

**İlk örnek.** UptimeFinch için kritik olmayan `alerts` bildiriminin sentetik kopyası. Relavium bağımsız ikinci kapsam ve yalıtım kontrolü. Bu seçim [M0-01 ürün kararını](../00-scope/README.md), gerçek giriş kodu veya yenileme onayını karşılamaz.

## Uygulama kararları ve açık saha koşulları

| Karar | Uygulama | Doğrulama |
| --- | --- | --- |
| Uygulama oluşturma | Mevcut `admin` rolüne yalnız yetkili olduğu proje ve ortamda oluşturma izni ver. Kapsam içindeki rutin işlerinde ikinci çalışan onayı arama. | 1. adımda yerel rol denetimi geçti. Gerçek dizin bekleniyor. |
| Üretim boyutu | İki özel CX23 ve her ikisinde Hetzner Backup önerisi. Üçüncü makine için ölçülmüş ihtiyaç gerekir. | M4d-14 için [yerel çift kontrolleri](../04g-production/review.md#sonarcloud--c3234d9) geçti. Saha kabulü açık. |
| Ağ ve sır hizmeti | Yeni özel ağ, WireGuard, B’de HodeConnect’e özel Keycloak ve OpenBao. Ayrı yönetim girişi ve dış alarm. | M4d-14 saha kurulumu |
| Gönderici adresi | Kök alanlardaki `info@…` isteğini korumak için gelen posta ve mevcut alt alan şartını çöz. İlk deneme için yanıta açık ayrı alt alan önerisini incele. | M3 gönderici kararı |
| AWS hesabı ve kapsamı | Mevcut onay staging geçmişi olan hesaba ait. M4 bağımsız hesap kuralını koru. Yeni hesabın uygunluğunu ayrıca doğrula. | Üretim planını bağlamadan önce |
| Sağlayıcı değişimi | DNS kayıtlarının yönetimi ve gönderici yetkisi ayrı. M4d’de seçim ve sentetik geçiş, M5’te gerçek Zoho CPaaS. | 3. adımda sentetik geçiş doğrulandı. Canlı kabul açık. |

## İş listesi

| ID | Saha kabulü | Teslimat ve sorumlu | Senaryolar | Geliştirme |
| --- | --- | --- | --- | --- |
| M4d-01 | blocked | Platform ve erişim. Proje içinde oluşturma yetkisi, uygulama ve ortam kaydı, taslak, değişmez sürüm, geçiş ve geri dönüş | T09, T39, T49 | [✓ Tamamlandı · Kayıt ve yetki](portal.md) |
| M4d-02 | blocked | Ürün ve UX. Mevcut panelde liste, kurulum, ayrıntılar, izinli rol görünümleri, iki dil, erişilebilirlik ve kurulum ile etkin erişimin ayrıldığı yönetici deneyimi | T44, T45, T50 | [✓ Tamamlandı · Panel akışları](portal.md) |
| M4d-03 | blocked | Backend ve katalog. Gönderici, yanıt profili, izinli şablon ve sürüm, anahtar başına en dar API yetkisi, yayın farkı | T03, T32, T34, T51 | [✓ Tamamlandı · Sözleşme](portal.md) |
| M4d-04 | blocked | Altyapı. Tek CX23 üretim profili, mevcut makinenin devri, özel ağ, VPN, trafik kuralları, maliyet ve CX33 geçişi | T16, T40, T52, T60 | [✓ Tamamlandı · Ağ ve kurulum](infrastructure.md) |
| M4d-05 | blocked | Platform ve güvenlik. Merkezi sır yönetimi, ilk kimlik teslimi, süreli API anahtarları ve Hetzner iş yüklerine geçici AWS rolleri | T12, T19, T53 | [✓ Tamamlandı · Sır yaşam döngüsü](infrastructure.md) |
| M4d-06 | blocked | Kimlik ve backend. İstemci ve sunucu sertifikası, otomatik yenileme, sürümlü kimlik doğrulaması ve süre sonu | T01, T09, T54 | [✓ Tamamlandı · Sertifika yenileme](infrastructure.md) |
| M4d-07 | blocked | Alan adı sahibi ve teslimat. Hostinger kayıt farkı, doğrulama, DKIM, SPF, DMARC, dönüş ve gerçek yanıt yolu | T14, T15, T55 | [✓ Tamamlandı · DNS seçenekleri](providers.md) |
| M4d-08 | blocked | Backend ve operasyon. Uygulama ve ortam için sürümlü sağlayıcı seçimi, uygunluk, geçmiş bağlar ve geri alma | T06, T18, T19, T56 | [✓ Tamamlandı · Sağlayıcı seçimi](providers.md) |
| M4d-09 | blocked | Finans, platform ve operasyon. Eşzamanlı kota, bütçe, SES hesap sınırları, geri bildirim ve sandbox sonrası test ayrımı | T11, T13, T15, T57 | [✓ Tamamlandı · SES ve maliyet](providers.md) |
| M4d-10 | blocked | [Ortak entegrasyon standardı](../../../integrations/README.md), [özel ağ](../../../integrations/network.md), [hata yönetimi](../../../integrations/operations.md) ve [gözlemlenebilirlik](../../../integrations/observability.md). Gerçek istemci yolunu gönderimsiz doğrulama, kurulum çıktısı, bağlantı durumu ve tanı | T09, T23, T58 | [✓ Tamamlandı · Ürün bağlantısı](qualification.md) |
| M4d-11 | blocked | Operasyon ve güvenlik. Kalıcı durdurma, anahtar ve sertifika iptali, erişim geçmişi, bağımsız alarm ve yeniden açma | T05, T12, T16, T59 | [✓ Tamamlandı · Olay yönetimi](qualification.md) |
| M4d-12 | blocked | Yayın, veri, UX ve bağımsız inceleyen. Kapalı kurulum, kesinti, yedekten dönüş, iki ürün provası ve entegrasyon kararı | T17, T46, T47, T48, T60 | [✓ Tamamlandı · PR 4 incelemesi ve saha kararı](pr4-review.md) |
| M4d-13 | blocked | Platform ve operasyon. İlk üründen önce yönetim kurulumu, [Keycloak](production.md#personel-dizini), [SES oturum yenilemesi](production.md#pr-5-oturum-yenileme-incelemesi), gönderici seçimi ve tek yetkili işletim | T09, T15, T19, T41, T42, T46, T52, T57, T60 | [Kurulum, imaj, oturum yenileme ve üretim geçişi](production.md) |
| M4d-14 | blocked | Platform ve operasyon. İki temiz CX23, yeni kimlik ve kasa, özel bağlantılar, iki yönlü şifreli arşiv, bağımsız kurtarma ve kapalı yayın | T17, T41, T48, T52, T60, T87, T89, T100, T117 | [İki sunucunun kurulum ve test planı](two-host.md) |

## İlk dört teslim adımının tarihsel kapsamı

Aynı adımın görevleri birlikte teslim edilir. Her adımda sözleşme, kod, geçiş, olumsuz durumlar, ölçüm ve kılavuz birlikte incelenir. Uygulama commit’inin ardından iki ayrı inceleme turu, doğrulanan bulguların düzeltmeleri ve [kanıt kaydı](../../../engineering/change-template.md) gerekir. Saha yetkisi yoksa yalnız yerel kapsam doğrulanabilir.

| Sıra | Kapsam | Denenecek sonuç | İlerlemeyi durduran bulgu |
| --- | --- | --- | --- |
| 1 | 01–03 | Yetkili yönetici iki üründen birine taslak açar, kapalı ortam oluşturur, yalnız kendi gönderici ve şablonunu seçer. Boş, eski ve çakışan kayıttan dönülür. | Yanlış kapsama erişim, sessiz yetki artışı, kayıp düzenleme |
| 2 | 04–06 | Yetkili özel istemcilerden kimlik edinme, yeni bağlantıya geçiş ve iptal. Önce yalıtılmış laboratuvar, sonra onaylı test ağı. | Açık hizmet portu, kilitlenme halinde bağımsız kurtarma yokluğu, yeniden yetkilenen eski kimlik |
| 3 | 07–09 | İki sentetik sağlayıcı ile seçim ve dönüş, iki ürünle eşzamanlı bütçe, SES durum değişikliği ve eksik geri bildirim provası | Çakışan DNS, tekrar teslim, paylaşılan kotanın aşılması, yetkisiz canlı yol |
| 4 | 10–12 | İki sentetik istemciyle [M4g yük, kesinti ve kurtarma planı](../04g-production/qualification.md). Tek CX23 ve CX33 büyütme deneyi önceki profilin kaydıdır. | Kaybolan iptal, belirsiz teslimin tekrarı, ölçülmemiş kurtarma veya kritik kullanıcı hatası |

**Saha başlangıcı.** [M4g](../04g-production/README.md) boş platformu ve sağlayıcı deneyini ürün bağlantılarından önce ele alır. [M4d-14 planıyla](two-host.md) ayrılmış iki temiz sunucuyu hedefleyin. Ayrı 24 saatlik prova iptal edildi. T117 saha kanıtı ve kapasite kararı açık. M0-02…04 bütçe, veri ve operasyon kararlarını, proje ayrımını, onaylı ağ uçlarını ve bağımsız kurtarma erişimini doğrulayın. İlk kurulumun yetkilerini ve yedeklerini bu yeni ortamda ayrı doğrulayın.

**Çıkış sırası.** M0, M2, M2b, M2c ve M3 kabulü ile [M4d-12 saha kanıtı](qualification.md) gerekir. M4c’nin kimlik, ortam ve yayın kontrolleri aynı ortamda fiilen doğrulanır. M4c’nin tüm faz olarak kapanması M4b’ye bağlı olduğundan ön koşul yapılmaz. M3 sağlayıcı testleri ve M4d provaları gerçek ürün bağlamadan, sentetik istemciyle yapılır. Ardından [M4-01…03](../04-rollout/README.md) kapsamında ilk gerçek uygulama bağlanır. M4-04 ayrı süre, alıcı ve harcama kararı gerektirir.

**Kapsam sınırı.** [Stockholm erişimi](../03-ses/qualification.md#production-access-granted) açıldı. Genel gönderim kapalı kalır. İkinci gerçek adaptör ve canlı taşıma [M5](../05-portability/README.md), gelen posta [M8](../08-conversations/README.md) kapsamındadır. MX işletimi, DNS sunucusu barındırma, serbest SMTP ve toplu harici alıcı gönderimi eklenmez.

**Geri dönüş.** Bir adım başarısızsa yeni erişimi ve gönderimi durdur, kanıt alımını sürdür, iptallerle uyumlu son doğrulanmış sürüme dön. Uyum kanıtlanamıyorsa kapalı kal. [Yükseltme sırasını](../../../engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) izle. İmzalı erişim neslini tanımayan sürüme dönme.

## Uygulama ve inceleme kaydı

**25 Aralık 2026 · M4d-12.** [`79c1bee` sonrası iki rapor](pr4-review.md) için izinler, dağıtım, portal ve geri yükleme kanıtı güncellendi. `5298d32` için ikinci kontrol personel OpenAPI örneklerini ve yönetici işlemlerini kapsar. `1d91785` sonrasında şablon yönetimi başlığı ve konsol kapsam açıklaması da eşleştirildi. Gerçek sistem kabulü ayrı izlenir.

25 Aralık 2026 · Her adımda ilk uygulamayı ayrı inceleyenler denetledi. Düzeltmelerden sonra yeni inceleyenlerle ikinci tur yapıldı. Aşağıdaki kimlikler `development` dalındaki commit’lerdir.

| Görevler | İlk uygulama | 1. tur sonrası | 2. tur sonrası | Değişiklik ve doğrulama |
| --- | --- | --- | --- | --- |
| `M4d-01…03` | `f63a9e3` | `b550c30` | `d19a815` | [Dizin iptali, devir, kurulum ve şablon yetkisi](portal.md) |
| `M4d-04…06` | `b3d55fa` | `8a43f5c` | `f8ee394`, `e8b1768`, `df16352` | [Sunucu envanteri, ağ bağları, kimlik yenileme ve eski süreçleri durdurma](infrastructure.md) |
| `M4d-07…09` | `ad19840` | `4b25b62` | `9761d05` | [Gönderici kanıtı, DNS farkı, bütçe ve devir süresi](providers.md) |
| `M4d-10…12` | `6df3031` | `82a300c` | `39c208a` | [Denetim, iptal, durdurma, yedekten dönüş ve başlangıç](qualification.md) |

**M4d-02 ve M4d-12 · 25 Aralık 2026.** `2d9c567` ile gelen sihirbaz ve `7f3c0dd` sonrasındaki değişiklikler [PR 4 incelemesinde](pr4-review.md) ayrıca ele alındı. `6c66b75` sonrası imzalı süreç açılışı, 409 karşılaştırması ve rol oturumu test edildi. `7594e4e` sonrası denetim kaydı, davet kararları ve Linux şablon denetimi gözden geçirildi. `3d06d70` sonrası panel bölümleri ve erişim kararları ayrıldı, ilk veritabanı kurulumu yalıtıldı. `3944cd8` tam taramasında kurtarma, yerel araç yolları ve tek sunucu sınırları sınandı. [Saha kabulü](qualification.md) bekliyor.

[Yerel ölçümler ve eksik saha kanıtları](qualification.md) birlikte değerlendirilir. Sekiz kod incelemesi bağımsız üretim kararı vermez.

[Genel sıra](../../README.md) · [Kabul kaydı](../../acceptance.md) · [Sürüm notları](../../../../CHANGELOG.md)

**25 Aralık 2026 · M4d-13.** [Ürünlerden önce yönetim kurulumu ve üretim geçişi](production.md). Sahada etkinleştirme açık.

**26 Aralık 2026 · M4d-13.** [PR 5 incelemesi](production.md#pr-5-review) kota, dizin, erişim ve yayın değişikliklerini izler. Saha doğrulaması açık.

**M4d-13 · 26 Aralık 2026.** [SonarCloud bakım bulguları](production.md#sonarcloud--130524b) ve bu sürümün testleri kaydedildi.

**26 Aralık 2026 · M4d-13.** [İlk kurulumda bütçe ve ağ](production.md#ilk-kurulumda-bütçe-ve-ağ) için yönetim ve ürün kurulumları ayrı sınandı.

**26 Aralık 2026 · M4d-04, M4d-05 ve M4d-13.** [Saha geçişi](production.md#saha-geçişi) üç tüneli, kimlik girişini ve belirli bir ana dönüş provasını izler. [PR 6 saha doğrulaması](../../acceptance.md#pr-6-field-checks) kapsamında otomatik yedekleme kapalı kaldı. Yayın onayı açık.

**26 Aralık 2026 · M4d-13.** [İmzalı yönetim yayını](production.md#imzalı-yönetim-yayını) sahibin açık kararını, yerel paket doğrulamasını ve saha kaydını ayırır. Ürün kabulü açık.

**26 Aralık 2026 · [PR 7 takibi](../04e-messaging/review-7.md).** [İmzalı yönetim yayını](production.md#imzalı-yönetim-yayını) için [güncel imzalama ve denetleyici adımlarını](../../../engineering/delivery.md) kullanın.

**27 Aralık 2026 · M4d-03, M4d-07, M4d-10.** [Panel hakları](portal.md), [sağlayıcı kapsamı](providers.md) ve [ürün denetimi](qualification.md) için REST v2 yönlendirmeleri [M4e-16 incelemesiyle](../04e-messaging/qualification.md#rehber-ve-bağlantı-incelemesi) güncellendi. Gerçek bağlantı kararı değişmedi.

27 Aralık 2026 · [PR 7 incelemesi](../04f-fleet/review-7.md) güncel ürün yolu, personel paneli ve işletim kanıtlarını bir araya getirir. Bu fazın tarihsel kabul durumları korunur.
