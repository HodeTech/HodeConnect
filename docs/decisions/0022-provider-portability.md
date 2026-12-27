# 0022 · Uygulama, profil ve adres için sağlayıcı seçimi ve kanıt sınırı

27 Aralık 2026 · Platform, operasyon · [M5-01…03](../roadmap/phases/05-portability/README.md) yerel kararı. [Ürün ayrımı](0021-transport-boundary.md), [tek defter](0006-handoff.md) ve [imzalı yayın](0020-product-fleet.md) geçerli.

## İnceleme

Bugün v2 kabulü tüm uygulamanın iletim ayarlarını sabitliyor. Bu ayarları bir profil için değiştirmek diğer profillerin sıradaki işlerini de geçersiz kılabilir. İki yerel alıcı arasındaki eski seçim bir Zoho kimliği veya olay kaynağı kanıtlamıyor. Bir uygulama isteğine sağlayıcı alanı eklemek yetkiyi yanlış yere taşır. Zaman aşımında başka sağlayıcıyla denemek çift teslimata yol açabilir.

```mermaid
flowchart LR
  A[Bugün v2] --> B[Uygulama bağı] --> C[SES veya yerel alıcı]
  D[M5 v2] --> E[Kapsam ve profil için sürüm] --> F[Şifreli iş ve sabit rota]
  F --> G[Tek deneme ve rezervasyon]
  G --> H[Onaylı bir adaptör]
  H --> I[Ayrı olay girişi] --> J[Deneme ve makbuz] --> K[Ortak defter ve teknik engel]
```

## Karar ve inceleme ölçütleri

