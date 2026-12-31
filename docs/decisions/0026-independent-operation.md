# 0026 · Ürün bağlamadan HodeConnect’i üretime alma

1 Ocak 2027 · **Yerel uygulama doğrulandı** · [M4g-01…12](../roadmap/phases/04g-production/README.md) · Platform, güvenlik ve operasyon. [Otomatik inceleme kaydı](../roadmap/phases/04g-production/implementation.md) hazır. İşletmeci incelemesi, maliyet kararı, kurulum ve yayın onayı açık.

## Sorun

HodeConnect ortak bir e-posta taşıma servisi. Bir uygulama henüz hazır olmadığında da yönetici girişini, servisleri, alarmı ve kurtarmayı sınayabilmeliyiz. Yeni ürün eklerken uygulama kodu, imajı veya diğer ürünlerin anahtarları değişmemeli. İlk yayın sırasında hayalî bir müşteri tanımlanması kalıcı bir erişim ve yanlış ücretlendirme riski yaratır.

**Bugünkü yazılım**

```text
Birleşmiş imaj → imzalı yönetim kurulumu → panel, boş kayıt
                        ↓ ayrı tam ürün planı ve KUR
            her kapsam için API + worker + intake
Yerel izleme deneyi → yalıtılmış alarm alıcısı
```

[Panel](../../src/staff/main.ts) boş başlayabilir. [Çalışma kaydı](../../src/access/registry.ts) ve [ürün listesi](../../src/platform/portfolio.ts) en az bir uygulama ister. [Kurulum](../../scripts/deploy.mjs) boş yönetim yolunda ürün servislerini doğrulamaz. [Yerel gözlem](../../observability/compose.yaml) işletmeciye ulaşmış bir alarmı kanıtlamaz.

## Karar

[0025’in](0025-two-cx23.md) iki temiz CX23 yerleşimini koru. A’da sürekli çalışan servis yöneticileri, ayrı süreçler ve tek PostgreSQL yazıcısı kullan. B kimlik, kasa, sınırlı otomatik yetki yenileme, izleme ve karşı makinenin şifreli arşivini sağlar. Eski kurulumdan veri, anahtar, hesap, ağ veya defter taşınmaz.

```text
Çevrimdışı yayın imzası → bağımsız kurulum denetimi → A · sabit imaj
Personel VPN → panel → sürümlü taslak → ayrı imza → A · yapılandırma defteri
                                                       ↓
                       API, worker ve intake hizmet yöneticileri
                          ├─ 0 kapsam → boşta, ürün girişi yok
                          └─ N kapsam → her biri için ayrı üç süreç
Ürün VPN → A · SNI → kapsam API’si → PostgreSQL ↔ işçi → izinli sağlayıcı
                                           ↑                 ↓
                                     olay alıcı ← yetkili olay kaynağı
B → kapsamla sınırlı yenileme ve gözlem ↔ A → bağımsız alarm yolu
A ve B → dış yaşam sinyali denetimi ve çevrimdışı kurtarma kopyası
```

1. **Platform yayını.** [0018](0018-manual-management.md) boş yönetim imzası mevcut yetkileriyle kalır. Yeni bir karar türü boş envanteri, iki makineyi, sürekli servisleri ve gözlem şartlarını kapsar. Otomatik yayın ve GitHub ayar değişikliği yok. Önce hedefte kapalı gözlem ve kabul yapılır.
2. **Kapsam kurulumu.** [0020](0020-product-fleet.md) kapsam yalıtımı ve kapalı `KUR` kararı korunur. İmajı değiştirmeden onaylanmış envanter neslini değiştirebilen ayrı doğrulayıcı tasarlanır. Önceki imzalar yeni biçimde kabul edilmez. Program değişikliği için yine imzalı yayın gerekir. Her ürünün bağlantı kanıtı kendisine aittir.
3. **Teslimat.** Sadece belirli kapsam, gönderici, sağlayıcı ve dönem için açık yetki kullanılır. Platformu onaylamak kullanıcı veya sağlayıcı adına gönderim izni vermez. Yetki yenileyicisi izinleri genişletemez. Bağımsız sağlayıcı deneyi geçici, süreli ve ayrıca onaylı bir platform kapsamıyla yapılır.
4. **Sorumluluk.** [REST v2](../../contracts/v2.openapi.json) tek ürün sözleşmesidir. Ürün içeriği, hukuki dayanak, onay, iş doğrulaması ve tekrar kararını ürün yönetir. HodeConnect erişimi, taşıma biçimini, teslimatı, maliyet kaydını ve geri bildirimi yönetir. Yeni ürün adına kod dalı, sabit kullanım kotası veya zorunlu şablon eklenmez.

## Seçenekler ve sonuçlar

