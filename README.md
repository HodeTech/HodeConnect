# HodeMail

HodeTech uygulamaları için ortak e-posta gönderimi ve yönetim paneli.

**Durum · 21 Aralık 2026 · Planlama**

Bu depoda tasarım, doğrulanabilen API taslağı ve örnek verilerle çalışan bir panel bulunuyor. Canlı gönderim servisi, gerçek sağlayıcı bağlantısı veya kurulu bir ortam henüz yok.

## Hangi sorunu çözüyoruz?

Relavium bir giriş kodu göndermek, UptimeFinch ise kesintiyi duyurmak istiyor. İki ürün de kendi alıcısını, mesajın gerekçesini ve ne zamana kadar geçerli olduğunu biliyor. Sağlayıcı ayarlarını, geri dönen iletileri ve tekrar deneme kurallarını her üründe yeniden kurmak yerine bu işi HodeMail üstleniyor.

İlk tercihimiz **Amazon SES**. Üretim erişimi, DNS, geri bildirim ve izleme için başlangıçta iş gerekiyor. Birkaç uygulamanın aynı hizmeti kullanması bu yatırımı anlamlı kılıyor. İkinci sağlayıcı adayı Zoho CPaaS. Geçiş sırasında eski gönderilerin sonucunu izlemeye devam edeceğiz. Yanıt alınamayan bir e-postayı ikinci sağlayıcıdan otomatik göndermeyeceğiz.

## Planı incele

| Konu | Belge |
| --- | --- |
| Kullanıcılar, ürün sınırları, 20 senaryo | [Kullanım senaryoları](docs/scenarios.md) |
| Amazon SES kurulumu, tarifeler, Zoho ve geçiş planı | [Sağlayıcılar](docs/providers.md) |
| Uygulama nasıl bağlanır ve e-posta gönderir? | [API rehberi](docs/application-api.md) ve [OpenAPI sözleşmesi](contracts/openapi.yaml) |
| Sağlayıcının arkasındaki ortak TypeScript arayüzü | [ProviderPort](contracts/provider.ts) |
| Kuyruk, teslimat durumları, veri modeli ve kesintiler | [Mimari](docs/architecture.md) |
| Panel, yetkiler, ölçümler, gizlilik ve olay müdahalesi | [İşletim planı](docs/operations.md) |
| Aşamalar, açık kararlar ve 21 kabul senaryosu | [Yol haritası](docs/roadmap.md) |

## Paneli dene

Yerel kopyadaki [panel taslağını](prototype/index.html) tarayıcıda aç. Kurulum veya oturum açma gerektirmez. GitHub dosyanın kaynak kodunu gösterir. macOS üzerinde depo kökünde aşağıdaki komut yeterli.

```sh
open prototype/index.html
```

Örnek verilerle uygulama ve tarih aralığını değiştir. Günlük sütunlardan birini seç. Sağlayıcı maliyetlerini ve inceleme kuyruğunu karşılaştır. Panelde gerçek kullanıcı, e-posta adresi veya API anahtarı yok.

![HodeMail örnek panelinde yedi günlük gönderim ve uygulama dağılımı](prototype/preview.png)

## Bir uygulamadan bakınca

1. Ürün sunucusu kendi uygulamasına ve ortamına ait yetkiyle tek alıcı için istek oluşturur. Aynı işleme ait tekrarlar aynı anahtarı taşır.
2. HodeMail gönderici profilini, şablon sürümünü, alıcıyı, yetkiyi, süreyi ve kotayı denetler. Kaydı güvenle sakladığında bir mesaj kimliği döner.
3. Gönderim işçisi yetkilendirilmiş sağlayıcıya başvurur. Uygulama bu sağlayıcıyı seçemez. Sağlayıcının kabulü ile alıcı sunucusuna teslim ayrı olaylardır.
4. Uygulama sonucu mesaj kimliğiyle okuyabilir veya olayları sırayla alabilir. Kullanıcıya ait kodlar ve mesaj içeriği panelde görünmez.

[Örnek giriş kodu](contracts/examples/sign-in.json) · [Abonelik hatırlatması](contracts/examples/renewal.json) · [Kesinti bildirimi](contracts/examples/incident.json)

Önerilen ilk sürüm HodeTech içindeki uygulamalara odaklanır. Ticari iletiler, gelen posta ve dış müşterilere açılma ayrı kararlar gerektirir. Ekip yazışmaları mevcut posta kutularında kalabilir. Teknik dokümanlar İngilizcedir.

## Tasarım kontrolleri

`checks/contract.py` yalnızca yerel dosyaları okur. OpenAPI belgesini, örnek istekleri, geçersiz girdileri, HTTP yanıtını ve yerel belge bağlantılarını denetler. Python ortamında PyYAML, openapi-spec-validator, jsonschema[format] ve markdown-it-py gerekir. TypeScript arayüzünü ayrıca TypeScript 5.9 ile doğrulayabilirsin.

```sh
python3 checks/contract.py
tsc --noEmit --strict --exactOptionalPropertyTypes --target ES2022 --lib ES2022,DOM contracts/provider.ts
```

İsteğe bağlı [panel testi](checks/console.py) için Python Playwright ve Chromium gerekir. `python3 checks/console.py` komutu örnek verilerle gezintiyi, 60 ekran ve filtre birleşimini, sayısal özetleri ve çevrimdışı çalışmayı kontrol eder.

Bu kontroller gerçek teslimatı, DNS kayıtlarını veya sağlayıcı hesaplarını doğrulamaz. Örnekler için sabit test saati 1 Şubat 2027 10.00 UTC olarak seçildi.
