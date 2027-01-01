# M4e · Ortak iletişim altyapısı ve esnek e-posta

**27 Aralık 2026 · [PR #7 birleşti](../../acceptance.md#pr-7-merge).** Aşağıdaki tablo her görevin kabul durumunu gösterir.

- [x] **M4e-01…17** geliştirmeleri ve yerel provaları `ca590d1` ile teslim edildi. M4e-01…13 ve M4e-15 yerel kabulü tamamladı.
- [ ] **M4e-14, 16, 17** için [çok uygulamalı kurulum](../04f-fleet/step5.md), [iki ürünün bağımsız kabulü](../04f-fleet/review-7.md#birleşmiş-sürüm), hedefte yük, kurtarma ve yayın doğrulaması açık. Ortak kanıtları [M4f ile birlikte](../04f-fleet/README.md#üretime-geçmeden-önce) izleyin.

**1 Ocak 2027 · M4e-17.** [PR 11 bakım kontrolü](review-7.md#pr-11-bakım-kontrolü) ürün sözleşmesini ve klavye erişimini korur.

**27 Aralık 2026 · M4e-17.** [PR 7 için üç incelemenin kararı, kanıtlar ve açık kapsam](review-7.md#review-67f8de0). [Sonraki kalite taramasında değerlendirilen 49 not ve yeniden tarama](review-7.md#sonar-ab09902).

**27 Aralık 2026 · M4e-01, 08, 13, 16, 17.** [Tek etkin ürün API’si](qualification.md#tek-ürün-apisi) REST v2 oldu. [Entegrasyon standardı](../../../integrations/README.md) ve [API konsolu](../../../integration.md) aynı sözleşmeyi kullanır. Önceki incelemelerdeki birlikte çalışma hedefi kapatıldı. Üretim ve bağımsız saha kanıtları açık.

**26 Aralık 2026 · Yerel uygulama ve doğrulama.** İlk hedef, HodeConnect’in hiç tanımadığı bir uygulamanın kendi dilinde ve kendi verileriyle ilk işlemsel e-postasını gönderebilmesidir. Yeni uygulama, yeni bildirim türü, profil, alan, dil veya tasarım için HodeConnect kaynak kodunda değişiklik, SQL ile elle kayıt ya da yeni imaj derleme gerekmemeli. [Entegrasyon standardı](../../../integrations/README.md) tek etkin ürün sözleşmesini açıklar. Aşağıdaki hedefleri [yerel kapsam ve açık kabul koşullarıyla](qualification.md#yerel-sonuçlar) birlikte okuyun.

[Karar 0019](../../../decisions/0019-common-messaging.md) · [Kısıtların incelemesi](foundation.md) · [İçerik ve editör](content.md) · [API örnekleri ve teslimat](delivery.md) · [Kurulum ve işletim](experience.md) · [Kullanım raporları ve isteğe bağlı kotalar](usage.md) · [Geçiş ve doğrulama](qualification.md) · [T61–85](../../acceptance.md#m4e-plan)

## Temel hizmet

**Uygulama içeriği hazırlar ve doğrular. HodeConnect yetkili gönderimi ve teslimat takibini yürütür.** [Şablonsuz gönderim](delivery.md#şablonsuz-gönderim) v2’nin temel kullanım biçimidir. Gönderici ve geçerlilik varsayılanları tanımlıysa tek çağrıda alıcı, konu ve metin veya HTML yeterlidir. Şablon motoru ve editör isteğe bağlıdır. [Sorumluluk tablosu](../../../decisions/0019-common-messaging.md#sorumluluk-sınırı) uygulama, platform ve sağlayıcı arasındaki sınırı belirler.

## Kullanıcı ne yapabilecek?

1. **Yönetici** mevcut panelde uygulamayı, ortamı, iş sahibini ve doğrulanmış adreslerini tanımlar. Bir başlangıç profili seçer. Yeni uygulamada **işletme kotası kapalıdır**. Kullanım her zaman ölçülür. Yönetici uygulama ve şablon bazında yalnız uyarı veya uygulanacak sınır seçebilir. Sihirbaz hangi yetkinin neden gerektiğini ve etkin sonucu gösterir.
2. **Uygulama ekibi** bağlantı paketini alır. Kendi hazırladığı iletiyi doğrudan gönderebilir. Ortak editörü kullanmak isterse panelden veya yönetim API’sinden şablon ekler.
3. **Geliştirici** çalışan örneği keşiften alır, kendi verisine uyarlar, doğrular ve çıktıyı görür. İlk denemede gerçek alıcıya çıkmayan bir gelen kutusunda konu, düz metin, HTML, bağlantılar ve alıcı görünürlüğünü kontrol eder.
4. **Ürün sunucusu** iş olayını bir kez kaydeder. Profil ve içeriği seçerek gönderir. Yanıt kaybında kaydı sorgular. Gönderimi durdurabilir, sonucu her alıcı için ayrı izler ve yinelenen olayı ikinci bir işleme dönüştürmez.
5. **Operasyon, destek ve finans** aynı panelde yetkilerine göre çalışır. Destek mesajın durumunu açıklar, operasyon tek uygulamayı durdurup diğerlerinin çalıştığını doğrular, finans ilgili dönemdeki maliyeti inceler. Admin kendi kapsamındaki bu işlemlerin tümünü yapabilir.

**Yönetici için kabul ölçütü.** [Kullanım ekranında](usage.md#örnek-ekran-sonucu) seçilen tarih aralığında her uygulamanın gönderim sayısı ve her şablonun sürüm kırılımı görünür. Aynı ekrandan yalnızca istenen şablona bir uyarı veya kota eklenip geri alınabilir. Başka uygulamanın ayarı ve geçmiş sayaçlar değişmez.

**Başarı deneyi.** İlk iki uygulama kurulduktan sonra bağımsız bir geliştiriciye yalnız genel rehber, hazır test bağlantısı ve üçüncü bir uygulama senaryosu verilir. Geliştirici kod deposuna dokunmadan ilk sentetik kabulü, aynı anahtarla tekrarı ve eşleşen olayı 15 dakika içinde göstermelidir. Ardından ekip yeni bir dil, farklı parametreli ikinci şablon ve ikinci gönderici ekler. Platforma özel kod dalı gerekirse faz tamamlanmaz. Ayrıntılı [ölçüm protokolü](qualification.md) kurulum süresini de izler.

## Beş teslim adımı

17 görev, bağımsız doğrulanabilen beş adımda toplanır. Her satır bir teslim birimidir. Her görev için ayrı onay veya inceleme turu açılmaz.

| Sıra | Görevler | Birlikte teslim edilecek sonuç | Sonraki adımdan önce |
| --- | --- | --- | --- |
| 1 | 01–03 | İki bağımsız kapsam, şablonsuz uygulama kaydı, yetki keşfi ve geri alınabilir veri geçişi | Aynı adları paylaşan uygulamalar birbirinin kaydını göremez. Eski iş ve makbuzlar korunur |
| 2 | 04–07 | Önce hazır metin ve HTML taşıma. Ardından isteğe bağlı tipler, diller, marka, editör ve sürümlü yayın | Taslak, önizleme ve yayımlanan çıktı uyumlu. İptal edilmiş içerik kullanılamaz |
| 3 | 08–11 | v2 kabul, kayıp yanıt sorgusu, alıcılar, zamanlama, kuyruk, olay, maliyet ve isteğe bağlı kota | Eşzamanlı denemede bir niyet, alıcı başına bir kayıt. Karışık sonuçlar uzlaşır |
| 4 | 12–15 | Kullanım raporları, yönetilebilir kurallar, mevcut portal ve konsolda kurulum, aynı altyapıda bağımsız uygulamalar, izleme ve müdahale | İki kapsam birlikte çalışır, biri durduğunda diğeri ilerler. Üçüncü uygulama rehberle eklenir |
| 5 | 16–17 | Uyumluluk, yük, erişilebilirlik, kesinti, geri yükleme ve seçilebilir sürüm adayı | Kanıtlar, işletim maliyeti ve geri dönüş kararı kayıtlı. Sağlayıcı ve ürün onayı ayrıca izlenir |

## İş listesi

| ID | Kabul durumu | Teslimat ve sorumlu | Senaryolar | Plan ve kanıt yeri |
| --- | --- | --- | --- | --- |
| M4e-01 | local | API ve ürün. Sınırlama envanteri, eski yolların kapatılması, v2 zarfı, çözülen yetenekler ve hata sözlüğü | T03, T29, T38, T61, T62, T83, T85 | [Sözleşme](foundation.md) |
| M4e-02 | local | Platform ve erişim. Kapsam, uygulama ilkeleri, gönderici, marka, yanıt hedefi ve devredilen yetki | T09, T49, T51, T61, T63, T83 | [Politikalar](foundation.md) |
| M4e-03 | local | Veri ve platform. Sürümlü model, kalıcı izinler, eski veri geçişi, sınıf ve profil ayrımı | T17, T34, T37, T62, T64, T83 | [Veri geçişi](foundation.md) |
| M4e-04 | local | Şablon ve API. Uygulamanın tanımladığı sözleşme, değişken şeması, uyumluluk ve bağımsız içerik sürümleri | T29, T33, T64, T65 | [Şablon](content.md) |
| M4e-05 | local | İçerik ve UX. Dil seçimi, biçimlendirme, çeviri kapsamı, alternatif dil ve sağdan sola okuma | T33, T65, T66 | [Dil](content.md) |
| M4e-06 | local | İçerik, veri ve teslimat. Metin, bileşen, HTML aktarımı, doğrudan içerik, hedef, görsel ve dosya | T03, T12, T19, T67, T68, T84 | [İçerik](content.md) |
| M4e-07 | local | UX ve platform. Düzenleyici, yönetim API’si, önizleme, ortamlar arası yayın ve geri çekme | T37, T45, T64, T69, T74 | [Editör](content.md) |
| M4e-08 | local | API ve istemci. Zarf denetimi, şablonsuz kabul, tekilleştirme, yalnız okuyan kabul sorgusu, iptal ve kurtarma | T01, T02, T05, T06, T62, T70, T83, T85 | [Gönderim](delivery.md) |
| M4e-09 | local | Teslimat ve ürün. Çoklu alıcı, kopyalar, yanıt, zamanlama, sınırlı etiketler ve alıcı bazında sonuç | T07, T36, T68, T71 | [Alıcılar](delivery.md) |
| M4e-10 | local | İşçi, sağlayıcı ve finans. Adil işleme, kota, maliyet, sürüm kontrolü, kanıt ve olay tüketimi | T08, T11, T15, T57, T72, T73, T84, T85 | [Teslimat](delivery.md) |
| M4e-11 | local | Backend ve finans. Varsayılan kotasız kullanım, uygulama ve şablon kuralı, zaman pencereleri, uyarı, eşzamanlı uygulama | T11, T57, T79, T80 | [Kota motoru](usage.md) |
| M4e-12 | local | Panel ve veri. Uygulama, şablon ve sürüm bazlı dönem analizi, detay, dışa aktarma ve kota yönetimi | T13, T45, T76, T79, T81, T82, T83 | [Kullanım merkezi](usage.md) |
| M4e-13 | local | UX ve entegrasyon. Kurulum sihirbazı, geliştirici konsolu, örnek istemciler ve sentetik posta kutusu | T50, T58, T69, T74, T83, T84 | [Deneyim](experience.md) |
| M4e-14 | blocked | Altyapı ve erişim. Tek kurulumdan çok uygulama işletimi, özel ağ, kimlik, bağımsız durdurma ve devir | T52, T54, T59, T63, T75 | [İşletim](experience.md) |
| M4e-15 | local | Destek, finans ve operasyon. Teslimat geçmişi, ölçümler, uyarılar ve gider uzlaştırması | T13, T23, T27, T28, T72, T73, T76 | [Tanı](experience.md) |
| M4e-16 | blocked | Test, UX ve operasyon. Bağımsız entegrasyon, çalıştırılan rehber örnekleri, yük, tek etkin sözleşme ve yalıtılmış kurtarma | T16, T17, T60, T62, T74, T77, T80, T82, T83, T84, T85 | [Doğrulama](qualification.md) |
| M4e-17 | blocked | Yayın ve ürün. Geçiş paketi, tanımlı yetenekler, kontrollü açılış, geri alma ve kanıt teslimi | T14, T19, T35, T75, T77, T78 | [PR 7, tek API incelemesi ve saha ayrımı](review-7.md) |

## Sıra ve sorumluluk sınırları

- **Giriş** için [M1](../01-rest/README.md), [M2](../02-hardening/README.md), [M2b](../02b-observability/README.md) ve [M2c](../02c-catalog/README.md) yerel kanıtlarını, M4c panelini ve M4d özel bağlantı provasını esas al. M4e geliştirmesi dış koşullar beklenirken sentetik olarak ilerleyebilir.
- **Faz çıkışı** için iki yalıtılmış test ortamında aynı sürüm, bağımsız ekip deneyi, T61–85 kanıtları ve sahiplerin incelemesi gerekir. [M4d](../04d-application-access/README.md) ile ortak testleri aynı sürüm ve ortam eşleşiyorsa yeniden kullan. Teknik kabul gerçek trafik izni vermez.
- **Canlı kullanım** için v2 adayı ayrıca M0, M2, M2b, M2c, [M3](../03-ses/README.md) ve M4d saha kontrollerinden geçer. [M4](../04-rollout/README.md) gerçek ürün geçişini yürütür. M4e’nin çıkışı M4’ün gerçek gönderimine bağlı tutulmaz.
- **Sonraki işler** için [M5](../05-portability/README.md) ikinci sağlayıcıyı, [M6](../06-service-mail/README.md) ortak teslimat davranışını, toplu öğeleri, olay bildirimlerini ve SMS değerlendirmesini, [M7](../07-campaigns/README.md) izinli ticari trafiğin taşınmasını, [M8](../08-conversations/README.md) gelen e-postanın yönlendirilmesini, [M9](../09-external/README.md) dış müşteri kararını izler. [Ürüne özel iş akışları](../../../decisions/0021-transport-boundary.md) ürün depolarında kalır.

Her adımın uygulama commit’inden sonra iki ayrı inceleme turu yapılır. İlk tur sözleşme, veri, sınır ve hataları, ikinci tur yeni gözlerle kullanıcı akışını, regresyonu ve geri dönüşü de inceler. Doğrulanan düzeltmeler ve yeniden denemeler aynı [geliştirme kaydına](../../../engineering/change-template.md) eklenir. Bir ihlalde yeni kabulü ve etkilenen devirleri durdur, geri bildirim ve incelemeyi sürdür, [geri dönüş sırasını](qualification.md) uygula.

## Plan incelemesi

**26 Aralık 2026 · M4e-01…03, 06, 08, 10, 12…17.** `f705969` planındaki ek içerik izinleri, hazır HTML’i dönüştürme ve şablona zorlama koşulları kaldırıldı. [Kurulumdan sağlayıcıya kadar katalog bağımlılıkları](foundation.md#katalog-bağımlılığını-uçtan-uca-ayırma) ve T83–85 eklendi. Yerel `pnpm verify` ile mevcut 206 uygulama ve 7 ek test geçti. Üç hazır gövde örneğinin JSON yapısı ve 17 görevin 25 yeni senaryoyla eşleşmesi ayrıca kontrol edildi. T61–85 için v2 uygulaması ve saha doğrulaması bekliyor.

**26 Aralık 2026 · M4e-01…17.** `development` dalında `cd65a7c` tabanındaki API, kütüphane, erişim, kuyruk, yetki, bütçe ve rapor akışları incelendi. Yerel Node 22, Python 3.12 ve Docker ortamında `pnpm verify` mevcut 206 uygulama ve 7 ek testte geçti. `pnpm docs:check` ve `pnpm docs:change --base HEAD` ile bağlantılar ve görev eşlemeleri kontrol edildi. Taslak JSON örneklerinin şeması, dil seçimi ve örnek kullanım tablosunun toplamları ayrıca kontrol edildi. Bu doğrulama planı ve mevcut sistemi kapsar. Bu ilk inceleme T61–82 için uygulama kanıtı oluşturmaz. Plan geri alınırsa ilgili yol haritası, karar, belge bağlantıları ve senaryo satırları birlikte geri alınır. Çalışan ortama müdahale gerekmez.

[Genel yol haritası](../../README.md) · [Sürüm notları](../../../../CHANGELOG.md)

## Teslim ve inceleme kaydı

**26 Aralık 2026 · M4e-01–17 · Codex.** Beş adımda uygulamayı ve her adım için iki ayrı inceleme turunu tamamladık. Tabloda her inceleme sonrasında doğrulanan bulguların düzeltme commit’i yer alır. Son satırdaki teslim kaydı bu tabloyu içeren commit’tir.

| Adım | Uygulama | İlk inceleme | İkinci inceleme |
| --- | --- | --- | --- |
| 1 · [Kimlik ve geçiş](foundation.md) | `1f25701` | `89786a0` | `1897a1f` |
| 2 · [İçerik](content.md) | `6679cea` | `64eca31` | `50ac3e8` |
| 3 · [Teslimat](delivery.md) ve [kotalar](usage.md) | `cfa3d59` | `621c617` | `1a157dd` |
| 4 · [Portal ve bağlantı](experience.md) | `98fec7d` | `e5511d9` | `5f8220b` |
| 5 · [Doğrulama ve yayın](qualification.md#yerel-sonuçlar) | `0910900` | `fe92c1e` | `ee5fd1c` · [PR 7 incelemesi](review-7.md) · [Kalite kapısı](review-7.md#ikinci-doğrulama) · [91 Sonar bulgusu](review-7.md#sonar-91) |

14 görev yerel doğrulama düzeyinde. M4e-14 için gerçek özel ağda bağımsız uygulama bağlantıları, M4e-16 için bağımsız kullanıcı ve uzun yük deneyleri, M4e-17 için hedef yedeği, sağlayıcı uygunluğu ve imzalı ürün yayını gerekiyor. [15 entegrasyon belgesi](../../../integrations/README.md) son adımda iki kez incelendi. Bu kayıt canlı kullanım onayı vermez.

**27 Aralık 2026 · M4e-16.** [Rehber ve bağlantı incelemesi](qualification.md#rehber-ve-bağlantı-incelemesi) işlem haklarını, kullanım örneklerini ve operasyon adımlarını kapsar. Bağımsız ürün ve saha kabulü açık.

27 Aralık 2026 · [PR 7 incelemesi](../04f-fleet/review-7.md) güncel ürün yolu, personel paneli ve işletim kanıtlarını bir araya getirir. Bu fazın tarihsel kabul durumları korunur.
