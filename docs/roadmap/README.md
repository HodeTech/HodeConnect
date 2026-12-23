# HodeConnect · Geliştirme ve entegrasyon planı

**23 Aralık 2026 · [PR #1](https://github.com/HodeTech/HodeConnect/pull/1) tamamlandı.** 20 commit’te 119 dosyayı değiştiren çalışma [44893d7](https://github.com/HodeTech/HodeConnect/commit/44893d7e9823ebb4c43b760a7572d9776a992263) ile `main` dalına alındı. 12 inceleme konuşması kapandı. [PR ve `development` için sentetik CI kontrolleri geçti](acceptance.md#pr-1-merge). SonarCloud analizi tamamlanmadı. İlk denemede başlayamayan [`main` doğrulaması](https://github.com/HodeTech/HodeConnect/actions/runs/51030906707/attempts/2) ikinci denemede geçti.

## Bugün nerede duruyoruz?

M0–M2c kapsamındaki **42 görevin 36’sında yerel geliştirme tamamlandı** (`local`). Altı görev sürüyor (`active`). M1, M2 ve M2b’nin tüm görevleri yerel doğrulamadan geçti. Üretim trafiği ve genel gönderim kapalı. M3 posta kutusu denemelerinin sonuçları aşağıda.

| Faz | Yerelde tamamlanan | Teslim edilen kapsam | Çıkış için kalan iş |
| --- | ---: | --- | --- |
| [M0](phases/00-scope/README.md) | 1 / 5 | M0-05 ile [ürün sınırları](../engineering/product-architecture.md) ve [entegrasyon adımları](../integrations/onboarding.md) | M0-01…04 için ürün, bütçe, veri ve operasyon kararları |
| [M1](phases/01-rest/README.md) | 5 / 5 | [E-posta kanalı ve uyumluluk](phases/01-rest/connect.md), altı REST işlemi, [şablon sahipliği ve izinli CC/BCC](../integration.md#uygulama-ve-kopyalar), kalıcı kuyruk, tekilleştirme, iptal ve [olay akışı](../integrations/events.md) | [Yerel pilotun](phases/01-rest/README.md) tekrar denemesi ve eşleşen teslimat olayı için sorumlu onayı |
| [M2](phases/02-hardening/README.md) | 13 / 13 | [Rezervasyon ve maliyet](phases/02-hardening/handoff.md), rol ayrımı, anahtar değişimi, kesinti, geri yükleme ve [yayın provası](phases/02-hardening/operations.md) | Hedef altyapı, kapasite, kurtarma, bağımsız operatör ve yayın kanıtları |
| [M2b](phases/02b-observability/README.md) | 10 / 10 | [29 panel, 20 alarm](phases/02b-observability/implementation.md), iki işçi, kesinti ve toparlanma deneyleri | M2-07 dayanım kabulü, bağımsız çağrı zinciri, erişim ve maliyet doğrulaması |
| [M2c](phases/02c-catalog/README.md) | 7 / 9 | İki dilde üç sözleşme, [veritabanında şablon yönetimi](phases/02c-catalog/library.md), ürün izinleri, sürüm geçişi ve [arşiv provası](phases/02c-catalog/qualification.md) | M2c-05 marka, M2c-07 gerçek ürün içeriği ve M2c-08 bağımsız teslim onayı |

Altı aktif görev ile M2c-08, [yedi açık kabul kararını](phases/00-scope/review.md) oluşturuyor. M2c-08’in teknik provası yerelde tamamlandı. Bağımsız teslim ve ortam onayı bekliyor.

**M3 için yerel hazırlık tamamlandı.** [İzin listesi ve hata kaydı çalışmaları](phases/03-ses/qualification.md#named-mailbox-exercise) dahil [0.7.0 kapsam kontrolünde](acceptance.md) 156 test ve ayrı alarm alıcısı testi geçti. [PR 2 inceleme kaydı](phases/02-hardening/operations.md#pr-2-review) düzeltmeleri ve kalan kanıtları listeliyor. Beş M3 görevinin tamamı, onaylı ortamda sağlayıcı kanıtı gerektirdiği için `blocked` durumunda.

[Stockholm deneme ortamında](phases/03-ses/qualification.md#stockholm-staging) iki alan adı ve DKIM doğrulandı. Ürünlere ayrı şifreli geri bildirim kanalları kuruldu. Kök alan adları, yanıtların alınamaması ve DMARC ayarları mevcut M3 doğrulama koşullarıyla uyuşmuyor. Gönderim kapalı.

**M3-02 ve M3-03 · [İzinli posta kutusu testi](phases/03-ses/qualification.md#named-mailbox-exercise).** Alıcı, HodeConnect üzerinden gönderilen UptimeFinch test iletisinin ulaştığını doğruladı. SES kabulü ile teslimat olayı aynı kayıtla eşleşti. API kabulünden `delivered` durumuna geçiş 5,365 saniye sürdü. İki yetki reddinin rezervasyonları serbest bırakıldı. İlk deneme `unknown` durumunda ve [uzlaştırma](../runbooks/recovery.md) bekliyor. Onaylı test sona erdi. Gönderim izni kaldırıldı. Genel gönderim ve üretim onayı kapalı.

**Kanal kapsamı.** HodeConnect şu anda yalnız e-postayı destekler. [M6-08](phases/06-service-mail/README.md) SMS için olası ürün ihtiyacı ve teknik koşulların değerlendirilmesidir. Sağlayıcı seçimi ve SMS gönderimi açık değildir.

## Sıradaki işler

1. **M2-09 · CI ve kalite kontrolleri.** [PR 2](https://github.com/HodeTech/HodeConnect/pull/2) için güncel commit’in kontrollerini izle. [PR 2’deki 50 SonarCloud notunun incelemesi](phases/02-hardening/operations.md#sonarcloud-review-of-439d995) tamamlandı. Barındırılan analiz sonucunu ve [PR 1 kaydını](phases/02-hardening/operations.md#pr-1-merge) ayrı doğrula.
2. **M0-01 · İlk ürün ve bildirim.** Ürün sahibiyle isteğe bağlı, kritik olmayan bir iç bildirim seç. Yetkili göndericiyi, önceki gönderimin nasıl duracağını ve geri dönüş yolunu [karar formuna](phases/00-scope/README.md#decision-form) kaydet. [UptimeFinch geçişi](phases/00-scope/review.md) beklemede. [Relavium yenileme](phases/00-scope/relavium.md) M6-06’ya bağlı.
3. **M0-02…04 · İşletim kararları.** Platform ve finans gerçek trafik profilini, bütçeyi ve eşikleri belirlesin. Veri ve güvenlik sorumluları saklama, silme ve anahtar yönetimini onaylasın. Operasyon ekibi nöbetçileri, bağımsız çağrı yolunu, kesinti ve veri kaybı sınırlarını belirlesin.
4. **M2-07, M2b ve M2c · Paralel doğrulama.** Onaylı yük profiliyle [24 saatlik karşılaştırmayı](../engineering/performance.md) yap. İzleme açık ve kapalı sonuçları, bağımsız uyarıyı ve [yalıtılmış kurtarmayı](../runbooks/recovery.md) kaydet. Seçilen ürün için marka, iki dilde metin, gerçek posta istemcileri, korumalı arşiv ve bağımsız teslim kanıtlarını tamamla.

## Fazlar

Faz bağlantıları iş listesini, giriş ve çıkış ölçütlerini, uygulama kayıtlarını ve geri dönüş adımlarını içerir. 13 fazda toplam 75 görev var. M3’ün beş görevi dış kanıt bekliyor. M4 ve sonrasındaki 28 görev plan aşamasında. Bağımlılıklar hangi işlerin paralel ilerleyebileceğini belirler.

| Faz | İş listesi | Durum | Çıkış için bağımlılık | Sorumlu roller |
| --- | --- | --- | --- | --- |
| M0 | [Kapsam ve işletim kararları](phases/00-scope/README.md) | active | — | Ürün, altyapı, veri sorumlusu |
| M1 | [REST ve yerel teslimat](phases/01-rest/README.md) | local | — | Backend, test |
| M2 | [Güvenlik, performans ve süreklilik](phases/02-hardening/README.md) | local | M0, M1 | Backend, güvenlik, altyapı |
| M2b | [Gözlemlenebilirlik ve olay müdahalesi](phases/02b-observability/README.md) | local | M1, M2-07 | Backend, platform, güvenlik, operasyon |
| M2c | [Şablon motoru, marka profilleri ve ürün şablonları](phases/02c-catalog/README.md) | active | M0, M1 | Platform, ürün, içerik, güvenlik |
| M3 | [Amazon SES doğrulaması](phases/03-ses/README.md) | blocked | M2, M2b, M2c | Altyapı, gönderici sahibi |
| M4 | [İlk ürün ve kontrollü canlıya geçiş](phases/04-rollout/README.md) | blocked | M2c, M3 | Ürün ekibi, operasyon |
| M4b | [Yönetim deneyimi ve raporlama](phases/04b-console/README.md) | planned | M4 | Ürün, arayüz, finans |
| M5 | [İkinci sağlayıcı ve geçiş](phases/05-portability/README.md) | planned | M4 | Backend, operasyon |
| M6 | [İşlemsel e-posta, entegrasyonlar ve olası SMS kanalı](phases/06-service-mail/README.md) | planned | M4 | Ürün ekipleri, backend |
| M7 | [İzinli ticari iletiler](phases/07-campaigns/README.md) | planned | M4, M6 | Veri sorumlusu, pazarlama |
| M8 | [Gelen ileti ve destek](phases/08-conversations/README.md) | planned | M4 | Destek, güvenlik |
| M9 | [Dış müşteri kararı](phases/09-external/README.md) | planned | M4b, M5 | Ürün, güvenlik, finans |

```mermaid
flowchart LR
    M0 --> M2
    M1 --> M2
    M1 --> M2b --> M3
    M2 -. M2-07 çıkış kanıtı .-> M2b
    M0 --> M2c
    M1 --> M2c --> M3
    M2c --> M4
    M2 --> M3 --> M4
    M4 --> M4b --> M9
    M4 --> M5 --> M9
    M4 --> M6 --> M7
    M4 --> M7
    M4 --> M8
```

## İlk canlı ürüne giden sıra

- [M3 çevrimdışı hazırlığında](phases/03-ses/qualification.md) DNS, yetki, olay yolu ve harcama planı dış bağlantı olmadan sınanır. `pnpm ses:drill` yerel mTLS API’si ve PostgreSQL ile iki dilde gönderimi, geri bildirimleri, durdurmayı ve kuyruk toparlanmasını sentetik olarak doğrular. [M3](phases/03-ses/README.md) için M2, M2b ve M2c kabul edilmeli. Gönderici profili, hesap izolasyonu, çalışma ortamı rolleri, veri aktarımı ve deneme bütçesi doğrulandıktan sonra deneyler SES simülatörüyle sınırlıdır.
- [M4](phases/04-rollout/README.md) için M2c ve M3 kabul edilmeli. M4-01…03 kapsamında ortam izolasyonu, ürün entegrasyonu ve yedekten kurtarma doğrulanır. M4-04’te açık onayla sınırlı gönderim başlar. Giriş kodları M4-05’te ayrıca incelenir.
- [M4b-04 şablon editörü](phases/04b-console/README.md) sürüm karşılaştırma, kaydetme ve önizleme akışlarını kapsar. M4b–M9 kapsamındaki panel, ikinci sağlayıcı, ek bildirim akışları, ticari gönderim, gelen posta ve dış müşteri kararı sonraki aşamalardadır.

## Takip kuralları

1. İşi ilgili faz altında tek bir sabit kimlikle aç. Tek bir değişiklik için test, entegrasyon ve belge adımlarını birlikte planla. Aynı işi farklı listelerde yeniden numaralandırma.
2. `planned` taslak, `active` devam ediyor, `blocked` dış koşul bekliyor, `local` yerel doğrulaması var, `accepted` fazın tanımlı çıkış kanıtı ve sorumlu onayı var. Tamamlanma oranı yerine eksik kanıtı belirt. Yerel testle sağlayıcı, üretim ya da mevzuat onayı verilmez.
3. Değişiklikle aynı sürümde [geliştirme kaydını](../engineering/change-template.md), etkilenen sözleşmeyi, işletim adımlarını, [entegrasyon rehberini](../integrations/README.md) ve [kabul kanıtını](acceptance.md) güncelle. Müşteri verisi ve gizli bilgi saklama. Çözülmeyen her bulguyu sorumlu bir işe bağla.
4. Faz kapatırken bağımlılıkları, test ortamını, geriye uyumluluğu, geri dönüş provasını ve sorumlu incelemesini kaydet. Dış bağlantı, harcama ve canlı trafik için ilgili kararları ayrıca kaydet. Sıradaki işi yukarıda güncelle.

[Kararlar](../roadmap.md) · [Mühendislik el kitabı](../engineering/README.md) · [Entegrasyonlar](../integrations/README.md) · [Senaryolar](../scenarios.md) · [Kontrol komutları](../engineering/delivery.md)
