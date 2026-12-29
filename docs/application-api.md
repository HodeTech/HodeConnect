# HodeConnect uygulama API’si

Uygulama sunucuları için tek sözleşme **REST v2**. [OpenAPI 3.1](../contracts/v2.openapi.json) alan tiplerini ve yanıtları, [entegrasyon standardı](integrations/README.md) uçtan uca akışı tanımlar. Ürün kodunda sürüm seçimi, otomatik yol değiştirme veya kullanıcı tarafından girilen API kökeni kullanmayın.

## İstekler

Özel ağda karşılıklı TLS ve her istekte `Authorization: Bearer <anahtar>` ile `X-HodeConnect-Expected-Scope: kurum/proje/uygulama/ortam` zorunludur. JSON gövdelerine `Content-Type: application/json` ekleyin. `Idempotency-Key` yalnız gönderimin kendisinde bulunur.

| İşlem | Gereken hak ve davranış |
| --- | --- |
| `GET /v2/capabilities` | Geçerli v2 kimliği. Yazma hakkı yoksa `content` ve `senders` boş döner. `quota.mode` kural durumunu gösterir (`off`, `warn`, `enforce`). Kalan hak bu yanıttan hesaplanamaz |
| `GET /v2/templates`, `GET /v2/templates/{key}/{contractVersion}` | `messages.write`. Yönetilen şablonlar açıksa etkin sözleşmeleri keşfedin |
| `POST /v2/template-library` | `templates.manage`. Yönetilen şablonlar açıksa [taslak, önizleme ve yayın](integrations/template-library.md#v2-şablon-yönetimi) işlemleri |
| `POST /v2/assets` | `messages.write` ve `assets: true`. Yerel dosyayı karantinaya alır |
| `GET /v2/assets/{assetId}` | Aynı kapsam, `messages.write` ve `assets: true` gerekir. Yalnız durum, kimlik ve son tarih döner |
| `GET /v2/extensions` | Geçerli v2 kimliği ve beklenen kapsam. [Toplu kabul](integrations/batch.md) ve [olay bildirimi](integrations/notifications.md) izinlerini gösterir |
| `POST /v2/submissions/batch` | `messages.write` ve [toplu gönderim izni](integrations/batch.md). 200 yanıtında her öğeyi ayrı doğrulayın |
| `POST /v2/messages/validate` | `messages.write`. Aynı gövdeyle `Idempotency-Key` kullanmadan teknik denetim. Kota ve alıcı engellerini sorgulamaz. Rezervasyon veya kabul garantisi sağlamaz |
| `POST /v2/messages` | `messages.write`. 202 kalıcı kabulü gösterir. Üstteki `id` niyetin `sub_` kimliğidir. Her `recipients` satırında `role`, sıfır tabanlı `index` ve `messageId` saklayın. Durumu `msg_` kimliğiyle okuyun |
| `POST /v2/submissions/lookup` | `messages.read` ve gövdede `{"key":"34172c01-bcc4-4fd6-b608-04c714fa44a3"}`. Örnekteki değeri kendi tekilleştirme anahtarınızla değiştirin. Kayıp makbuzu okur. 404 geç gelen ilk kabulü dışlamaz |
| `POST /v2/submissions/cancel` | `messages.cancel` ve aynı anahtar gövdesiyle, kabul yoksa engel kaydı, varsa her mesajın sonucu. Aktarılmış mesajı geri çağırmaz |
| `GET /v2/messages/{id}` | `messages.read`. Tek alıcının güncel durumunu okuyun |
| `GET /v2/messages/{id}/delivery` | `messages.read`. İptal niyeti ve mevcut teslimat kanıtını okuyun |
| `POST /v2/messages/{id}/cancel` | `messages.cancel`. Tek alıcı için gövdesiz, `Idempotency-Key` olmadan iptal isteyin |
| `GET /v2/events` | `events.read`. `after` ve `limit` ile [olay tüketimi ve kurtarma](integrations/events.md) kurallarını uygulayın |

## Kabul, hata ve kurtarma

[İstek ve makbuz örnekleri](integrations/v2.md) ile başlayın. HTTP `202` kabulü, `delivered` alıcı sunucusuna teslimi gösterir. [Hata yanıtlarında](integrations/operations.md) `code`, `requestId` ve varsa `field` kullanın. Gövdeyi tanı günlüklerine yazmayın. Özgün gövde ve anahtarı ağ çağrısından önce [şifreli iş kaydına](integrations/product.md) alın. Yanıt kaybında özgün anahtarla sorgulayın. Son tarih geçince gönderimi tekrarlamayın. [Örnek istemcinin makbuz kontrolü](integrations/operations.md#kayıp-makbuzun-doğrulanması) için gerekebilecek şifreli gövdeyi ve alıcı eşlemesini ürünün veri saklama politikası içinde yönetin.

[Olay okuyucusunda](integrations/events.md) tam sayfayı ve imleci atomik kaydedin. Geri yüklemede yeni akış nesli açın, daha düşük revizyon dahil yetkili görünümü yeniden kurun ve her aboneyi açmadan önce bekleyen eylemleri bağımsız uzlaştırın.
