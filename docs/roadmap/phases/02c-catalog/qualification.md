# M2c-05, M2c-07 ve M2c-08 · UptimeFinch yerel yayın provası

22 Aralık 2026 · [M0 kararları](../00-scope/decisions.md) ve [0007](../../../decisions/0007-qualification.md) kapsamında sentetik geliştirme. Ürün, içerik, güvenlik ve operasyon incelemesi açık. [Kabul](../../acceptance.md) T03, T05, T09, T12, T17 ve T32–T35.

## Değişiklik

`2de3f3e` tabanı ve bu kaydı içeren değişiklik. Platform derlemeyi, ürün ekibi [UptimeFinch adayını](../../../integrations/monitoring.md), operasyon kurtarma provasını yürütür. [İlk katalog uygulamasındaki](implementation.md) markalar ve beş REST işlemi korunur. Yeni bir istemci alanına, veri geçişine veya çalışma bağımlılığına gerek yoktur.

| İş | Yerel davranış ve sınırı |
| --- | --- |
| M2c-05 | [Motor](../../../../src/messages/engine.ts) yalnız sunucu markasında seçilen, sabit CSS ile çizilen dekoratif `pulse-1` işaretini destekler. Harici yükleme yoktur. [Katalog](../../../engineering/catalog.md) işareti marka sürümüne bağlar. Önceki çıktıları değiştirmemek için aynı motorun eski yolu korunmuştur. |
| M2c-07 | [Profil](../../../../contracts/catalog/examples.json) ikinci nesilde iki dilde yeni marka ve metni etkinleştirir. Önceki sürüm yalnız bekleyen işler içindir. [İstek](../../../../contracts/examples/incident.json) hâlâ `alerts / monitor-change / 1` kullanır. Ürün tercihleri ve iş olayı kararı HodeMail dışında kalır. |
| M2c-08 | [Araç](../../../../scripts/catalog-release.mjs) geliştirme paketini [ayrı referansla](../../../../contracts/catalog/uptimefinch.lock.json) karşılaştırır. Arşivden izinleri temizlenmiş kapalı bir üst nesil üretir. [Bağımsız örnek](../../../../contracts/catalog/third.json) aynı API sözleşmesini kendi markası, metni, kapsamı ve göndericisiyle kullanır. |

## Sınamalar ve sonuç

Darwin arm64, Node 22.23.1, pnpm 12.18.0, Docker ve geçici PostgreSQL 16. [Teslimat kontrollerindeki](../../../engineering/delivery.md) test ortamı kullanıldı. Bu kaydın ölçümü katalogla sınırlıdır.

- `pnpm build` geçti. [Yerel çalıştırıcıda](../../../../scripts/local.mjs) test seçimi `dist/test/catalog.test.js` ile sınırlanınca [13 test](../../../../test/catalog.test.ts) geçti. Önceki marka paylaşımı denemesi, yeni profil iki marka içerirken yalnız birinin alan adını değiştirdiği için reddedildi. İki sürüm de aynı sentetik gönderici alanına taşındı ve deneme geçti.
- İlk neslin katalog, gönderim bağı, sabit içerik ve HTML özetleri değişiklik öncesi kayda uydu. Önceki bekleyen iş ilk HTML ile seçildi. Yeni kabul ikinci marka ile üretildi. İki dil ve üç durumda konu, durum, uzun olay kodu, HTML kaçışı, biçim kaldırıldığında okuma sırası ve görsel isteği olmaması sınandı. Bilinmeyen logo, logo URL’si ve iki işaretin aynı anda kullanımı reddedildi.
- `node scripts/catalog-preview.mjs` altı HTML ve altı metin üretti. UptimeFinch örneğinde HTML gövdesi İngilizce 1.163 bayt, Türkçe 1.177 bayt. Bu sayılar sağlayıcı kodlamasını içermez. İstek gecikmesi, bütçe ve gerçek posta okuyucusu uyumluluğu ölçülmedi.
- [Arşiv ve kurtarma komutları](../../../runbooks/catalog.md) ikinci nesli arşivledi. Bozuk arşiv, geride kalan ve üst sınıra ulaşan sayaç reddedildi. Üçüncü nesilde izin iptali özgün işi durdurdu. Bağımsız örnek aynı anahtarla kendi işini aldı. İlk prova kapalı dördüncü nesli yalnız dosyada kontrol etti. Yeniden açılışta eski örnekteki izni kullandı.

Çevrimdışı Chromium 161 ile altı HTML önizlemesini 320, 375 ve 1024 piksel genişliklerde açtık. 18 görünümde yatay taşma yoktu, dil niteliği ve gövde metni mevcuttu. 320 piksel Türkçe UptimeFinch görünümünde marka ve olay kodu okunabildi. Bu prova masaüstü veya mobil e-posta uygulamasının davranışını doğrulamaz.

## M2c-05 ve M2c-08 · İlk inceleme sonrası düzeltme

