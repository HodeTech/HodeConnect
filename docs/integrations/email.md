# İlk e-postayı gönderin ve izleyin

[REST v2](v2.md) · [Ağ ve kimlik](network.md) · [Node.js istemcisi](../../scripts/integration/email.ts) · [Çalıştırılabilir örnek](../../scripts/example.mjs)

## TypeScript istemcisini ürüne alma

Aynı [sabitlenmiş revizyondan](compatibility.md) üç dosyayı ortak bir köke alın. Göreli dizinleri koruyun.

- [`scripts/integration/email.ts`](../../scripts/integration/email.ts) HTTPS bağlantısını ve işlemleri sağlar.
- [`scripts/integration/results.ts`](../../scripts/integration/results.ts) makbuzları ve toplu sonuçları denetler.
- [`src/shared/batch.ts`](../../src/shared/batch.ts) istek sınırlarını ve sonuç kodlarını paylaşır.

Node 22, TypeScript ve eşleşen Node tipleriyle ESM projesinde (`package.json` içinde `"type": "module"`) ortak kökten şu derlemeyi sınayın. Üretilen dizin yapısını birlikte dağıtın. Kaynaktaki göreli `.js` uzantılarını koruyun.

~~~sh
pnpm exec tsc --target ES2024 --module NodeNext --moduleResolution NodeNext --strict --rootDir . --outDir build scripts/integration/email.ts
~~~

Yeni makbuz, toplu sonuç ve ek yetenek yanıtları için kapalı sözleşmeyi izleyin. Eski okuma yollarında istemcinin tanımadığı bir alanı yok sayması o alanın kullanılabileceğini göstermez. Doğrulanamayan başarı yanıtını kabul kanıtı saymayın. [Kayıp yanıtta](operations.md) özgün niyet anahtarını koruyun.

## Yerel prova

