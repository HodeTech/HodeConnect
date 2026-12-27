# 0022 · Profilde sağlayıcı seçimi ve kanıt sınırı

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
