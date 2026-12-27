# M4c · Kalıcı personel erişimi, yönetim paneli ve Hetzner dağıtımı

**25 Aralık 2026 · [PR #4 birleşti](../../acceptance.md#pr-4-merge).** M4c-01…10 için geliştirme ve yerel testler `main` dalında tamamlandı. T39–48 için [saha kabulü](../../acceptance.md#m4c-plan) bekleniyor.

[`pnpm demo:portal` ile yalıtılmış giriş](../../../runbooks/staff.md#yalıtılmış-panel-denemesi) geçici veri ve sentetik kimlik kullanır. Özel kurulum personel verisini PostgreSQL’de saklar. Mevcut dört sunuculu modüle ek olarak [M4d’nin tek CX23 profili](../04d-application-access/infrastructure.md) yerelde doğrulandı. Helsinki’deki mevcut CX23 için silme ve yeniden kurma koruması açıldı. CX23 ayrı projeye taşındı. Devralmadan önce disk, ağ ve kurtarma erişimi doğrulanmalı. Yönetilen kurulum, kurumsal hesap, üretim yazma ve gönderim açık değil.

[Panel taslağını aç](preview.html) · [Kullanıcı akışları ve ölçüm](experience.md) · [Mimari karar 0015](../../../decisions/0015-staff-platform.md) · [Dağıtım ve kurtarma](delivery.md) · [Kabul senaryoları](../../acceptance.md#m4c-plan)

## Başlangıç ve kapsam

- **Mevcut durum** [M4b](../04b-console/implementation.md) ve Amazon deneme hesapları kendi başlatıcılarında kalır. [Ortak personel ekranları](../../../../staff/index.html) her üç profilde kullanılır. Özel kurulumdaki [sunucu](../../../../src/staff/main.ts), [erişim sözleşmesi](../../../../contracts/staff.openapi.json) ve [özel dağıtım denetleyicisi](../../../../scripts/pull.mjs) ayrı kurulur. [Doğrulama](../../../../.github/workflows/verify.yml) internete panel açmaz. [Korumalı yayın](../../../../.github/workflows/release.yml) dış önkoşulları bekler.
- **İlk hedef** İki tarayıcı oturumu ve iki personel sunucusuyla bir üyeye erişim ver, yetkiyi doğrula ve geri al. Yedekten dönüşte erişimin kapalı kaldığını göster. Aynı akışı TR/EN ve dar ekranda tamamla. Aday paketi temiz bir test ortamına kur, önceki uyumlu sürüme dön ve kanıtı kaydet.
- **Sınır** HodeTech personeli. Müşteri üyeliği, son kullanıcı giriş kodları, yeni e-posta sağlayıcısı ve gerçek şablon yayın yetkisi kapsam dışı. Ürünlerin `/v1` anahtarları, şablon kimlikleri, ileti durumları ve tekrar anahtarları değişmez.

## İş listesi

| ID | Saha kabulü | Teslimat ve sorumlu | Senaryolar | Geliştirme |
| --- | --- | --- | --- | --- |
| M4c-01 | blocked | Ürün, UX ve platform. Kapsam/ortam sözleşmesi, rol matrisi, görev akışları, taslak değerlendirmesi ve kimlik sağlayıcı seçimi | T09, T39, T44 | [✓ Tamamlandı · Tasarım ve kararlar](experience.md) |
| M4c-02 | blocked | Platform. Hetzner projeleri, tekrarlanabilir kurulum, özel ağ, TLS, gizli bilgiler, bütçe ve ortam sapması kontrolü | T12, T39, T40 | [✓ Tamamlandı · Altyapı](delivery.md) |
| M4c-03 | blocked | Backend ve erişim sorumlusu. Personel dizini, ilk yöneticiler, davet, süreli üyelik, askıya alma, ayrılma ve yeniden davet | T09, T12, T41 | [✓ Tamamlandı · Yaşam döngüsü](access.md) |
| M4c-04 | blocked | Kimlik ekibi. Kurumsal oturum açma, güçlü ikinci faktör, yeniden doğrulama, cihaz oturumları, çıkış ve kurtarma | T09, T42 | [✓ Tamamlandı · Oturumlar](access.md) |
| M4c-05 | blocked | Backend ve güvenlik. Kapsam bazlı yetkilendirme, çalışan talebinde bağımsız karar, kalıcı denetim, iptal ve belirsiz işlem uzlaştırması | T05, T09, T43 | [✓ Tamamlandı · Yetki ve denetim](access.md) |
| M4c-06 | blocked | UX ve frontend. Giriş, hesabım, üyeler, rol farkları, onaylar, erişim geçmişi ve ortam değiştirme | T41, T42, T43, T44 | [✓ Tamamlandı · Personel deneyimi](experience.md) |
| M4c-07 | blocked | UX, operasyon ve finans. Mesaj takibi, rapor, uygulama ve şablon ekranları, erişilebilirlik ve performans | T03, T13, T37, T44, T45 | [✓ Tamamlandı · Görev deneyimi](experience.md) |
| M4c-08 | blocked | Yayın ekibi. Zorunlu CI, personel dahil sürüm paketi, bağımlılık dökümü, imzalı kaynak bilgisi ve korumalı kayıt | T12, T46 | [✓ Tamamlandı · Derleme](delivery.md) |
| M4c-09 | blocked | Platform ve veritabanı ekibi. Teste otomatik kurulum, aynı paketin onaylı terfisi, geçiş kilidi ve geri dönüş | T05, T17, T46, T47 | [✓ Tamamlandı · Dağıtım](delivery.md) |
| M4c-10 | blocked | Operasyon, UX ve bağımsız inceleyen. Veri kurtarma, oturum iptali, kullanıcı kabulü, olay müdahalesi ve yayın kararı | T09, T13, T16, T17, T44, T45, T47, T48 | [✓ Tamamlandı · Saha kabulü](delivery.md) |

## Panel ve e-posta entegrasyonu · 25 Aralık 2026

**M4c-06, M4c-07** · [Ortak personel ekranları](experience.md). Amazon testinin geçici kimliği ve özel kurulumun OIDC oturumu ayrı tutularak e-posta işlevleri tek arayüzde birleştirildi. **M4c-02, M4c-08** · [Paket ve bağlantı altyapısı](delivery.md). [Ürün kılavuzu](../../../integrations/email.md), özel sunucu envanteri, mTLS istemcisi ve çevrimdışı doğrulama eklendi. T03, T05, T09, T12, T13, T37, T39, T40, T44–46.

## Yerel sonuç ve inceleme kaydı

24–25 Aralık 2026 · `development` · Başlangıç `51499c5`. Her adımda uygulama commit’inden sonra iki tur yapıldı. İkinci turda farklı inceleyiciler kullanıldı. Sütunlardaki kısa kimlikler her turun sonunda kaydedilen düzeltmelere aittir. Bunlar bağımsız saha kabulü sayılmaz.

| Kapsam | Uygulama | İlk tur | İkinci tur | Kanıt ve kalan koşul |
| --- | --- | --- | --- | --- |
| 1 · M4c-01, 02 | `6aa7c32` | `0a4112f` | `fdd0cbe` | [Yetkiler ve ortamlar](delivery.md). İki gerçek plan, kurum ve maliyet onayı, dış ağ ve kullanıcı araştırması açık. |
| 2 · M4c-03…05 | `1828464` | `3c81f22` | `27376b6` | [Erişim yaşam döngüsü](access.md). Gerçek WebAuthn, kurum dizini, iptal süresi ve bağımsız arşiv açık. |
| 3 · M4c-06, 07 | `58d5080` | `142397f` | `5a22f08` | [Tarayıcı, tasarım ve süreler](experience.md). Son adımda ölçülen açılış kayması da giderildi. Çalışanlar, yardımcı teknolojiler ve hedef yükle kabul açık. |
| 4 · M4c-08…10 | `01906cb` | `7b9ed52` | `ec32ff2` | [Paket, kurulum ve kurtarma](delivery.md). Korumalı yayın, saha birimleri ve yetkileri, iki ortam, hedef süreler ve bağımsız karar açık. |

**M4c-02…10 · 25 Aralık 2026.** İlk inceleme tablosundan sonraki `0e2536f`, `e64d66f`, `80a10a4` ve `359d440` değişiklikleri ile `2d9c567` üzerindeki portal [PR 4 doğrulamasına](../04d-application-access/pr4-review.md) dahildir.

**Sıradaki saha işi.** Platform ve ürün sorumluları M0 bütçe, veri ve operasyon sınırlarını, gerçek kimlik sağlayıcısını ve bağımsız inceleyicileri belirler. GitHub korumaları doğrulanır ve [`main` için başarısız SonarCloud kontrolü](../02-hardening/operations.md#pr-4-merge) yeni analizle kapatılır. Ancak bundan sonra özel hedefte kurulum, iptal, geri dönüş ve kullanıcı denemeleri yapılır. Hata durumunda dışarıdan dondur, [kurtarma prosedürünü](../../../runbooks/recovery.md) kullan. M2, M2b ve M4b kabulü olmadan faz kapanmaz.

## Dört teslim adımı

Aynı adımdaki görevleri birlikte incele. Her görev için ayrı yayın gerekmez. Her adımda uygulama ve test commit’i, iki ayrı inceleme turu ve doğrulanan düzeltmelerin ardından [kanıt kaydı](../../../engineering/change-template.md) beklenir. Tarih, revizyon, ortam, ölçüm, başarısız deneme, sorumlu ve kalan risk kaydedilmeden ilerlemeyi tamamlanmış sayma.

| Adım | Bağımlılık | Gösterilecek sonuç ve durma koşulu |
| --- | --- | --- |
| 1 · M4c-01, 02 | M4b yerel sürümü. Tasarım ve çevrimdışı altyapı planı hemen başlayabilir. | Personel prototipte ilk görevini tamamlar. Bir ortamın diğerine ait bağlantı, oturum ve paket ayarlarını reddettiği gösterilir. Ücretli kurulumdan önce M0-02…04 kapsamında bütçe, bölge, veri ve işletim sahipleri kayda geçer. |
| 2 · M4c-03…05 | 01’in kimlik ve yetki sözleşmesi. Yerel veritabanı ve yalıtılmış test kimlik sağlayıcısı yeterli. | Gerçek protokolü kullanan test hesabıyla giriş, yetkili okuma, kapsamlı değişiklik, ikinci oturumdan iptal ve yeniden başlatma uçtan uca çalışır. Eski hak geri gelirse dur. |
| 3 · M4c-06, 07 | İlk kullanıcı denemesi ve ikinci adımda doğrulanan yetki akışı | Roller masaüstünde ve mobilde temel görevleri tamamlar. Yanlış ortamda işlem, erişilemeyen kritik adım veya sessiz taslak kaybı yayını durdurur. |
| 4 · M4c-08…10 | M4c-08 tasarımı ilk adımdan sonra paralel hazırlanabilir. M4c-09 için M4c-02’nin onaylı ortamı ve M4c-08’in paketi gerekir. M4c-10 önceki üç adımın tamamını doğrular. | İmzalı sürüm testte çalışır, geri dönüş ve yalıtılmış kurtarma ölçülür. Bağımsız sorumlu izinli kapsamı veya durma kararını kaydeder. |

## Uygulama öncesi kontrol

- **24 Aralık 2026 · M4c-01…10.** Planın dayanağı `b0e7605`. [M4b kayıtları](../04b-console/implementation.md), [ortam kuralları](../../../../src/access/registry.ts), [özel çalışma sırası](../../../runbooks/private.md) ve [yerel yayın sınırı](../../../engineering/delivery.md) karşılaştırıldı. Kapsamlar arasında yetki taşınması, geri yüklemede eski oturumların açılması ve panel paketinin eksik olması ayrı kabul senaryolarına bağlandı.
- **İlk adımın çıktısı.** İmzalanacak karar listesi, test ortamının kaynak ve maliyet dökümü, kimlik sağlayıcının özellik matrisi, rol başına görev ve ekran haritası, veri saklama kararları ve ilk kullanıcı denemesinin sonuçları. Açık kararlar ve karar sahipleri [0015’te](../../../decisions/0015-staff-platform.md) belirtilir.
- **Uyumluluk.** [Deneme dizini](../../../../scripts/staff/access.ts) yerel kullanımda kalır. Barındırılan panel için ayrı başlangıç noktası, özel sözleşme, sürümlü veri geçişi ve paket gerekir. Yeni geliştirmeler [modül sınırlarını](../../../decisions/0004-module-boundaries.md) izler. Ürün API’sinin ve kuyruk işçisinin personel sistemine çalışma zamanı bağımlılığı olmaz.

**Çıkış.** M2 ve M2b işletim kanıtları ile M4b saha kabulü gerekir. Bunlar beklenirken sentetik hazırlık ve onaylı test ortamı provaları M4 ve M4b’ye kanıt üretebilir. Böylece M4b’nin kabulü M4c’nin tam olarak kapanmasını beklemez. Üretim paneli için kimlik, denetim, kullanıcı deneyimi ve kurtarma kanıtları birlikte incelenir. Üretime kurulum, panel yazma izni ve [M4 gönderim kararı](../../../runbooks/rollout.md) ayrı tutulur.

**Durdurma.** Panel yazmalarını kilitle, oturumları geçersiz kıl ve [özel operatör yolunu](../../../runbooks/access.md) koru. Kurulum uyuşmazlığında gönderimi dondur. [Geri dönüş planı](delivery.md) üyelik iptallerini, kuyruk ve maliyet kayıtlarını korur. Sonuçları [kabul kaydına](../../acceptance.md) ekle.

[Yerel test sonuçları](../../acceptance.md#m4c-local-results) · [Genel sıra](../../README.md) · [Sürüm notları](../../../../CHANGELOG.md)

**M4c-07** · [Keep an existing demo running when a local port is occupied and use the actual loopback callback](experience.md).

## Yönetici ve görev deneyimi · 25 Aralık 2026

**M4c-03, M4c-05** · [Üyelik ve yetki](access.md). Yönetici aynı uygulamada doğrudan rol verir veya kabul bekleyen davet oluşturur. Diğer çalışanların görev değişikliği talebi bağımsız incelenir. **M4c-06, M4c-07** · [Görev ekranları](experience.md). Kullanıcı, şablon, operasyon, destek ve finans deneyimini ortak kapsam ve rol sözleşmesiyle güncelle. T03, T09, T13, T37, T41–45. **M4c-08, M4c-09** · [002 geçişi ve paket uyumu](delivery.md). T46–48.

**25 Aralık 2026 · M4c-02…10.** [PR 4 takip çalışması](../04d-application-access/pr4-review.md) personel yetkilerini, denetim arşivini, panel oturumlarını ve imaj kontrolünü güncelledi. [Sahada uygulanacak prosedür](delivery.md) bağımsız doğrulama gerektirir.

**M4c-03, M4c-08, M4c-09 · 25 Aralık 2026.** [Tek yetkili işletim seçeneği](../04d-application-access/production.md#tek-yetkili-işletim) ayrı bir imzalı planla etkinleştirilebilir. Varsayılan iki imza koşulu korunur.

**26 Aralık 2026 · [PR 7 takibi](../04e-messaging/review-7.md).** [İmaj provası](delivery.md) M4e ile birlikte dokuz portal dosyasını içerik ve türleriyle karşılaştırır.

27 Aralık 2026 · [PR 7 incelemesi](../04f-fleet/review-7.md) güncel ürün yolu, personel paneli ve işletim kanıtlarını bir araya getirir. Bu fazın tarihsel kabul durumları korunur.
