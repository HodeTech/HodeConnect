# 0019 · Uygulamanın tanımladığı işlemsel e-posta

**26 Aralık 2026 · Yerel uygulama kararı · [M4e-01…17](../roadmap/phases/04e-messaging/README.md)**. Ürün, platform, UX, güvenlik, veri, finans ve operasyon sorumlularının uygulama ve ortam incelemesine sunulacak. [0005](0005-catalog.md), [0010](0010-scoped-submission.md), [0011](0011-template-library.md), [0012](0012-message-channels.md), [0016](0016-application-access.md) ve [0017](0017-production-onboarding.md) geçmiş kayıtların bağlamıdır. [0018](0018-manual-management.md) yalnız yönetim kurulumuna yetki verir.

**27 Aralık 2026 · Tek uygulama API’si.** Ürün entegrasyonları henüz canlıda bağımlılık oluşturmadığı için paralel yayın kararını kaldırdık. Tüm ürünler [REST v2](../integrations/README.md) kullanır. Eski yollar yönlendirilmez. Önceki anahtarlara yeni yetki verilmez. Depolanmış niyet, yük, maliyet, anahtar türetme ve kurtarma biçimleri korunur. Önceki şemalar geçmiş veri ve regresyon doğrulaması içindir. Personel oturumu ve sağlayıcı protokolleri ayrı sözleşmelerdir.

## Sorumluluk sınırı

**M4e-01, M4e-06 ve M4e-08 · 26 Aralık 2026.** v2 için temel işlem, uygulamanın hazırladığı e-postayı yetkili gönderici üzerinden taşımaktır. Şablon oluşturma ve metin üretme, uygulamanın isterse kullanacağı ek hizmetlerdir. Bir uygulama bütün ömrü boyunca sıfır şablonla çalışabilir.

| Karar | Entegre uygulama | HodeConnect |
| --- | --- | --- |
| Kime, neden ve ne zaman? | İş olayını, alıcının doğru kişi olduğunu, iznini, tercihlerini, kopyaların uygunluğunu ve iptal ihtiyacını belirler | Adres biçimini, gönderici yetkisini ve teslimat engellerini denetler. Bildirilen zaman ve iptali uygular |
| Ne yazılacak? | Konu, metin, HTML, dil, tasarım, bağlantılar ve verilerin doğruluğunu ve güvenliğini üstlenir. Kullanıcı girdilerini hazırlar ve doğrular | Hazır gövdeyi yorumlamadan taşır. İçeriğin anlamından iş türü, öncelik, alıcı veya yetki çıkarmaz |
| Şablon kullanılıyor mu? | Kendi motorunu veya isteğe bağlı HodeConnect şablonunu seçer. İş değerlerini doğrular | Yalnız yönetilen şablonda sahiplik, sürüm, parametre biçimi ve üretilebilirliği denetler. Tutarın doğru olup olmadığına, kodun geçerliliğine veya çevirinin doğruluğuna karar vermez |
| Nasıl iletilecek? | İstek anahtarını ve iş kaydını korur, iş açısından son geçerliliği ve gerekirse iptali bildirir | Bağlantı ve kimliği doğrular, kuyruğu, tekilleştirmeyi, posta başlıklarını, sağlayıcıya aktarımı, tekrarları, iptali ve alıcı bazlı kanıtı yönetir |
| Sonuç ne anlama geliyor? | Başarısızlıkta kullanıcı deneyimini ve iş akışını yönetir. Ödeme, oturum veya hak tanıma kararını kendisi verir | Kabulü, sağlayıcı sonucunu, teslimatı, gecikmeyi, geri dönüşü ve şikâyeti ayırır. Bilinmeyen sonucu başarı saymaz |

**Örnek.** Uygulama giriş kodunu oluşturur, doğru oturuma bağlar ve süresini doğrular. Kendi hazırladığı iletiyi şablonsuz gönderebilir. HodeConnect iletide kod aramaz, basamak sayısını yorumlamaz ve geçerlilik süresini metinden çıkarmaz. İletilen `expiresAt` sonrasında gönderimi durdurur. Gönderilmiş kodu geçersiz kılmak uygulamanın görevidir.