| Seçenek | Fayda | Karar gerekçesi |
| --- | --- | --- |
| İlk ürünle birlikte ilk yayını yap | Var olan kurulum yoluna yakın | Ürün gecikince platformun kabulü de gecikir. Arızanın hangi tarafta olduğu zor ayrılır. |
| Test ürününü kalıcı tut | Mevcut çalışma kayıtlarıyla başlar | Gerçek sağlayıcıya erişim, rapor ve alarm için yapay bir kapsam üretir. |
| Her rol için tüm ürünleri çalıştıran ortak süreç | Daha az bağlantı ve bellek | Bir sürecin birden çok ürün sırrını ve kuyruk yetkisini taşıması gerekir. Şimdilik elendi. |
| **Ortak yönetim ve ayrı süreçler** | Boşta düşük yük, ürün başına ayrı iptal, imajdan bağımsız değişiklik | Defter, gözlenen nesil, ağ kuralları ve kısmi hata uzlaştırması gerektirir. Yeni kapsam kabulü ölçülen kapasiteye bağlıdır. |

İki makine otomatik devralma sağlamaz. B kapanırsa yetkiler, giriş ve gözlem etkilenir. Tek imza sahibinin yokluğu yayın ve kasa açılışını geciktirebilir. Dış alarm, kurtarma kopyası ve erişim tatbikatı üretim koşuludur. Tek yetkilinin imzası bağımsız insan incelemesi sayılmaz. [Kabul planı](../roadmap/phases/04g-production/qualification.md) bu riskleri açık tutar.

**Sağlayıcı deneyi kararı.** [0008](0008-ses-qualification.md) kapsamında simülatör yalnız ayrı test ortamında kalır. [0013](0013-controlled-release.md) ürün gönderimi kuralları sürer. T129 için öneri, ilk üretim hesabında ürün dışı tek bir kurumsal denemeyi ayrı imza ve kalıcı deneme kaydıyla yetkilendirmektir. Bu öneri onaylanıp yeni kontroller doğrulanmadan üretimde gönderim yapılamaz. Hesap ayrımı, kimlik, baskılama, harcama, veri ve geri bildirim koşulları aynen aranır. Ürünün içeriği ve üretici kuyruğu bu deneyde yer almaz.

**Geçiş sınırı.** Bu karar yalnız M4g hedefini tanımlar. Saha araçları yeni imza, durdurma, yenileme ve geri dönüş deneylerini geçene kadar eski komutlara yeni anlam verilmez. M4g için iki ürünün CI sonucu aranmaz. İlgili ürünün bağlantı ve canlı kabulü M4f ve M4 içinde yürür. Çoklu ürün kabulünde iki ürünün kanıtı korunur.

**Yeniden açma.** Ürün başına bellek veya bağlantı bütçesi aşılırsa, ortak yönetim başka kapsamın sırrını okuyabiliyorsa, herkese açık olay girişi gerekirse, hizmet seviyesi tek sunucu kaybına kesintisiz dayanmayı gerektirirse veya tek yetkili işletimi değişirse kararı tekrar incele. İlgili değişikliği durdur, gönderimi kapalı tut, [güvenli geri dönüşü](../roadmap/phases/04g-production/qualification.md) uygula.

## Uygulama öncesi inceleme · 31 Aralık 2026

M4g-01…12 için [çalışma kaydı](../roadmap/phases/04g-production/implementation.md) geçerlidir. Mevcut yönetim planının özeti, her ürünü bağlayan portföy özetiyle değişir. Yönetim kökünün ürün listesi olmadan doğrulanan sürümünü sabitle. Ayrı bir nesil kararıyla tam portföyü, atamaları, ağ ve dönemleri bağla. Etkin uygulamaları tek tek karşılaştır. Bir komşu eklenmesi diğerinin sürecini değiştirmemeli. Panel ancak güncel yönetim yetkisi ile toplu sağlık özetini okuyabilir.

İşletmecinin önceden ayırdığı iki makine yeni kuruluma ayrılmışsa, bağımsız proje, görüntü, temiz disk, SSH ve maliyet kontrolünden sonra mevcut kaynak yolunu kullan. Otomatik kaynak oluşturma, içe aktarma, silme ve yeniden kurma yok. Eski hizmetler, veri veya paylaşım varsa dur. Yalıtılmış prova ve üretim aynı anda aynı proje veya makineyi kullanamaz. Hedef doğrulaması veya yetkili imzası eksik kalırsa yalnız yerel aday üretilir.

## 1 Ocak 2027 · Kaynak kapsamı

İşletmeci iki hazır makineyi yalnız üretime ayırdı. Ek kaynak ve 24 saatlik eşdeğer ortam deneyi iptal edildi. Bu çalışmada sadece yerel geliştirme ve doğrulama yapılır. Yıkıcı deneyleri üretime taşıma. T128 yerel doğru çalışma ile hedefteki kesintisiz boş servis gözlemini ayırır. Sürekli yük, gerçek kapasite ve arızadan dönüş süreleri kanıtlanmadı. İleride ürün açılışı için ilgili ürünün kendi kapasite kararını ayrıca al.
