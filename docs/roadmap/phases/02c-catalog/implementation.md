# M2c-01, M2c-02, M2c-03, M2c-04 ve M2c-06 · İlk katalog uygulaması

**22 Aralık 2026 · 0.4.0 · Yerel**. Bu kayıtla aynı değişiklikteki kod, [D09](../../../decisions/0005-catalog.md) ve [M2c](README.md) işlerinin ilk uygulamasıdır. Platform ve ürün ekiplerinin incelemesine açıktır. Bağımsız güvenlik ve içerik onayı yoktur.

## Değişiklik sırası

| İş | Yapılan değişiklik ve doğrulama |
| --- | --- |
| M2c-01 | [Motor](../../../../src/messages/engine.ts) mevcut üç mesaj türünü tek geçişli Türkçe ve İngilizce konu, metin ve HTML üretimine taşıdı. Katalog tanımlanmayan pilotun önceki çıktıları korundu. Bilinmeyen, eksik veya tekrarlanan değişken, işaretleme ve geçersiz sabit metin reddedildi. |
| M2c-02 | [Kayıt](../../../../src/access/registry.ts) ve [katalog](../../../../src/messages/catalog.ts) kapsam, renk, marka, alan adı, dil ve gönderici eşleşmesini doğruladı. Sunucu kaydı dışındaki marka seçimi reddedildi. Marka alan adına sahiplik doğrulaması M3’te kalır. |
| M2c-03 | Keşif ve [kabul](../../../../src/storage/admission.ts) aynı etkin izne bağlandı. [OpenAPI](../../../../contracts/openapi.yaml) sürümü 0.4.0. İstek ve yanıt alanları değişmedi. Keşif listesi daralabilir. [Ürün örneği](../../../integrations/catalog.md) boş liste, yetki, çakışma ve geçici hataları açıklar. |
| M2c-04 | [005](../../../../db/005.sql) ve [etkinleştirme](../../../../src/storage/catalog.ts) kalıcı nesil kontrolü ve aynı adla içerik değiştirme engeli getirdi. [İşçi](../../../../src/storage/dispatch.ts) bekleyen işte güncel izin ve ilk içeriği arar. Aynı anahtarla tekrar, yeni nesilde de aynı kaydı döndürür. Eski süreç yeni iş alamaz. |
| M2c-06 | [Örnek kayıtlar](../../../../contracts/catalog/examples.json) ve [önizleme aracı](../../../../scripts/catalog-preview.mjs) Relavium kimlik, UptimeFinch bildirim ve örnek fatura profillerini iki dilde üretti. Bir ürünün izni kaldırıldığında diğer kapsamın üretimi sürdü. Örneklerde gerçek kimlik bilgisi veya müşteri verisi yoktur. |

## Kanıt ve tekrarlama

Yerel ARM64 geliştirme makinesi, Node 22.23.1, pnpm 12.18.0 ve geçici PostgreSQL 16. [Kontrol ortamını](../../../engineering/delivery.md) kullanın. [Kabul kayıtları](../../acceptance.md) T02–T05, T08–T09 ve T32–T35 ile ilişkilidir.

1. `pnpm verify` biçim, tip, sözleşme, belge ve PostgreSQL sınamalarını çalıştırır. Toplam 48 test geçti. [On katalog testi](../../../../test/catalog.test.ts) aynı gövde ve farklı gövde tekrarını, HTTP reddini, iki dilde çıktıyı, çakışan izinleri, eski işçi ve ilk geçiş engelini, sürüm değiştirme yasağını, eşzamanlı etkinleştirmeyi, geri dönüşü ve farklı uygulamaları kapsar. Sağlayıcı hız reddi sonrası yeni deneme kimliğiyle aynı konu, metin ve HTML üretildi. Zamanlanmış yenilemede eski marka korundu. Fatura hedefi değişen ikinci iş politika nedeniyle durdu.
2. `pnpm catalog:preview` altı HTML ve altı düz metin üretir. `pnpm demo:catalog uptimefinch` altında [istemci](../../../../scripts/example.mjs) `incident verified delivered` gördü. İki kabul aynı kimliği verdi. Bu bir `sink` sonucudur.
3. `pnpm observe:check` ayrı API ve işçiyle üç sentetik akışı doğruladı. [Kesinti deneyi](../../../../scripts/observe-proof.mjs) işçi kapalıyken kabul edilmiş katalog işinin yeniden başlatmadan sonra aynı izle sonuçlandığını gösterdi. Toplayıcı kesintisinde bağımsız alarm, devam eden gönderim ve toparlanma gözlendi.
4. [Faz denetimi](../../../../checks/roadmap.py) M2c bağımlılığının kaldırılmasını ve gerekli kabuller olmadan M3 veya M4’ün başlatılmasını reddeder. `pnpm docs:change --base HEAD` değişiklik öncesi sürüme göre kayıtları denetler. Ayrı çalışma kopyasında M3 ve M4 bağımlılıklarını tek tek kaldırdık. M3, M4 ve M4-04 işlerini ön koşullar tamamlanmadan başlatmayı da denedik. Beş değişiklik de reddedildi. Denetim ayrıca sekiz M2c işinin varlığını ve M4-04 öncesinde M4-01, 02 ve 03 kabulünü zorunlu tutar. Bu kontroller içerik sahibinin ve operasyonun onayını veremez.

