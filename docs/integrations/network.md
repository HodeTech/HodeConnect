# Ürün sunucusundan özel API’ye güvenli bağlantı

**Yeni üretim ortamı.** [İlk kurulum](../roadmap/phases/04d-application-access/two-host.md) sonrasında yalnız ortam sorumlusunun o ürün ve ortam için teslim ettiği özel API adını, güven zincirini ve yeni işlem kimliklerini kullanın. API adresini yönetim paneli adından türetmeyin. İlk denetim gönderimsiz yapılır.

[Ticari trafik](subscriptions.md) için ayrı uygulama kapsamı ve bağımsız yetkiler gerekir. Aynı projeyi ve ortamı koruyun. Ürünün herkese erişilebilir HTTPS ayrılma uç noktası, özel ağdaki HodeConnect API’sinden ve imzalı olay dinleyicisinden ayrıdır.

[İsteğe bağlı imzalı bildirimler](notifications.md) yalnız ayrı izinle açılır. Düzenli olay okumasını sürdürün.

Ürün arka ucu yalnız [REST v2](v2.md) kullanır. Önce ağ yolunu, ardından istemci sertifikasını, API anahtarını ve ilgili işlem yetkisini doğrula.

[Ürün entegrasyonuna dön](product.md) · [Teslim formu](template.md) · [Platform kurulum kılavuzu](../runbooks/private.md) · [Bağlantı kabulü](../roadmap/phases/04d-application-access/qualification.md)

**27 Aralık 2026 · Ürün arka ucu ve platform ekibi**. Bu bölüm [deponun özel bağlantı profiline](../runbooks/private.md) göre yazılmıştır. Üretime ait uç noktaları ve anahtarları içermez. Yalnız yönetim kurulumu bulunan ortamlarda [yönetim yapılandırması](../../infra/host/management.sh) ürün kurallarını ve dinleyicisini dışarıda bırakır. IP ve portlar [referans WireGuard şablonuna](../../infra/host/hc-product.conf.example), uygulama örnekleri sentetik kataloğa aittir. Tahsis edilen değerleri ortam sorumlusundan al.

## 1. Bağlantıyı kim hazırlar?

| Sorumlu | Kuracağı veya teslim edeceği bölüm |
| --- | --- |
| Ürün sahibi | Ürün, uygulama, ortam, iş olayı, alıcı politikası, onaylı profil, içerik yolu, şablon kullanılıyorsa dil ve sürüm, trafik ve operasyon sorumlusu |
| Ürünün altyapı ekibi | İşçinin çalıştığı ağ, çakışmayan özel rota, sabit çıkış, WireGuard eşinin açık anahtarı, özel isim çözümlemesi, güvenli dosya alanı ve saatin eşitlenmesi |
| HodeConnect platform ekibi | Kapalı kayıt ve politika, ürün eşi ve güvenlik duvarları, özel API adı ve sunucu sertifikası, güven paketi, imzalı erişim bağı, gerekli roller, iptal ve yenileme düzeni |
| Ürün geliştiricisi | Yalnız tanımlı hedefe bağlanan istemci, kapsam doğrulama, rol ayrımı, gönderimsiz test, kuyruk, hata ve kesinti davranışı |
| HodeConnect operatörü ve yayın sorumlusu | Uygulama ve ortamı seçip denetimi açmak, sonucu eşleştirmek, gerçek rota ve sağlayıcı kanıtını incelemek, açma veya durdurma kararı vermek |

Ürün ekibi [Uygulamalar](../roadmap/phases/04d-application-access/portal.md) bölümündeki taslağın hangi ortama ait olduğunu operatörle teyit eder. Taslağın kaydı kendi başına tünel, sertifika, API anahtarı veya canlı yayın oluşturmaz. Ürün deposunu değiştiren ajan eksik altyapıyı [teslim formunda](template.md) belirtir. Personel VPN’i, SSH erişimi, personel hesabı, sağlayıcı parolası veya HodeConnect veritabanı bağlantısı talep etmez.

## 2. Ağ yolu ve kurallar

```text
Ürün sunucusu / ürün işçisi
    │ HTTPS • onaylı DNS adı • mTLS + Bearer + beklenen kapsam
    │ özel rota, örnek kaynak 10.238.20.2
    ╞══════════ ürün WireGuard tüneli • dış taşıma UDP 51821 ══════════╗
                                                                    ↓
                                    HodeConnect özel giriş 10.238.20.1:443
                                             HAProxy • TCP aktarımı
                                                       ↓
                                  127.0.0.1:3100 • API TLS doğrulaması
                                                       ↓
                                kayıt ve kuyruk → işçi → onaylı sağlayıcı
```

