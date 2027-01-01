# HodeConnect · Geliştirme ve entegrasyon planı

**2 Ocak 2027 · M4g-06 ve M4g-09** · [Alarm çıkışı](phases/04g-production/hosts.md#t123--alarm-çıkışı) ve [bağımsız alıcı](phases/04g-production/operations.md#t126--bağımsız-alarm) için yeni kurulum seçeneği. Gerçek sunucu sinyalleri, hedefte teslim süresi, yedek bildirim yolu ve güncelleme erişimi açık kabul maddeleri. Ürün bağlantısı ve yayın kararı ayrı.

**1 Ocak 2027 · [M4g — Production Readiness ve Bağımsız Servis İşletimi](phases/04g-production/README.md) yerel doğrulamayı geçti.** [Dört adım ve sekiz inceleme turu](phases/04g-production/implementation.md) tamamlandı. Saha kabulü açık. Ek sunucu ve ayrı 24 saatlik prova iptal edildi. Önce HodeConnect iki temiz makinede sıfır ürünle çalışacak. Sağlayıcı kanıtı ve her ürünün bağlantısı ayrı kararlar. [Karar 0026](../decisions/0026-independent-operation.md) · [T118–129](acceptance.md#m4g)

**31 Aralık 2026 · [M4d-14](phases/04d-application-access/two-host.md) planlandı.** HodeConnect iki özel CX23 üzerinde sıfırdan kurulacak. [Karar 0025](../decisions/0025-two-cx23.md) görev dağılımını ve üçüncü sunucu koşullarını açıklar. [T117](acceptance.md#iki-özel-cx23) saha kabulünü izler.

**30 Aralık 2026 · [PR #10](https://github.com/HodeTech/HodeConnect/pull/10) birleşti.** 14 commit ve 98 dosya [`5d57c66`](https://github.com/HodeTech/HodeConnect/commit/5d57c667176f34ecc66a6bca0a05b4d7bc445f70) ile `main` dalına alındı. [Birleşme ve test kaydı](acceptance.md#pr-10-merge) · [Sürüm ve dosya özetleri](phases/07-campaigns/implementation.md#birleşmiş-sürüm) · [Sıradaki işler](#sıradaki-işler)

## PR #10 ile tamamlanan geliştirmeler

- [x] **M7-01** · [Ticari e-posta](../integrations/subscriptions.md) için ayrı erişim, gönderici profili ve izin keşfi eklendi. Panel, tanımlanan ve etkin olan yetkileri ayrı gösteriyor.
- [x] **M7-02** · Tek tıkla ayrılma başlıkları, alıcı bazında iptal ve kayıp yanıt sonrası uzlaştırma doğrulandı. Duraklatmadan önce başlayan gönderimin sonucu tekrar gönderim yapmadan kaydedilebiliyor.
- [x] **M7-03** · [Ticari akışı bağımsız durdurma](../runbooks/commercial.md), kapasite, maliyet ve alarm ayrımı sınandı. İşlemsel iletiler kendi akışında devam edebiliyor.
- [ ] **Saha kabulü** · [M7’nin üç görevi](phases/07-campaigns/README.md) `local` durumunda. Ürün onayı, gerçek sağlayıcı ve hedef ortam kanıtı bekleniyor. [Son kayıtlı kurulum](acceptance.md#pr-6-merge-and-manual-management) yalnız yönetim panelini ve kapalı taslakları kapsıyor.

## PR #9 ile tamamlanan geliştirmeler

**29 Aralık 2026 · [PR #9](https://github.com/HodeTech/HodeConnect/pull/9) birleşti.** 13 commit ve 90 dosya [`b8dcfdb`](https://github.com/HodeTech/HodeConnect/commit/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee) ile `main` dalına alındı. M6’nın beş e-posta görevi tamamlandı. [Birleşme ve test kaydı](acceptance.md#pr-9-merge) · [Sürüm ve dosya özetleri](phases/06-service-mail/implementation.md#birleşmiş-sürüm) · [Sıradaki işler](#sıradaki-işler)

- [x] **M6-01, M6-02** · [Kısa ömürlü gönderim ve farklı uygulama içerikleri](phases/06-service-mail/implementation.md#adım-1--m6-01-m6-02-m6-03-m6-06) iki ayrı kapsamda doğrulandı. İçerik ve iş kararları üründe kalır.
- [x] **M6-03** · [Toplu kabul](../integrations/batch.md) için her öğenin anahtarı, sonucu ve maliyeti ayrıdır. Konsol kayıp yanıt sonrası özgün anahtarları korur.
- [x] **M6-04** · [İmzalı bildirimler](../integrations/notifications.md) için ayrı okuyucu, mTLS ön kontrolü, kalıcı ilerleme ve kesintiden kurtarma doğrulandı.
- [x] **M6-06** · [Planlı gönderim, iptal ve uzlaştırma](../integrations/operations.md) iki ürün senaryosunda sınandı.
- [ ] **Saha kabulü** · [İki geçici kopya](phases/04f-fleet/step6.md#pr-9-uyumluluğu) yerelde geçti. Ürünlerin kendi sabitlemeleri, CI sonuçları ve hedef ortam kanıtı açık. [Son kayıtlı kurulum](acceptance.md#pr-6-merge-and-manual-management) yalnız yönetim panelini ve kapalı taslakları kapsar.

## PR #8 ile tamamlanan geliştirmeler

**28 Aralık 2026 · [PR #8](https://github.com/HodeTech/HodeConnect/pull/8) birleşti.** 15 commit ve 122 dosya [`c628fbf`](https://github.com/HodeTech/HodeConnect/commit/c628fbf8f6398e2333836811a6086f427d29affa) ile `main` dalına alındı. [M5’in](phases/05-portability/README.md) üç görevi yerelde tamamlandı. [Birleşme ve test kaydı](acceptance.md#pr-8-merge) üretim öncesinde hangi kanıtların kaldığını gösterir. [Son kayıtlı kurulum](acceptance.md#pr-6-merge-and-manual-management) yalnız yönetim panelini ve kapalı taslakları kapsıyor.

- [x] **M5-01** · [Zoho CPaaS](phases/05-portability/implementation.md#m5-01--bölge-doğrulaması) için bölgeye bağlı gönderim, zarf uyumluluğu, kapasite ve maliyet denetimi.
- [x] **M5-02** · [İmzalı geri bildirim](phases/05-portability/implementation.md#pr-8), kalıcı eşleştirme, geç olaylar, tekrar ve karantina.
- [x] **M5-03** · [Yönetim paneli](phases/05-portability/implementation.md#yönetim-paneli), uygulama özeti, mesaj arama, sağlayıcı karşılaştırması, uygulama, profil ve gönderici adresine göre yönlendirme ve geri dönüş.
- [ ] **Saha kabulü** · [M5-01…03](phases/05-portability/README.md#saha-kabulü) için gerçek sağlayıcı, imzalı geri bildirim ve canlı geçiş kanıtları gerekiyor. [Sıradaki işler](#sıradaki-işler) önce bağımsız platform kabulünü hedefler.

## PR #7 ile tamamlanan geliştirmeler

**27 Aralık 2026 · [PR #7](https://github.com/HodeTech/HodeConnect/pull/7) birleşti.** [M4e](phases/04e-messaging/README.md) ve [M4f](phases/04f-fleet/README.md) geliştirmeleri [`ca590d1`](https://github.com/HodeTech/HodeConnect/commit/ca590d1bd5b85bb3225db1ea682255959bd359ed) ile `main` dalına alındı. [Birleşme ve test kaydı](acceptance.md#pr-7-merge) 33 görevin teslimatını kapsıyor. 20 görevin yerel kabulü tamamlandı. 13 görev için hedef ortam veya bağımsız kabul bekleniyor. Son kayıtlı kurulum [PR #6 yönetim yayını](acceptance.md#pr-6-merge-and-manual-management).

- [x] **M4e-01…10** · Tek ürün API’si [REST v2](../integrations/README.md), şablonsuz metin ve HTML, sürümlü çok dilli şablonlar, gönderici seçimi, zamanlama ve alıcı bazında sonuç. [Geçiş kaydı](phases/04e-messaging/qualification.md#tek-ürün-apisi) önceki paralel yayın planının yerini alır.
- [x] **M4e-11…17** · [Kullanım, isteğe bağlı kota ve maliyet](phases/04e-messaging/usage.md), kurulum sihirbazı, konsol, sentetik posta kutusu, [geçiş ve kurtarma provaları](phases/04e-messaging/qualification.md).
- [x] **M4f-01…07** · [Çoklu uygulama ve profil](phases/04f-fleet/step1.md), [erişim yönetimi](phases/04f-fleet/step2.md), [imzalı kapalı kurulum ve ağ planı](phases/04f-fleet/step5.md), [sağlayıcı yetkilerinin yenilenmesi](phases/04f-fleet/renewal.md).
- [x] **M4f-08…16** · [İptal, abonelik ve teslimat kanıtı](phases/04f-fleet/step3.md), [sağlık, kapasite ve raporlar](phases/04f-fleet/step4.md), 35 panel komutu için yanıt şemaları ve [iki ürünle yerel doğrulama](phases/04f-fleet/review-7.md#birleşmiş-sürüm).
- [ ] **Saha kabulü** · [M4e-14, 16, 17](phases/04e-messaging/qualification.md#yerel-sonuçlar) ve [M4f-02…07, 10, 13…15](phases/04f-fleet/README.md#üretime-geçmeden-önce). [Sıradaki işler](#sıradaki-işler) ürün bağlantısı ve gönderim için gereken kararları gösterir.

## Önceki teslimatlar

**25 Aralık 2026 · [PR #4](https://github.com/HodeTech/HodeConnect/pull/4) birleşti.** 44 commit ve 191 dosyalık çalışma [094b3a2](https://github.com/HodeTech/HodeConnect/commit/094b3a2cd4569c64f7c72c7d8594d40497aaa1c9) ile `main` dalına alındı. M4c ve M4d’nin 22 görevi için geliştirme ve yerel testler tamamlandı. [PR, development ve main için sentetik doğrulama geçti](acceptance.md#pr-4-merge). Ürün bağlantısı ve üretim gönderimi kapalı.

**26 Aralık 2026 · [PR #5](https://github.com/HodeTech/HodeConnect/pull/5) birleşti.** [Ana dal doğrulaması](acceptance.md#pr-5-merge) geçti. SonarCloud kalite kapısı geçti. Korumalı yayın henüz başlamadı. [M4d-13 saha geçişi](phases/04d-application-access/production.md#saha-geçişi) kapsamında özel ağ, kimlik sağlayıcısı ve veritabanı yedeği sınandı. Bu aşamada yönetim panelinin doğrulanması hedeflenmişti.

**26 Aralık 2026 · [PR #6](https://github.com/HodeTech/HodeConnect/pull/6) birleşti.** [İki dalın doğrulaması ve ana dal SonarCloud analizi geçti](acceptance.md#pr-6-merge-and-manual-management). GitHub ayarları korunuyor. [İmzalı yönetim yayını](phases/04d-application-access/production.md#imzalı-yönetim-yayını) tamamlandı. Kalıcı panel ve kapalı uygulama taslakları açıldı. Ürün erişimi ve e-posta gönderimi kapalı.

## PR #4 ile tamamlanan geliştirmeler

- [x] **M4c-01…07** · [Kalıcı personel kimliği, davetler, oturumlar ve roller](phases/04c-platform/access.md). [İki dilli panelde](phases/04c-platform/experience.md) yönetici kendi kapsamında kullanıcıları, teslimatı, desteği, şablonları ve finansı yönetebilir. Çalışanların rol talepleri ayrı incelenir.
- [x] **M4c-08…10** · [Paket, kurulum ve kurtarma provaları](phases/04c-platform/delivery.md). [Yerel panel](../runbooks/staff.md#yalıtılmış-panel-denemesi) ve API konsolu `pnpm demo:portal` ile aynı sentetik veriyi kullanır.
- [x] **M4d-01…06** · [Uygulamalar bölümünde](phases/04d-application-access/portal.md) kapalı kayıt, ortam, gönderici, şablon ve API yetkileri. [Tek CX23 profili](phases/04d-application-access/infrastructure.md), anahtar ve sertifika yaşam döngüsü, [personel 003 ve hizmet 011 geçişleri](../engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade).
- [x] **M4d-07…12** · [DNS farkı, sağlayıcı seçimi, kota ve bütçe kontrolleri](phases/04d-application-access/providers.md), [gönderimsiz bağlantı denetimi, erişim iptali ve kalıcı durdurma](phases/04d-application-access/qualification.md). [E-posta entegrasyonu](../integrations/email.md) üç ürün akışında yerelde denendi.
- [ ] **Saha kabulü** · [M4c için T39–48](acceptance.md#m4c-plan) ve [M4d için T49–60](acceptance.md#m4d-plan). İki fazda da dört teslim adımı ve sekiz inceleme turu tamamlandı. Hedef ortam, bağımsız doğrulama ve canlı geçiş kararları açık.

**24 Aralık 2026 · [PR #3](https://github.com/HodeTech/HodeConnect/pull/3) tamamlandı.** 18 commit ve 122 dosyalık çalışma [e57bcfc](https://github.com/HodeTech/HodeConnect/commit/e57bcfcb58f3a2381491bda36e72eb41d601a3fc) ile `main` dalına alındı. [PR, development ve main için sentetik doğrulama geçti](acceptance.md#pr-3-merge). SonarCloud analizi iptal edildi.

## PR #3 ile tamamlanan geliştirmeler

- [x] **M3-02, M3-03, M3-05** · [Amazon test konsolu](phases/03-ses/qualification.md#pr-3-merge), oturuma özel doğrulanmış alıcılar, şifreli geri bildirim yolu ve izin tanılaması. Bölgesel erişim başvurusu ve ek yanıt kaydedildi.
- [x] **M4-01…05** · [Yalıtılmış gönderim adayı ve yerel geçiş provası](phases/04-rollout/implementation.md). Gönderim sınırları, ürünün çıkış kuyruğu, iptal, abone kurtarma, şifreli yedek, sayı ve maliyet uzlaştırması ile ayrı giriş kodu deneyi.
- [x] **M4b-01…04** · [Dört rollü personel paneli ve raporlar](phases/04b-console/implementation.md). Uygulama ve rol bazlı yetki kontrolü, maskelenmiş mesaj takibi, para birimi bazında fatura karşılaştırması, iki dilde şablon düzenleme ve sürüm yönetimi. [Yerel kullanım](../runbooks/staff.md) için `pnpm demo:staff`.
- [x] **M1-05, M2-05, M2-07, M2-09, M2-10** · [API konsolu ve kurtarma incelemesi](phases/02-hardening/operations.md#pr-3-review), [010 geçişi ve rol izinleri](../engineering/delivery.md#schema-010--m4b-02), [birleşme doğrulaması](phases/02-hardening/operations.md#pr-3-merge).
- [ ] **[M4 ve M4b saha kabulü](../decisions/0013-controlled-release.md)** · [Kontrollü geçiş](../runbooks/rollout.md) için ürün ve ortam kanıtlarını, personel paneli için bağımsız kimlik doğrulamayı, gerçek faturaları ve kullanıcı denemelerini doğrula.

**23 Aralık 2026 · [PR #2](https://github.com/HodeTech/HodeConnect/pull/2) tamamlandı.** 35 commit ve 183 dosyalık çalışma [b84e67c](https://github.com/HodeTech/HodeConnect/commit/b84e67c6027e957ea5db4ab29a04a7a78d056301) ile `main` dalına alındı. [PR, development ve main için sentetik doğrulama geçti](acceptance.md#pr-2-merge). SonarCloud analizi iptal edildi. [PR #1 kaydı](acceptance.md#pr-1-merge) önceki yerel teslimatı kapsar.

## PR #2 ile tamamlanan geliştirmeler

- [x] **M1-01…03, M1-05** · HodeConnect adı ve e-posta kanalı, uygulama kapsamı, izinli CC/BCC, alıcı başına teslimat kaydı ve [OpenAPI tabanlı API konsolu](../integration.md#api-konsolu).
- [x] **M2c-03, M2c-08, M2c-09** · [Şablon sahipliği, parametre keşfi ve sürümlü PostgreSQL kütüphanesi](../integrations/template-library.md). Taslak, önizleme, yayın, kapatma ve silme API’leriyle yerel arşiv provası tamamlandı.
- [x] **M2-05, M2-07, M2-09, M2-10, M2b-05, M2b-09** · [Geçiş, yetki, kurtarma ve gönderim kontrolleri](phases/02-hardening/operations.md#pr-2-review), [alarm ve yük provaları](phases/02b-observability/implementation.md) ve [ilk 50 SonarCloud notunun değerlendirmesi](phases/02-hardening/operations.md#sonarcloud-review-of-439d995).
- [x] **M3-01…05** · [Çevrimdışı SES geliştirmesi ve yerel provalar](phases/03-ses/qualification.md#pr-2-merge). Beş görevin sağlayıcı kabulü ayrı izleniyor.

## Bugün nerede duruyoruz?

**18 fazdaki 144 görevin** 79’u yerelde doğrulandı (`local`), 6’sı sürüyor (`active`), 51’i dış kanıt bekliyor (`blocked`) ve 8’i planlandı (`planned`). [Son kayıtlı kurulumda](phases/04d-application-access/production.md#imzalı-yönetim-yayını) ürün trafiği ve genel gönderim kapalıydı.

| Faz | Yerel kabulü tamamlanan | Teslim edilen kapsam | Çıkış için kalan iş |
| --- | ---: | --- | --- |
| [M0](phases/00-scope/README.md) | 1 / 5 | M0-05 ile [ürün sınırları](../engineering/product-architecture.md) ve [entegrasyon adımları](../integrations/onboarding.md) | M0-01…04 için ürün, bütçe, veri ve operasyon kararları |
| [M1](phases/01-rest/README.md) | 5 / 5 | [E-posta kanalı ve uyumluluk](phases/01-rest/connect.md), altı REST işlemi, [şablon sahipliği ve izinli CC/BCC](../integration.md#uygulama-ve-kopyalar), kalıcı kuyruk, tekilleştirme, iptal ve [olay akışı](../integrations/events.md) | [Yerel pilotun](phases/01-rest/README.md) tekrar denemesi ve eşleşen teslimat olayı için sorumlu onayı |
| [M2](phases/02-hardening/README.md) | 13 / 13 | [Rezervasyon ve maliyet](phases/02-hardening/handoff.md), rol ayrımı, anahtar değişimi, kesinti, geri yükleme ve [yayın provası](phases/02-hardening/operations.md) | Hedef altyapı, kapasite, kurtarma, bağımsız operatör ve yayın kanıtları |
| [M2b](phases/02b-observability/README.md) | 10 / 10 | [34 panel ve 26 servis alarmı](../runbooks/observability.md#ticari-erişim-ve-gecikme), iki işçi, kesinti ve toparlanma deneyleri | M2-07 dayanım kabulü, bağımsız çağrı zinciri, erişim ve maliyet doğrulaması |
| [M2c](phases/02c-catalog/README.md) | 7 / 9 | İki dilde üç sözleşme, [veritabanında şablon yönetimi](phases/02c-catalog/library.md), ürün izinleri, sürüm geçişi ve [arşiv provası](phases/02c-catalog/qualification.md) | Yalnız eski katalog yolu için M2c-05 marka ve M2c-07 ürün içeriği. M2c-08 bağımsız teslim onayı |
| [M4e](phases/04e-messaging/README.md) | 14 / 17 | v2, içerik, teslimat, kota, operasyon uyarıları ve portal | M4e-14 ve M4e-16…17 için saha ve bağımsız kabul |
| [M4f](phases/04f-fleet/README.md) | 6 / 16 | Çoklu profil, izlenebilir gönderim ve iptal, kapasite, imzalı kurulum ve entegrasyon standardı | Ürün CI’ları, kapalı kurulum, ağ, yenileme, sağlayıcı, 24 saatlik yük ve kurtarma |
| [M4g](phases/04g-production/README.md) | 12 / 12 | [Bağımsız işletim araçları](phases/04g-production/implementation.md) | Üç servis, iki makine, panel, süreklilik, imzalı yayın ve ilk sağlayıcı kanıtı |
| [M5](phases/05-portability/README.md) | 3 / 3 | Zoho adaptörü, imzalı olaylar, yönetim paneli ve rota provası | M4, M4f ve [gerçek geçiş kanıtları](phases/05-portability/README.md#saha-kabulü) |
| [M6](phases/06-service-mail/README.md) | 5 / 6 | E-posta kapsamı 5/5 tamamlandı. Toplu kabul, olay bildirimi, iptal ve kurtarma doğrulandı | M6-08 SMS kapsam dışında. E-posta için M4 saha kabulü, hedef ortam ve ürün doğrulaması açık |
| [M7](phases/07-campaigns/README.md) | 3 / 3 | Ayrı ticari kapsam ve keşif, iptal ve tek tık başlıkları, bağımsız duraklatma ve maliyet | M4 kabulü, M4f-10 başlıkları, M6-06 uzlaştırması, sağlayıcı, ürün ve yük doğrulaması |

M4f öncesindeki altı aktif görev ile M2c-08, [yedi açık kabul kararını](phases/00-scope/review.md) oluşturuyor. M2c-08’in teknik provası yerelde tamamlandı. Bağımsız teslim ve ortam onayı bekliyor.

**51 görev `blocked` durumunda.** [M3](phases/03-ses/README.md) için 5, [M4](phases/04-rollout/README.md) için 5, [M4b](phases/04b-console/README.md) için 4, [M4c](phases/04c-platform/README.md) için 10, [M4d](phases/04d-application-access/README.md) için 14, [M4e](phases/04e-messaging/README.md) için 3 ve [M4f](phases/04f-fleet/README.md) için 10 görev dış kanıt bekliyor. Yerel doğrulaması tamamlanan görevlerde de canlı kullanım koşulları ayrıca izleniyor.

**Stockholm SES · son kayıt 25 Aralık.** [İki alan adı ve DKIM](phases/03-ses/qualification.md#stockholm-staging) doğrulandı. [İzinli posta kutusu denemelerinden birinde](phases/03-ses/qualification.md#named-mailbox-exercise) alıcı teslimatı doğruladı. [İzleme izni düzeltildikten sonraki ayrı denemede](phases/03-ses/qualification.md#tracking-override) SES kabulü ile teslimat olayı eşleşti. [Yeni salt okunur kontrol](phases/03-ses/qualification.md#production-access-granted) üretim erişimini (`GRANTED`) doğruladı. Hesap sahibine gelen AWS bildirimi 24 saatte 50.000 alıcı ve saniyede 14 alıcı bildiriyor. Canlı kota ayrıca ölçülmeli. [Eski sandbox başlatıcısı](../runbooks/amazon.md) bu hesapla çalışmaz. Gerçek ürün için hesap ayrımı, gönderici ve kurum kabulü açık.

**Kanal kapsamı.** HodeConnect şu anda yalnız e-postayı destekler. [M6-08](phases/06-service-mail/README.md) SMS için olası ürün ihtiyacı ve teknik koşulların değerlendirilmesidir. SMS için henüz bir sağlayıcı seçilmedi ve gönderim özelliği yok. E-posta sağlayıcısını [yönetici](../runbooks/staff.md#profil-rotasını-karşılaştırma) belirler.

## Sıradaki işler

**Öncelik · [M4g](phases/04g-production/README.md).** Önce bağımsız platformu kurun, gerçek bir ürün bağlamadan işletimini ve ilk sağlayıcıyı doğrulayın. M4d-14 yerleşimi aynı çalışmanın altyapı girdisi. Bir ürün deposunu veya üretim alıcısını başlangıç koşulu yapmayın.

1. **M4g-01…04 · [Çalışma modeli ve panel](phases/04g-production/runtime.md).** İmzalı boş kayıt, üç sürekli servis, mevcut imajda kapsam değişikliği ve anlaşılır yönetim akışını birlikte sınayın.
2. **M4g-05…07 · [İki temiz CX23](phases/04g-production/hosts.md).** M4d-14 ile aynı tanımlardan OpenTofu, özel ağ, VPN, kimlik, kasa, PostgreSQL ve karşılıklı yedekleri hazırlayın.
3. **M4g-08…10 · [Sürekli işletim](phases/04g-production/operations.md).** Yetki yenileme, bağımsız alarm, imzalı kurulum ve geri dönüş araçlarını hedef ortamda doğrulayın.
4. **M4g-11…12 · [Saha kararı](phases/04g-production/qualification.md).** Ayrı prova iptal edildi. Yerel sentetik sonuçları kapasite taahhüdünden ayırın. Temiz üretim kurulumunda ayrı imza, panel, servis ve geri yükleme kanıtlarıyla platformu kabul edin. Sonra ayrıca izinli sağlayıcı denemesini yapıp tekrar boş duruma dönün.

**M4g’den sonra · Ürünleri ayrı ayrı bağlayın.** Her ürün için kendi [CI sabitlemesini](../integrations/compatibility.md), ağ ve kimliklerini, haklarını, göndericisini ve sağlayıcı kanıtını aynı dağıtım adayıyla doğrulayın. [PR #10 kopyaları](phases/04f-fleet/step6.md#pr-10-uyumluluğu) yerel ölçümdür. [M4f](phases/04f-fleet/README.md) kapsamında ayrı kapalı kurulum kararı alın. [M4 geçiş koşullarını](phases/04-rollout/README.md) tamamlamadan gerçek ürün gönderimi açmayın.

**Bakım takibi · M2-09, M4e-17.** [PR 11 Sonar incelemesinde](phases/04g-production/review.md#sonarcloud--c3234d9) `c3234d9` için 21 açık ve 37 düzeltilmiş kayıt incelendi. Ana daldaki 63 kaydın yedisi için kod düzenlendi. Diğerleri geçiş özetlerini, özel ağ sabitlerini ve klavye erişimini korumak üzere gerekçelendirildi. Birleşen sürümde sayıları yeniden ölçün.

**Diğer fazların açık kanıtları.** Ürün gerektiren adımlar M4g’den sonra yürür. M4e yerel testleri saha onayı sağlamaz.

1. **M4d-13 · Platform kabulünden sonra ilk ürün taslağını doğrula.** Yeni dizinde ilk yöneticiye süreli taslak oluşturma izni verin. İlk ürün ve sorumlusunu M0-01 kapsamında belirleyin.
2. **M0-02…04 · İşletim kararlarını tamamla.** Trafik, maliyet ve hizmet sınırlarını, veri saklama ve anahtar yönetimini, asıl ve yedek nöbetçileri, kurtarma süresini ve kabul edilebilir veri kaybını belirle.
3. **M4d-04…06, 14 · Özel ağ, kimlik ve kasa.** Her iki sunucuda yeni tünelleri, kontrollü çıkışı, iş yükü kimliklerini, sertifika iptalini, yeniden başlatmayı ve bağımsız kurtarmayı sınayın.
4. **M2-07, M2b, M2c · Ortam ve ürün kanıtlarını paralel topla.** Onaylı yük profiliyle [24 saatlik karşılaştırmayı](../engineering/performance.md), bağımsız uyarı ve [yalıtılmış kurtarma](../runbooks/recovery.md) denemelerini yap. Eski katalog yolunda M2c-05 ve M2c-07 için ürünün marka, dil ve posta istemcisi kanıtını topla. Doğrudan içerikte ürün sorumludur. M2c-08 için korumalı arşivden bağımsız geri yüklemeyi doğrula.
5. **M3 → M4d → M4 · Sağlayıcıyı ve güvenli bağlantıyı doğrula, sonra kontrollü geçişi başlat.** [M3 koşulları](phases/03-ses/README.md) sağlanınca bölge, gönderici, yetki, simülatör olayları, kesinti ve kota kanıtlarını tamamla. M2c, M3 ve M4d kabulünden sonra [M4-01…03](phases/04-rollout/README.md) için gerçek ortam ayrımını, seçilen ürünün eski göndericisinin durduğunu ve bağımsız kurtarmayı doğrula. M4-04 için ayrı onaylı süre, adet ve bütçe ile tek hizmeti dene. M4-05’te kimlik doğrulama iletilerini ayrı değerlendir.
6. **M4 → M4b → M4c · Yönetim deneyimini hedef ortamda doğrula.** [M4b-01…04](phases/04b-console/README.md) için ayrı kimlik ve ikinci faktör, kalıcı denetim, gerçek defter ve fatura mutabakatı, klavye ve yardımcı teknoloji denemeleri ile yayın sorumlusu onayı gerekiyor. [M4c’nin iki tur kullanıcı çalışmasını](phases/04c-platform/experience.md) ve bağımsız kabulünü kaydet. M4d için gereken ortam kontrolleri M4c fazının kapanmasını beklemez.

**Planlanan 8 görev** M6-08 (isteğe bağlı SMS değerlendirmesi), M8-01…03 ve M9-01…04’tür. [27 Aralık kapsam kararı](../decisions/0021-transport-boundary.md) ve [15 kabul senaryosu](acceptance.md#ortak-taşıma-kabulü) M5–M8’in 15 görevini günceller. Yeni içerik, dil, şablon veya iş kuralı için bu fazları beklemeyin. [Sorumluluk ayrımını](../engineering/product-architecture.md) uygulayın.

- **M5** yerelde doğrulandı. [İki alanın DNS doğrulaması](phases/05-portability/implementation.md#m5-01--bölge-doğrulaması) kaydedildi. Zoho müşteri onayı, veri işleyen kararı, harcama, dış olay girişi ve iki yönlü gerçek geçiş kanıtlarını ayrıca toplayın. İlk SES ürün denemesi için Zoho onayı gerekmez.
- **[M6](phases/06-service-mail/README.md#uygulama-sırası)** e-posta görevleri M6-01…04 ve M6-06 için yerel T105–109 provalarını tamamladı. M4 saha kabulüyle birlikte aynı sürümde M4e ve M4f kanıtlarını doğrulayın. M6-08 kapsam dışında ve planlı olduğu için fazın genel durumu `active` kalır.
- **[M7](phases/07-campaigns/README.md)** geliştirmeleri birleşti. Sahada M4 kabulü, M4f-10 gerçek başlık doğrulaması, M6-06 iptal ve uzlaştırma kanıtı, uygun sağlayıcı ve ürün sahibinin izin kararı gerekiyor. Hedef kitleyi ve tercihleri ürün yönetir.
- **[Gelen e-posta fazı M8](phases/08-conversations/README.md)** için önce M4 kabulünü, somut gelen ileti ihtiyacını, yetkili uygulamayı, veri sorumlusunu ve saklama koşullarını doğrulayın. M8-01’de yanıt adreslerini uygulamaya eşleme, M8-02’de gelen iletileri ve ekleri yalıtarak aktarma planlanıyor. M8-03’te yalnız gerekirse SMTP uyumluluğu değerlendirilecek. Mevcut posta kutusunu kullanan ürünler `replyTo` ile devam edebilir. **[M9](phases/09-external/README.md)** dış müşteri kararı için M4b ve M5’e bağlıdır.

**Paralel takip.** M3-02 ve M3-03 için yeni deneme öncesinde [son test oturumunun ve gönderici yetkisinin kapandığını](phases/03-ses/qualification.md#tracking-override) doğrula. İlk `unknown` denemesini bağımsız kanıtla [uzlaştır](../runbooks/recovery.md). Kanıt olmadan rezervasyonu kaldırma veya tekrar gönderme.

## Fazlar

Her faz kendi görevlerini, giriş ve çıkış ölçütlerini, uygulama kayıtlarını ve geri dönüş adımlarını içerir. Tablodaki bağımlılıklar fazın çıkış koşullarıdır. `blocked` durumundaki fazların teslim edilen geliştirmelerini ve açık saha kanıtlarını ilgili iş listesinde ayrı izleyebilirsiniz.

| Faz | İş listesi | Durum | Çıkış için bağımlılık | Sorumlu roller |
| --- | --- | --- | --- | --- |
| M0 | [Kapsam ve işletim kararları](phases/00-scope/README.md) | active | — | Ürün, altyapı, veri sorumlusu |
| M1 | [REST ve yerel teslimat](phases/01-rest/README.md) | local | — | Backend, test |
| M2 | [Güvenlik, performans ve süreklilik](phases/02-hardening/README.md) | local | M0, M1 | Backend, güvenlik, altyapı |
| M2b | [Gözlemlenebilirlik ve olay müdahalesi](phases/02b-observability/README.md) | local | M1, M2-07 | Backend, platform, güvenlik, operasyon |
| M2c | [Şablon motoru, marka profilleri ve ürün şablonları](phases/02c-catalog/README.md) | active | M0, M1 | Platform, ürün, içerik, güvenlik |
| M4e | [Ortak iletişim altyapısı ve esnek e-posta](phases/04e-messaging/README.md) | active | M1, M2, M2b, M2c-01, M2c-03, M2c-04, M2c-09 | Ürün, platform, UX, veri, güvenlik, finans ve operasyon |
| M3 | [Amazon SES doğrulaması](phases/03-ses/README.md) | blocked | M2, M2b, M2c | Altyapı, gönderici sahibi |
| M4d | [Uygulama Kimliği, Güvenli Bağlantı ve Entegrasyon Yönetimi](phases/04d-application-access/README.md) | blocked | M0, M2, M2b, M2c, M3 | Platform, ürün, güvenlik, UX, finans ve operasyon |
| M4g | [Production Readiness ve Bağımsız Servis İşletimi](phases/04g-production/README.md) | local | M0-02, M0-03, M0-04 | Platform, güvenlik, operasyon, UX ve yayın sahibi |
| M4 | [İlk ürün ve kontrollü canlıya geçiş](phases/04-rollout/README.md) | blocked | M2c, M3, M4d, M4g | Ürün ekibi, operasyon |
| M4b | [Yönetim deneyimi ve raporlama](phases/04b-console/README.md) | blocked | M4 | Ürün, arayüz, finans |
| M4c | [Kalıcı personel erişimi, yönetim paneli ve Hetzner dağıtımı](phases/04c-platform/README.md) | blocked | M2, M2b, M4b | Platform, güvenlik, UX, operasyon |
| M4f | [Çoklu uygulama işletimi ve üretim aktivasyonu](phases/04f-fleet/README.md) | active | M4e, M4d, M4g | Ürün, platform ve operasyon |
| M5 | [İkinci e-posta sağlayıcısı ve rota geçişi](phases/05-portability/README.md) | local | M4, M4f | Platform, operasyon |
| M6 | [İşlemsel iletim ve entegrasyon yetenekleri](phases/06-service-mail/README.md) | active | M4, M4e, M4f | Platform, tüketici ekipleri |
| M7 | [İzinli ticari e-postanın taşınması](phases/07-campaigns/README.md) | local | M4, M6-06 | Platform, operasyon, ürün sahibi |
| M8 | [Gelen e-posta ve yanıt yönlendirme](phases/08-conversations/README.md) | planned | M4 | Platform, operasyon |
| M9 | [Dış müşteri kararı](phases/09-external/README.md) | planned | M4b, M5 | Ürün, güvenlik, finans |

```mermaid
flowchart LR
    M0 -. 02, 03, 04 .-> M4g
    M4g --> M4
    M0 --> M2
    M1 --> M2
    M1 --> M2b --> M3
    M2 -. M2-07 çıkış kanıtı .-> M2b
    M0 --> M2c
    M1 --> M2c --> M3
    M2c --> M4
    M1 --> M4e
    M2 --> M4e
    M2b --> M4e
    M2c -. 01, 03, 04, 09 .-> M4e
    M4e --> M4f
    M4d --> M4f
    M4g --> M4f
    M4f -. v2 ürün geçişi .-> M4
    M2 --> M3 --> M4
    M0 --> M4d
    M2 --> M4d
    M2b --> M4d
    M2c --> M4d
    M3 --> M4d --> M4
    M4 --> M4b --> M9
    M2 --> M4c
    M2b --> M4c
    M4b --> M4c
    M4 --> M5 --> M9
    M4 --> M6
    M4f -. saha kanıtı .-> M5
    M4e -. sözleşme .-> M6
    M4f -. saha kanıtı .-> M6
    M6 -. M6-06 iptal ve uzlaştırma .-> M7
    M4 --> M7
    M4 --> M8
```

## İlk canlı ürüne giden sıra

- [M4g](phases/04g-production/README.md) ile boş platformu ve ilk sağlayıcıyı ürünlerden bağımsız doğrulayın. Her ürün bağlantısı ve yetenek için aynı ortamın geçerli kanıtlarını isteyin.

- [M4e teknik kabulü](phases/04e-messaging/qualification.md) sentetik uygulamalarla yürür. v2’yi kullanacak ürün için ayrıca ilgili özelliklerin M3 ve M4d kanıtları ve M4 geçiş kararı gerekir.
- [M3 çevrimdışı hazırlığında](phases/03-ses/qualification.md) DNS, yetki, olay yolu ve harcama planı dış bağlantı olmadan sınanır. `pnpm ses:drill` yerel mTLS API’si ve PostgreSQL ile iki dilde gönderimi, geri bildirimleri, durdurmayı ve kuyruk toparlanmasını sentetik olarak doğrular. [M3](phases/03-ses/README.md) için M2, M2b ve M2c kabul edilmeli. Gönderici profili, hesap izolasyonu, çalışma ortamı rolleri, veri aktarımı ve deneme bütçesi doğrulandıktan sonra deneyler SES simülatörüyle sınırlıdır.
- [M4d](phases/04d-application-access/README.md) iki sentetik ürünle kurulum, kimlik, erişim durdurma, rota ve kurtarma kanıtı üretir. M4c’nin gerekli saha kontrolleri uygulanır. M4c’nin faz olarak kapanmasını beklemek M4b üzerinden döngü oluşturacağı için kabul kararları ayrıdır.
- [M4](phases/04-rollout/README.md) için M2c, M3 ve M4d faz kapıları korunur. M4g kabulü de gerekir. M2c altyapı kontrolleri ayrı bir önkoşuldur. Ürün için ayrıca M4e, ilgili M4f kabulü ve seçili özelliklerin saha kanıtı aranır. Şablonsuz v2 yolunda içerik sorumlusu uygulamadır. M4-01…03 kapsamında ortam izolasyonu, ürün entegrasyonu ve yedekten kurtarma doğrulanır. M4-04’te açık onayla sınırlı gönderim başlar. Giriş kodları M4-05’te ayrıca incelenir.
- [M4b-04 şablon editörü](phases/04b-console/README.md) sürüm karşılaştırma, kaydetme ve önizleme akışlarını kapsar. [M4c](phases/04c-platform/README.md) kalıcı erişim, panel ve yayın süreci için yerel doğrulama sağladı. Ortama dağıtım gönderimi açmaz. M5, M6 ve M7 e-posta provalarını M8 planı izler. Ürüne ait olay ve doğrulamalar ürün deposunda kalır.

## Takip kuralları

1. İşi ilgili faz altında tek bir sabit kimlikle aç. Tek bir değişiklik için test, entegrasyon ve belge adımlarını birlikte planla. Aynı işi farklı listelerde yeniden numaralandırma.
2. `planned` taslak, `active` devam ediyor, `blocked` dış koşul bekliyor, `local` yerel doğrulaması var, `accepted` fazın tanımlı çıkış kanıtı ve sorumlu onayı var. Tamamlanma oranı yerine eksik kanıtı belirt. Yerel testle sağlayıcı, üretim ya da mevzuat onayı verilmez.
3. Değişiklikle aynı sürümde [geliştirme kaydını](../engineering/change-template.md), etkilenen sözleşmeyi, işletim adımlarını, [entegrasyon rehberini](../integrations/README.md) ve [kabul kanıtını](acceptance.md) güncelle. Müşteri verisi ve gizli bilgi saklama. Çözülmeyen her bulguyu sorumlu bir işe bağla.
4. Faz kapatırken bağımlılıkları, test ortamını, geriye uyumluluğu, geri dönüş provasını ve sorumlu incelemesini kaydet. Dış bağlantı, harcama ve canlı trafik için ilgili kararları ayrıca kaydet. Sıradaki işi yukarıda güncelle.

[Kararlar](../roadmap.md) · [Mühendislik el kitabı](../engineering/README.md) · [Entegrasyonlar](../integrations/README.md) · [Senaryolar](../scenarios.md) · [Kontrol komutları](../engineering/delivery.md)