## Sorun ve karar

**Tarihsel bağlam.** Aşağıdaki şema değişiklik öncesindeki akışı gösterir. O dönemde bir ekip göndericiye bağlanmış üç sözleşmeden birini seçip onun metnini değiştirebiliyordu. Yeni bir iş olayı, alan veya dil için platform sürümü gerekiyordu. İçerik yayımlama, gönderici kimliği, API izni ve maliyet sınıfı birlikte değiştiğinde basit bir çevirinin dahi etkisini tahmin etmek zorlaşıyor. [İnceleme ve etki haritası](../roadmap/phases/04e-messaging/foundation.md) ayrıntıları listeler.

~~~mermaid
flowchart LR
  P[Ürün arka ucu] --> V[v1 ve sabit OpenAPI şemaları]
  V --> K[Profil başına bir sözleşme]
  D[Geliştirme editörü] --> C[İki dilde metin sürümü]
  K --> C
  C --> A[Kabul ve şifreli kuyruk]
  A --> W[İşçi ve sağlayıcı]
  M[Kurulu yönetim paneli] --> R[Kapalı uygulama taslağı]
~~~

**Karar.** [v2 sözleşmesi](../../contracts/v2.openapi.json) uygulamalar için tek etkin sözleşmedir. Ürün ekibi iş olayını, alıcı uygunluğunu ve içeriği yönetir. Platform doğrulanmış uygulama kimliğini, teslimat sınıfını, izin sınırlarını, tekilleştirmeyi, ücreti ve kanıtı yönetir. Güvenlik ve maliyet kararlarını uygulamanın verdiği iş adına veya şablon anahtarına bağlama.

~~~mermaid
flowchart TB
  Admin[Mevcut portal] --> Config[Uygulama ve ortam politikası]
  Author[Editör veya yetkili ürün otomasyonu] --> Draft[Şema, dil, içerik ve marka]
  Config --> Publish[Yetki denetimli yayın]
  Draft --> Publish
  Publish --> Versions[(Değişmez sürümler ve izinler)]
  App[Uygulama iş kuyruğu] --> V2[v2 keşif, doğrulama ve kabul]
  Versions --> Managed
  V2 --> Mode{İçerik}
  Mode --> Managed[Yayımlanmış şablon]
  Mode --> Direct[Uygulamanın hazır metni veya HTML]
  Managed --> Resolve[Kesin içerik ve teslimat bağı]
  Direct --> Resolve
  Resolve --> Core[(Kapsamlı iş, alıcı ve maliyet defteri)]
  Existing[Korunan geçmiş kayıtlar] --> Core
  Core --> Gate[Güncel yetki ve rezervasyon]
  Gate --> Port[Sağlayıcı adaptörü]
  Port --> Feedback[Doğrulanmış olay ve engeller]
  Feedback --> Core
  Core --> Feed[Durum, iptal ve olay akışı]
  Feed --> App
~~~

## Birbirinden bağımsız kararlar