| Akış | Kaynak → hedef | İzin ve sınır |
| --- | --- | --- |
| Dış taşıma | Onaylı ürün eşinin sabit genel IPv4’ü → HodeConnect WireGuard uç noktası | Tam şablonda UDP 51821. HodeConnect bulut ve sunucu kurallarında yalnız onaylı kaynağı tanımla. Karşı yön ve varsa NAT port eşlemesini iki uçta birlikte doğrula |
| Tünel içi | Ürün `10.238.20.2/32` → API `10.238.20.1/32` | Yalnız TCP 443 ve bu bağlantının yanıtları. Diğer özel ağlara geçiş yok |
| Makine içi | HodeConnect HAProxy → kendi `127.0.0.1:3100` dinleyicisi | TCP geçişi. TLS, API sürecinde sonlanır. Ürün istemcisi doğrudan 3100’e bağlanmaz |
| Ürün yardımcı hizmetleri | Ürün işçisi → kendi onaylı DNS, zaman ve kimlik teslim hizmetleri | Yerel altyapı politikasındaki hedeflerle sınırla. Bunlar HodeConnect personel ve yönetim yollarını gerektirmez |
| Bildirim kaynağı | Ayrı işçi → atanmış özel API | Onaylı ürün eşi üzerinden TLS 1.3 ve ayrı `events.read` anahtarıyla `GET /v2/events` ve `GET /v2/extensions`. Ürün okuyucusu ayrı çalışır. |
| İsteğe bağlı bildirim | Ayrı işçi → onaylı ürün dinleyicisi | Yalnız `HEAD` ve `POST /hodeconnect/events`. [mTLS, özel IP ve imza](notifications.md). Ürün isteği hedef belirlemez |
| Olaylar | Ürün olay okuyucusu → aynı özel HTTPS girişi | `GET /v2/events` ile çekilir. Çekme için üründe dinleyici gerekmez. İsteğe bağlı bildirim yalnız özel IPv4 ve `.internal` hedefi kullanır. Genel giriş açmayın |

**Kurulum sırası**

1. Ürün ekibi ağ aralıklarını mevcut ağlarıyla karşılaştırır. Örnekte ürünün tünel arayüzü `10.238.20.2/32`, karşı eş için `AllowedIPs = 10.238.20.1/32` olur. HodeConnect tarafında yön tersidir. Depodaki `hc-product.conf.example` sunucu tarafına aittir. Ürüne aynen kopyalama. Eşler yalnız açık anahtarlarını onaylı kanaldan değişir. Özel anahtar üretildiği uçta kalır.
2. Ürünün ağ sorumlusu yalnız gereken hedefe rota verir. Varsayılan rotayı ve personel, bakım, sunucular arası tünelleri kullanma. Ağ geçidi ayrıysa işçiden eşe olan yolu da sınırla. HodeConnect tarafında görülecek gerçek iç kaynağı önceden doğrula. Konteyner veya ayrı alt ağ için ek yönlendirme kendiliğinden oluşmaz.
3. Platform, [imzalı ürün ağından](../runbooks/product-release.md) üretilen güvenlik duvarı kurallarını ve TCP girişini doğrular. Üretilen TCP girişini yalnız yönetim yapılandırmasına ekler. Aynı adreste tek ürünlü örnek dinleyiciyi de çalıştırmaz. Genel HTTP/HTTPS açılmaz. Ürün geçidinde TLS sonlandırma, HTTP yönlendirmesi veya personel bölümündeki `send-proxy-v2` kullanılmaz. Ürün, sunucu sertifikasını doğrudan doğrular. Sunucu da ürün sertifikasını görmelidir.
4. Ürün DNS’i verilen tam API adını yalnız ilgili özel girişe çözer. TLS bağlantısında aynı adı kullan. Dış WireGuard uç noktasını, özel IP’yi, paneli veya kimlik sağlayıcısını REST kökeni olarak yazma. Personel DNS çözümleyicisinin ürüne açık olduğunu varsayma. Gönderenin MX, SPF ve DKIM kayıtları [ayrı bir platform sürecidir](../roadmap/phases/04d-application-access/providers.md).
5. Sonucu işçinin çalışacağı ağ alanı ve hizmet kullanıcısı ile doğrula. Ağ sorumlusu eşin el sıkışmasını ve onaylı rotayı, uygulama ekibi özel DNS sonucunu, TLS ve aşağıdaki iki çağrıyı kontrol eder. Operatör bilgisayarından panelin açılması ürün yolunu doğrulamaz. ICMP yanıtı kabul koşulu değildir.

