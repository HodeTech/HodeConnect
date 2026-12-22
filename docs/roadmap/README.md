# HodeMail · Geliştirme ve entegrasyon planı

**22 Aralık 2026 · Yerel geliştirme.** Öncelik HodeTech sunucularının tek bir REST sözleşmesiyle güvenilir gönderim yapması. Üretim trafiği, dış müşteri ve ücretli sağlayıcı denemesi açılmadı. Panel ve raporlama ilk canlı kullanımdan sonra gelir.

## Bugün nerede duruyoruz?

[İki geliştirme adımı ve dört inceleme turu](phases/00-scope/decisions.md) tamamlandı. M0, M1, M2, M2b ve M2c kapsamındaki 40 görevin 34’ü `local`, 6’sı `active`. [Yedi kabul kararı](phases/00-scope/review.md) içinde M2c-08’in teknik provası yerelde kabul edildi. M0-01…04, M2c-05 ve M2c-07 için çalışmalar sürüyor. Yedi görevin tam kabulü için sorumlu onayı veya ortam kanıtları bekleniyor. M2 ve M2b görevlerinin yerel testleri geçti. Bu fazların çıkışı için [performans ölçümleri](../engineering/performance.md), 24 saatlik dayanım deneyi, gerçek altyapı, bağımsız nöbet ve kurtarma kanıtı incelenecek. M3 ile M4 kapalı kalıyor.

| Faz | Yerel doğrulama | Üretim öncesi gerekenler |
| --- | ---: | --- |
| [M0](phases/00-scope/README.md) | 1 / 5 | Ürün, alan adı, trafik, bütçe, veri ve nöbet sorumluları |
| [M1](phases/01-rest/README.md) | 4 / 4 | Aynı REST akışlarını onaylı hedef ortamda tekrar doğrulama |
| [M2](phases/02-hardening/README.md) | 13 / 13 | Altyapı ve anahtar yönetimi, yük ve dayanım, yayın onayı ve gerçek kurtarma |
| [M2b](phases/02b-observability/README.md) | 10 / 10 | İzleme erişimi, bağımsız bildirim, uzun süreli kaynak ve maliyet sınırları |
| [M2c](phases/02c-catalog/README.md) | 6 / 8 | Marka, iki dilde içerik, gerçek posta istemcileri ve onaylı yayın paketi |


- **Ürün ve altyapı** M0 kapsamında [UptimeFinch geçişinin beklemede olduğunu](phases/00-scope/review.md) dikkate alır. İlk canlı kullanım için sorumlu kişileri, gönderici alan adını, veri sınırlarını, trafik profilini ve bütçeyi netleştirir. [Karar formu](phases/00-scope/README.md) açıktır.
- **Mühendislik** M1, [M2 özel çalışma modu, yük ve kurtarma](phases/02-hardening/operations.md), M2-01 ve M2-02 ile [teknik inceleme düzeltmelerini](phases/02-hardening/review.md), [ortak kapasiteyi, engelleri ve süreç kesintilerini](phases/02-hardening/handoff.md) yerelde sınadı. [İki adımlı plan](phases/00-scope/decisions.md) UptimeFinch adayını ve operasyon hedeflerini kaydeder.
- **Yeni ürünler** [altı sorumluluk alanı](../engineering/product-architecture.md) ve [entegrasyon adımları](../integrations/onboarding.md) ile başlar. Şablon motoru, marka profilleri ve ürün şablonları **M2c** kapsamında. İlk canlı üründen önce tamamlanır.
- **Gözlemlenebilirlik** M1 ile başlayabilir. Fazın kapanması için [M2-07](phases/02-hardening/operations.md) yük ve dayanım kabulü gerekir. [M2b](phases/02b-observability/README.md) kapsamında iki işçi, kesintiler, mali mutabakat ve 29 panelli yerel gösterge tablosu sınandı. Canlı çağrı zinciri, maliyet ve erişim kanıtı açık.
- **Operasyon** [durdurma ve anahtar iptali](../runbooks/access.md) adımlarını ayrı yetkiyle sınar. [Özel mod ve yalıtılmış geri yükleme](phases/02-hardening/operations.md) yerelde sınandı. Gerçek ağ, saklama, bağımsız inceleme ve gönderimi yeniden açma kanıtı bekleniyor.

[Relavium Portal gereksinimleri](../integrations/relavium.md) M0-01 kapsamında incelenir. Marka ve şablon kataloğu ile ilk ürünün içerikleri M2c’de, sonradan eklenecek iş akışları M6’da ele alınır. İlk canlı bildirim için mevcut şablonlarla uyumlu, kritik olmayan bir kullanım seçilir.

## Fazlar

