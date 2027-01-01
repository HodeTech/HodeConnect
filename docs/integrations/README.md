# HodeConnect entegrasyon standardı

[Platformun bağımsız alarmı](observability.md) yalnız işletmeci bildirimleri için kullanılır. Bu hizmete ürün bilgisi göndermeyin veya yeni ağ izni tanımlamayın. Alıcı sorunu REST v2 yanıtlarını ve sağlayıcı seçimini değiştirmez. Olaylar gecikirse [ürün izleme ve uzlaştırma adımlarını](operations.md) uygulayın.

[İlk bağlantıdan önce](onboarding.md) platform sürümünü, hedef ortamı ve izinli yetenekleri işletmeciyle doğrulayın. [M4g](../roadmap/phases/04g-production/README.md) bağımsız kurulum araçları yerelde doğrulandı. Üretim kabulü, kapasite ve kurtarma ölçümleri açık. Bir ürüne ağ veya gönderim yetkisi vermez.

[İzinli ticari e-posta](subscriptions.md) için ayrı kapsamı, gönderici sınıfını, iptal ve tercih akışını birlikte kurun. Ürün izin kararını ve kitleyi yönetir.

[İsteğe bağlı imzalı bildirimler](notifications.md) yalnız ayrı izinle açılır. Düzenli olay okumasını sürdürün.

[Bağımsız içerikleri birlikte gönderme](batch.md) · Ayrı anahtar, ayrı makbuz ve öğe bazında kurtarma.

Uygulamalar e-posta işlemleri için yalnız **REST v2** kullanır. Başlangıç noktası [uygulama standardı](product.md), makinece okunabilir kaynak [OpenAPI 3.1](../../contracts/v2.openapi.json) dosyasıdır. Tüm örnekler sentetiktir.

