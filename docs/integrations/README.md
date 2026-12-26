# HodeConnect entegrasyon standardı

Uygulamalar e-posta işlemleri için yalnız **REST v2** kullanır. Başlangıç noktası [uygulama standardı](product.md), makinece okunabilir kaynak [OpenAPI 3.1](../../contracts/v2.openapi.json) dosyasıdır. Tüm örnekler sentetiktir.

**İlk kontrol.** [Sentetik demoyu](email.md#yerel-prova) gerçek kimlik almadan çalıştırabilirsiniz. Ürünü bağlarken [örnek keşif yanıtını](network.md#örnek-yazıcı-yanıtı) kendi kapsamınızla karşılaştırın. İşlem başına gereken hakları [yetki tablosunda](v2.md#işlem-ve-yetki) bulabilirsiniz. Yönetim panelinde uygulama kaydı bulunması ürün erişiminin açıldığını göstermez.

**Sorumluluklar.** Uygulama kime, hangi gerekçeyle, hangi içerikle ve ne zaman gönderileceğini belirler. Alıcı izni, kişiselleştirme, tutarlar, bağlantıların doğruluğu, kodların geçerliliği ve iş akışı uygulamaya aittir. HodeConnect erişim ve gönderici yetkisini denetler, gönderimi takip eder ve kanıtlanan sonucu bildirir.

| Sıra | Uygulama ekibinin işi | Doğrulama |
| --- | --- | --- |
| 1 | [Açılış koşullarını](onboarding.md) ve [özel bağlantıyı](network.md) belirleyin | Beklenen kapsam, mTLS, süre ve işlem hakkı |
| 2 | [Yerel örneği](email.md) deneyip [istek ve yanıtları](v2.md) uygulayın | Aynı anahtar ve gövdeyle tek kabul, her alıcıya ayrı kimlik |
| 3 | İçeriği doğrudan gönderin veya [şablon oluşturup](template-library.md) [yayınları keşfedin](catalog.md) | Değişkenler, dil, gönderen ve izinler |
| 4 | [Hata ve iptal kararlarını](operations.md), [olay tüketimini](events.md) ve [izlemeyi](observability.md) kurun | Yanıt kaybı, yenileme, iptal yarışı ve geri yükleme |
| 5 | [Teslim formunu](template.md) doldurun | Yerel prova, özel ağ kontrolü ve gerçek trafik onayı ayrı kaydedilir |

Örnek iş akışları [giriş kodu](identity.md), [ödeme hatırlatma](billing.md) ve [durum bildirimi](monitoring.md) senaryolarıdır. Bunlar ürününüze zorunlu bir dil, alan adı veya şablon dayatmaz.

## Başka bir uygulama deposunda kullanılacak görev

> HodeConnect `docs/integrations/README.md` ve bağlı rehberleri izle. Ürünün e-posta iş akışlarını, mevcut kuyruklarını ve hata politikasını incele. REST v2 istemcisini yalnız sunucu tarafına kur. İşlemle birlikte kalıcı niyet oluştur, kimlikleri ve gönderim sonuçlarını alıcı başına izle. İptal, belirsiz kabul, olay tüketimi, izleme ve kurtarma testlerini ekle. Yerel testleri sentetik çalıştır. Onay ve doğrulama eksikken gerçek gönderimi kapalı tut. Teslim formunda değişiklikleri, test sonuçlarını ve bekleyen ortam kararlarını kaydet.
