# 0019 · Uygulamanın tanımladığı işlemsel e-posta

**26 Aralık 2026 · Öneri · [M4e-01…17](../roadmap/phases/04e-messaging/README.md)**. Ürün, platform, UX, güvenlik, veri, finans ve operasyon sorumlularının uygulama ve ortam incelemesine sunulacak. [0005](0005-catalog.md), [0010](0010-scoped-submission.md), [0011](0011-template-library.md), [0012](0012-message-channels.md), [0016](0016-application-access.md) ve [0017](0017-production-onboarding.md) kapsamındaki v1 davranışı sürer. [0018](0018-manual-management.md) yalnız yönetim kurulumuna yetki verir.

## Sorun ve karar

Bugün bir ekip göndericiye bağlanmış üç sözleşmeden birini seçip onun metnini değiştirebiliyor. Yeni bir iş olayı, alan veya dil için platform sürümü gerekiyor. İçerik yayımlama, gönderici kimliği, API izni ve maliyet sınıfı birlikte değiştiğinde basit bir çevirinin dahi etkisini tahmin etmek zorlaşıyor. [İnceleme ve etki haritası](../roadmap/phases/04e-messaging/foundation.md) ayrıntıları listeler.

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

**Öneri.** Dış sözleşmeyi paralel v2 olarak aç. Ürün ekibi iş olayını, alıcı uygunluğunu ve içeriği yönetir. Platform doğrulanmış uygulama kimliğini, teslimat sınıfını, izin sınırlarını, tekilleştirmeyi, ücreti ve kanıtı yönetir. Güvenlik ve maliyet kararlarını uygulamanın verdiği iş adına veya şablon anahtarına bağlama.

~~~mermaid
flowchart TB
  Admin[Mevcut portal] --> Config[Uygulama ve ortam politikası]
  Author[Editör veya yetkili ürün otomasyonu] --> Draft[Şema, dil, içerik ve marka]
  Config --> Publish[Yetki denetimli yayın]
  Draft --> Publish
  Publish --> Versions[(Değişmez sürümler ve izinler)]
  App[Uygulama iş kuyruğu] --> V2[v2 keşif, doğrulama ve kabul]
  Versions --> V2
  V2 --> Mode{İçerik}
  Mode --> Managed[Yayımlanmış şablon]
  Mode --> Direct[İzinli doğrudan metin veya HTML]
  Managed --> Resolve[Kesin içerik ve teslimat bağı]
  Direct --> Resolve
  Resolve --> Core[(Kapsamlı iş, alıcı ve maliyet defteri)]
  Existing[v1 istemcisi ve eski motor] --> Core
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
| İçerik kaynağı | Yönetilen şablon veya ayrı yetkiyle uygulamanın hazırladığı doğrudan metin ve temizlenmiş HTML | Basit işlem maili için katalog kurmak gerekmez. Kimlik sırları gibi hassas akışlar ayrıca incelenen şablonda kalır |
| Sınırlar | Yeni uygulamada işletme kotası kapalıdır. [Ölçüm, uyarı ve kota](../roadmap/phases/04e-messaging/usage.md) birbirinden bağımsızdır. Yönetici dilerse kural tanımlar. Sağlayıcı yeterliliği ve ölçülmüş altyapı kapasitesi üst sınırdır | Arayüz ve keşif etkin değeri, kaynağını ve değiştirme yolunu belirtir. Sayısal pilot sabitleri evrensel kural olmaz |
| Sözleşme | Sabit v2 zarfı ve uygulama kapsamındaki değişken şeması. v1 ayrı doğrulayıcı ve motorla sürer | Eski istemciler yeni alanları yorumlamak zorunda kalmaz. Ortak niyet ve maliyet kaydı iki sürümün aynı işi yeniden kabul etmesini önler |
| Yayın | Yetki sahibi içerik ekibi tanımlanmış sınırlar içinde sürüm çıkarır. Yeni hak, veri sınıfı, alan adı ve canlı rota için yetki sahibi ayrıca karar verir | Yazım düzeltmesi, dil veya yeni şablon için ikili dosya dağıtımı gerekmez. Her yayın denetlenir ve geri alınabilir |
| Çalışma şekli | Aynı ürün, panel, yazılım imajı ve ortak veritabanı. Başlangıçta her üretim kapsamına ayrı süreç kimliği ve sağlayıcı oturumu | Tek sunucuda birden çok uygulama çalışabilir. Bellek ve bağlantı maliyeti uygulama sayısıyla artar. Kapasite deneyle belirlenir |

## Değerlendirilen diğer yollar

- **v1 sabit listelerini büyütmek** ilk birkaç örnekte ucuzdur. Her dil veya yeni değişken için dağıtım döngüsünü ve eski istemcilerin katı şema sorununu sürdürür.
- **Yalnız merkezi şablon** çeviri ve tasarım tutarlılığını kolaylaştırır. Kendi motoru olan bir ekibe aynı içeriği iki yerde yönetme yükü getirir.
- **Her istekte ham MIME ve serbest gönderen** uyumluluk alanını büyütür. Zarf alıcısının, gizli kopyaların, görünür kimliğin, ücretin ve geri bildirimin tek yerde doğrulanmasını güçleştirir. Bunun yerine ürün verisini ve tasarımı kabul edip zarfı platform üretir.
- **Ürün başına ayrı kurulum** erişim sınırlarını sadeleştirir ama ortak hesap limitlerini, paneli ve yükseltmeyi parçalar. **Tüm kimlikleri tek süreçte toplamak** başlangıçta daha hafiftir. Bir sürecin arıza ve yetki alanını genişletir. İlk hedef aynı makinede otomatik yönetilen yalıtılmış süreçlerdir.
- **Yeni kuyruk altyapısı ve ayrı çeviri servisi** ek işletim maliyeti getirir. Mevcut PostgreSQL ile darboğaz ölçülmeden yeni hizmet açılmaz.

## Etki ve yeniden değerlendirme

Ürün ekibi alıcı iznini, iş zamanını, para tutarını, kod geçerliliğini ve kullanıcı dilini belirler. İçerik ekibi doğruluğu, erişilebilirliği ve çeviriyi inceler. Platform ekibi koşulları tek çözümleyicide tutar. Operasyon işçileri ve geri bildirimi izler. Finans ortak sağlayıcı sınırlarını ve maliyeti doğrular. Kimlik, yetki değişikliği ve hassas veri için inceleme ayrı kaydedilir. Yetkilendirilmiş doğrudan içeriğin anlamını otomatik doğrulamak mümkün değildir. Kaynak uygulamanın alıcı ve içerik denetimi, hız takibi ve bağımsız durdurma bu nedenle gereklidir.

Süreç başına maliyet kabulü aşarsa paylaşılan işçi seçeneğini ölç. Yeni sağlayıcı, gönderici güven modeli, çalıştırılabilir içerik, dış müşteri veya kanal gereksinimi oluşursa karar yeniden açılır. Değişikliğe göre [geçiş ve geri alma](../roadmap/phases/04e-messaging/qualification.md) provasını tekrarla. Bu öneri herhangi bir ortamda yeni hak, genel ağ erişimi, sağlayıcı kullanımı veya yayın izni oluşturmaz.
