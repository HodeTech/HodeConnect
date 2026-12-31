# HodeConnect

**[M4g · Bağımsız üretim işletimi](docs/roadmap/phases/04g-production/README.md) yerelde doğrulandı.** [Uygulama ve inceleme kaydı](docs/roadmap/phases/04g-production/implementation.md) dört adımı kapsıyor. Ürün REST v2 sözleşmesi 2.2.0 olarak kaldı. Personel API’si 1.7.0 ile platform sağlığını gösterebiliyor. İki özel CX23 üzerindeki kurulum, yayın ve ilk sağlayıcı denemesi ayrı onay bekliyor. Ürünler ayrı ayrı bağlanacak. [Kabul ölçütleri](docs/roadmap/acceptance.md#m4g)

**30 Aralık 2026 · [PR #10](docs/roadmap/acceptance.md#pr-10-merge) ile M7’nin üç e-posta görevi `main` dalına alındı.** [Birleşmiş sürüm](docs/roadmap/phases/07-campaigns/implementation.md#birleşmiş-sürüm) `5d57c66`, REST v2 **2.2.0** ve personel API’si **1.6.0** kullanır. [Ticari e-posta](docs/integrations/subscriptions.md) ayrı kapsamda ve varsayılan olarak kapalıdır. İzin ve alıcı tercihleri üründe kalır.

[PR #9](docs/roadmap/acceptance.md#pr-9-merge) ile gelen [toplu kabul](docs/integrations/batch.md) ve [imzalı bildirimler](docs/integrations/notifications.md) ayrı izinlerle kullanılabilir. [Sıradaki işler](docs/roadmap/README.md#sıradaki-işler) bağımsız platform kurulumu ve saha doğrulamasıyla başlar. SMS kapsam dışındadır.

**[REST v2 entegrasyon standardı](docs/integrations/README.md)** · [OpenAPI 3.1](contracts/v2.openapi.json) · [Ağ ve kimlik](docs/integrations/network.md) · [Şablon yönetimi](docs/integrations/template-library.md)

HodeTech ürünleri için ortak mesaj gönderim API’si. Şu an etkin kanal e-postadır. [SMS için kapsam değerlendirmesi](docs/roadmap/phases/06-service-mail/README.md) daha sonraki bir aşamadadır. Her ürünün sunucusu kendi anahtarıyla çalışır. HodeConnect sağlayıcıyı ve izinli göndericileri belirler. Uygulama yetkili adreslerden seçim yapabilir.

Uygulamalar tek API üzerinden doğrudan metin ve HTML veya sürümlü, çok dilli şablonlar gönderebilir. [Kabul, durum, iptal ve olaylar](docs/application-api.md) alıcı bazında izlenir. Yerel doğrulama gerçek gönderim veya üretim onayı sağlamaz.

## Proje takibi

[Dokümantasyon dizini](docs/README.md) · **[Fazlar ve güncel işler](docs/roadmap/README.md)** · [Mühendislik el kitabı](docs/engineering/README.md) · [Ürün entegrasyonları](docs/integrations/README.md) · [Sürüm kayıtları](CHANGELOG.md)

[PR #4](https://github.com/HodeTech/HodeConnect/pull/4) ile M4c ve M4d’deki [22 görevin geliştirmesi tamamlandı](docs/roadmap/acceptance.md#pr-4-merge). [PR #6 sonrasındaki imzalı kurulum](docs/roadmap/phases/04d-application-access/production.md#imzalı-yönetim-yayını) yalnız yönetim panelini ve kapalı taslakları açtı. Ürün bağlantısı ve gönderim kapalı.

**[PR #7 ile M4e ve M4f birleşti](docs/roadmap/acceptance.md#pr-7-merge).** [Kullanım ve kota yönetimi](docs/roadmap/phases/04e-messaging/usage.md), çoklu uygulama ve profil desteği ile alıcı bazında teslimat kanıtı geliştirildi. [İki ürünün yerel testleri](docs/roadmap/phases/04f-fleet/step6.md#pr-10-uyumluluğu) PR #10 ile birleşen sürüme uyarlanan geçici kopyalarda geçti.

**[M4c personel paneli](docs/roadmap/phases/04c-platform/README.md).** `pnpm demo:portal` ile [Türkçe ve İngilizce paneli](docs/runbooks/staff.md#yalıtılmış-panel-denemesi) sentetik hesaplarla deneyin. `admin` ile `sample / backend` seçin. [Kullanıcı ekleme ve davet](docs/runbooks/staff.md#kullanıcı-ve-davet-yönetimi), teslimat, destek, şablon ve finans aynı hesaptadır. Yönetici doğrudan atama yapar. Çalışanların kendi rol taleplerini `approver` veya `admin` inceler. [Hetzner planı ve yayın akışı](docs/roadmap/phases/04c-platform/delivery.md) yerelde sentetik verilerle sınandı. Gerçek ortam ve bağımsız kullanıcı kabulü bekleniyor.

**[M4d uygulama erişimi](docs/roadmap/phases/04d-application-access/README.md).** `pnpm demo:portal` ile `admin` olarak **Uygulamalar** bölümünü açın. Yeni kayıt için önce uygulama ve ortamı, sonra rotayı kontrol edin. Üçüncü adımda inceleyip kapalı oluşturun. Kurulu uygulamada **Ayarları düzenle** ile göndericileri ve API yetkilerini kontrol edin. Şablonları **E-posta stüdyosu**, isteğe bağlı kotaları **Kullanım** ekranından yönetin. Bu işlem bulut kaynağı oluşturmaz. Gerçek kurulumda [imzalı yetki ve durdurma](docs/runbooks/private.md) ile [ürün sunucusundan gönderimsiz bağlantı denetimi](docs/integrations/network.md) ayrıca uygulanır.

[Ürün mimarisi](docs/engineering/product-architecture.md) · [Yeni servis ekleme](docs/integrations/onboarding.md) · [Teknik inceleme sonuçları](docs/roadmap/phases/02-hardening/review.md)

`pnpm observe` geçici Grafana panelini açar. `pnpm observe:check` API ve işçi arasındaki izi, kesintiyi ve alarmın düzelmesini sınar. [M2b işletim rehberi](docs/runbooks/observability.md) komutları ve erişim sınırlarını açıklar.

## Yerel geliştirme

`pnpm dev` ve `pnpm demo:portal` yerel PostgreSQL, yönetim paneli ve API konsolunu sentetik teslimatla başlatır. AWS kimliği gerekmez. Terminalin verdiği bağlantıları kullanın. [Üretim hazırlığı](docs/runbooks/rollout.md#continuous-production) ayrı bir özel kurulum gerektirir.

## İlk gönderim

`pnpm demo:ui` ile [yerel konsolu](docs/integration.md#api-konsolu), `pnpm demo:portal` ile paneli ve konsolu birlikte açın. [Terminal örneği](docs/integrations/email.md) ve `pnpm test:integration` sentetiktir. Gerçek gönderim ayrı [sağlayıcı doğrulaması](docs/runbooks/ses-qualification.md) gerektirir.

## Uygulama sözleşmesi

[REST v2](docs/integrations/v2.md) · [İşçi ve kuyruk](docs/integrations/product.md) · [Hatalar ve tekrar](docs/integrations/operations.md) · [Olay kurtarma](docs/integrations/events.md)

## Tasarım ve sonraki aşamalar

| Konu | Belge |
| --- | --- |
| Proje ve servis tanımlama, yetkiler, yayın ve abonelik | [Entegrasyon](docs/integrations/README.md) |
| Kalıcı kurulum, güvenlik sınırları ve test kanıtı | [Pilot işletimi](docs/pilot.md) |
| Şablonlar, işler ve ileride desteklenecek 20 senaryo | [Kullanım senaryoları](docs/scenarios.md) |
| SES seçimi, fiyatlar, Zoho CPaaS ve sağlayıcı geçişi | [Sağlayıcılar](docs/providers.md) ve [ProviderPort](contracts/provider.ts) |
| Veri modeli, kuyruk ve hata durumları | [Hedef mimari](docs/architecture.md) |
| Canlıya geçiş koşulları ve dış müşteri planı | [Yol haritası](docs/roadmap/README.md) |
