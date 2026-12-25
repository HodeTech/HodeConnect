# 0015 · Personel kimliği ve ortamların ayrılması

24 Aralık 2026 · **Yerel uygulama kararı · saha onayı açık** · [M4c-01…10](../roadmap/phases/04c-platform/README.md) · Ürün, platform, güvenlik, veri sorumlusu ve operasyon. [0013](0013-controlled-release.md) kapsamındaki barındırılan kimlik ve çoklu oturum kararı burada yeniden ele alınıyor. [0014](0014-amazon-console.md) tek kullanıcılı yerel Amazon denemesi için geçerliliğini korur.

## M4c öncesi akış

~~~mermaid
flowchart LR
  CLI[Yerel başlatıcı] --> File[Geçici hesap dosyası]
  CLI --> Panel[Loopback personel sunucusu]
  File --> Person[Personel]
  Person --> Panel
  Panel --> Dir[Bellekte hesap ve oturum]
  Panel --> Log[Yerel denetim dosyası]
  Panel --> DB[(Kapsamlı roller)]
  Panel --> Lib[Geliştirme şablon API]
  PR[PR veya push] --> CI[Sentetik testler] --> Rehearsal[Yerel paket provası]
~~~

[Yerel dizin](../../scripts/staff/access.ts) ve [başlatıcı](../../scripts/staff/main.ts) geçici deneme için korunur. Bu oturumlar yeni panele taşınmaz. M4c öncesinde personel dosyaları dağıtım paketinde yoktu. [Yeni paket](../../scripts/release.mjs) kalıcı paneli, özel sözleşmeyi ve geçişleri içerir.

## Hedef akış

~~~mermaid
flowchart LR
  User[Yetkili çalışan] --> Edge[Özel erişim ve HTTPS]
  Edge --> BFF[Personel sunucusu]
  User --> IdP[Kurumsal kimlik ve MFA]
  BFF --> IdP
  BFF --> Access[(Ortam içi kimlik ve yetki)]
  BFF --> Audit[Bağımsız denetim arşivi]
  BFF --> Boundary[İzinli rapor ve kontrol işlemleri]
  Boundary --> Ledger[(Hizmet defteri)]
  Product[Ürün sunucusu] -->|mTLS| API[Uygulama API]
  API --> Ledger
  Ledger --> Worker[İşçi]
  Intake[Geri bildirim] --> Ledger
  Main[Korunan main] --> Build[Doğrulanmış paket]
  Build --> Stage[Hetzner test]
  Stage --> Approval[Bağımsız yayın kararı]
  Approval --> Prod[Hetzner üretim]
~~~

Her ortamın personel sunucusu, verisi, erişim sınırı ve anahtarları ayrıdır. Testten üretime giden oklar doğrulanmış paket ve onay kaydını gösterir. Test ortamı üretime bağlanamaz. Üretim trafiği için [özel çalışma sınırı](../runbooks/private.md) korunur.

## Tercihler ve sonuçları

| Konu | Tercih ve bedeli |
| --- | --- |
| Hesap | Kurumsal OpenID Connect ve çok faktörlü giriş. HodeConnect üyelik ve izinlerin sahibi olur. Yerel parola deposu ve parola sıfırlama hizmeti eklemek bakım ve kurtarma yükü getirir. Kimlik sağlayıcı kesintisi için bağımsız acil müdahale gerekir. |
| Oturum | Tarayıcıyla aynı kökende çalışan sunucu, sunucu tarafında iptal edilebilir oturum ve işlem anında güncel yetki kontrolü. Bağımsız uzun ömürlü tarayıcı belirteçlerine göre her korumalı istekte erişim deposuna ihtiyaç doğar. |
| Yetki | Kurum/proje/uygulama/ortam düzeyinde açık üyelik. Personel API’si ayrı kimlik, sözleşme ve dağıtım paketi alır. Ürün anahtarı çalışana hak vermez. Destek, operasyon, finans ve editörün yanında yönetici ile onaycı bulunur. Altı rolün güncel yetkileri aşağıda açıklanır. |
| Platform | İlk hedef Hetzner Cloud, sürümlü altyapı tanımı, Linux hizmetleri ve değişmez OCI imajları. Ayrı ortamlar ve özel erişim için ek işletim maliyeti kabul edilir. İlk sürümde Kubernetes kurma maliyetini gerektiren kapasite kanıtı yok. |
| Yayın | Mevcut salt okunur CI korunur. Korumalı ana daldan bir kez üretilen imajlar ve geçişler tek imzalı sürüm kaydına bağlanır. Ortama göre yeniden derleme izlenebilirliği bozar. Otomatik test dağıtımı ve onaylı üretim terfisi ayrı yetki ister. |

## Karar noktaları ve yeniden inceleme

