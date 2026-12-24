# M4c · Kalıcı personel erişimi, yönetim paneli ve Hetzner dağıtımı

**24 Aralık 2026 · Yerel geliştirme.** Hedef, her çalışanın kendi kurumsal kimliğiyle yetkili olduğu uygulamaya ulaşması ve ekibin aynı sürümü testten üretime güvenle taşıması. Bu plan hesap açmaz, kaynak kurmaz, gönderim veya yayın izni vermez.

[Panel taslağını aç](preview.html) · [Kullanıcı akışları ve ölçüm](experience.md) · [Mimari karar 0015](../../../decisions/0015-staff-platform.md) · [Dağıtım ve kurtarma](delivery.md) · [Kabul senaryoları](../../acceptance.md#m4c-plan)

## Başlangıç ve kapsam

- **Bugün** [M4b](../04b-console/implementation.md) tek makinede geçici hesapları, dört rolü, sürüm çakışmalarını ve sentetik raporları doğruluyor. [CI](../../../../.github/workflows/verify.yml) temiz paket provasında bitiyor. Mevcut personel sunucusunu internete açma.
- **İlk hedef** İki tarayıcı oturumu ve iki personel sunucusuyla bir üyeye erişim ver, yetkiyi doğrula ve geri al. Yedekten dönüşte erişimin kapalı kaldığını göster. Aynı akışı TR/EN ve dar ekranda tamamla. Aday paketi temiz bir test ortamına kur, önceki uyumlu sürüme dön ve kanıtı kaydet.
- **Sınır** HodeTech personeli. Müşteri üyeliği, son kullanıcı giriş kodları, yeni e-posta sağlayıcısı ve gerçek şablon yayın yetkisi kapsam dışı. Ürünlerin `/v1` anahtarları, şablon kimlikleri, ileti durumları ve tekrar anahtarları değişmez.

## İş listesi

| ID | State | Teslimat ve sorumlu | Cases | Plan |
| --- | --- | --- | --- | --- |
| M4c-01 | active | Ürün, UX ve platform. Kapsam/ortam sözleşmesi, rol matrisi, görev akışları, taslak değerlendirmesi ve kimlik sağlayıcı seçimi | T09, T39, T44 | [Tasarım ve kararlar](experience.md) |
| M4c-02 | active | Platform. Hetzner projeleri, tekrarlanabilir kurulum, özel ağ, TLS, gizli bilgiler, bütçe ve ortam sapması kontrolü | T12, T39, T40 | [Altyapı](delivery.md) |
| M4c-03 | active | Backend ve erişim sorumlusu. Personel dizini, ilk yöneticiler, davet, süreli üyelik, askıya alma, ayrılma ve yeniden davet | T09, T12, T41 | [Yaşam döngüsü](access.md) |
| M4c-04 | active | Kimlik ekibi. Kurumsal oturum açma, güçlü ikinci faktör, yeniden doğrulama, cihaz oturumları, çıkış ve kurtarma | T09, T42 | [Oturumlar](access.md) |
| M4c-05 | active | Backend ve güvenlik. Kapsam bazlı yetkilendirme, ikinci kişi onayı, kalıcı denetim, iptal ve belirsiz işlem uzlaştırması | T05, T09, T43 | [Yetki ve denetim](access.md) |
| M4c-06 | active | UX ve frontend. Giriş, hesabım, üyeler, rol farkları, onaylar, erişim geçmişi ve ortam değiştirme | T41, T42, T43, T44 | [Personel deneyimi](experience.md) |
| M4c-07 | active | UX, operasyon ve finans. Mesaj takibi, rapor, uygulama ve şablon ekranları, erişilebilirlik ve performans | T03, T13, T37, T44, T45 | [Görev deneyimi](experience.md) |
| M4c-08 | active | Yayın ekibi. Zorunlu CI, personel dahil sürüm paketi, bağımlılık dökümü, imzalı kaynak bilgisi ve korumalı kayıt | T12, T46 | [Derleme](delivery.md) |
| M4c-09 | active | Platform ve veritabanı ekibi. Teste otomatik kurulum, aynı paketin onaylı terfisi, geçiş kilidi ve geri dönüş | T05, T17, T46, T47 | [Dağıtım](delivery.md) |
| M4c-10 | active | Operasyon, UX ve bağımsız inceleyen. Veri kurtarma, oturum iptali, kullanıcı kabulü, olay müdahalesi ve yayın kararı | T09, T13, T16, T17, T44, T45, T47, T48 | [Saha kabulü](delivery.md) |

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

[Genel sıra](../../README.md) · [Sürüm notları](../../../../CHANGELOG.md)

**M4c-02** · [First review of 6aa7c32 tightened registry, scope, generation, inventory and state binding checks and included infrastructure in documentation checks](delivery.md).

**M4c-02** · [Second review of 0a4112f isolated each drift run and verified workload fingerprints with independently pinned fixtures](delivery.md).

**M4c-05** · [First review of 1828464 covered recovery sync, bulk revocation, canonical operation details, pre-dispatch denial, editor readiness, invoice fallback and canary feedback](access.md).

**M4c-05** · [Second review of 3c81f22 bound archival to the installation, restricted sync grants, invalidated obsolete selection sessions and aligned private OpenAPI examples](access.md).

**M4c-06, M4c-07** · [Bilingual staff workspace, review and session flows with a disposable HTTPS browser rehearsal](experience.md).

**M4c-06** · [First review of 58d5080 preserved pending outcomes, time limits and filter state and improved focus, read-only mode and access history](experience.md).

**M4c-06** · [Second review of 142397f kept locale through sign-in, preserved recovery references, rejected unchanged grants and added an offline retry path](experience.md).

**M4c-08…10** · [Package the private panel, require protected provenance and exercise serialized migrations, rollback and isolated staff recovery](delivery.md).

**M4c-09** · [First review of 01906cb separated archive and installation locks, verified live directory readiness, bound receipts to invocations and rehearsed point-in-time recovery](delivery.md).

**M4c-10** · [Second review of 7b9ed52 checked the current protected revision, retained data, archive lag, elapsed observation, packaged HTTPS and recovery readiness](delivery.md).

**M4c-07** · [Measure both languages under throttling and prevent the initial workspace shift while loading the signed-in profile](experience.md).
