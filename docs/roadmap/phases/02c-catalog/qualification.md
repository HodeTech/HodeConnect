# M2c-05, M2c-07 ve M2c-08 · UptimeFinch yerel yayın provası

22 Aralık 2026 · [M0 kararları](../00-scope/decisions.md) ve [0007](../../../decisions/0007-qualification.md) kapsamında sentetik geliştirme. Ürün, içerik, güvenlik ve operasyon incelemesi açık. [Kabul](../../acceptance.md) T03, T05, T09, T12, T17 ve T32–T35.

## Değişiklik

`2de3f3e` tabanı üzerinde `362f33b` ile başlayan tarihsel prova. Platform derlemeyi, ürün ekibi [UptimeFinch adayını](../../../integrations/monitoring.md), operasyon kurtarma provasını yürütür. [İlk katalog uygulamasındaki](implementation.md) markalar ve beş REST işlemi korunur. Logo alanı için istemci değişikliği veya ek çalışma bağımlılığı gerekmedi. Güncel kurulum [005–009 geçişlerini ve rol yetkilerini](../../../runbooks/catalog.md) gerektirir.

| İş | Yerel davranış ve sınırı |
| --- | --- |
| M2c-05 | [Motor](../../../../src/messages/engine.ts) yalnız sunucu markasında seçilen, sabit CSS ile çizilen dekoratif `pulse-1` işaretini destekler. Harici yükleme yoktur. [Katalog](../../../engineering/catalog.md) işareti marka sürümüne bağlar. Önceki çıktıları değiştirmemek için aynı motorun eski yolu korunmuştur. |
| M2c-07 | [Profil](../../../../contracts/catalog/examples.json) ikinci nesilde iki dilde yeni marka ve metni etkinleştirir. Önceki sürüm yalnız bekleyen işler içindir. [İstek](../../../../contracts/examples/incident.json) hâlâ `alerts / monitor-change / 1` kullanır. Ürün tercihleri ve iş olayı kararı HodeConnect dışında kalır. |
| M2c-08 | [Araç](../../../../scripts/catalog-release.mjs) geliştirme paketini [ayrı referansla](../../../../contracts/catalog/uptimefinch.lock.json) karşılaştırır. Arşivden izinleri temizlenmiş kapalı bir üst nesil üretir. [Bağımsız örnek](../../../../contracts/catalog/third.json) aynı API sözleşmesini kendi markası, metni, kapsamı ve göndericisiyle kullanır. |

## İlk prova · 362f33b

Darwin arm64, Node 22.23.1, pnpm 12.18.0, Docker ve geçici PostgreSQL 16. [Teslimat kontrollerindeki](../../../engineering/delivery.md) test ortamı kullanıldı. Bu kaydın ölçümü katalogla sınırlıdır.

- `pnpm build` geçti. [Yerel çalıştırıcıda](../../../../scripts/local.mjs) test seçimi `dist/test/catalog.test.js` ile sınırlanınca [13 test](../../../../test/catalog.test.ts) geçti. Önceki marka paylaşımı denemesi, yeni profil iki marka içerirken yalnız birinin alan adını değiştirdiği için reddedildi. İki sürüm de aynı sentetik gönderici alanına taşındı ve deneme geçti.
- İlk neslin katalog, gönderim bağı, sabit içerik ve HTML özetleri değişiklik öncesi kayda uydu. Önceki bekleyen iş ilk HTML ile seçildi. Yeni kabul ikinci marka ile üretildi. İki dil ve üç durumda konu, durum, uzun olay kodu, HTML kaçışı, biçim kaldırıldığında okuma sırası ve görsel isteği olmaması sınandı. Bilinmeyen logo, logo URL’si ve iki işaretin aynı anda kullanımı reddedildi.
- `node scripts/catalog-preview.mjs` altı HTML ve altı metin üretti. UptimeFinch örneğinde HTML gövdesi İngilizce 1.163 bayt, Türkçe 1.177 bayt. Bu sayılar sağlayıcı kodlamasını içermez. İstek gecikmesi, bütçe ve gerçek posta okuyucusu uyumluluğu ölçülmedi.
- [Arşiv ve kurtarma komutları](../../../runbooks/catalog.md) ikinci nesli arşivledi. Bozuk arşiv, geride kalan ve üst sınıra ulaşan sayaç reddedildi. Üçüncü nesilde izin iptali özgün işi durdurdu. Bağımsız örnek aynı anahtarla kendi işini aldı. İlk prova kapalı dördüncü nesli yalnız dosyada kontrol etti. Yeniden açılışta eski örnekteki izni kullandı.

