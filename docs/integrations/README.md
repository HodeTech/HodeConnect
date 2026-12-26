# HodeConnect entegrasyon standardı

**REST v1 ve v2 · 27 Aralık 2026** · Uygulama sunucusuna tanımlanmış bağlantı sürümünü ve kapsamı öğrenerek başlayın. Bu dizin tüm uygulamalara ortak kuralları tanımlar. Ürün kararlarını, adresleri ve dağıtım ayrıntılarını her uygulama kendi kayıtlarında tutar. Buradaki `sample / backend` değerleri yalnız yerel deneme içindir.

**Sorumluluklar.** Uygulama kime, hangi gerekçeyle, hangi içerikle ve ne zaman gönderileceğini belirler. Alıcı izni, kişiselleştirme, tutarlar, bağlantıların doğruluğu, kodların geçerliliği ve iş akışı uygulamaya aittir. HodeConnect erişim ve gönderici yetkisini denetler, gönderimi takip eder ve kanıtlanan sonucu bildirir.

| Bağlantı | Başlangıç | İçerik |
| --- | --- | --- |
| Açıkça v2 olarak verilmiş kimlik | [v2 akışı](v2.md) ve [OpenAPI](../../contracts/v2.openapi.json) | Uygulamanın hazırladığı metin, HTML veya isteğe bağlı sürümlü şablon |
| Mevcut v1 kimliği | [v1 ürün akışı](product.md) ve [e-posta API’si](email.md) | Yetkili katalogdan şablon zorunlu |
| Bağlantı henüz yok | [Kayıt](onboarding.md) ve [özel ağ](network.md) | Sürüm ve kimlik doğrulanana kadar gönderim kapalı |

İki sürüm yerel sentetik ortamda sınanır. Gerçek bağlantıda ilgili sürümün kurulu ve yetkili olduğunu keşiften doğrulayın. Hata üzerine API sürümü değiştirmeyin. Kalıcı iş kaydına bağlantı sürümünü, kapsamı, tekilleştirme anahtarını ve özgün isteği ekleyin. Erişim belirtecini bu kayda koymayın. Kendi uygulamanızda hassas alanları şifreleyin. v2 için doğrudan gönderimde aşağıdaki şablon aşamasını atlayın.

**İlk deneme için araç seçimi**