Faz bağlantıları iş listesini, giriş ve çıkış ölçütlerini, uygulama kayıtlarını ve geri dönüş adımlarını içerir. Sıra numarası önceliği gösterir. Bağımlılıklar hangi işlerin paralel ilerleyebileceğini belirler.

| Faz | İş listesi | Durum | Çıkış için bağımlılık | Sorumlu roller |
| --- | --- | --- | --- | --- |
| M0 | [Kapsam ve işletim kararları](phases/00-scope/README.md) | active | — | Ürün, altyapı, veri sorumlusu |
| M1 | [REST ve yerel teslimat](phases/01-rest/README.md) | local | — | Backend, test |
| M2 | [Güvenlik, performans ve süreklilik](phases/02-hardening/README.md) | active | M0, M1 | Backend, güvenlik, altyapı |
| M2b | [Gözlemlenebilirlik ve olay müdahalesi](phases/02b-observability/README.md) | active | M1, M2-07 | Backend, platform, güvenlik, operasyon |
| M2c | [Şablon motoru, marka profilleri ve ürün şablonları](phases/02c-catalog/README.md) | active | M0, M1 | Platform, ürün, içerik, güvenlik |
| M3 | [Amazon SES doğrulaması](phases/03-ses/README.md) | blocked | M2, M2b, M2c | Altyapı, gönderici sahibi |
| M4 | [İlk ürün ve kontrollü canlıya geçiş](phases/04-rollout/README.md) | blocked | M2c, M3 | Ürün ekibi, operasyon |
| M4b | [Yönetim deneyimi ve raporlama](phases/04b-console/README.md) | planned | M4 | Ürün, arayüz, finans |
| M5 | [İkinci sağlayıcı ve geçiş](phases/05-portability/README.md) | planned | M4 | Backend, operasyon |
| M6 | [İşlemsel e-posta ve entegrasyonlar](phases/06-service-mail/README.md) | planned | M4 | Ürün ekipleri, backend |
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

1. M1 yerel API tabanını kullan. M0 ürün sahibi, kapsam, alan adı ve trafik kararlarını toplarken M2 ve M2b için [uzun yük ve ortam kanıtlarını](../engineering/performance.md) topla.
2. M2c’de [yerel sınamaları](phases/02c-catalog/qualification.md) onaylı marka ve gerçek e-posta istemcileriyle tekrarla. İlk canlı ürünün iki dildeki gerçek içeriği ile bağımsız inceleme kanıtını kaydet. M2 ve M2b operasyon kanıtlarını tamamla.
3. M3’te aynı sürümleri onaylı SES simülatöründe sına. M4 girişinde M2c ve M3 kabul kayıtlarını yeniden denetle. M4-02 hazırlık ortamı ve M4-03 geri yükleme tatbikatı bitmeden M4-04 canlı denemesine geçme.
4. M6 sonraki işlem ailelerini ve entegrasyon seçeneklerini kapsar. İlk ürüne gerekli şablonları M6’ya erteleme. [Kuyruk ve işçi](../engineering/queue-worker.md) bu sıradaki saklama ve teslimat sınırlarını açıklar.

## Takip kuralları

1. İşi ilgili faz altında tek bir sabit kimlikle aç. Tek bir değişiklik için test, entegrasyon ve belge adımlarını birlikte planla. Aynı işi farklı listelerde yeniden numaralandırma.
2. `planned` taslak, `active` devam ediyor, `blocked` dış koşul bekliyor, `local` yerel doğrulaması var, `accepted` fazın tanımlı çıkış kanıtı ve sorumlu onayı var. Tamamlanma oranı yerine eksik kanıtı belirt. Yerel testle sağlayıcı, üretim ya da mevzuat onayı verilmez.
3. Değişiklikle aynı sürümde [geliştirme kaydını](../engineering/change-template.md), etkilenen sözleşmeyi, işletim adımlarını, [entegrasyon rehberini](../integrations/README.md) ve [kabul kanıtını](acceptance.md) güncelle. Müşteri verisi ve gizli bilgi saklama. Çözülmeyen her bulguyu sorumlu bir işe bağla.
4. Faz kapatırken bağımlılıkları, test ortamını, geriye uyumluluğu, geri dönüş provasını ve sorumlu incelemesini kaydet. Dış bağlantı, harcama ve canlı trafik için ilgili kararları ayrıca kaydet. Sıradaki işi yukarıda güncelle.

[Kararlar](../roadmap.md) · [Mühendislik el kitabı](../engineering/README.md) · [Entegrasyonlar](../integrations/README.md) · [Senaryolar](../scenarios.md) · [Kontrol komutları](../engineering/delivery.md)
