# 0015 · Personel kimliği ve ortamların ayrılması

24 Aralık 2026 · **Öneri** · [M4c-01…10](../roadmap/phases/04c-platform/README.md) · Ürün, platform, güvenlik, veri sorumlusu ve operasyon. [0013](0013-controlled-release.md) kapsamındaki barındırılan kimlik ve çoklu oturum kararı burada yeniden ele alınıyor. [0014](0014-amazon-console.md) tek kullanıcılı yerel Amazon denemesi için geçerliliğini korur.

## Mevcut akış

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

[Mevcut dizin](../../scripts/staff/access.ts) ile [başlatıcı](../../scripts/staff/main.ts) deneme için yeterli. Yeniden başlatma, personel değişikliği ve birden fazla panel süreci için kalıcı bir güven kaynağı yok. [Paket provası](../../scripts/release.mjs) derleme girdilerinde personel kodunu okuyor, dağıtılabilir paneli ve statik dosyalarını üretmiyor.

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
| Yetki | Kurum/proje/uygulama/ortam düzeyinde açık üyelik. Personel API’si ayrı kimlik, sözleşme ve dağıtım paketi alır. Ürün anahtarı çalışana hak vermez. Mevcut dört rolün sınırı korunur. |
| Platform | İlk hedef Hetzner Cloud, sürümlü altyapı tanımı, Linux hizmetleri ve değişmez OCI imajları. Ayrı ortamlar ve özel erişim için ek işletim maliyeti kabul edilir. İlk sürümde Kubernetes kurma maliyetini gerektiren kapasite kanıtı yok. |
| Yayın | Mevcut salt okunur CI korunur. Korumalı ana daldan bir kez üretilen imajlar ve geçişler tek imzalı sürüm kaydına bağlanır. Ortama göre yeniden derleme izlenebilirliği bozar. Otomatik test dağıtımı ve onaylı üretim terfisi ayrı yetki ister. |

## Karar noktaları ve yeniden inceleme

1. **M4c-01.** Mevcut kurumsal sağlayıcı varsa önce onu değerlendir. Kalıcı özne, güçlü MFA kanıtı, hesap kapatma sinyali, kurtarma, bağımsız yönetici, veri bölgesi, maliyet ve erişilebilir giriş akışını test et. Sağlayıcı adı ve hesap sahipliği doğrulanana dek çevrimdışı sözleşme geçerlidir. Test sağlayıcısına üretimde güvenme.
2. **M4c-02, 08.** Platform sahibi bölgeyi, kapasiteyi, dış yedek konumunu, sır yönetimini ve yayın yetkisini belirler. Seçili GitHub planı ve depo korumalarını kanıtla. Bağımsız onayın uygulanamadığı durumda terfi kapalı kalır.
3. **M4c-10.** Onaylayanlar ortam, sürüm özeti, gözlem süresi, geri dönüş ve açık riskleri imzalar. Yetki veya oturum kanıtı kaybolursa paneli kilitle. Mevcut deneme hesaplarına geri dönme. Kimlik deposu kesintisi ürün API’sinin kimlik doğrulamasını değiştirmez.

## Plan incelemesi

24 Aralık 2026 · M4c-01, M4c-03, M4c-05, M4c-08, M4c-10. İlk yönetici tek başına ikinci kişiyi oluşturmak zorunda kalmasın diye bağımsız onaylayan da tek kullanımlık kurulum kapsamına alındı. [Kayıt kuralları](../../src/access/registry.ts) nedeniyle düzenlemeyi ayrı bir geliştirme kapsamına, test kurulumunu `staging` kapsamına ayırdık. M4c test kurulumu M4b saha incelemesine girdi sağlayabilir. M4c’deki personel onayı, bağımsız üretim dağıtım izni yerine kullanılamaz. Teknik tasarım, bağımsız güvenlik ve veri sorumlusu onayını bekliyor.

Dış müşteriler, ortak kimlik sağlayıcı değişimi, üretimden şablon yazımı, birden çok üretim kapsamının tek süreçte birleştirilmesi, bölge değişikliği veya yeni sürekli bulut yetkisi bu kararı yeniden açar. [Erişim](../roadmap/phases/04c-platform/access.md) ve [dağıtım](../roadmap/phases/04c-platform/delivery.md) planları test ve durdurma koşullarını içerir.