| Amaç | REST v1 | REST v2 |
| --- | --- | --- |
| Yerel örnek | `pnpm demo:ui` ve [katalog](catalog.md) | `pnpm demo:portal` içindeki şablon stüdyosu ve [çok dilli örnek](template-library.md#çok-dilli-örnek) |
| Özel bağlantıda operatörün başlattığı kontrol | `pnpm mail:check --probe` | `pnpm mail:check --probe-v2` |
| Birden çok alıcı | [v1 gönderim gövdesi](email.md) | [Alıcı dizileri ve görünürlük](v2.md#birden-çok-alıcı) |
| Kayıp kabul yanıtı | Geçerli iş için aynı anahtar ve gövdeyle tekrar | Önce [niyet sorgusu](v2.md#işlem-ve-yetki), gerekirse aynı anahtar ve gövdeyle tekrar |

`pnpm test:integration` iki sürümü de yalıtılmış yerel istemcilerle sınar. API sürümünü URL belirler. Örneğin v1 kataloğundaki bir şablonun `version: 2` olması v2 API’siyle uyumluluk anlamına gelmez.

## Hangi aşamadasınız?

| Aşama | Okunacak rehber | Çıkış ölçütü |
| --- | --- | --- |
| 1. İhtiyaç ve sorumluluk | [Kayıt ve onay](onboarding.md) · [Teslim formu](template.md) | İş olayı, alıcı izni, kapsam, ortam, hacim, hedef süreler ve sahipler belirlendi |
| 2. Uygulama geliştirme | [Arka uç ve kalıcı kuyruk](product.md) · [v2 API](v2.md) · [v1 API](email.md) | Aynı iş iki kez işlendiğinde aynı mesaj kimlikleri korunuyor |
| 3. Şablon seçimi | [v2 şablonları](template-library.md#v2-şablon-yönetimi) · [v1 kataloğu](catalog.md) · [v1 şablonları](template-library.md#v1-kütüphanesi) | Doğru profil, dil, içerik ve parametreler keşifte doğrulandı |
| 4. Durum takibi | [Olay tüketimi](events.md) · [Hatalar ve kesintiler](operations.md) | Tekrar, iptal, belirsizlik, eski imleç ve geri yükleme sınandı |
| 5. İşletim | [Ölçümler, izler ve alarmlar](observability.md) | Uygulama sahibi sorunu saptayabiliyor, güvenli tanı ve geri dönüş yolu çalışıyor |
| 6. Özel ortam | [Ağ ve uygulama kimliği](network.md) | Ürünün çalışma ortamında DNS, mTLS, kimlik yenileme ve gönderimsiz denetim doğrulandı |
| 7. Kontrollü açılış | [Canlı geçiş ve geri alma](onboarding.md) | Hedef ortam, içerik, gönderim ve geri bildirim onaylandı. Önceki gönderim yolu kapatıldı |

Geliştirme ve testleri **sentetik** ortamda başlatın. Özel bağlantı kurulması, bir şablonun geliştirmede yayımlanması veya panelde kayıt açılması gerçek alıcıya gönderim izni sağlamaz. Hedef ortama özgü değerler eksikse ilgili özelliği kapalı tutun.

## REST v1 uygulama sözleşmeleri

| Amaç | Profil ve sözleşme | Koşullu kurallar |
| --- | --- | --- |
| [Tek kullanımlık giriş kodu](identity.md) | `accounts / sign-in-code / 1` | Kodu uygulama üretir, saklar ve doğrular. Yeniden istekte önceki kod geçersiz olur |
| [Zamanlanabilir yenileme hatırlatması](billing.md) | `billing / renewal-reminder / 2` | Tarih, izin, çakışma, zamanlama, yanıt ve iptal kuralları |
| [Durum değişikliği bildirimi](monitoring.md) | `alerts / monitor-change / 1` | Olay sırası, abonelik, kısa geçerlilik ve izinli alıcı kopyaları |

[Uygulama OpenAPI](../../contracts/openapi.yaml) altı REST işleminin, [şablon OpenAPI](../../contracts/templates.openapi.yaml) on yönetim işleminin kaynak sözleşmesidir. Gerçekte kullanılabilir alt kümeyi hedef ortam ve yetkili keşif belirler. Desteklenmeyen bir amaç veya alan için yeni sözleşme sürecini izleyin. v1 şablonu serbest HTML kabul etmez. Kendi HTML içeriğiniz için yetkili [v2 yolunu](v2.md#şablonsuz-gönderim-ve-takip) kullanın. Her iki sürümde de doğrudan sağlayıcı seçimi veya alıcıdan gelen özel başlıkları iletmeyin.

## Entegrasyonu başka bir depoda başlatmak için

> HodeConnect deposundaki `docs/integrations/README.md` ve bağlantılı standardı incele. Bu uygulamadaki bildirim akışlarını çıkar ve uygun olanları kayıtlı API sürümüyle mevcut arka uç mimarisine entegre et. v2’de uygulama kendi içeriğini hazırlıyorsa doğrudan gönderim yolunu kullan. Yetki sınırlarını, şablonları, tekilleştirmeyi, hata ve iptal davranışını, olay tüketimini, ölçümleri ve alarmları uygula. Yerel sentetik testlerle doğrula. Uygulama deposuna teslim formunu ekle. Eksik ortam girdilerini ve gerekli onayları raporla. Onay olmadan canlı gönderim veya dış altyapı değişikliği yapma.

[İstemci örneği](../../scripts/integration/email.ts) · [Entegrasyon testleri](../../test/integration.test.ts) · [HodeConnect belgeleri](../README.md)