| Konu | Seçim | Sonuç |
| --- | --- | --- |
| İş olayı | Her uygulama kendi anahtarlarını, değişkenlerini, dil ve içerik sürümlerini tanımlar | Şablon eklemek için merkezi sürüm çıkmaz. Yeni veri türü veya kanal platform kararıdır |
| İçerik kaynağı | v2 gönderim yetkisiyle hazır metin, HTML veya ikisi birlikte. İstenirse yönetilen şablon | [Şablonsuz gönderim](../roadmap/phases/04e-messaging/delivery.md#şablonsuz-gönderim) için katalog, dil kaydı, içerik onayı veya ek HTML yetkisi aranmaz |
| Sınırlar | Yeni uygulamada işletme kotası kapalıdır. [Ölçüm, uyarı ve kota](../roadmap/phases/04e-messaging/usage.md) birbirinden bağımsızdır. Yönetici dilerse kural tanımlar. Sağlayıcı yeterliliği ve ölçülmüş altyapı kapasitesi üst sınırdır | Arayüz ve keşif etkin değeri, kaynağını ve değiştirme yolunu belirtir. Sayısal pilot sabitleri evrensel kural olmaz |
| Sözleşme | REST v2 zarfı ve uygulama kapsamındaki değişken şeması | Bir iş için tek kabul yolu. Önceki niyetler tekrar gönderilemez. Eski kaydı yeni anahtar oluşturarak aşmayın |
| Yayın | Yetki sahibi içerik ekibi tanımlanmış sınırlar içinde sürüm çıkarır. Yeni hak, veri sınıfı, alan adı ve canlı rota için yetki sahibi ayrıca karar verir | Yazım düzeltmesi, dil veya yeni şablon için ikili dosya dağıtımı gerekmez. Her yayın denetlenir ve geri alınabilir |
| Çalışma şekli | Aynı ürün, panel, yazılım imajı ve ortak veritabanı. Başlangıçta her üretim kapsamına ayrı süreç kimliği ve sağlayıcı oturumu | Tek sunucuda birden çok uygulama çalışabilir. Bellek ve bağlantı maliyeti uygulama sayısıyla artar. Kapasite deneyle belirlenir |

## Değerlendirilen diğer yollar

- **v1 sabit listelerini büyütmek** ilk birkaç örnekte ucuzdur. Her dil veya yeni değişken için dağıtım döngüsünü ve eski istemcilerin katı şema sorununu sürdürür.
- **Yalnız merkezi şablon** çeviri ve tasarım tutarlılığını kolaylaştırır. Kendi motoru olan bir ekibe aynı içeriği iki yerde yönetme yükü getirir.
- **Her istekte ham MIME ve serbest gönderen** uyumluluk alanını büyütür. Zarf alıcısının, gizli kopyaların, görünür kimliğin, ücretin ve geri bildirimin tek yerde doğrulanmasını güçleştirir. Bunun yerine ürün verisini ve tasarımı kabul edip zarfı platform üretir.
- **Ürün başına ayrı kurulum** erişim sınırlarını sadeleştirir ama ortak hesap limitlerini, paneli ve yükseltmeyi parçalar. **Tüm kimlikleri tek süreçte toplamak** başlangıçta daha hafiftir. Bir sürecin arıza ve yetki alanını genişletir. İlk hedef aynı makinede otomatik yönetilen yalıtılmış süreçlerdir.
- **Yeni kuyruk altyapısı ve ayrı çeviri servisi** ek işletim maliyeti getirir. Mevcut PostgreSQL ile darboğaz ölçülmeden yeni hizmet açılmaz.

## Etki ve yeniden değerlendirme

Ürün ekibi alıcı iznini, iş zamanını, para tutarını, kod geçerliliğini ve kullanıcı dilini belirler. Uygulamanın içerik ekibi doğruluğu, erişilebilirliği ve çeviriyi inceler. Platform ekibi koşulları tek çözümleyicide tutar. Operasyon işçileri ve geri bildirimi izler. Finans ortak sağlayıcı sınırlarını ve maliyeti doğrular. Kimlik, yetki değişikliği ve hassas veri için inceleme ayrı kaydedilir. Uygulamanın içerik hataları da alıcıya taşınabilir. Ürün ekibi gönderim öncesi kendi testlerini yapar. Platform teslimat hataları ve şikâyetleri bildirir, gerektiğinde uygulama erişimini durdurur.

Süreç başına maliyet kabulü aşarsa paylaşılan işçi seçeneğini ölç. Yeni sağlayıcı, gönderici güven modeli, çalıştırılabilir içerik, dış müşteri veya kanal gereksinimi oluşursa karar yeniden açılır. Değişikliğe göre [geçiş ve geri alma](../roadmap/phases/04e-messaging/qualification.md) provasını tekrarla. Bu öneri herhangi bir ortamda yeni hak, genel ağ erişimi, sağlayıcı kullanımı veya yayın izni oluşturmaz.