Çevrimdışı Chromium 161 ile altı HTML önizlemesini 320, 375 ve 1024 piksel genişliklerde açtık. 18 görünümde yatay taşma yoktu, dil niteliği ve gövde metni mevcuttu. 320 piksel Türkçe UptimeFinch görünümünde marka ve olay kodu okunabildi. Bu prova masaüstü veya mobil e-posta uygulamasının davranışını doğrulamaz.

## M2c-05 ve M2c-08 · İlk inceleme sonrası düzeltme · 07cd74d

22 Aralık 2026 · `362f33b` üzerine. [Arşiv aracı](../../../../scripts/catalog-release.mjs) artık [OpenAPI belgesinin](../../../../contracts/openapi.yaml) tamamını ve şema bölümünü ayrı özetlerle karşılaştırır. [Referansa](../../../../contracts/catalog/uptimefinch.lock.json) tam sözleşme özeti eklendi. Eski arşivler bu özet olmadan açılmaz. Özgün dosyaları koruyun ve [yeni arşiv prosedürünü](../../../runbooks/catalog.md) izleyin. REST işlemleri, istemci alanları ve içerik çıktıları değişmedi.

Yukarıdaki ortamda `pnpm typecheck` geçti. Yalnız [katalog testini](../../../../test/catalog.test.ts) içeren geçici çalışma kopyasında TypeScript derlemesi ve `node scripts/local.mjs test` ile 14 test geçti. Ayrı bir sözleşme kopyasında yalnız `Idempotency-Key` başlığının adını değiştirdik. Şema ve içerik özetleri aynı kalırken tam sözleşme özeti değişti. Arşivleme ve kurtarma reddedildi.

Kurtarma için iki nesil ayrıldı. Etkin nesil 2147483645 iken kapalı paket üretildi, 2147483646 ve 2147483647 reddedildi. Veritabanı provasına kapalı dördüncü neslin kaydını ekledik. Üçüncü neslin işçisi 503 aldı. Kapalı kapsam yeni isteği 403 ile reddetti ve iş seçmedi. Beşinci nesilde yalnız İngilizce için ayrı izin tanımlandı. Keşif ve kabul bu dille sınırlı kaldı. Özgün istek eski kimliğiyle döndü, yeni niyet arşivlenen HTML çıktısını üretti. Bu prova T34 için yerel kanıt sağlar. T12 veri silme, T17 veritabanı kurtarma ve T35 bağımsız yayın onayı ayrıca doğrulanmalıdır.

## Geri alma ve açık kanıt

[Dağıtım sırasında](../../../runbooks/catalog.md) önce eski süreçleri durdurun. Önceki ikili dosya yeni logo alanını okuyamaz. Çıktı farkında, `503` artışında veya beklenmeyen politika reddinde ilgili kapsamı durdurun. Kuyruğu, denemeleri ve iptalleri koruyun. Son sağlam içeriği daha yüksek nesilde, güncel izinlerle ve uyumlu derlemeyle açın. Yerel arşiv kimlik bilgisi ya da alıcı verisi taşımaz. Sadece sentetik prova için kullanılır.

M2c-05 için gerçek marka ve erişilebilirlik incelemesi, posta istemcileri ve bağımsız yayın yetkisi açık. M2c-07 için gönderici sahibi ve alan adı, gerçek metinlerin iki dilde bağımsız onayı ve ürün yetkisi bekleniyor. M2c-08 için ayrı ekibin ürün kabulü, korumalı sürüm arşivi, kesinti sonrası kontrollü geri yükleme ve imzalı teslim kaydı gerekli. [M0](../00-scope/README.md), [M3](../03-ses/README.md) ve [M4](../04-rollout/README.md) onayları ayrıca gereklidir. Sağlayıcı çağrısı yapılmadı. [Sürüm notları](../../../../CHANGELOG.md).

## İkinci inceleme · 9ec8dde

İptal sırasındaki bekleyen ve devam eden işlerde kaldırılan içerik izni [006](../../../../db/006.sql) ile kalıcı olarak işaretlenir. İşçi yeniden yetkilendirme sonrasında bile eski işi seçemez. İlk denemede yalnızca iptal anında incelenen iş kapsanıyordu. Yeni [deney](../../../../test/catalog.test.ts) ikinci işin dördüncü nesilde kuyrukta kaldığını ve beşincide gönderilemediğini de doğrular. Katalog yayını sırasında kapsam kilidi altındaki toplu güncelleme için bakım penceresi ayırın. Arşiv ve kurtarma, çağıran dizindeki sözleşme ve referans birlikte değişse bile çalışan doğrulayıcının sözleşmesiyle uyuşmazlığı reddeder.

