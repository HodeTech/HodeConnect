# HodeMail

HodeTech ürünleri için ortak e-posta gönderim API’si. Her ürünün sunucusu kendi anahtarıyla çalışır. Sağlayıcı seçimi ve gönderici adresleri HodeMail’de kalır.

**21 Aralık 2026 · Çalışan yerel pilot.** Beş REST işlemi, PostgreSQL kuyruğu, iki dilde üç şablon ve olay akışı çalışıyor. Yerel sağlayıcı teslimatı taklit eder. SES adaptörü yalnızca AWS simülatör adreslerini kabul eder ve varsayılan olarak kapalıdır. Gerçek alıcılara gönderim ve dış müşteri erişimi henüz açık değil.

## İlk gönderim

Node.js 22.18+, pnpm 12.18 ve çalışan bir yerel Docker ortamı gerekiyor. İlk çalıştırmada Docker, PostgreSQL 16 imajını indirebilir.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm demo
```

Demo yalnızca `127.0.0.1:3100` üzerinde çalışır. Çıktıdaki `export HM_TOKEN_FILE=...` satırını ikinci terminalde çalıştır. Aynı dizinde şu komutu ver.

```sh
node scripts/example.mjs
```

Örnek önce yetkileri okur, sonra tek giriş kodu isteğini iki kez yollar. İki yanıtın aynı mesaj kimliğini taşıdığını ve yerel teslimat olayını doğrular. Anahtar bir saat geçerlidir. Demoyu Ctrl+C ile kapattığında geçici veritabanı ve anahtar dosyası silinir. Gerçek müşteri bilgisi kullanma.

## Uygulama sözleşmesi

| İşlem | İzin | Sonuç |
| --- | --- | --- |
| `GET /v1/capabilities` | Geçerli anahtar | Ürün, servis, ortam, izinler, şablonlar ve kotalar |
| `POST /v1/messages` | `messages.write` | Tek alıcının isteğini kalıcı kayda alır. `202` ve mesaj kimliği döner. |
| `GET /v1/messages/{messageId}` | `messages.read` | İçeriksiz son durum ve sürüm |
| `POST /v1/messages/{messageId}/cancel` | `messages.cancel` | Gönderim başlamadan iptal. Yarışı işçi kazanmışsa `409`. |
| `GET /v1/events?after=…&limit=50` | `events.read` | Sıralı olaylar ve sonraki sayfanın konumu |

**[Türkçe entegrasyon rehberi](docs/integration.md)** · [OpenAPI 3.1](contracts/openapi.yaml) · [Alanlar ve hata kodları](docs/application-api.md) · [Çalışan istemci](scripts/example.mjs)

`202` e-postanın alıcıya ulaştığını göstermez. Uygulama tek mesajın durumunu sorabilir veya olay günlüğünü kendi kaldığı yerden okuyabilir. Teslimat belirsizken başka bir sağlayıcı üzerinden otomatik ikinci gönderim yapılmaz.

## Tasarım ve sonraki aşamalar

| Konu | Belge |
| --- | --- |
| Proje ve servis tanımlama, yetkiler, yayın ve abonelik | [Entegrasyon](docs/integration.md) |
| Kalıcı kurulum, güvenlik sınırları ve test kanıtı | [Pilot işletimi](docs/pilot.md) |
| Şablonlar, işler ve ileride desteklenecek 20 senaryo | [Kullanım senaryoları](docs/scenarios.md) |
| SES seçimi, fiyatlar, Zoho CPaaS ve sağlayıcı geçişi | [Sağlayıcılar](docs/providers.md) ve [ProviderPort](contracts/provider.ts) |
| Veri modeli, kuyruk ve hata durumları | [Hedef mimari](docs/architecture.md) |
| Canlıya geçiş koşulları ve dış müşteri planı | [Yol haritası](docs/roadmap.md) |

İlk öncelik HodeTech servislerinin güvenli gönderim yapabilmesi. Panel ve raporlama sonraki fazlarda. [Örnek panel](prototype/index.html) yalnızca yerel örnek veri gösterir. [İşletim planı](docs/operations.md) tasarlanan ölçümleri ve olay müdahalesini açıklar.