22 Aralık 2026 · `362f33b` üzerine. [Arşiv aracı](../../../../scripts/catalog-release.mjs) artık [OpenAPI belgesinin](../../../../contracts/openapi.yaml) tamamını ve şema bölümünü ayrı özetlerle karşılaştırır. [Referansa](../../../../contracts/catalog/uptimefinch.lock.json) tam sözleşme özeti eklendi. Eski arşivler bu özet olmadan açılmaz. Özgün dosyaları koruyun ve [yeni arşiv prosedürünü](../../../runbooks/catalog.md) izleyin. REST işlemleri, istemci alanları ve içerik çıktıları değişmedi.

Yukarıdaki ortamda `pnpm typecheck` geçti. Yalnız [katalog testini](../../../../test/catalog.test.ts) içeren geçici çalışma kopyasında TypeScript derlemesi ve `node scripts/local.mjs test` ile 14 test geçti. Ayrı bir sözleşme kopyasında yalnız `Idempotency-Key` başlığının adını değiştirdik. Şema ve içerik özetleri aynı kalırken tam sözleşme özeti değişti. Arşivleme ve kurtarma reddedildi.

Kurtarma için iki nesil ayrıldı. Etkin nesil 2147483645 iken kapalı paket üretildi, 2147483646 ve 2147483647 reddedildi. Veritabanı provasına kapalı dördüncü neslin kaydını ekledik. Üçüncü neslin işçisi 503 aldı. Kapalı kapsam yeni isteği 403 ile reddetti ve iş seçmedi. Beşinci nesilde yalnız İngilizce için ayrı izin tanımlandı. Keşif ve kabul bu dille sınırlı kaldı. Özgün istek eski kimliğiyle döndü, yeni niyet arşivlenen HTML çıktısını üretti. Bu prova T34 için yerel kanıt sağlar. T12 veri silme, T17 veritabanı kurtarma ve T35 bağımsız yayın onayı ayrıca doğrulanmalıdır.

## Geri alma ve açık kanıt

[Dağıtım sırasında](../../../runbooks/catalog.md) önce eski süreçleri durdurun. Önceki ikili dosya yeni logo alanını okuyamaz. Çıktı farkında, `503` artışında veya beklenmeyen politika reddinde ilgili kapsamı durdurun. Kuyruğu, denemeleri ve iptalleri koruyun. Son sağlam içeriği daha yüksek nesilde, güncel izinlerle ve uyumlu derlemeyle açın. Yerel arşiv kimlik bilgisi ya da alıcı verisi taşımaz. Sadece sentetik prova için kullanılır.

M2c-05 için gerçek marka ve erişilebilirlik incelemesi, posta istemcileri ve bağımsız yayın yetkisi açık. M2c-07 için gönderici sahibi ve alan adı, gerçek metinlerin iki dilde bağımsız onayı ve ürün yetkisi bekleniyor. M2c-08 için ayrı ekibin ürün kabulü, korumalı sürüm arşivi, kesinti sonrası kontrollü geri yükleme ve imzalı teslim kaydı gerekli. [M0](../00-scope/README.md), [M3](../03-ses/README.md) ve [M4](../04-rollout/README.md) onayları ayrıca gereklidir. Sağlayıcı çağrısı yapılmadı. [Sürüm notları](../../../../CHANGELOG.md).

## İkinci inceleme · 07cd74d

İptal sırasındaki bekleyen ve devam eden işlerde kaldırılan içerik izni [006](../../../../db/006.sql) ile kalıcı olarak işaretlenir. İşçi yeniden yetkilendirme sonrasında bile eski işi seçemez. İlk denemede yalnızca iptal anında incelenen iş kapsanıyordu. Yeni [deney](../../../../test/catalog.test.ts) ikinci işin dördüncü nesilde kuyrukta kaldığını ve beşincide gönderilemediğini de doğrular. Katalog yayını sırasında kapsam kilidi altındaki toplu güncelleme için bakım penceresi ayırın. Arşiv ve kurtarma, çağıran dizindeki sözleşme ve referans birlikte değişse bile çalışan doğrulayıcının sözleşmesiyle uyuşmazlığı reddeder.

## M2c-08 · İkinci operasyon incelemesi · b3eddc8

22 Aralık 2026. Beş işlem için bekleme başlığını belgeleyen [OpenAPI](../../../../contracts/openapi.yaml) değişikliği nedeniyle [onay adayı kaydında](../../../../contracts/catalog/uptimefinch.lock.json) yalnızca tam sözleşmenin özeti değişti. Şema, profil, motor ve altı çıktı özeti korundu. `pnpm catalog:archive` ve [özel rol testi](../../../../test/private.test.ts) çalıştı. Kataloğu API yayımladı, işçi yeni nesli tek başına etkinleştiremedi ve iptal sonrasında eski nesil gönderim yapamadı. Önceki arşivi önceki sözleşme kaydıyla birlikte koruyun. İnsan onayı ve gerçek istemci doğrulaması hâlâ açık.