1. [CPaaS e-posta API’sini](https://www.zoho.com/cpaas/help/api/email-sending.html) sunucu tarafında sonlandır. Tek zarf alıcısı, kapalı izleme ve aynen taşınabilen işlemsel içerik gerekir. Bir yetenek eksikse seçenek düşürülmez. Tüm profilin mevcut hakları korunamıyorsa geçiş kapalıdır. Tek işlem, süre sınırı ve sabit hedef kullan. Belirsiz makbuzu beklet. Uygulama metni ve iş kuralları yorumlanmaz.
2. [Webhook sözleşmesinde](https://www.zoho.com/cpaas/help/webhooks.html) zaman damgası imzalanan ham gövdenin dışında. İmza ve iki yönlü saat kontrolüne ek olarak taşıma kimliğini ve kalıcı olay tekilleştirmesini ayrı tut. İstek, Agent, deneme, alıcı, sağlayıcı makbuzu ve olay türü bağımsız denetlenir. İmzasız gövde işlenmez. Kısmi grupta yalnız doğrulanan öğeler ilerler. Saklama için gövde, adres veya tanılama metni yerine özet ve neden kullan. Başarılı yanıt kalıcı işlemden sonra gelir.
3. Geçiş ve dönüş yalnız yeni niyetlere uygulanır. Kapsam kilidi altında artan sürüm, yetkili profil, beklenen önceki sürüm ve denetim izi gerekir. Aynı anahtar önceki kabulü bulur. Eski teslimatlar kendi girişini korur. Geri bildirim veya yetki kaybında gönderimi durdur. Eksik maliyeti sıfır kabul etme.
4. Geliştirme ortamında doğrulama için ağsız sağlayıcı kullan. Üretimde mevcut SES, rol ayrımı, yenileme ve özel ağ kuralları değişmez. Gerçek Zoho için bağımsız Agent, bölge ve veri işleyen kararı, gerçek imzalı örnekler, ayrı HTTPS girişi, DNS, bütçe, sağlayıcı havuzu ve imzalı hizmet yetkisi gerekir. M4 kabulünden önce canlı yol kapalı kalır. Deneme kaydı canlı yetkiye çevrilemez.

**Bölge incelemesi · 27 Aralık 2026.** [Zoho bölge eşlemesi](https://www.zoho.com/cpaas/help/api/multiple-data-centers.html) uyarınca her Agent için sunucu tarafında açıkça seçilen `eu` veya `com` hedefi sürümle sabitlenir. Tek bir ABD hedefi Avrupa hesabı için uygun değildir. Serbest URL, varsayılan bölge veya hata sonrası bölge değişikliği kabul edilmez. Bölge desteği veri işleme veya gönderim onayı vermez.

**Yeniden değerlendirme.** Yeni bölge, olay biçimi, gönderim sınıfı, farklı tarife veya gerçek sağlayıcı aktivasyonunda platform ve veri sahibi bu kararı yeniden inceler. İlk dağıtımda bağlantıyı kesmek için yeni kabulleri durdurup bekleyen denemeleri ve geçmiş ücretleri koru. [Dönüş kuralı](../providers.md#switching-without-duplicate-mail) geçerlidir.

## 27 Aralık 2026 · Yönetilen bağlantılar

M5-01…03 kapsamı uygulamanın tamamına ve profil içindeki tek adrese genişledi. Önceki profil provası kayıtları okunur. Tek kapsamda her kuralı ayrı yazmak geçiş sırasında karma bir dağılım yaratır. Yönetici bütün dağılımı tek sürümde kaydeder. Öncelik profil içindeki adres, profil, uygulama sırasıdır. Devralma bir kuralı kaldırır. Dönüş önceki dağılımı güncel koşullarla tekrar doğrular ve yeni sürüm oluşturur.

- İmzalı kurulum izin verilen sağlayıcı hesaplarını, gönderenleri, teknik kapasiteyi, fiyatı ve test hedefini belirler. Panel bu kümeden bağlantı ekler ve yönlendirir. Anahtar, serbest URL veya kullanıcı tarafından bildirilen bir doğrulama sonucu kabul edilmez. SES temel bağlantısı korunur. İkinci sağlayıcı ayrı hesap havuzu ve tarife kullanır. Ortak harcama, engeller ve niyet anahtarı paylaşılır.
- Uygulama kilidi sırası kabul, değişiklik, rezervasyon ve son kontrolü ayırır. Yeni karar eski iletiye uygulanmaz. Bekletme eski devirleri de durdurur. Gönderimle ilgili bir belirsizlik kendiliğinden diğer rotaya geçiş nedeni olamaz. İki sağlayıcının kanıt girişi açık tutulur.
- Geliştirme ortamında birebir kural çözümü ağsız çalışır. Canlıda ayrı giriş, sınırlı işçi yetkisi, doğrulanmış DNS, veri işleyen ve teslimat kararı gerekir. Yönetim yayını tek başına ürün kapsamı yaratmaz. Ürün API’si değişmez.

İnceleme ölçütleri kapsam karışması, sürüm yarışması, bağlı adresler, kısmen uyumsuz profiller, yanlış bölge, zaman aşımı, eski işlerin fiyatı ve doğrulanmış teslimatın kabulden ayrılmasıdır.

Bağlantı, gönderim izni ve teslimat ayrı doğrulanır. Üretim test izni işçide süreli TLS durumunu açar. Sabit test yazıcısı aynı v2 doğrulamasını ve kuyruğu kullanır. Alternatif bağlantıyı sınamak yalnız bu kimliğin izinli tek alıcıya, sabit içerikle oluşturduğu denemede mümkündür. Ürün tarafından verilen referans rota değiştiremez. Bekletme testte de korunur.

**Kararın yeniden kurulması.** Rota satırında politika özeti ve seçim bulunur. Tam yapılandırma, bölge, tarife, yetenekler ve onay kanıtı için özete karşılık gelen imzalı kurulumu bağımsız arşivde koruyun. Özet bir arşiv kopyası değildir. Bu kayıtlar bulunamıyorsa geçişi durdurun.

Zoho `accountPool` kapasite ve maliyet paylaşımını belirler. Aynı havuzun limitleri ve tarifesi tutarlı olmalıdır. Kalıcı geri dönüş ve şikâyet kayıtları proje ve gönderici bağını kullanır. Sağlayıcıya özel engel için ayrılan üçüncü etiket mevcut SES sınırına aittir. Zoho bağdaştırıcısı böyle bir engel üretmez. Havuz ortaklığı tek başına alıcı verisi paylaşma yetkisi sağlamaz.