## M2c-08 · İkinci operasyon incelemesi · 5bb9c45

22 Aralık 2026. Beş işlem için bekleme başlığını belgeleyen [OpenAPI](../../../../contracts/openapi.yaml) değişikliği nedeniyle [onay adayı kaydında](../../../../contracts/catalog/uptimefinch.lock.json) yalnızca tam sözleşmenin özeti değişti. Şema, profil, motor ve altı çıktı özeti korundu. `pnpm catalog:archive` ve [özel rol testi](../../../../test/private.test.ts) çalıştı. Kataloğu API yayımladı, işçi yeni nesli tek başına etkinleştiremedi ve iptal sonrasında eski nesil gönderim yapamadı. Önceki arşivi önceki sözleşme kaydıyla birlikte koruyun. İnsan onayı ve gerçek istemci doğrulaması hâlâ açık.

## M2c-05, M2c-07 ve M2c-08 · Kabul incelemesi

22 Aralık 2026 · [İnceleme yetkisi, ürün kayıtları, ortam ve açık koşullar](../00-scope/review.md) · HodeConnect `29189a2`. Çevrimdışı örneğin altı çıktısı ve sözleşme özeti [referansla](../../../../contracts/catalog/uptimefinch.lock.json) eşleşti. Ürün kararı gerçek entegrasyonu bekletiyor.