1. **M4c-01.** Mevcut kurumsal sağlayıcı varsa önce onu değerlendir. Kalıcı özne, güçlü MFA kanıtı, hesap kapatma sinyali, kurtarma, bağımsız yönetici, veri bölgesi, maliyet ve erişilebilir giriş akışını test et. Sağlayıcı adı ve hesap sahipliği doğrulanana dek çevrimdışı sözleşme geçerlidir. Test sağlayıcısına üretimde güvenme.
2. **M4c-02, 08.** Platform sahibi bölgeyi, kapasiteyi, dış yedek konumunu, sır yönetimini ve yayın yetkisini belirler. Seçili GitHub planı ve depo korumalarını kanıtla. Bağımsız onayın uygulanamadığı durumda terfi kapalı kalır.
3. **M4c-10.** Onaylayanlar ortam, sürüm özeti, gözlem süresi, geri dönüş ve açık riskleri imzalar. Yetki veya oturum kanıtı kaybolursa paneli kilitle. Mevcut deneme hesaplarına geri dönme. Kimlik deposu kesintisi ürün API’sinin kimlik doğrulamasını değiştirmez.

## Plan incelemesi

24 Aralık 2026 · M4c-01, M4c-03, M4c-05, M4c-08, M4c-10. İlk yönetici tek başına ikinci kişiyi oluşturmak zorunda kalmasın diye bağımsız onaylayan da tek kullanımlık kurulum kapsamına alındı. [Kayıt kuralları](../../src/access/registry.ts) nedeniyle düzenlemeyi ayrı bir geliştirme kapsamına, test kurulumunu `staging` kapsamına ayırdık. M4c test kurulumu M4b saha incelemesine girdi sağlayabilir. M4c’deki personel onayı, bağımsız üretim dağıtım izni yerine kullanılamaz. Teknik tasarım, bağımsız güvenlik ve veri sorumlusu onayını bekliyor.

Dış müşteriler, ortak kimlik sağlayıcı değişimi, üretimden şablon yazımı, birden çok üretim kapsamının tek süreçte birleştirilmesi, bölge değişikliği veya yeni sürekli bulut yetkisi bu kararı yeniden açar. [Erişim](../roadmap/phases/04c-platform/access.md) ve [dağıtım](../roadmap/phases/04c-platform/delivery.md) planları test ve durdurma koşullarını içerir.

## Uygulama öncesi inceleme · 24 Aralık 2026

M4c-01…10, `51499c5`. [Modül sınırı](0004-module-boundaries.md), [mevcut personel rolleri](0013-controlled-release.md), [yerel SES denemesi](0014-amazon-console.md), [erişim](../runbooks/access.md), [özel süreçler](../runbooks/private.md), [veri](../engineering/data.md), [kurtarma](../runbooks/recovery.md) ve [paketleme](../engineering/delivery.md) ile karşılaştırdık. Yeni bir paralel karar yerine bu kaydı uygulama için kesinleştirdik.