**Birden fazla ürün.** Tam sunucu şablonunda bir ürün eşi, [üretim planında](../../src/platform/plan.ts) dağıtım başına tek kapsam vardır. İkinci uygulamaya ilk ürünün eşini, sertifikasını veya anahtarını dağıtma. Platform önce ayrı kapsam, giriş ve yayın düzenini doğrulamalıdır. Birden çok kapsam için [yerel kurulum planı](../roadmap/phases/04e-messaging/experience.md#ayrı-ürün-süreçlerinin-ana-makine-planı) her ürünü ayrı sürece ve ayrı dinleme portlarına eşler. Genel şablondaki 3100 yalnız örnektir. Üretilen çok ürünlü girişte kaynak adresi ve SNI birlikte doğrulanır. [Tek ürünlü HAProxy şablonu](../../infra/host/haproxy.cfg) sabit TCP hedefine iletir, ürünler arasında SNI ile seçim yapmaz. Plan üretmek tünel, DNS, HAProxy kuralı veya ürün erişimi açmaz.

**Aynı sunucudaki farklı ürünler.** [Ürün kurulumunda](../runbooks/product-release.md) tek genel çıkış IP adresi kullanılabilir. Ürün başına farklı açık anahtar, tünel içi tekil adres, özel API adı, istemci sertifikası ve işlem kimlikleri gerekir. İki iş yükünün aynı ağ geçidi adresine giden yollarını ayrı ağ ad alanlarıyla ayırın. Her birinde yalnız kendi özel adını çözün. Ana makinenin ortak yönlendirme tablosuna aynı hedef için iki bağımsız tünel eklemeyin. İstemcilerin yalnız kendi bağlantı bilgilerinin bulunduğu dizini okuduğunu doğrulayın. Uygulama ağından kendi kapsamınızda gönderimsiz denetimi ve diğer kapsamın erişime kapalı kaldığını ayrı kaydedin. Aynı arka uç içinde yalnız gönderici profili eklemek bu düzenin ikinci kopyasını gerektirmez.

## 3. Özel HTTPS ve uygulama kimliği

| Katman | İstemci ne yapar? | HodeConnect neyi denetler? |
| --- | --- | --- |
| Özel ağ | Yalnız belirlenen ad ve özel rota üzerinden çıkar | Eş, kaynak ve izinli port |
| TLS 1.3 ve mTLS | API zincirini verilen CA ile, sertifika adını istenen DNS adıyla doğrular. İstemci sertifikasını ve gerekli ara zinciri sunar | Güvenilir istemci zinciri, geçerlilik, en çok 24 saat ömürlü uç sertifika ve kayıtlı SHA-256 parmak izi |
| Uygulama anahtarı | `Authorization: Bearer <token>` gönderir. İşleme göre doğru kimliği seçer | Anahtar özeti, süre, çevrimiçi iptal ve sertifika ile **aynı imzalı eşleşme** |
| Kapsam ve yetki | Sabit `X-HodeConnect-Expected-Scope` gönderir. Dönen kimliği bağımsız ayarıyla karşılaştırır | Kuruluş, proje, uygulama, ortam, geçerli nesil, izin verilen işlem ve politika |

[OpenAPI](../../contracts/v2.openapi.json) özel bağlantıda `security` içinde aynı nesnede `bearer` ve `clientCertificate` ister. [Referans istemcideki](../../scripts/integration/email.ts) gibi sertifika ve anahtarı HTTPS taşımasına, belirteci HTTP başlığına bağla. SNI için kökenin DNS adını koru. TLS doğrulamasını kapatma, beklenmeyen yönlendirmeleri izleme. Ürünün son kullanıcısından URL veya hedef ağı alma.

**Her imzalı uygulama anahtarı tek hak taşır.** Aynı kapsamda yazıcı `messages.write`, durum okuyucusu `messages.read`, olay tüketicisi `events.read`, gerekirse iptal işçisi `messages.cancel` alır. v2 şablon yönetimi etkinse bu iş için ayrıca `templates.manage` gerekir. Her süreç için yalnız gereken dosyaları bağla. `messages.write` ile normal durum sorgulanamaz. `events.read` ile eksik mesaj görünümü onarılamaz. Bu durumda yetkili durum okuyucusuna iş ver. Yerel demodaki birleşik yetkileri canlıya taşıma.

[Bağlama kodu](../../src/access/binding.ts) her işlem anahtarı için hangi sertifikanın kullanılacağını belirler. Bir erişim bağında en fazla beş güncel ürün anahtarı ve sertifika çifti bulunur. Toplam altı çift sınırı içinde ilave yer yalnız [bildirim işçisine](notifications.md) ayrılır. İşçi kullanılırsa ürünün kendi `events.read` çifti de aynı bağda olmalıdır. Birden çok gönderici profili aynı yazıcı kimliğini paylaşabilir. Ayrı yazıcı kimlikleri kullanırsanız her biri bir yer tutar. İstenen her hakkın güncel bir eşleşmesi olmalıdır. `sink` dışındaki rotalarda bu sertifikanın parmak izi incelenmiş `app.workload` veya onaylı geçiş sırasında `app.nextWorkload` ile eşleşmelidir. Yeni parmak izi de ilgili işlem kimliğine imzalı olarak bağlanır. İki farklı dönemin anahtar ve sertifikalarını karıştırmayın. Tek kapsamda farklı haklara ait anahtarların aynı onaylı iş yükü sertifikasına bağlanması mümkündür. Rastgele başka bir sertifika ve anahtarı birleştirme. Kimlikleri ürünler veya ortamlar arasında paylaşma.

## 4. Ürün ortamında yapılandırma

Bu örnek **yalıtılmış bir özel geliştirme ağı** içindir. Önce platformdan ilgili ortam için gerçek değerleri güvenli kanaldan al. Ürün deposunda yalnız ayar isimlerini ve örnekleri sakla. Aşağıdaki dört isim [bağlantı aracının](../../scripts/integration/check.ts) okuduğu ayarlardır. Ürün kendi eşdeğer ayarlarına dönüştürebilir.

```sh
export HC_MAIL_ORIGIN=https://api.dev.example.org
export HC_EXPECTED_SCOPE=hodetech/sample/backend/development
export HC_TOKEN_FILE=/run/hc/write/token
export HC_MAIL_TLS_DIR=/run/hc/write/tls
```

| Girdi | Biçim ve kontrol |
| --- | --- |
| `HC_MAIL_ORIGIN` | Yalnız HTTPS kökeni. Yol, sürüm, kullanıcı bilgisi, sorgu ve parça yok. İstemci `/v2` yolunu bir kez ekler. Tek HTTP istisnası [yerel geliştirme demosu](product.md) için `127.0.0.1` |
| `HC_EXPECTED_SCOPE` | `organization/project/application/environment`. İlk üç bileşenin her biri `[a-z][a-z0-9-]{0,47}`. Son bileşen `development`, `staging` veya `production`. Değeri dağıtım ayarından al |
| `HC_TOKEN_FILE` | Yalnız 43 karakterlik dolgusuz base64url belirteci içeren normal dosyanın yolu. `Bearer ` öneki istemcide eklenir. Dosya içeriğini ortam değişkenine, komut satırına veya yapı loguna kopyalama |
| `HC_MAIL_TLS_DIR/ca.pem` | Özel API sunucusunun güven zincirini doğrulamak için platformun verdiği CA paketi |
| `HC_MAIL_TLS_DIR/client.pem` | Ürün iş yükünün istemci sertifikası ve gerekiyorsa ara sertifikalar |
| `HC_MAIL_TLS_DIR/client-key.pem` | Bu istemci sertifikasının özel anahtarı. WireGuard, personel veya sunucu anahtarı kullanma |

[Dosya okuyucu](../../src/access/tls.ts) hizmet kullanıcısı veya root sahipliği, güvenilir üst dizin ve normal dosya bekler. Bağlantı aracında belirteç dosyası en fazla 256 bayt, her PEM dosyası en fazla 65.536 bayt olabilir. Dosya ve doğrudan üst dizini sembolik bağlantı olamaz. Grup ve diğerleri dizine veya dosyalara yazamamalı. Gizli dosyalarda grup ve diğerleri için okuma ve çalıştırma bitleri de sıfır olmalı. Örnek yerleşimde dizinler `0700`, gizli dosyalar `0400` veya `0600` olsun. Dosyaları sürecin gerçekten okuyabildiğini kontrol et. Sembolik bağlantı kullanan sır dağıtımlarında kısıtlı bir çalışma dizinine tutarlı bir sürüm olarak teslim et. Uygulama imajına gömme.

### Node.js kullanıyorsan

[İstemci kaynağını](../../scripts/integration/email.ts) ve [dosya okuma örneğini](../../scripts/integration/check.ts) incele. Aşağıdaki parça ürünün kendi güvenli yükleyicisinin döndürdüğü değerleri kullanır. `bundle` tek hak için güvenilir ayar ve dosyaları, `expectedRight` o işçinin beklediği hakkı, `expectedPolicyRevision` operatörün onayladığı mesajlaşma sürümünü temsil eder. `ca`, `cert` ve `key` PEM içerikli `Buffer` değerleridir. Kimlik başına ayrı istemci oluştur.

```ts
const client = createMailClient({
  origin: bundle.origin,
  scope: bundle.scope,
  token: bundle.token.trim(),
  tls: { ca: bundle.ca, cert: bundle.cert, key: bundle.key },
})
const caps = await client.v2.capabilities()
const rights = caps.rights
if (rights.length !== 1 || rights[0] !== expectedRight ||
    caps.policyRevision !== expectedPolicyRevision ||
    !Number.isFinite(Date.parse(caps.credentialExpiresAt)) ||
    Date.parse(caps.credentialExpiresAt) <= Date.now()) {
  throw new Error("HodeConnect erişimi doğrulanamadı")
}
```

İstemci kapsamı içeride karşılaştırır. Başka dilde de `apiVersion: 2` ve dört parçalı tam `scope` değerini doğrula. Örnekte toplam zaman aşımı 5 saniye, yanıt üst sınırı 1 MiB’dir. Başarısız TLS, geçersiz gövde ve yanıtı eksik kalan gönderim için [belirsiz kabul akışını](product.md) incele. İstek ve yanıtları otomatik kaydeden HTTP izleme araçlarında bu istemci için hassas alanları kapat.

## 5. İleti göndermeden doğrula

### A · Keşif

Platform kayıtlı ürün kapsamına güncel, imzalı `check` bağını kurar. [Uygulama kaydı](../../src/access/registry.ts) etkin olmalıdır. `enabled: false` keşfi ve [panel denetimini](../../src/access/control.ts) de engeller. Gönderimsiz sınama için ürünün yeni iş üretimi kapalı kalır ve HodeConnect kapsamı duraklatılabilir. Bu kayıt uygulama kimliğini, geçerli sertifika ve anahtar eşleşmelerini ve izin verilen işlemleri tek sürümde toplar. Ürün sürecinin gerçekten kullanacağı cihazı, ağ alanını ve dosyaları kullan. Araç çalıştırılacaksa denetimden **önce** HodeConnect deposunda bağımlılıkları ve derlemeyi hazırla. Üretim imajına geliştirme araçları kurma. Aynı işlemleri ürünün kendi istemcisi de gerçekleştirebilir.

[`pnpm mail:check`](../../scripts/integration/check.ts) ile `GET /v2/capabilities` çağrısını yap. Komut kapsamı ve API sürümünü doğrular. Süresi dolmuş belirteçte veya mTLS yanıtında birden fazla hak varsa durur. Yerel birleşik örnekte birden çok hak bulunabilir.

- `rights` ve `policyRevision` değerlerini operatörden aldığın beklenen hak ve mesajlaşma politikası sürümüyle ayrıca karşılaştır. Komut hangi hakkı beklediğini bilmez. `quota.revision` kota kurallarına aittir. Bunlar imzalı bağlantının neslini göstermez.
- `credentialExpiresAt` belirtecin son geçerliliğidir. İstemci sertifikasının ve bağlantı kaydının son tarihlerini de ayrıca izle.
- Komut özet döndürür. `senders`, `defaultProfile`, `defaultAddress` ve `retentionDays` için ürün istemcisinden `capabilities()` sonucunu oku. Gönderici seçenekleri yalnız yazıcıya açıktır. Yanıtın tamamını günlüğe yazma.

`check` kipinde yalnız keşif ve yetkili bağlantı denetimi açıktır. Şablon isteği ve gönderim 403 döner. Etkinleştirmeden sonra `messages.write` ile göndereni, içerik seçeneklerini ve gerekiyorsa [yayınları](catalog.md) denetle.

#### Örnek yazıcı yanıtı

Aşağıdaki sentetik `GET /v2/capabilities` yanıtı [örnek gönderim ve makbuzla](v2.md#makbuzu-iş-kaydına-bağlama) aynı ayarları kullanır. Örnekte yanıt gövdesinin tamamı ve ilgili başlıklar yer alır. Komut satırı özeti daha az alan gösterir.

~~~http
HTTP/1.1 200 OK
X-Request-Id: req_0123456789ABCDEFGHIJKLMN
Content-Type: application/json

{
  "apiVersion": 2,
  "scope": "hodetech/sample/backend/development",
  "rights": ["messages.write"],
  "credentialExpiresAt": "2030-02-03T11:00:00Z",
  "policyRevision": 1,
  "content": ["direct", "template"],
  "senders": [{
    "profile": "service",
    "address": "mail@example.org",
    "class": "notification",
    "replyProfiles": []
  }],
  "defaultProfile": "service",
  "defaultAddress": "mail@example.org",
  "validitySeconds": 600,
  "copies": true,
  "assets": false,
  "schedule": true,
  "retentionDays": 32,
  "quota": {"revision": 0, "mode": "off"}
}
~~~

Bu örnekte tek kayıt varsayılan olarak seçilir. `replyProfiles` boş olduğu için `replyTo` ekleme. `assets: false` olduğu için dosya yükleme. `quota.mode: "off"` işletme kotasının kapalı olduğunu gösterir. Sağlayıcı kapasitesini veya erişimin `active` olduğunu doğrulamaz.

### B · Panelden başlatılan kontrol

1. Operatör **Uygulamalar** içinde kurulu ürün ve ortamı, sonra doğrulanacak kimliği seçer ve bağlantı denetimini başlatır. Kapsamda aynı anda tek denetim yürüt. İki dakikalık süre operatörün kaydı oluşturmasıyla başlar. Aynı kimlikte yeniden denemek için bu sürenin dolmasını bekle. Farklı kimliğe geçerken önceki denetim tamamlandıktan sonra en az 5 saniye bekle.
2. Aynı kimlikle ürün işçisinin ortamında `pnpm mail:check --probe` çalıştır veya aşağıdaki protokolü uygula. Bu komutun çalışma dizini HodeConnect deposudur. Araç için özel mTLS gerekir. Yerel düz HTTP demosunda çalışmaz.
3. Çıktıdaki `scope`, `right` ve `receipt` değerlerini paneldeki tamamlanan işlemle karşılaştır. `receipt` denetim kimliğidir. Hata zarfındaki `requestId` tek bir HTTP isteğine aittir. Sonucu ve zamanı yetkili kayıt alanında tut.
4. Gereken her kimliği kendi dosyaları ve ayrı denetimiyle doğrula. Ağ koparsa yenisini başlatmadan önce operatör mevcut sonucu kontrol etsin. Kullanılmış veya süresi dolmuş makbuzu tekrar sunma.

Onaylı uygulama talebi gerekir. İlk çağrı `GET /v2/capabilities` ve `X-HodeConnect-Probe: pending` ile yapılır. Makbuzu yanıtın `X-HodeConnect-Probe` başlığından okuyun. İkinci çağrıda **tüm haklar** aynı yolu kullanır ve başlıkta ilk yanıttaki UUID değerini sunar. İki yanıtta 200, aynı makbuz, kapsam, tek hak ve politika revizyonu beklenir. Hiçbir adım şablon listesi gerektirmez.

Her iki çağrıda aynı sertifika, belirteç, beklenen kapsam ve bağ nesli kullanılır. Normal `Authorization` ve `X-HodeConnect-Expected-Scope` başlıkları korunur. Her kimlik için toplam iki keşif çağrısı yapılır. [Sunucu uygulaması](../../src/storage/store.ts) ve [istemci testi](../../test/integration.test.ts) bu eşleşmeyi denetler. Kontrol mesaj, alıcı, rezervasyon veya sağlayıcı gönderimi oluşturmaz.

### C · Etkinleştirme

Mesaj kabulü, durum, iptal ve olay akışı için platformun ayrı bir `active` bağı kurması ve ilgili işlemin yetkisini vermesi gerekir. [SES üretiminde ilk etkinleştirme](../../src/access/binding.ts) için hemen önceki `check` nesli hâlâ geçerli olmalıdır. Aynı nesildeki **her güncel anahtar ve sertifika çifti** son 10 dakika içinde kendi denetimini tamamlamalıdır. Süreyi denetimin tamamlanmasından itibaren hesaplayın. Önceki nesilden geçici tutulan çifti etkin listeye taşımayın. Güncel çiftlerin sırası, istek, kayıt, güven bağlamı ve kurulum dönemi değişirse yeniden denetim gerekir.

Etkin bağ kurulduğunda her işlem için keşfi tekrar yapın. Özellikle `oneClickOrigins` SES üretiminde ancak etkin bağ ve doğrulanmış sağlayıcı kanıtıyla listelenir. Bu özelliği gerektiren akışta [abonelik koşullarını](subscriptions.md) da doğrulayın. Etkin kurulumun nesli, kapsamı, kimliği ve yayınını yeniden doğrula. Sağlayıcı izni, operasyon kabulü ve [ürün açılış kararı](onboarding.md) ayrıca gerekir. Kanıt eksikse ürünün gönderim bayrağı kapalı kalır.

## 6. Yenileme, iptal ve tanı

**Sürekli erişim.** SES üretiminde [sağlayıcı kanıtının](../../src/access/provider.ts) geçerliliği gözlem anından itibaren en fazla 300 saniyedir. Daha kısa bir DNS TTL değeri bu süreyi kısaltır. Etkin bağın süresi kanıtın bitişini aşamaz. `credentialExpiresAt` yalnız API anahtarını gösterir.

Platform ekibi, mevcut bağ geçerliyken aynı kayıt ve eşleşmelerle güncel kanıtı [yeni nesilde yayımlar](../../scripts/publish-binding.mjs). [API ve işçi](../../src/runtime.ts) açılışta doğruladıkları etkin üretim bağından aynı yetkilerle imzalanmış ardışık nesle [yeniden başlatmadan geçebilir](../runbooks/product-release.md#etkin-kaydı-yenileme). Bu yol kimlik, hak veya teklif değişikliklerini kapsamaz. Sertifikayı yenilemek tek başına yeterli olmaz. İlk gerçek gönderimden önce platform operatörü [süreç ölçümlerinde](../runbooks/product-release.md#etkin-kaydı-yenileme) birden fazla yenileme çevrimi boyunca her API ve işçi örneğinin aynı nesle geçtiğini ve süre kaybında alarm üretildiğini doğrular. Ürünün başarılı keşif yanıtı bu kontrolün yerini tutmaz. Bağ süresi kaçırılırsa ürün işçisini durdurun. Platform ekibi yeni `check` nesliyle denetimleri ve etkinleştirmeyi tekrarlar. Açılmadan önce belirsiz işleri [uzlaştırın](operations.md).

- **Yenileme öncesi** istemci sertifikasının, bağın ve belirtecin en erken sona erme zamanını izle. Yenileme sorumlusu ve alarm süresi üzerinde anlaş. Yönetim paneli HTTPS sertifikalarının yenilenmesi ürün mTLS kimliğini yenilemez.
- **Geçişte** platform yeni kayıt ve parmak izini doğrular. Ürün yeni paketi ayrı bir dizinde hazırlar. Yeni bağlantılarda bütün paketi birlikte kullan, önceki bağlantı havuzunu kapat. Sertifika değişen gerçek sağlayıcı yolunda kontrollü durdurma ve eşgüdümlü yeniden yayın planla. [Ticari kapsamda](../runbooks/commercial.md#planlı-bakım) önceki eşleşme denetim sırasında da kabul edilmez. Ürün bekleyen iptalleri kalıcı tutar ve yeni bağla uzlaştırır. Diğer SES üretim kapsamlarında önceki eşleşme yalnız aynı onayla yürütülen `check` geçişinde, önceki bağın kalan süresini aşmadan en fazla 15 dakika tutulabilir. Etkin bağ eski çifti kabul etmez. Sadece anahtarı yenilerken de geçici çakışma varsayma.
- **Geçişten sonra** keşif ve gereken denetimleri tekrar et. Operatör iptali ve önceki kimliğin artık kabul edilmediğini doğrulasın. Kimlik değişiminde ürün niyetleri, tekilleştirme anahtarları ve olay imleci aynı kapsamda devam eder.
- **Şüpheli kullanımda** ürünün yeni gönderimlerini durdur. Operatör [erişim müdahalesi](../runbooks/access.md) ile etkilenen kimliği iptal eder veya kapsamı durdurur. Tam erişim durdurulursa ürünün durum ve olay okumaları da kesilebilir. İşlem kayıtlarını koru, erişim yeniden doğrulanınca önce uzlaştır. Gönderim duraklatma ile erişimin tümden kapatılmasını ayırt et.

| Belirti | Güvenli ilk kontrol |
| --- | --- |
| DNS adı bulunamadı veya kamuya açık bir adrese çözüldü | İsteği durdur. Ürün ortamındaki özel DNS kaydı ve beklenen hedefi ağ ekibiyle karşılaştır |
| Zaman aşımı, ağ veya bağlantı reddi | Kurulumda ürün dinleyicisinin açıldığını, doğru eş, kaynak, rota ve izinli portu platforma doğrulat |
| HTTP yanıtından önce TLS hatası | DNS adı, sunucu adı eşleşmesi, CA, ara zincir, saat, istemci dosyalarının uyumu ve erişimini kontrol et |
| `401` veya `403` | Anahtarın süresi ve iptali, sertifika ömrü, kayıtlı eşleşme, bağ nesli, beklenen kapsam, izin ve yayın durumunu incele |
| Yenileme sırasında `503 unavailable` | [Tekrar ve uzlaştırma kurallarına](operations.md) uy. Platforma süreyi ve her iki süreçte yüklenen nesli kontrol ettir. Tek başına 503 yenileme sorunu olduğunu göstermez. Yeni tekilleştirme anahtarı üretme |
| Denetimde `409` | İşlem kimliği, adım sırası, zaman aşımı ve paneldeki mevcut sonucu doğrula. Gerekirse yeni denetim aç |
| Keşif başarılı, gönderim kapalı | `check` veya `active` kipini, duraklatma kaydını, rota ve bütçe onayını, ürün bayrağını kontrol et. Canlı test gönderimiyle tanı yapma |

Destek talebine ortam, UTC zaman, işlem, hata sınıfı ve varsa `requestId` ekle. Özel anahtar, belirteç, ağ yapılandırma dosyası veya ileti gövdesi ekleme. [Ürün rehberindeki kabul listesine](product.md) dön.

Kimlik yenilemesinde [geçiş sırasını](../runbooks/private.md) izleyin. Denetim moduna geçmeden önce kendi çıkış kuyruğunuzu duraklatın. Her işlem kimliğini ayrı sınayın. Uygulama iptal kararlarını yenileme sırasında da kalıcı saklar.

### Beklenen API iznini sınama

Kurulum testinde her makine kimliğini kendi işiyle doğrulayın. Örneğin yazıcı için `HC_EXPECTED_RIGHT=messages.write pnpm mail:check` çalıştırın. İstemci bağlantı ayarlarını yukarıdaki gibi verin. mTLS denetimi tek hak bekler. Beklenen hak verilmişse birebir eşleşme aranır. Okuyucu için `messages.read`, olay tüketicisi için `events.read` kullanın. `--probe` bağlantı sınamasıdır. Aktif kimliğin yetkisini karşılaştırmak için aktivasyondan sonra aynı komutu bu seçenek olmadan tekrar çalıştırın. İki işlem de e-posta göndermez.

Özel üretim makinelerinde [iki sunuculu erişim prosedürünü](../roadmap/phases/04g-production/hosts.md) izleyin. Yönetim bağlantısının doğrulanması ürün ağını açmaz. İmzalı kurulumdan sonra ürünün WireGuard eşini, özel DNS çözümlemesini ve karşılıklı TLS bağlantısını ayrı ayrı sınayın.

[Platform yetki yenilemesi](../roadmap/phases/04g-production/operations.md) istemci protokolünü değiştirmez ve yeni kimlik vermez. Gönderim durdurulursa ilk işlem anahtarını koruyun. Devam etmeden önce [sonucu belirsiz istekleri uzlaştırın](operations.md#kayıp-makbuzun-doğrulanması).

Ölçüm sunucusuna yalnız yetkili personel özel VPN üzerinden erişir. Ürün istemcileri yalnız kendilerine ayrılan REST v2 adresini ve kimlik bilgilerini kullanır.
