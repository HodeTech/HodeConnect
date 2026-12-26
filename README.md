# HodeConnect

**[HodeConnect entegrasyon standardı](docs/integrations/README.md)** · [Özel ağ ve kimlik](docs/integrations/network.md) · [v1 örnekleri](docs/integrations/email.md) · [v2 örnekleri](docs/integrations/v2.md) · `pnpm test:integration` iki API sürümünü sentetik ortamda doğrular. `pnpm demo:portal` ile [API konsolunda](http://127.0.0.1:3141/) örnek oluşturup [personel panelinde](https://127.0.0.1:3143/) takip edebilirsiniz. Port doluysa terminalde yazılan bağlantıları açın. [İstemci](scripts/integration/email.ts) ve `pnpm mail:check` uygulama entegrasyonu içindir.

HodeTech ürünleri için ortak mesaj gönderim API’si. Şu an etkin kanal e-postadır. [SMS için kapsam değerlendirmesi](docs/roadmap/phases/06-service-mail/README.md) daha sonraki bir aşamadadır. Her ürünün sunucusu kendi anahtarıyla çalışır. HodeConnect sağlayıcıyı ve izinli göndericileri belirler. Uygulama yetkili adreslerden seçim yapabilir.

**REST v1 · 0.7.0 · 25 Aralık 2026 · Yerel doğrulama.** Altı uygulama işlemi, PostgreSQL kuyruğu, iki dilde üç şablon sözleşmesi ve olay akışı çalışıyor. [Şablon yönetimi](docs/integrations/template-library.md) için ayrı yetkiyle on REST işlemi kullanılabilir. [Yönetim OpenAPI](contracts/templates.openapi.yaml) taslak, önizleme, yayın, kapatma ve silme işlemlerini tanımlar. Yerel sağlayıcı teslimatı taklit eder. Yerel demo AWS’ye ileti göndermez. SES simülatörü ve [izinli posta kutusu testi](docs/runbooks/ses.md#named-mailbox-tests) ayrı, varsayılan olarak kapalı deneme ortamlarıdır. [Bir HodeConnect test iletisinin ulaştığı doğrulandı](docs/roadmap/phases/03-ses/qualification.md#named-mailbox-exercise). Genel gönderim ve dış müşteri erişimi kapalı.

## Proje takibi

[Dokümantasyon dizini](docs/README.md) · **[Fazlar ve güncel işler](docs/roadmap/README.md)** · [Mühendislik el kitabı](docs/engineering/README.md) · [Ürün entegrasyonları](docs/integrations/README.md) · [Sürüm kayıtları](CHANGELOG.md)

[PR #2](https://github.com/HodeTech/HodeConnect/pull/2) ile uygulamaya özel gönderim, izinli CC/BCC, sürümlü şablon kütüphanesi, OpenAPI tabanlı konsol ve SES’in çevrimdışı hazırlığı `main` dalına alındı. [Birleşme ve test kaydı](docs/roadmap/acceptance.md#pr-2-merge) yerel doğrulamanın kapsamını gösterir.

[PR #3](https://github.com/HodeTech/HodeConnect/pull/3) ile [kontrollü gönderim ve kurtarma provaları](docs/runbooks/rollout.md), [personel paneli ve şablon editörü](docs/runbooks/staff.md) ve [Amazon SES test konsolu](docs/runbooks/amazon.md) `main` dalına alındı. [Dokuz M4 ve M4b görevinin yerel geliştirmesi tamamlandı](docs/roadmap/acceptance.md#pr-3-merge). Gerçek ürün geçişi ve üretim personel erişimi saha kabulünü bekliyor.

[PR #4](https://github.com/HodeTech/HodeConnect/pull/4) ile M4c ve M4d’deki [22 görevin geliştirmesi tamamlandı](docs/roadmap/acceptance.md#pr-4-merge). [PR #6 sonrasındaki imzalı kurulum](docs/roadmap/phases/04d-application-access/production.md#imzalı-yönetim-yayını) yalnız yönetim panelini ve kapalı taslakları açtı. Ürün bağlantısı ve gönderim kapalı.

**[M4e](docs/roadmap/phases/04e-messaging/README.md) · Yerel v2.** [Entegrasyon rehberi](docs/integrations/v2.md) şablonsuz metin ve HTML, uygulamaya özel şablonlar, farklı diller ve alıcı takibini kapsar. [Kullanım ve kota yönetimi](docs/roadmap/phases/04e-messaging/usage.md) paneldedir. v1 çalışmaya devam eder. Üretim için [kalan kanıtları](docs/roadmap/phases/04e-messaging/qualification.md#yerel-sonuçlar) inceleyin.

**[M4c personel paneli](docs/roadmap/phases/04c-platform/README.md).** `pnpm demo:portal` ile [Türkçe ve İngilizce paneli](docs/runbooks/staff.md#yalıtılmış-panel-denemesi) sentetik hesaplarla deneyin. `admin` ile `sample / backend` seçin. [Kullanıcı ekleme ve davet](docs/runbooks/staff.md#kullanıcı-ve-davet-yönetimi), teslimat, destek, şablon ve finans aynı hesaptadır. Yönetici doğrudan atama yapar. Çalışanların kendi rol taleplerini `approver` veya `admin` inceler. [Hetzner planı ve yayın akışı](docs/roadmap/phases/04c-platform/delivery.md) yerelde sentetik verilerle sınandı. Gerçek ortam ve bağımsız kullanıcı kabulü bekleniyor.

**[M4d uygulama erişimi](docs/roadmap/phases/04d-application-access/README.md).** `pnpm demo:portal` ile `admin` olarak **Uygulamalar** bölümünü açın. Yeni kayıt için önce uygulama ve ortamı, sonra rota ve bütçeyi girin. Üçüncü adımda inceleyip kapalı oluşturun. Göndericileri, şablonları ve API izinlerini kurulu bir uygulamada **Ayarları düzenle** ile inceleyebilirsiniz. Bu işlem bulut kaynağı oluşturmaz. Gerçek kurulumda [imzalı yetki ve durdurma](docs/runbooks/private.md) ile [ürün sunucusundan gönderimsiz bağlantı denetimi](docs/integrations/email.md) ayrıca uygulanır.

**[İlk ürün kararı M0-01](docs/roadmap/README.md#sıradaki-işler).** İlk ürün için kritik olmayan, isteğe bağlı bir iç bildirim seçilecek. Önceki göndericiyi durdurma ve geri dönüş adımları ürün sahibiyle doğrulanacak. SES sağlayıcı kabulü ve kontrollü canlıya geçiş bekliyor.

M2 kapsamında ortak bütçe, duraklatma, [ayrı API ve işçi](docs/runbooks/private.md), anahtar değişimi, [yük](docs/engineering/performance.md) ve [geri yükleme](docs/runbooks/recovery.md) yerelde sınandı. [Kabul kanıtları](docs/roadmap/acceptance.md) üretime geçiş için kalan işleri açıklar. Mevcut bir veritabanı için [hizmet 010’dan sonra özel kurulumda personel 001 → 002 → 003, ardından hizmet 011 ve güncel rol izinleri](docs/engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) ve [operatör yetkileri](docs/runbooks/access.md) gerekir.

[Ürün mimarisi](docs/engineering/product-architecture.md) · [Yeni servis ekleme](docs/integrations/onboarding.md) · [Teknik inceleme sonuçları](docs/roadmap/phases/02-hardening/review.md)

`pnpm observe` geçici Grafana panelini açar. `pnpm observe:check` API ve işçi arasındaki izi, kesintiyi ve alarmın düzelmesini sınar. [M2b işletim rehberi](docs/runbooks/observability.md) komutları ve erişim sınırlarını açıklar.

[M2c](docs/roadmap/phases/02c-catalog/README.md) ile marka ve ürün metni sürümleri, şablon motoru ve uygulama izinleri v1 katalog entegrasyonunun ön koşulu oldu. `pnpm catalog:preview` ile üç ürünün iki dildeki örneklerini oluşturabilirsiniz. [HTTP denemesi](docs/integrations/catalog.md) · [Kuyruk ve işçinin çalışma biçimi](docs/engineering/queue-worker.md) · [Katalog dağıtımı](docs/runbooks/catalog.md)

[0.7 geçişi](docs/engineering/delivery.md#hodeconnect-07) yapılandırma, kapsam başlığı, metrik adları ve mevcut veritabanları için uygulanacak adımları içerir.

## Yerel geliştirme

`pnpm dev` ve `pnpm demo:portal` yerel PostgreSQL, yönetim paneli ve API konsolunu sentetik teslimatla başlatır. AWS kimliği gerekmez. Terminalin verdiği bağlantıları kullanın. [Üretim hazırlığı](docs/runbooks/rollout.md#continuous-production) ayrı bir özel kurulum gerektirir.

## Gerçek Amazon SES testi

**25 Aralık 2026.** [Stockholm SES üretim erişimi onaylandı](docs/roadmap/phases/03-ses/qualification.md#production-access-granted). Bu hesap eski sandbox başlatıcısı `pnpm sandbox` ile kullanılamaz. [M4d saha kabulü](docs/roadmap/phases/04d-application-access/README.md) tamamlanana dek yerel deneme için `pnpm demo:portal` kullanın. Ürün gönderimi kapalı.

**Yalnız sandbox hesabında** [kurulum ve kullanım](docs/runbooks/amazon.md) için özel test profili, hesap sahibinin gönderim izni, AWS CLI ve yerel Docker gerekir. İlk oturumda `pnpm sandbox:login` ve `pnpm sandbox:check` çalıştırın. Sonraki açılışlarda `pnpm sandbox` ile API, gönderim işçisi, SQS okuyucusu, API konsolu ve personel panelini birlikte başlatın. Terminaldeki 3201 bağlantısını açın, `to.address` alanına SES’te doğrulanmış bir adres veya doğrulanmış alan adındaki bir alıcıyı yazın ve gönderimi onaylayın. Gerçek e-posta gidebilir. Oturum veya yetki eksikse açılış durur.

<a id="ilk-gönderim"></a>

## İlk gönderim

Node.js 22.18+, pnpm 12.18, TLS testleri için OpenSSL ve çalışan bir yerel Docker ortamı gerekiyor. İlk çalıştırmada Docker, PostgreSQL 16 imajını indirebilir.

```sh
pnpm install --frozen-lockfile
pnpm test
```

### Tarayıcıdan dene

`pnpm demo:ui` komutunu çalıştır ve [HodeConnect API Konsolu’nu](http://127.0.0.1:3101/) aç. **Mesaj gönder → Gönder → Durumu sorgula** ile ilk denemeni yapabilirsin. Her işlemin **Dokümantasyon** düğmesi alanları ve yanıtları açıklar. Rehberler ve hazır betikler [OpenAPI katmanından](contracts/openapi.console.overlay.yaml) düzenlenir. [Konsol rehberinde](docs/integration.md#api-konsolu) istekleri düzenlemeyi ve **Betikler** ile bir gönderimi doğrulayıp kimliğini sonraki isteğe aktarmayı deneyebilirsin.

Şablon düzenlemek, maliyetleri incelemek veya bir mesajı izlemek için `pnpm demo:staff` ile [personel panelini](http://127.0.0.1:3102/) aç. Bu komut API konsolunu da başlatır. [Giriş rehberinde](docs/runbooks/staff.md) gösterilen komutla ikinci terminalde geçici parola ve doğrulama kodunu al. Örneğin `editor` ile iki dilde taslak kaydetmeyi ve önizlemeyi deneyebilirsin.

Konsol örnek uygulamanın API’sini de `127.0.0.1:3100` üzerinde başlatır. Aynı anda yalnızca bir demo çalıştır. Anahtar yerel sunucuda kalır. Teslimat simüle edilir. Yalnızca örnek veri kullan. Bir saat sonra veya Ctrl+C ile kapattığında geçici veritabanı ve anahtar dosyası silinir.

### Terminalden dene

```sh
pnpm demo
```

Demo yalnızca `127.0.0.1:3100` üzerinde çalışır. Çıktıdaki `export HC_EXPECTED_SCOPE=... HC_TOKEN_FILE=...` satırını ikinci terminalde çalıştır. Aynı dizinde şu komutu ver.

```sh
node scripts/example.mjs sign-in
node scripts/example.mjs renewal
node scripts/example.mjs incident
```

Örnekler yetkileri ve şablon tanımlarını okur, her isteği iki kez yollar ve iki yanıtın aynı mesaj kimliğini taşıdığını doğrular. Giriş kodu ve uyarı sentetik olarak teslim edilir. Zamanlanmış yenileme mesajı iptal edilir. Anahtar bir saat geçerlidir. Demoyu Ctrl+C ile kapattığında geçici veritabanı ve anahtar dosyası silinir. Gerçek müşteri bilgisi kullanma.

## Uygulama sözleşmesi

| İşlem | İzin | Sonuç |
| --- | --- | --- |
| `GET /v1/capabilities` | Geçerli anahtar | Ürün, servis, ortam, izinler, şablonlar ve kotalar |
| `GET /v1/templates` | `messages.write` | [Şablon sahibi, dil, değişken şeması ve kopya izni](docs/integrations/catalog.md) |
| `POST /v1/messages` | `messages.write` | `channel: email` isteğe bağlıdır. [Uygulama bilgisi ve izinli kopyalar](contracts/examples/alert-copies.json) ile tek işlemde kayıt. `202` ve her alıcının kimliği döner. |
| `GET /v1/messages/{messageId}` | `messages.read` | İçeriksiz son durum ve sürüm |
| `POST /v1/messages/{messageId}/cancel` | `messages.cancel` | Gönderim başlamadan iptal. Yarışı işçi kazanmışsa `409`. |
| `GET /v1/events?after=…&limit=50` | `events.read` | Sıralı olaylar ve sonraki sayfanın konumu |

**[Türkçe entegrasyon rehberi](docs/integration.md)** · [OpenAPI 3.1](contracts/openapi.yaml) · [Alanlar ve hata kodları](docs/application-api.md) · [Çalışan istemci](scripts/example.mjs)

`202` e-postanın alıcıya ulaştığını göstermez. Uygulama tek mesajın durumunu sorabilir veya olay günlüğünü kendi kaldığı yerden okuyabilir. Teslimat belirsizken başka bir sağlayıcı üzerinden otomatik ikinci gönderim yapılmaz.

## Tasarım ve sonraki aşamalar

| Konu | Belge |
| --- | --- |
| Proje ve servis tanımlama, yetkiler, yayın ve abonelik | [Entegrasyon](docs/integration.md) |
| Kalıcı kurulum, güvenlik sınırları ve test kanıtı | [Pilot işletimi](docs/pilot.md) |
| Şablonlar, işler ve ileride desteklenecek 20 senaryo | [Kullanım senaryoları](docs/scenarios.md) |
| SES seçimi, fiyatlar, Zoho CPaaS ve sağlayıcı geçişi | [Sağlayıcılar](docs/providers.md) ve [ProviderPort](contracts/provider.ts) |
| Veri modeli, kuyruk ve hata durumları | [Hedef mimari](docs/architecture.md) |
| Canlıya geçiş koşulları ve dış müşteri planı | [Yol haritası](docs/roadmap/README.md) |

İlk öncelik HodeTech servislerinin güvenli gönderim yapabilmesi. [Personel paneli](docs/runbooks/staff.md) `pnpm demo:staff` ile geçici PostgreSQL veritabanında çalışır. [SES staging paneli](docs/runbooks/amazon.md) kalıcı test verisini ve gerçek gönderim kontrollerini kullanır. [Örnek panel](prototype/index.html) yalnızca yerel örnek veri gösterir. [İşletim planı](docs/operations.md) tasarlanan ölçümleri ve olay müdahalesini açıklar.