HodeConnect deposunda bağımlılıkları [geliştirme talimatıyla](../../CONTRIBUTING.md) kurun. Docker açıkken `pnpm demo:ui` çalıştırın. [API konsolu](../integration.md#api-konsolu) ve yerel API geçici veriler kullanır. İkinci terminalde aynı dizinde, ilk terminalin yazdırdığı `HC_MAIL_ORIGIN`, `HC_EXPECTED_SCOPE` ve `HC_TOKEN_FILE` değişkenlerini dışa aktarın. Şablon yönetimini de deneyecekseniz aynı oturumun `HC_TEMPLATE_TOKEN_FILE` yolunu dışa aktarın. Anahtar değerini kopyalamayın.

~~~sh
unset HC_MAIL_TLS_DIR  # Yalnız yerel HTTP demosunda
pnpm mail:check
node scripts/example.mjs incident
node scripts/example.mjs renewal
~~~

`pnpm mail:check` yetenekleri okur. `incident` sentetik teslimatı, `renewal` zamanlanmış iletinin iptalini doğrular. Örnek her çalışmada yeni niyet oluşturur. İşlem içindeki tekrar ve sorgu aynı makbuzu dönmelidir. Demo kapatılınca veriler silinir. Ürün bağlantısında [mTLS dosyalarını ve her hak için ayrı anahtarı](network.md) kullanın.

Şablon yöneticisini ayrıca denemek için `HC_TOKEN_FILE="$HC_TEMPLATE_TOKEN_FILE" pnpm mail:check` çalıştırın. Yalnız bu komutta belirteç değişir. `rights` içinde `templates.manage` olmalı. Yazma hakkı olmayan bu kimlikle `content` boş döner. [Şablonu oluşturup yayımladıktan](template-library.md) sonra keşif ve gönderim için tekrar yazıcıyı kullanın.

## Ürün arka ucunda

`createMailClient({ origin, scope, token, tls }).v2` ile her işlem hakkına uygun bir istemci oluşturun. Aşağıdaki örnekte `writer` yazıcı, `reader` durum okuyucusudur. `job.body` UTF-8 JSON olarak önceden serileştirilmiş ve saklanmıştır. `job.key` tek bir iş niyetine aittir.

~~~ts
const caps = await writer.capabilities()
if (!caps.rights.includes("messages.write")) throw new Error("Yetki yok")
await writer.validate(job.body)
const receipt = await writer.submit(job.key, job.body)
await persistReceipt(job, receipt)
for (const recipient of receipt.recipients) {
  const current = await reader.status(recipient.messageId)
  await applyRevision(current)
}
~~~

Örnek başarılı akışı gösterir. Kaydetme ve gönderim arasındaki kesintileri [kalıcı işçiyle](product.md) yönetin. Yanıt kaybolduysa `reader.lookup(job.key, job.body)` ilk makbuzu [yerel istekle karşılaştırır](operations.md#kayıp-makbuzun-doğrulanması). Ağda yalnız `{"key":"…"}` gönderilir. `404` gecikmiş kabulü dışlamaz. Süresi geçen niyeti yeniden göndermeyin. İzni geri çekilen iş için `messages.cancel` yetkili istemcide `cancel(job.key)` kullanın. Tek alıcıyı `cancelMessage(messageId)` ile durdurun. İptalin sonucu belirsizse `reader.delivery(messageId)` ile `cancellationRequested` ve güncel durumu kontrol edin. İptal isteğinin kayda geçmesi tek başına iletinin durduğunu kanıtlamaz. [Olay tüketicisi](events.md) ayrı hak kullanır.

## Aynı profilden birden çok adres

Yazıcının `GET /v2/capabilities` yanıtındaki `senders` içinden izinli profili ve adresi birlikte seçin. Örneğin `"sender":{"profile":"alerts","address":"alerts@example.org"}`. Seçimi istekte sabitleyin. Birden fazla aday varsa ve varsayılanlar tek kayıt seçmiyorsa `422 sender_unavailable` döner. Uygulama ve ortam yetkisi bağlantıdan gelir. Ürün arayüzünden serbest gönderen adresi almayın.

## Mesaj durumları

| Durum | Ürün davranışı |
| --- | --- |
| `scheduled`, `queued`, `retry_wait` | İş HodeConnect’te bekliyor. Yeni gönderim oluşturmayın. |
| `dispatching`, `submitted`, `delayed` | Gönderim sürüyor, sağlayıcı kabul etti veya teslimat gecikti. Olayları izleyin. |
| `unknown` | Sağlayıcı sonucu belirsiz. Gönderimi tekrarlamayın. Mesaj kimliği ile operasyon incelemesi açın. |
| `delivered` | Alıcı sunucusu kabul etti. Gelen kutusu, okuma veya kullanıcı işlemi kanıtlanmış sayılmaz. |
| `bounced`, `complained`, `suppressed` | Adres ve izin politikasını gözden geçirin. Engeli aşmak için başka gönderici kullanmayın. |
| `failed`, `expired`, `cancelled` | Başarılı teslimat saymayın. İş ihtiyacı devam ediyorsa ürün kuralına göre yeni kararı ayrıca kaydedin. |

[İşlem ve hata tablosu](operations.md) HTTP yanıtlarını, belirsiz kabulü ve tekrar sınırlarını açıklar. [İzleme rehberi](observability.md) bekleyen işler, gecikme ve kimlik yenileme alarmlarını kapsar.

## Şablonsuz bildirimi raporlama

Ürün konu, dil, metin ve HTML'yi kendi üretir. Rapor için tür ayrımı gerekiyorsa [yazıcı keşfindeki](network.md) `classifications` listesinden tam çift seçin. Örneğin günlük raporun ikinci biçimi için `"classification":{"key":"report","version":"2"}` ekleyin. Sürüm metindir. `reference` iş kaydına, sınıflandırma aynı türdeki bütün iletilere aittir. Kişisel değer, müşteri numarası ve her istekte değişen anahtar kullanmayın.

Yeni sürüm önce bağlantı planına alınır. İşçi yeni çifti keşfettikten sonra yeni işlerde kullanır. Tekrar denemesinde eski gövdeyi koruyun. Bu alan gerekmiyorsa çıkartın. Yönetilen şablona eklemeyin. [Örnek gövde](v2.md#seçime-bağlı-alanlar) ve [rapor kontrolü](observability.md) birlikte sınanmalıdır.