## Veri, işletim ve geri dönüş

[Veri ömrü](../../../engineering/data.md) uyarınca içerik paketi sunucu dağıtımına aittir. Satır politikası zorunlu sürüm defterinde çalışma rolünün yalnız okuma ve ekleme izni vardır. İşaretçilerden metin kurtarılamaz. Başlangıçta doğrulanmış kataloglu kayıtlar bellekte değişikliğe kapatılır. İşçi her boş kuyruk yoklamasında paketi yeniden serileştirmeden veritabanı neslini ve özetini karşılaştırır. İşlemde uygulama kilidinin tutulduğu süre, içerik özeti hesaplama maliyeti ve yüksek yükte işçi gecikmesi ölçülmedi. Bu değişiklik yeni harici hizmet veya çalışma zamanı bağımlılığı eklemedi. Sağlayıcı ücreti ölçülmedi.

[Dağıtım ve geri dönüş](../../../runbooks/catalog.md) için eski süreçleri durdurun, geçişleri ve yetkileri doğrulayın. Yeni nesli aynı paketle açın. Beklenmeyen `503`, görünmeyen izin, değişen çıktı veya artan politika reddinde etkilenen kapsamı durdurun. Onaylı içeriği ileri nesilde geri getirin. [Kuyruk](../../../engineering/queue-worker.md) ve kanıt kayıtlarını silmeyin.

**Açık kanıtlar.** M2c-05 görsel varlık ve istemci uyumu, M2c-07 seçilmiş ilk ürün, gerçek metin, alan ve ikinci inceleme, M2c-08 bağımsız üçüncü ürün deneyi, arşiv, kontrollü dağıtım ve kurtarma. M2-03 ortak kapasite, M2b dış alarm ve M3 sağlayıcı yetkisi ayrıca açıktır. [Sürüm notları](../../../../CHANGELOG.md).

## M2c-01, M2c-02 ve M2c-04 · İptal ve içerik sınırları

22 Aralık 2026 · `8fe8da5` üzerine yerel değişiklik · Platform ve test · [Kabul](../../acceptance.md) T03, T05, T33–T34. [Yayın](../../../../src/storage/catalog.ts) 500 satırlık sayfalarla aynı işlemde tamamlanır. [Birleşik işçi](../../../../src/storage/store.ts) gönderim öncesi kayıtlı iptali de denetler. Tek seçim çağrısında en çok 16 iptal edilmiş iş kapatılır. [Katalog testi](../../../../test/catalog.test.ts) 501 işin işaretlenmesini, seçim sonrası dil izni kaldırılıp yeniden verilse bile taşıyıcıya çağrı yapılmamasını, en büyük marka, metin ve izin listelerini, çakışan izinleri ve HTML metin kaçışını sınar. `pulse-1` rengi ve eski içerik özetleri korunur. Son kontrolden sonraki dış çağrı geri çekilemeyebilir.

[Çevrimdışı sonuçlar](qualification.md) ve [geri alma](../../../runbooks/catalog.md) geçerlidir. Büyük kuyruklarda kilit süresi ve gerçek teslimat ölçülmedi. Uyumsuzlukta gönderimi durdurun ve iptalleri koruyarak ileri nesilde onarımı doğrulayın. [Sürüm notları](../../../../CHANGELOG.md)

## M2c-03 · Şablon sahipliği ve değişken sözleşmesi

23 Aralık 2026 · T02, T03, T32, T36 · Platform ve ürün ekipleri · `7a00666` sonrası 0.5.0 geliştirme kaydı.

[Katalog](../../../../src/messages/catalog.ts) her etkin, tüketilen ve kullanılmayan ürün metninde tam sahiplik ister. Başka bir uygulamadan yanlışlıkla alınan sürüm başlangıçta reddedilir. Üst kapsamla aynı sahibin ikinci kez özetlenmemesi eski bağları ve bekleyen içerikleri korur. `allowCopies` özete katılır. [GET /v1/templates](../../../../src/api/templates.ts) etkin izin ve dil başına [şema](../../../../src/api/openapi.ts) ile motor belirteçlerini gösterir. [Konsol profili](../../../../contracts/catalog/console.json) ile iki dilde üç şablon ve yalnız izleme kopyaları denenebilir. [Düzenleme](../../../integrations/catalog.md) güvenilir JSON kaydı üzerinden yürür.

[REST doğrulama ortamında](../01-rest/implementation.md#scoped-sending-and-copy-receipts) [kapsam testleri](../../../../test/scoped-submission.test.ts) ve [önceki bağlar](../../../../test/catalog.test.ts) geçti. `pnpm catalog:preview` 12 sentetik HTML ve metin çifti verdi. `pnpm catalog:archive` ve `pnpm drill:restore` geçti. [Kilit](../../../../contracts/catalog/uptimefinch.lock.json) için yalnız profil ve sözleşme özetleri değişti. Altı UptimeFinch görsel çıktısı ve sürüm özetleri korundu. Eski dosyalar otomatik etiketlenmez. [Geçişte](../../../runbooks/catalog.md) sahipliği ayrı doğrulayın. Uyuşmazlıkta yayını durdurun. Korumalı arşiv, gerçek içerik ve bağımsız işletim kabulü bekliyor.
