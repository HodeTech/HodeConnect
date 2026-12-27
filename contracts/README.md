# HodeConnect sözleşmeleri

Ürün entegrasyonları için tek etkin sözleşme [REST v2 OpenAPI](v2.openapi.json) dosyasıdır. [Entegrasyon standardı](../docs/integrations/README.md) ile başlayın. Yerel [konsol](../docs/integration.md) aynı belgeden çalışır.

- `v2.console.json` açıklama, sentetik örnek ve doğrulama kurallarını taşır. Belgeyi oluşturmak için `pnpm build` ve ardından `node scripts/v2-contract.mjs --write` çalıştırın. `pnpm verify` sözleşmenin güncelliğini denetler.
- `staff.openapi.json` özel personel arayüzüne aittir. Ürün anahtarı veya ürün istemcisi kullanmaz.
- `openapi.yaml` ortak yanıt tipleri, katalog özeti ve geçmiş kayıt testleri için korunur. `templates.openapi.yaml`, `openapi.console.overlay.yaml` ve eski katalog örnekleri tarihsel doğrulama girdileridir. Bu dosyalardan ürün istemcisi üretmeyin.
