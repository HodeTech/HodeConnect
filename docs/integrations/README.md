# Ürün entegrasyonları

**İlk defa bağlanıyorsanız [ürün entegrasyon rehberiyle](product.md) başlayın.** Başka bir depoya verilecek görev metni, arka uç uygulaması, yerel test ve canlı geçiş sırasını içerir. Altyapı için [özel ağ ve uygulama kimliği](network.md), ortak kararlar için [teslim formu](template.md) kullanın.

**[Ürün ekibi için uçtan uca e-posta rehberi](email.md)** · [Sunucu istemcisi](../../scripts/integration/email.ts), üç uygulamalı deneme ve [entegrasyon testi](../../test/integration.test.ts).

[Şablon yönetimi ve önizleme](template-library.md) için ayrı editör yetkisi ve [OpenAPI](../../contracts/templates.openapi.yaml) kullanılır.

[Marka ve şablon denemesi](catalog.md) için üç uygulama profili, altı önizleme ve çalışan istemci örneğini kullanın. [M2c](../roadmap/phases/02c-catalog/README.md) ilk canlı entegrasyondan önce tamamlanır.

**[Yeni ürünü bağlama adımları](onboarding.md)** · [Şablon ve marka sınırları](../engineering/product-architecture.md) · [Ölçüm ve hata takibi](../runbooks/observability.md)

Aşağıdaki örneklerin tamamı sentetik verilerle yerelde çalışır. Relavium ve UptimeFinch için aday kullanım eşleştirmeleri yapılmıştır. Ürün depoları, canlı kullanıcılar ve sağlayıcı hesapları değiştirilmedi.

[Relavium Portal envanteri](relavium.md) çalışan örnekleri, eksik şablonları ve kabul adımlarını ayırır. Aday şablonları REST uçlarına gönderme.

## İlk bağlantı

Altı REST işlemini tarayıcıdan denemek için [API konsolunu](../integration.md#api-konsolu) kullan. Terminalden entegrasyon için aşağıdaki adımları izle.

1. [Demoyu başlat](../../README.md) ve ikinci terminale geçici dosya yolunu aktar. [İstemci](../../scripts/example.mjs) yalnızca yerel geliştirme adresini kullanır. Üç sabit örnek arasından seçim yapar, ileti kimliğini ve olay imlecini doğrular. Çıktıda yalnız HTTP durumu ve beklenen sonucun doğrulaması vardır. Gerçek anahtar veya alıcı verme.
2. Kullanacağın iş akışını seç. Demo bütün profillere sahip tek bir test uygulaması kullanır. Gerçek kurulumda farklı servisler için ayrı kayıt ve yetki ver.
3. Ürünün kendi işlem kaydında tek bir gönderim niyeti oluştur. Başarılı kabul, iptal ve teslimat sonucunu ayrı tut. Hata durumunda [yanıt kodlarını](../application-api.md) uygula.
4. [Olay tüketicisini](events.md) ayrı bir anahtarla ve kalıcı okuma konumuyla kur. İkinci hizmetin kayıtlarına erişilemediğini, eski anahtarın iptal edildiğini ve tam kesinti sonrası konumdan devam edildiğini doğrula.

| Amaç | Örnek çalıştırma | Beklenen sonuç | Durum |
| --- | --- | --- | --- |
| [Giriş kodu](identity.md) | `node scripts/example.mjs sign-in` | Aynı kimlik ve tek sentetik teslimat | Yerel |
| [Yenileme hatırlatması](billing.md) | `node scripts/example.mjs renewal` | Zamanlanmış mesaj, ardından iptal olayı | Yerel |
| [İzleme bildirimi](monitoring.md) | `node scripts/example.mjs incident` | Durum güncellemesi ve sentetik teslimat | Yerel |
| [SES sağlayıcı bağlantısı](ses.md) | [Çevrimdışı prova](../runbooks/ses.md) | DNS, yetki, bütçe ve olay eşleşmesi | M3 için bağımsız ortam kanıtı bekleniyor |

## Yeni entegrasyon kaydı

Her bağlantıya ilgili fazda bir iş aç. [Şablondan](template.md) yeni bir rehber oluştur ve bu tabloya bağla. Taslak, yerel, sağlayıcı testi ve canlı durumlarını ayrı tut. Ürün sahibini, sürüm uyumluluğunu, veri sınıfını, alan eşlemesini, anahtar kapsamını, başarısızlık davranışını, geri dönüşü ve kanıtı belirt. Uygulamanın anahtarını, gerçek adresleri ve olay gövdelerini depoya ekleme.

[API rehberi](../integration.md) · [Sözleşme](../../contracts/openapi.yaml) · [Ürün kabulü](../roadmap/phases/04-rollout/README.md)

### Staff integration · M4c-04

[Private OpenAPI](../../contracts/staff.openapi.json) is reserved to the [staff BFF](../runbooks/staff.md). No change to product credentials or `/v1`. Use HTTPS same-origin JSON, the session cookie, `X-Staff: 1` and the profile CSRF proof. Read the current scope before each command. Supply a fresh UUID for mutations and the target revision. Read `result` after an interrupted write. Never retry an unknown external effect automatically. Regenerate with `pnpm build && node scripts/staff-contract.mjs write`. In staff 1.2, `profile` bootstraps the CSRF value. Every other action requires `X-CSRF`. `applicationStatus` and `applicationSave` manage proposals. `controls`, `probe`, `certificate` and `stop` handle access. The command `assign` grants access immediately. `request` creates an invitation for `accept` or `decline` by its subject. Only `requestRole` starts a new independent review. A reviewer uses `decide`, the applicant can `withdraw`. Use the membership revision to start an action, then the invitation ID and its own revision for a decision. See [staff procedures](../runbooks/staff.md).

Each example has a distinct synthetic operation ID. A second decision requires a fresh ID. A read-only panel returns 423 for invitation acceptance. For 403 with the reauth hint, sign in again and review before confirming.

Staff commands require an operation ID exactly when they change state. Profile, result and list queries omit it. A login may return 429 or 503 before redirecting.

[Private panel image verification](../engineering/delivery.md#reproducible-checks) includes the Keycloak reader. Host build permissions do not change the client API or the access requirements for runtime credentials.
