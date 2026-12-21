# M0-05 · Ortak ürün mimarisi incelemesi

22 Aralık 2026 · Yerel tasarım ve mevcut davranış incelemesi. [Altı sorumluluğun sahipliği](../../../engineering/product-architecture.md) ve [entegrasyon teslim listesi](../../../integrations/onboarding.md) ürün, platform ve içerik ekiplerinin ortak başlangıcıdır. [Karar](../../../decisions/0004-module-boundaries.md) teknik değişiklikleri kaydeder.

**Kontrol.** [İstek sözleşmesi](../../../../contracts/openapi.yaml), [kayıt](../../../../src/access/registry.ts), [üretici](../../../../src/messages/render.ts), [teslimat](../../../../src/storage/dispatch.ts) ve [testlerle](../../../../test/review.test.ts) karşılaştırıldı. Giriş, izleme ve yenileme için hem Türkçe hem İngilizce çıktı ve ilgisiz fatura değişikliği sınandı. Yetki sınırı T03, T05 ve T09 kapsamına girer. T32’deki marka sürümü ve müşteri izolasyonu deneyleri [M2c fazına](../02c-catalog/README.md) taşındı.

**Açık karar.** Ürün sahipleri gerçek içerik, alan adı, veri, bütçe ve işletim sorumlularını doğrular. [M2c](../02c-catalog/implementation.md) ile keşif yalnız etkin şablon ve dil izinlerini gösterir. İç marka ve içerik tanımları yanıtta yer almaz. Bu inceleme M0’ı kapatmaz. Uyumsuzlukta yeni bağlamayı durdurun, mevcut istemci sözleşmesini ve eski denemeleri koruyun.
