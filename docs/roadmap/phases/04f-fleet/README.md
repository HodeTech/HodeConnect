# M4f · Çoklu uygulama işletimi ve üretim aktivasyonu

27 Aralık 2026 · Sorumlular platform, ürün, UX, operasyon ve finans. [Karar 0020](../../../decisions/0020-product-fleet.md) · [Kabul](../../acceptance.md#m4f) · [Sürüm](../../../../CHANGELOG.md). Durum bu tabloda tutulur.

- [x] **M4f-01…16** geliştirmeleri yedi adım ve her adımda iki inceleme turundan sonra [PR #7 ile birleşti](../../acceptance.md#pr-7-merge). M4f-01, 08, 09, 11, 12 ve 16 yerel kabulü tamamladı.
- [ ] **M4f-02…07, 10, 13…15** için [hedef ortam ve bağımsız kabul](#üretime-geçmeden-önce) bekleniyor. `blocked` bu kanıtları bekleyen görevleri gösterir.

| Görev | Kabul durumu | Çıktı | Senaryo | Kayıt |
| --- | --- | --- | --- | --- |
| M4f-01 | local | Ürün, ortam ve iş yükü sınırı. Aynı arka uçta birden çok profil, anahtara bağlı yazma izni ve ortak olay sahibi | T86 | [Adım 1 ve incelemeler](step1.md) |
| M4f-02 | blocked | 2, 5, 10 kapsam için ayrı süreç, havuz bütçesi, boşta ve karma yük ölçümü | T87 | [İki tur](step1.md) |
| M4f-03 | blocked | Panelde sahiplik, adres, profil, rota, yetkiler, eksikler, sürüm, gönderimsiz doğrulama ve aktivasyon | T88 | [Kurulum ve inceleme](step2.md) |
| M4f-04 | blocked | Birleşmiş sürüm için bağımsız ürün kararı. Paket, imaj, plan, şema, yedek ve sıra doğrulaması | T89 | [Adım 5](step5.md) |
| M4f-05 | blocked | Ürün VPN eşleri, özel DNS, güvenlik duvarı ve TCP yönlendirme planı | T90 | [Adım 5](step5.md) |
| M4f-06 | blocked | Kapsamlı API yetkileri, süreli kasa ve TLS kimlikleri, yenileme, iptal ve geçiş | T91 | [Adım 2 ve yenileme](renewal.md) |
| M4f-07 | blocked | Stockholm gönderici, DNS, hesap kapasitesi, geçici roller, geri bildirim ve maliyet | T92 | [Kurulum ve yenileme](renewal.md) |
| M4f-08 | local | Doğrudan içerikte isteğe bağlı tür ve sürüm. Dönem, profil, sınıf, maliyet ve CSV | T93 | [Adım 3](step3.md) |
| M4f-09 | local | Kalıcı iptal niyeti, yarışlar, belirsizlik, saklama ve olay kurtarma | T94 | [Adım 3](step3.md) |
| M4f-10 | blocked | İsteğe bağlı tek alıcılı abonelik başlıkları ve taşıma yeteneği | T95 | [Adım 3](step3.md) |
| M4f-11 | local | Yetkili kanıt sorgusu, sağlayıcı kabulü ve teslim zamanları | T96 | [Adım 3](step3.md) |
| M4f-12 | local | İsteğe bağlı profil ve tür kotaları, ortak sağlayıcı kapasitesi ve öncelik | T97 | [Adım 4](step4.md) |
| M4f-13 | blocked | Uygulama sağlık ekranı, kullanım ve maliyet, kuyruk, süreler ve alarm kanıtı | T98 | [Adım 4 ve alarm](renewal.md) |
| M4f-14 | blocked | Saklama, el ile yedek, geri yükleme, kasa ve olay nesli geçişi | T99 | [Adım 5](step5.md) |
| M4f-15 | blocked | Çoklu tüketici, katı yanıt, hata yalıtımı, 24 saat yük ve bağımsız deneme | T100 | [Adım 6](step6.md) |
| M4f-16 | local | Genel entegrasyon rehberi, API örnekleri, kurtarma, uyumluluk ve kabul | T101 | [İnceleme, konsol ve Adım 6](review-7.md) |

**M4f-06, 07 ve 13 · Son kabul incelemesi.** [Adım 7 ve incelemeler](renewal.md) yalnız güncel imzalı sağlayıcı kaydının aynı kimlik ve haklarla devrini ve [iki süreçte izlenmesini](../../../runbooks/observability.md#bindingexpiring) kapsar.

**M4f-05, 15 ve 16 · PR 7 takibi.** [Ağ şablonları, komut yanıtları ve iki tüketicinin sözleşme kontrolü](review-7.md).

## Üretime geçmeden önce

31 Aralık 2026 · [M4g](../04g-production/README.md) ile [iki özel CX23](../04d-application-access/two-host.md) üzerinde önce boş platform ve ilk sağlayıcı doğrulanır. Ürün bağlantıları bundan sonra ayrı yürür. Her ürün kendi adayını doğrular. İki ürünün birlikte CI kanıtı M4f’nin çoklu uygulama kabulünde aranır. İlk ürünü ikinci ürünün takvimine bağlamayın.

30 Aralık 2026 · [Ürün kurulum kararı](../../../decisions/0020-product-fleet.md) ile gönderim kararı ayrı kaydedilir. [PR #10 ile birleşen sürümün](../07-campaigns/implementation.md#birleşmiş-sürüm) sahada kullanımı için şu kanıtlar gerekir.

| Sıra | Sorumlu ve görev | Gereken kanıt |
| --- | --- | --- |
| 1 | Ürün ve platform · 03, 15 | Onaylı kapsam, gönderen, yanıt politikası ve kimlik matrisi. Bağlanacak her ürün dağıtım adayının kaynak revizyonu ve sözleşme özetini kendi deposunda sabitler, kendi CI’ında sınar ve sonucu hedef ortama bağlar. [PR #10 geçici kopyaları](step6.md#pr-10-uyumluluğu) yerel uyumu gösterir. [PR #9](step6.md#pr-9-uyumluluğu) önceki sürüme aittir. [`c628fbf`](../05-portability/implementation.md#birleşmiş-sürüm) ve [önceki kopyalar](step6.md#pr-8-uyumluluğu) yalnız PR #8’in tarihsel kanıtıdır. |
| 2 | Yayın sahibi · 04, 14 | Birleşmiş commit için doğrulanmış imaj, [imzalı ürün kararı](../../../runbooks/product-release.md), çalışan kurulumun yedeği ve güvenli geri dönüş. İki sunucunun otomatik yedeklerini ve bağımsız kurtarma kopyasını geri okuyun. Kayıp penceresini ölçün. |
| 3 | Operasyon · 05, 06, 13 | Hedefte özel ağ ayrımı, yetki iptali, kasa ve sertifika devri, bağımsız alarm teslimi. Yönetim erişimi ve diğer ürünler kesintisiz kalmalı. |
| 4 | Operasyon ve ürün · 02, 07, 10, 15 | Hedefte 24 saat ölçüm, gerçek hesap, kimlik, DKIM ve geri bildirim hattı, iki yenileme, ayrı gönderim onayı ve kontrollü teslimat. Abonelik başlıklarını imzalı çıktıda doğrulamadan bu seçeneği açma. |

[Önceki yeterlilik kaydı](../04e-messaging/qualification.md) M4e-14, 16, 17 ve [M4d-13](../04d-application-access/production.md) için tarihsel kanıt içerir. Yeni ortamda [T117](../../acceptance.md#iki-özel-cx23) ayrıca sınanır. İlk geri alınamaz etki gerçek gönderimdir. Öncesinde kullanıcı birleştirmesi, ayrı imza, doğrulanmış geri dönüş ve ürün sahibinin gönderim kararı gerekir.