| İnceleme | Uygulama kararı ve sınama |
| --- | --- |
| Kurum sağlayıcısı belirlenmemiş | Referans profil [Keycloak](https://www.keycloak.org/docs/latest/server_admin/) OIDC. Kurumsal alternatif aynı sözleşmeyi sağlamalı. Ayrı realm/istemci, sabit `iss`, kalıcı `sub`, kayıtlı HTTPS dönüşü, zorunlu kullanıcı doğrulamalı WebAuthn akışına özel `acr` ve güncel `auth_time` gerekiyor. Sadece bir MFA etiketi bağımsız kanıt sayılmaz. Ayrı kimlik sorumlusu kayıp faktörü kurtarır. M0-03 için konum, erişilebilirlik, kişi başına maliyet, işletim ve yedek yönetici onayı beklenir. |
| Giriş ve ayrılma farklı kanıtlar gerektiriyor | [OIDC](https://openid.net/specs/openid-connect-core-1_0.html) ve [PKCE](https://www.rfc-editor.org/rfc/rfc9700.html) giriş içindir. Korumalı eşitleyici tam kurum envanterini zaman ve sıra bilgisiyle taşır. Kayıp kişi veya faktör değişimi eski erişimi düşürür. Tarayıcı bu akışı yönetemez. Deney kimliklerini yalnız yalıtılmış testte kullan. |
| Rol değişiminde eski ve yeni iznin birleşmesi | Her atama tek kapsam ve tek rol. Atama veya çalışan talebi onaylandığında eski rol ve oturum kapanır. Yönetici davetinde yalnız çalışanın kabulü beklenir. Bir kişi birden çok kapsama üye olabilir. Her seçimin yetkisi bağımsızdır. Üretimde süreç başına tek kapsam korunur. |
| Oturumun yedekten dönmesi | Kimlik deposu kendi geçiş dizisini, kilidini ve rollerini kullanır. Yedekten dönüşte dışarıdan verilen güven neslini değiştir. Üyelik, davet ve eski işlemleri bağımsız kayıttan karşılaştır. Kimlik eşitleme tek başına rol veremez. |
| Altyapı ve bütçe | Özel Avrupa ağı ve hazır yönetilen erişim sınırı önkoşuldur. [OpenTofu durum şifreleme](https://opentofu.org/docs/language/state/encryption/), kilitli uzak arka uç ve ayrı proje kimliği için ortam başına ayrı işlem gerekir. Plan, sahadaki ağ ve maliyet kanıtından bağımsız denenecek. |
| Yanlış sürüm veya eksik yayın yetkisi | Katkı iş akışının yetkileri artmaz. Paket, ortam teyidi, bağımsız üretim onayı, personel yazma ve gönderim beş ayrı karardır. Denetim, sürüm veya veri belirsizse ilgili yol kapalı kalır. |

**İkinci okuma.** E-posta ile otomatik bağlama, operatörün kendine hak vermesi, toplu yedekten güven geri gelmesi ve demo kodunun barındırılan pakete girmesi kabul edilemez. Test ve üretim alan adları ayrı tutulur. Kurumsal kimlik ve bağımsız kullanıcı testleri doğrulanana dek menüler değiştirilebilir. Gerçek deneme, canlı kurulum ve insan onayı yerine yerel laboratuvar sonucu yazılmaz.

## 25 Aralık 2026 · Ortak personel arayüzü

M4c-06, M4c-07 ve M4c-08. [Ortak sayfa](../../staff/index.html) ve [menüler](../../staff/shell.js) bütün profillerde görev ekranlarını aynı konumda sunar. [Yerel bağdaştırıcı](../../scripts/staff/server.ts) geçici giriş formunu yalnız kendi sunucusunda ekler. [Özel paket](../../src/staff/assets.ts) yalnız kurumsal oturum kullanır. Kullanıcı yönetimi ve ikinci kişi onayı özel akışta kalır. Ekranların ortak olması kimliklerin veya verinin ortamlar arasında taşınmasına izin vermez. Yetkiyi her işlemde sunucu doğrular.

[Portal demosu](../../scripts/portal-check.mjs) `sample / backend` için API konsoluyla aynı sentetik kapsamı paylaşır. İki ek ürünün kütüphanesi ve yetki anahtarları ayrıdır. Konsol ayrı bir gönderim anahtarı, editör ayrı bir yönetim anahtarı kullanır. Dağıtım imajı konsol ve yerel kimlik doğrulamayı içermez. Geri dönüşte önceki uyumlu portal ve sunucu varlıklarını birlikte yükleyin. Yerel girişi özel ortamda yedek kimlik yöntemi olarak açmayın.

## 25 Aralık 2026 · Kapsam yöneticisi ve çalışan talebi

M4c-03, M4c-05, M4c-06, M4c-07 · Ürün ve kimlik ekipleri. Bu karar önceki iki aşamalı yönetici ataması kuralını günceller. Önceden her atama yönetici → onaylayan → çalışan yolunu izliyordu. Kullanıcı yönetimi için ayrıcalıklı tek bir kapsam yöneticisi, operasyon, finans, destek ve izinli şablon işlerini de yürütür. Yönetici kararı tek veritabanı işlemi içinde uygulanır. İkinci bir personelin onayı gerekmez. Davet seçeneği, çalışan kendi hesabıyla kabul edinceye kadar erişim vermez.

~~~mermaid
flowchart LR
  A[Yönetici] -->|Doğrudan atama| M[Etkin üyelik]
  A -->|Davet| I[Çalışanın hesabı]
  I -->|Kabul| M
  R[Etkin görev sahibi] -->|Kendi rolünü değiştirme talebi| D[Onaylayan veya yönetici]
  D -->|Onay| M
  D -->|Ret| K[Mevcut rol korunur]
~~~

Her kişiye çoklu roller tanımlama seçeneği oturum ve süre yönetimini karmaşıklaştırır. Tek etkin rol ve sunucuda tanımlı yetki birleşimi korunur. Yönetici yalnız üyesi olduğu kapsamlara geçebilir ve kendi üyeliğini değiştiremez. Çalışan talepleri yönetici veya onaylayan rolü veremez ve erişim süresini uzatamaz. Yönetici yetkisi artacağı için geçiş öncesi atamalar ve bekleyen ayrıcalıklı davetler tekrar incelenir, eski oturumlar kapatılır. Yetki ayrımı, oturumlar, sorumlular veya düzenlemeler değişirse kararı yeniden değerlendir. Kurumsal giriş, altyapı, canlı ortam ve dağıtım onayları bağımsız kalır.