**Sağlayıcı geçişi.** [Yönetici](../runbooks/staff.md#profil-rotasını-karşılaştırma) uygulama, profil veya profil içindeki gönderici adresi için rotayı değiştirebilir. İstemci aynı uç noktayı, kimliği, göndericiyi, gövdeyi ve aynı iş için aynı tekilleştirme anahtarını kullanır. Sağlayıcı alanı eklemeyin. Değişiklikten önce kabul edilen iletiler özgün bağlantıda izlenir. Durdurma veya belirsizlikte [hata ve tekrar kurallarını](v2.md) uygulayın. Yeni anahtar üretmeyin ve aynı işi doğrudan başka sağlayıcıya göndermeyin.

**Teslimat desteği.** Her alıcı için `recipients[].messageId` değerini saklayın. [Panelde izleme](../runbooks/staff.md#genel-görünüm-ve-mesaj-arama) için bu kimlik ve uygulama kapsamı yeterlidir. Adres araması yetkili personele özeldir. Ürün istemcisi personel API’sine bağlanmaz. Destek kayıtlarında alıcı adresi veya ileti gövdesi paylaşmayın.

**İlk kontrol.** [Sentetik demoyu](email.md#yerel-prova) gerçek kimlik almadan çalıştırabilirsiniz. Ürünü bağlarken [örnek keşif yanıtını](network.md#örnek-yazıcı-yanıtı) kendi kapsamınızla karşılaştırın. İşlem başına gereken hakları [yetki tablosunda](v2.md#işlem-ve-yetki) bulabilirsiniz. Yönetim panelinde uygulama kaydı bulunması ürün erişiminin açıldığını göstermez.

**Sorumluluklar.** Uygulama kime, hangi gerekçeyle, hangi içerikle ve ne zaman gönderileceğini belirler. Alıcı izni, kişiselleştirme, tutarlar, bağlantıların doğruluğu, kodların geçerliliği ve iş akışı uygulamaya aittir. HodeConnect erişim ve gönderici yetkisini denetler, gönderimi takip eder ve kanıtlanan sonucu bildirir. Yeni bir iş olayı için platform koduna ürün kuralı eklemeyin. [Karar ve test sahipliği](product.md#karar-ve-test-sahipliği) doğrudan içerik ve yönetilen şablon için geçerlidir.

| Sıra | Uygulama ekibinin işi | Doğrulama |
| --- | --- | --- |
| 1 | [Açılış koşullarını](onboarding.md) ve [özel bağlantıyı](network.md) belirleyin | Beklenen kapsam, mTLS, süre ve işlem hakkı |
| 2 | [Yerel örneği](email.md) deneyip [istek ve yanıtları](v2.md) uygulayın | Aynı anahtar ve gövdeyle tek kabul, her alıcıya ayrı kimlik |
| 3 | İçeriği doğrudan gönderin veya [şablon oluşturup](template-library.md) [yayınları keşfedin](catalog.md) | Değişkenler, dil, gönderen ve izinler |
| 4 | [Hata ve iptal kararlarını](operations.md), [olay tüketimini](events.md) ve [izlemeyi](observability.md) kurun | Yanıt kaybı, yenileme, iptal yarışı ve geri yükleme |
| 5 | [Uyumluluk matrisini](compatibility.md) iki depoda çalıştırın | Sürüm, kimlik, çoklu profil, arıza ve geri dönüş kanıtı |
| 6 | [Teslim formunu](template.md) doldurun | Yerel prova, özel ağ kontrolü ve gerçek trafik onayı ayrı kaydedilir |

Örnek iş akışları [giriş kodu](identity.md), [ödeme hatırlatma](billing.md) ve [durum bildirimi](monitoring.md) senaryolarıdır. Bunlar ürününüze zorunlu bir dil, alan adı veya şablon dayatmaz.

## Başka bir uygulama deposunda kullanılacak görev

> HodeConnect `docs/integrations/README.md` ve bağlı rehberleri izle. Ürünün e-posta iş akışlarını, mevcut kuyruklarını ve hata politikasını incele. REST v2 istemcisini yalnız sunucu tarafına kur. İşlemle birlikte kalıcı niyet oluştur, kimlikleri ve gönderim sonuçlarını alıcı başına izle. İptal, belirsiz kabul, olay tüketimi, izleme ve kurtarma testlerini ekle. Yerel testleri sentetik çalıştır. Onay ve doğrulama eksikken gerçek gönderimi kapalı tut. Teslim formunda değişiklikleri, test sonuçlarını ve bekleyen ortam kararlarını kaydet.

## Önce kapsamı seçin

Aynı arka uç aynı verileri okuyabiliyor, aynı iptal yetkisini kullanabiliyor ve tek olay akışını dağıtabiliyorsa bir uygulama ve ortam içinde birden çok gönderici profili kullanın. Örneğin bildirim ve hesap iletileri tek uygulamada farklı profiller olabilir. Ürünler, ortamlar ve bağımsız erişim sınırları için ayrı kayıt, kimlikler, imleç ve teslimat defteri gerekir. Anahtar başına bir işlem seçin. Gönderim anahtarında isteğe bağlı `profiles` listesi yazılabilecek profilleri ve keşfi daraltır. Liste belirtilmezse kapsamın tüm göndericileri geçerlidir. Bu kural mesaj okuma, iptal veya olay izni ayırmaz.

Aynı adresi kullanan iki profilde `sender.profile` değerini açıkça verin. Yetkisiz varsayılan başka bir profille değiştirilmez. Anahtar değişiminde kabulü belirsiz niyeti aynı kapsamda `messages.read` yetkisi ve özgün tekilleştirme anahtarıyla [sorgulayın](operations.md#kayıp-makbuzun-doğrulanması). Mevcut istemci tek gönderici bekliyorsa çoklu kayıtları ve ortak akış dağıtımını desteklemeden kapsamları birleştirmeyin. [Tasarım kararı](../decisions/0020-product-fleet.md)

Abonelik iletileri için [tek tıklamayla ayrılma](subscriptions.md), gönderim kanıtları için [teslimat sorgusu](operations.md#aktarım-sırasında-iptal-ve-teslimat-kanıtı) ve [olaylardan kurtarma](events.md) yollarını inceleyin.

## Sağlayıcı geçişinde ürün davranışı

[Sağlayıcı seçimi](../providers.md) platforma aittir. [v2](v2.md) isteğinde aynı gönderen profili, içerik, anahtar ve özgün gövdeyi koruyun. Sağlayıcı kimliği, bölgesi, API adresi veya anahtarı göndermeyin. Bunlar [operasyon ekibinin](../runbooks/zoho.md#hesap-ve-ağ) yönettiği bağlantı ayarlarıdır. Zaman aşımında yeni niyet üretmeyin. Mevcut durumu ve [olayları](events.md) uzlaştırın. Adresler v2 kurallarına göre taşınır. Operasyon ekibi adayın kapasite ve tarife değerlerini geçişten önce kontrol eder. Sağlayıcı bildirimi için üründe yeni bir uç açılmaz. [Zoho adayı](../runbooks/zoho.md) canlı gönderime açık değildir. Profil geçişi yalnız yeni niyetlere uygulanır. Aynı anahtar kabul edilmiş işi bulur. Bir profil bekletildiğinde `503` için [hata yönetimini](v2.md) izleyin. Kabul durumu belirsizse [özgün anahtarla sorgulayın](operations.md#kayıp-makbuzun-doğrulanması). Profil tekrar açıldığında da aynı niyetin anahtarını koruyun. Sağlayıcı değiştirmek için başka bir gönderenle tekrar denemeyin. Kodlanmış boyut ve tahmini maliyet sağlayıcı biçimine göre değişebilir. HodeConnect’i de başlatan yerel testlerde [şema geçişini](compatibility.md) kontrol edin.

### Platform kabulü ve ürün erişimi

[M4g kontrolü](../roadmap/phases/04g-production/qualification.md) işletmecinin geçici test kapsamı içindir. Ürün istemcileri aynı REST v2 sözleşmesiyle devam eder. Bakım sırasında yanıt kaybolursa yeni anahtar üretmeden [aynı niyet için kurtarma adımlarını](operations.md#kayıp-makbuzun-doğrulanması) izleyin. Deneme yetkisi, alıcı, ağ eşlemesi ve başarısı ürüne devredilmez. Bağlantı için [ürüne özel kabul kaydını](template.md) doğrulayın. Ürün koduna deneme hakkı, sağlayıcı veya yayın imzası eklemeyin. Sürüm değişiminde kendi erişiminiz ve v2 yetenekleriniz doğrulanana kadar yeni işi kapalı tutun.

Deneme kapsamında belirsiz yanıt veya ret, yeniden gönderim izni vermez. Normal ürün istekleri için [kayıp makbuz rehberindeki](operations.md#kayıp-makbuzun-doğrulanması) aynı anahtarla yanıt kurtarma kuralları geçerlidir.
