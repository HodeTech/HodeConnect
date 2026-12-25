# 0017 · Ürün bağlamadan yönetim ve sürekli SES teslimatı

25 Aralık 2026 · M4d-01, M4d-09, M4d-12 ve M4-01. İşletme tercihi alındı. Saha doğrulaması açık. [0013](0013-controlled-release.md), [0014](0014-amazon-console.md) ve [0016](0016-application-access.md) ile birlikte uygulanır.

## Karar

Ürün ekibi hazır olmadan personel girişinin, kullanıcı yönetiminin ve kapalı uygulama kurulumunun çalışması gerekiyor. İlk müşteri için örnek API anahtarı üretmek yanlış kişiye teslimat riski taşır. Kurulum planında `management` yalnız tek sunuculu üretimde, tek yönetim kapsamı, boş kayıt dizisi ve imzalı planın öneri tavanlarıyla kullanılabilir. Panel kullanıcı ve taslak veritabanına erişir. Ürün API’si, gönderici, kuyruk okuyucu ve ürün veritabanı yetkileri verilmez. Dağıtım kilidi ve kimlik, arşiv, sürüm ve izleme denetimleri devam eder.

Yönetici kendi organizasyonu ve projesinde yeni uygulama için taslak kaydedebilir veya kapalı kurulum isteyebilir. Geçerli oluşturma izni gerekir. Yönetim kapsamına ürün kaydı yapılamaz. Her yeni ürünün alan adı, marka, içerik, yetkiler, hesap ve harcama payı ayrı doğrulanır. Yetki taşıyan yapılandırma ve çalışma kimliği ancak bağımsız onaylı ürün kurulumunda oluşturulur. Kapalı kayıttan kendiliğinden etkinleştirme yapılmaz.

Sürekli işlemsel e-posta için bağımsız `ses-production` yolu eklenir. Mevcut `ses-canary` deneme penceresi ve isimli alıcı kuralları aynen korunur. Sürekli yol izinli alıcı listesi ya da kısa kampanya süresi kullanmaz. Geçerli gerçek adres, açıkça tanımlı ürün göndericisi, yayımlanmış şablon, izin, beklenen kapsam, mTLS, tek amaçlı anahtarlar, iptal, güncel sağlayıcı kanıtı, geri bildirim sağlığı ve bütçe zorunludur. Desteklenen hesap, bildirim ve fatura sınıfları için kendi kullanım ve kabul kararı gerekir. Mevcut CC/BCC kuralı sadece izinli bildirimler için geçerlidir. Pazarlama ve serbest içerik bu kararda yoktur.

## Hesap ve kimlik

Stockholm’de daha önce yerel test yapılan SES hesabı yalnız üretime ayrılır. Bundan sonraki yerel çalışmalar sentetiktir. Geçmiş denemelerin kayıtlarını silme. Önce eski test erişimlerinin ve olay aboneliklerinin durumunu doğrula, yetkili değişikliği kaydet. Kontrollü hesap geçişi sırasında tüketicileri aynı kuyruğa bağlama. Üretim oturumunu yerel konsola verme.

Her ürün tek kapsamlı süreçlerde çalışır. API sağlayıcı oturumu almaz. İşçi ve olay alıcı ayrı, kısa ömürlü AWS rol oturumları kullanır. Güvenilen oturum sağlayıcı her rolü kendi korumalı dosyasında atomik yeniler. Rol, hesap, sürüm ve bitiş doğrulanır. Geçersiz oturumda SDK varsayılan kimliğine dönüş yoktur. [IAM Roles Anywhere](https://docs.aws.amazon.com/rolesanywhere/latest/userguide/introduction.html) dış sunucu için adaydır. Gerçek sertifika otoritesi ve yetki ataması ayrıca doğrulanır.

## Geçiş ve geri alma

İmzalı boş kurulum → kapalı ürün isteği → ürünün kendi kapalı kurulumu → gönderimsiz bağlantı → sağlayıcı, içerik, veri ve kurtarma kanıtları → onaylı etkinleştirme. [Saha kaydı](../roadmap/phases/04d-application-access/production.md) eksikken canlı yetki verilmez. Herhangi bir hata halinde yeni devirleri durdur, olay alımını sürdür, belirsiz girişimleri uzlaştır, son uyumlu imzalı sürümü kur. Eski sürüm yeni yolu tanımıyorsa kapalı kal. Üretim kuyruğunu yerel konsola yönlendirme.

## Kabul edilen ek kararlar

M4d-13 · 25 Aralık 2026. Ürün aynı profilde birden çok adres varsa `sender.address` seçimini yapar. HodeConnect kayıtlı profil, şablon, uygulama ve alan adı sınırını doğrular. Tek adresli kayıtlar geriye uyumludur. Özel ağ adları `hodeconnect.internal` altında kalır. Alan adı satın alınmaz. [Tek yetkili profil](../roadmap/phases/04d-application-access/production.md#kurulum-kimlikleri) için ek insan denetimi eksikliği açıkça kabul edildi. Makine pinleri ve ayrı yayın imzası gereklidir. Geçiş ve geri alma bu profilde kullanıcı onayı ister. Bu istisna ürünlerin kimlik ve gönderim sınırlarını değiştirmez.

## Seçenekler, sorumluluklar ve yeniden inceleme

26 Aralık 2026 · M4d-13. Önceki yol, ürün ve süreli SES denemesi hazır olmadan personel kurulumuna izin vermiyordu. Boş bir ürün taklidi gerçek gönderim yetkisi yaratabilirdi. Ürün başına yalıtılmış kurulum daha çok imzalı plan ve izleme gerektirir. Karşılığında bir ürünün durdurulması diğerinin teslimatını etkilemez.

`Personel VPN → panel → OIDC ve personel dizini → kapalı kurulum kaydı`

`Ürün VPN → mTLS ve API anahtarı → izinli şablon ve adres → kuyruk → işçi → SES`

`SES → SNS → SQS → olay alıcı → teslimat ve engelleme kaydı`

Platform sahibi özel ağı, anahtarları, [yayın kapılarını](../engineering/delivery.md#release-authority) ve geri dönüşü doğrular. Dizin sorumlusu WebAuthn ve oturum iptalini, ürün sahibi alıcı iznini, şablonları ve eski göndericinin kapatıldığını, teslimat sorumlusu ise alan adını, kuyrukları ve kotaları kanıtlar. Ortak hesap maliyeti azaltır, eski test yetkileri kaldırılmadıkça üretim kapalı kalır. Tek yetkili profili ikinci kişinin hata yakalama güvencesini vermez. İkinci yetkili geldiğinde çift imzaya geçişi değerlendir. Sağlayıcı, hesap, güven kökü veya iş yükü sınırı değiştiğinde yeniden incele. İmzalı plan ve çevrimdışı kurtarma doğrulanana kadar etkinleştirme.