**M2c-05.** [Görüntüleme motoru](../../../../src/messages/engine.ts) ve [katalog testleri](../../../../test/catalog.test.ts) üzerinden değerlendirdim. [Marka rehberi](https://github.com/HodeTech/UptimeFinch/blob/fa4ffb03329f983029ff34c9684717b04b3c1079/website/assets/brand/guide.txt) ispinoz simgesini ve belirli renklerle yazı tiplerini tanımlıyor. `pulse-1`, yeşil vurgu ve Arial kullanan örneği marka olarak onaylamadım. Ürün onaylı e-posta uyarlamasını ayrı bir marka sürümünde ele alın. Önceki çıktıları değiştirmeyin.

Yeniden ölçmek için [arşiv aracındaki](../../../../scripts/catalog-release.mjs) `evidence` döngüsü gibi `incident.json` örneğinde iki dil ve üç durumu `render` ile üretin. Her konu, düz metin ve HTML üçlüsünün özetini referansla karşılaştırın. Her HTML gövdesini çevrimdışı, UTF-8 boş belgede açın. Tarayıcı açık ve koyu renk tercihinde 320, 375 ve 1024 CSS piksel genişliğinde belge taşmasını, gövde dilini, dekoratif işaretin `aria-hidden` niteliğini ve boşluklar birleştirildikten sonra düz metin ile görünen metni karşılaştırın. Bu tarihsel deney geçici Playwright 1.65.0 betiğiyle yapıldı. Betik ve tarayıcı çıktıları depoda bulunmuyor. Aşağıdaki 72 görünüm ve 12 metin kontrolü `pnpm verify` kapsamında tekrarlanmıyor. Standart önizleme komutu yalnızca tek olay durumunu üretir.

| Tarayıcı motoru | 6 çıktı × 2 tercih × 3 genişlik | Stiller kaldırılınca 320 pikselde metin sırası | Dış istek |
| --- | --- | --- | --- |
| Chromium 161.0.8219.4 | 36 geçti | 6 geçti | 0 |
| WebKit 27.2 | 36 geçti | 6 geçti | 0 |

Gövde metninin beyaz zeminle kontrastı 16,09:1’in üzerindeydi. [W3C kontrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) ve [dar görünüm](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) ölçütlerini bu iki kontrolle sınırlı kullandım. Firefox geçici profili açamadığı için değerlendirme dışı. Renk tercihi değiştiğinde içerik zemini beyaz kaldı. [Gmail stil kuralları](https://developers.google.com/workspace/gmail/design/css) gibi uygulamaya özgü işlemler, gerçek okuyucu, ekran okuyucu ve kapsamlı erişilebilirlik incelemesi açık.

**M2c-07.** Türkçe ve İngilizce gövdelerde performans kaybı, erişilememe ve düzelme anlamları, olay kodu ve güncel bilgiyi kontrol etme yönlendirmesi tutarlı. Konu aynı dilde üç durumda da aynı. Örnekler kullanıcıya etkisini, çalışmaya devam eden işlemleri ve sonraki güncellemenin zaman dilimli saatini sağlamıyor. Üreticinin doğrulamadığı bilgiyi eklemeyin. Gerçek akış için içerik kapsamını üreticiyle kararlaştırın. Bağımsız dil onayı ve ürünle geri dönüş kanıtı bekleniyor.

**M2c-08.** Yerel teknik provayı kabul ettim. [Arşiv prosedürü](../../../runbooks/catalog.md) ile ikinci nesil paketi doğruladım. Üçüncü nesilden kurtarmada dördüncü nesil kapalı ve izinleri boş üretildi. [Katalog testi](../../../../test/catalog.test.ts) üçüncü uygulama izolasyonunu ve beşinci nesilde ayrı izin verilmesini kapsıyor. İzin kaldırıldıktan sonraki ilk seçimde iki eski işten biri `failed`, diğeri `queued` durumundaydı. Yeniden yetkilendirme sonrasındaki seçimde ikisi de gönderilmeden `failed` durumuna ulaşmıştı. [Özel rol testi](../../../../test/private.test.ts) yayın sırasını sınar.

Yalnız `29189a2` revizyonuna ait tarihsel paket için temiz kaynakta [yayın provası ve ayrı doğrulama](../../../engineering/delivery.md) için `pnpm release:check` ve çıktıda tutulan değerlerle `node scripts/release.mjs verify` geçti. 86 bağımlılık kaydı doğrulandı ve 9 olumsuz örnek reddedildi. Paket SHA-256 `38a550bfa2943a0d1578ca86bf71601c875def45a4cc005d44a399f60c69f47f`. Paketin `files` alanındaki OpenAPI, üç istek örneği, katalog profilleri ve referans dosyası kaynakla bayt düzeyinde eşleşti. İki geçici anahtar aynı provada üretildi. Bağımsız imza, korumalı arşiv ve başka ekibin teslim onayı açık. Önceki durdurma ve geri alma adımları geçerli.

## M2c-08 · Referans ve arşiv denetimi

22 Aralık 2026 · `8fe8da5` üzerine yerel değişiklik · Platform ve operasyon · [Kabul](../../acceptance.md) T32–T35. [REST düzeltmeleri](../01-rest/implementation.md) nedeniyle [referansta](../../../../contracts/catalog/uptimefinch.lock.json) tam sözleşme ve şema özetleri değişti. Profil, marka, metin, motor ve altı çıktı özeti aynı kaldı. [Araç](../../../../scripts/catalog-release.mjs) referansın kanonik özetini kendi sabit değeriyle karşılaştırır. Eski arşivleri kendi sözleşmesi ve aracıyla saklayın. Uyumsuzlukta [kurtarmayı durdurun](../../../runbooks/catalog.md). Bağımsız imza ve korumalı arşiv hâlâ gereklidir.

Yukarıdaki Darwin arm64 ortamında API ve katalogla sınırlı yerel çalıştırmada 17 [katalog testi](../../../../test/catalog.test.ts) geçti. Profil, arşiv ve referansın birlikte değiştirilmesi, sembolik bağlantı ve 512 KiB sınırını aşan girdi reddedildi. Tam sınırdaki geçerli arşiv kapalı nesil üretti. Güncel denemede 17 iptal edilmiş işin ilk 16’sı tek çağrıda kapandı. Sonuncusu izin geri verildikten sonra da gönderilmedi. Bu sonuçlar M2c-05 veya M2c-07 için ürün onayı sağlamaz.

## M2c-08 · Yerel saat farkı

22 Aralık 2026 · T12, T17, T32, T34, T35 · `628def4` üzerinde macOS arm64, Node 22 ve Docker PostgreSQL 16. [Arşiv testi](../../../../test/catalog.test.ts) iki çalışmada da yeni işi anında alamadı. PostgreSQL saati yerel saatten 4–5 ms gerideydi. Çevrimdışı provada kabul ve teslim aynı sabit saati kullanır. Sıralama, eski işlerin kapalı kalması ve yeni içeriğin teslimi kontrolleri korunur. Özel çalışma ortamında birincil saat doğrulaması değişmez. Geri dönüş için yalnızca testteki saat enjeksiyonunu geri al. Bağımsız kabul koşulları değişmez.

`0b5fb6e` değişikliğiyle aynı ortamda `pnpm verify` 126 testi, `pnpm ses:drill` 14 testi atlamadan geçti. `pnpm docs:change --base 628def4` beş dosyanın dokümantasyon etkisini doğruladı. İlk incelemede eksik olan doğrulama sonucu bu kayda eklendi.
