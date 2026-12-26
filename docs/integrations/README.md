# HodeConnect entegrasyon standardı

**REST v1 · 0.7.0 · 26 Aralık 2026** · Bir uygulamanın arka ucunu HodeConnect’e bağlamak için **[uygulama rehberinden](product.md)** başlayın. Bu dizin tüm uygulamalara ortak kuralları tanımlar. Ürün kararlarını, adresleri ve dağıtım ayrıntılarını her uygulama kendi kayıtlarında tutar. Buradaki `sample / backend` değerleri yalnız yerel deneme içindir.

**Sorumluluklar.** Uygulama kime, hangi gerekçeyle, hangi içerikle ve ne zaman gönderileceğini belirler. Alıcı izni, kişiselleştirme, tutarlar, bağlantıların doğruluğu, kodların geçerliliği ve iş akışı uygulamaya aittir. HodeConnect erişim ve gönderici yetkisini denetler, gönderimi takip eder ve kanıtlanan sonucu bildirir.

**Sürüm sınırı.** Bugünkü v1 her gönderimde şablon ister. [M4e’de planlanan şablonsuz v2 gönderimi](../roadmap/phases/04e-messaging/delivery.md#şablonsuz-gönderim) hazır metin veya HTML taşıyacak. Bu örnekler henüz çalışmaz. Mevcut entegrasyonda aşağıdaki v1 sözleşmelerini ve yetkili keşfi esas alın.

## Hangi aşamadasınız?

| Aşama | Okunacak rehber | Çıkış ölçütü |
| --- | --- | --- |
| 1. İhtiyaç ve sorumluluk | [Kayıt ve onay](onboarding.md) · [Teslim formu](template.md) | İş olayı, alıcı izni, kapsam, ortam, hacim, hedef süreler ve sahipler belirlendi |
| 2. Uygulama geliştirme | [Arka uç ve kalıcı kuyruk](product.md) · [E-posta API’si](email.md) | Aynı iş iki kez işlendiğinde aynı mesaj kimlikleri korunuyor |
| 3. Şablon seçimi | [Katalog ve yetkiler](catalog.md) · [Yeni şablon oluşturma](template-library.md) | Doğru profil, dil, içerik ve parametreler keşifte doğrulandı |
| 4. Durum takibi | [Olay tüketimi](events.md) · [Hatalar ve kesintiler](operations.md) | Tekrar, iptal, belirsizlik, eski imleç ve geri yükleme sınandı |
| 5. İşletim | [Ölçümler, izler ve alarmlar](observability.md) | Uygulama sahibi sorunu saptayabiliyor, güvenli tanı ve geri dönüş yolu çalışıyor |
| 6. Özel ortam | [Ağ ve uygulama kimliği](network.md) | Ürünün çalışma ortamında DNS, mTLS, kimlik yenileme ve gönderimsiz denetim doğrulandı |
| 7. Kontrollü açılış | [Canlı geçiş ve geri alma](onboarding.md) | Hedef ortam, içerik, gönderim ve geri bildirim onaylandı. Önceki gönderim yolu kapatıldı |

Geliştirme ve testleri **sentetik** ortamda başlatın. Özel bağlantı kurulması, bir şablonun geliştirmede yayımlanması veya panelde kayıt açılması gerçek alıcıya gönderim izni sağlamaz. Hedef ortama özgü değerler eksikse ilgili özelliği kapalı tutun.

## Uygulama sözleşmeleri

| Amaç | Profil ve sözleşme | Koşullu kurallar |
| --- | --- | --- |
| [Tek kullanımlık giriş kodu](identity.md) | `accounts / sign-in-code / 1` | Kodu uygulama üretir, saklar ve doğrular. Yeniden istekte önceki kod geçersiz olur |
| [Zamanlanabilir yenileme hatırlatması](billing.md) | `billing / renewal-reminder / 2` | Tarih, izin, çakışma, zamanlama, yanıt ve iptal kuralları |
| [Durum değişikliği bildirimi](monitoring.md) | `alerts / monitor-change / 1` | Olay sırası, abonelik, kısa geçerlilik ve izinli alıcı kopyaları |

[Uygulama OpenAPI](../../contracts/openapi.yaml) altı REST işleminin, [şablon OpenAPI](../../contracts/templates.openapi.yaml) on yönetim işleminin kaynak sözleşmesidir. Gerçekte kullanılabilir alt kümeyi hedef ortam ve yetkili keşif belirler. Desteklenmeyen bir amaç veya alan için yeni sözleşme sürecini izleyin. Serbest HTML, doğrudan sağlayıcı seçimi veya alıcıdan gelen özel başlıkları iletmeyin.

## Entegrasyonu başka bir depoda başlatmak için

> HodeConnect deposundaki `docs/integrations/README.md` ve bağlantılı standardı incele. Bu uygulamadaki bildirim akışlarını çıkar ve uygun olanları mevcut arka uç mimarisine entegre et. Yetki sınırlarını, şablonları, tekilleştirmeyi, hata ve iptal davranışını, olay tüketimini, ölçümleri ve alarmları uygula. Yerel sentetik testlerle doğrula. Uygulama deposuna teslim formunu ekle. Eksik ortam girdilerini ve gerekli onayları raporla. Onay olmadan canlı gönderim veya dış altyapı değişikliği yapma.

[İstemci örneği](../../scripts/integration/email.ts) · [Entegrasyon testleri](../../test/integration.test.ts) · [HodeConnect belgeleri](../README.md)
