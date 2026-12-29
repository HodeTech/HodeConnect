# Adım 6 · Uyumluluk ve rehberler

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-15 · T100

Çoklu tüketici, katı yanıt, hata yalıtımı, 24 saat yük ve bağımsız deneme. Anonim sözleşme ve tüketici paketlerini çalıştır. Saha ile sentetik sonucu ayır.

## M4f-16 · T101

Genel entegrasyon rehberi, API örnekleri, kurtarma, uyumluluk ve kabul. Tüm entegrasyon belgelerini ve bağlantıları gerçek işlemlerle karşılaştır.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

## Uygulama ve kabul kaydı

27 Aralık 2026 · M4f-15 ve M4f-16 · Codex · Node 22, Docker PostgreSQL 16, yerel sentetik posta kutusu. [İki kapsam testi](../../../../test/messaging.test.ts) aynı anahtarın eşzamanlı kullanımı, Türkçe ve İngilizce düz metin ve HTML, ikinci profil, kayıp kabul ve iptal yanıtı, durum ve teslimat ayrımı, bağımsız duraklatma ve olayları doğrular. [Sözleşme testi](../../../../test/v2contract.test.ts) yeni örneği hem OpenAPI hem sunucu ayrıştırıcısında çalıştırır. [Uyumluluk matrisi](../../../integrations/compatibility.md), [abonelik rehberi](../../../integrations/subscriptions.md) ve [form](../../../integrations/template.md) ürün CI devrini tanımlar.

**İki tüketici provası** · Her iki ürün betiği de HodeConnect 7937775 sürümünü sabitliyordu. Depoların çalışma kopyaları değiştirilmedi. İzole git arşivlerinde yalnız aday özetini 533dd0d olarak değiştirdik. Relavium Portal 9a42318 üç senaryoyu geçti. UptimeFinch 4db8880 giriş sırasında durdu. Yalnız deneme düzeninde 013, hm_stream.last_api_at ve last_feed_at sütunları için güncelleme ve hm_delivery için okuma yetkisi eklenince giriş ve 30 gönderim geçti. Gerçek istemci kodu değişmedi. Bu sonuç uygulamaların yeni özellikleri kullandığını veya ortak akışa geçtiklerini göstermez.

**Ürün sahiplerine devir** · Yeni sürüm sabitlemesini kendi incelemenizden geçirin. Tek gönderici ve kapalı kota varsayımlarını, kayıp veya geç iptali, eski nesilden kalan eylemleri, ilerlemeyen imleçleri, durum ve iptal işlerinin bağımsızlığını ve saklama sonrası sorguyu doğrulayın. Birleşik kapsamları ayrıca sınayın. Geri dönüşte yeni işleri durdurun ve eski kimlikler, imleçler ve makbuzlarla uzlaştırın. Gerçek ürün CI çalışması, bağımsız kullanıcı kabulü, hedef makinede 24 saat ve saha gönderimi ayrıca izlenir. [Önceki yeterlilik planı](../04e-messaging/qualification.md) ile aynı deneyi tekrar saymayın.

İlk inceleme · On yedi rehberde kimlik geçişini, gönderen seçimini, etkinleşme öncesi ve sonrası yetenekleri, şablonları, sağlık penceresini ve olay kurtarmasını karşılaştırdık. [Konsol testi](../../../../scripts/console-check.mjs) yerel menüyü sözleşmedeki uygun işlemlerle karşılaştırır ve BCC satırından teslimat kanıtını doğrular. 320, 390 ve 1440 pikselde geçti. REST v2 imleç kaybında 410, durum sorgusu ve ilk sayfadan okuma doğrulandı. Yedi mTLS entegrasyon testi ve iki dilli personel paneli provası geçti.

İkinci inceleme · Katalog önbelleği, varsayılanlar, aynı adresli profiller, kota sürümü, kanıt zamanları, eşleşme ve geri yükleme sırası netleştirildi. Sekiz gün ilerletilmiş saatte silinen olayların imleci 410 döndü, makbuz ve durum korundu. 285 test, 216 prototip yerleşimi, önceki personel paneli, ölçümlü ve ölçümsüz kısa yük ve linux/amd64 imaj provası geçti. [Tarihsel Amazon senaryosu](../../../../scripts/amazon/database.mjs) 012 ile açılıp 013 yetkilerinde duruyordu. Hizmet geçişleri artık güncel listeyi izliyor. Tekrar prova geçti. Kısa süreli imzalı sağlayıcı kaydı her yenilemede süreç devri gerektiriyordu. M4f-06 ve 07 için [ek düzeltme ve doğrulama](renewal.md) yapıldı.

27 Aralık 2026 · M4f-15 · HodeConnect 17f04d9 ile tekrarda Relavium Portal e7415ee kimlik, cihaz ve fatura senaryolarını geçti. UptimeFinch 4db8880 yalnız aday sürümü sabitlenince girişte durdu. Deneme kopyasında yukarıdaki 013 ve yetki güncellemeleriyle giriş ve dört gruptaki 6, 6, 2 ve 16 sentetik gönderim geçti. Diğer çalışma dizinlerine yazılmadı. Ürün CI kabulü açık kalır.

## PR 8 uyumluluğu

28 Aralık 2026 · Codex · M4f-15, M4f-16 ve M5-03 · T100, T101, T104. Bu kayıt T88 etkinleştirmesini kanıtlamaz. [Birleşmiş HodeConnect sürümü ve SHA-256 değerleri](../05-portability/implementation.md#birleşmiş-sürüm) ile iki ürünün son yerel commit’lerinden ayrı geçici kopyalar oluşturuldu. Kaydedilmemiş ürün değişiklikleri dahil edilmedi. macOS arm64, Node 22.23.1, çevrimdışı bağımlılıklar, geçici PostgreSQL, yerel mTLS ve sentetik teslimat kullanıldı. Ürün depolarındaki `5380b20` sabitlemesi yerinde bırakıldı.

| Ürün ve başlangıç commit’i | Yalnız deneme kopyasında gereken değişiklik | Deneme ve sonuç |
| --- | --- | --- |
| Relavium Portal · `bfba5e6` | `tools/hodeconnect.mjs` dosyasında `producer` ve tam tar arşivinin `archiveDigest` değerini yenile. `schemaDigest` aynı kalır. | `node tools/hodeconnect.mjs ../HodeConnect` ile 7/7 geçti. Kimlik, cihaz, faturalama, kapsam ve mTLS ayrımı, kayıp yanıt, kota, iptal ve geç kanıt sınandı. |
| UptimeFinch · `84cb86c` | `scripts/check-hodeconnect.mjs` dosyasında `revision` değerini yenile. Numaralı hizmet geçişlerinin tam listesini 001–015 olarak denetle. Birleşik yerel rolün temizlik yetkisini [örnek kurulumla](../../../../scripts/local.mjs) eşleştir. | `npm run check:hodeconnect -- ../HodeConnect` ile 30/30 Türkçe ve İngilizce örnek geçti. Kapsam ayrımı, kayıp yanıt, kota, geç olay, iptal, saklama ve tek tıkla abonelikten çıkış da geçti. |

**UptimeFinch için önemli ayrım.** İlk denemede revizyon ve 15 geçiş günceldi. Prova `scripts/m4f-pair.mjs` içindeki ilk süre aşımı temizliğinde durdu. [Sanal saat kullanan geliştirme yolu](../../../../src/storage/retention.ts) eski webhook kayıtlarını doğrudan siler. Yalnız geçici test veritabanındaki birleşik `hodeconnect` rolüne `GRANT DELETE ON public.hm_webhook TO hodeconnect` eklenince aynı senaryolar geçti. Ürün uygulamasına veya ayrık üretim rollerine bu yetkiyi vermeyin. Üretim işçisi [sınırlandırılmış temizleme işlevini](../../../../db/015.sql) kullanır.

**Kalan kanıt.** İki ürün kendi sabitlemelerini inceleyip [uyumluluk adımlarını](../../../integrations/compatibility.md) kendi CI’larında tekrarlamalı. Ürünlerin HTTP isteklerine sağlayıcı seçimi eklenmez. Bu çalışma ürün deposunda kalıcı değişiklik, 24 saatlik yük deneyi veya hedef ortam onayı sağlamaz. Uyumsuzlukta ürün bağlantısını kapalı tutun ve son uyumlu revizyon, arşiv ve sözleşme özetlerini birlikte geri yükleyin.

## PR 9 uyumluluğu

Bu kayıt yalnız PR #9 içindir. [PR #10 için tekrarlanan deneme](#pr-10-uyumluluğu) aşağıdadır.

29 Aralık 2026 · Codex · M4f-03, M4f-15, M4f-16 ve M6-01…04, M6-06 · T88, T100–101, T105–109. [PR #9 ile birleşen sürüm](../06-service-mail/implementation.md#birleşmiş-sürüm) `b8dcfdb` ile iki ürünün mevcut tekil e-posta ve olay okuma akışları denendi. Her iki sınama betiğinde kaynak `5380b20`, sözleşme özeti `910e986c…` olarak kayıtlıydı. Aşağıdaki değişiklikler yalnız geçici kopyalarda yapıldı. Çalışma dizinlerindeki kaydedilmemiş değişiklikler alınmadı.

| Ürün ve yerel başlangıç commit’i | Deneme kopyasındaki uyarlama | Sentetik doğrulama |
| --- | --- | --- |
| Relavium Portal · `c46f205` | `tools/hodeconnect.mjs` içinde `producer`, `archiveDigest` ve `schemaDigest` değerlerini aynı adaydan yenile. | `node tools/hodeconnect.mjs ../HodeConnect` ile 7/7 geçti. Kimlik, cihaz, fatura, mTLS kapsam ayrımı, kayıp 202, iptal, kota ve geç kanıt sınandı. |
| UptimeFinch · `5db667a` | `scripts/check-hodeconnect.mjs` içinde `revision` ve REST v2 SHA-256 özetini birlikte yenile. Hizmet geçişlerini 001–015 olarak doğrula. [Geçici birleşik rolü](#pr-8-uyumluluğu) güncelle. | `npm run check:hodeconnect -- ../HodeConnect` ile hesap, uyarı, fatura ve operasyon için 6 + 6 + 2 + 16 Türkçe ve İngilizce örnek geçti. Ayrı kapsamlar, durdurma, kayıp yanıt, iptal, geç olay, saklama ve abonelikten çıkış da sınandı. |

**Ortam ve sınırlar.** macOS arm64, Node 22.23.1, çevrimdışı bağımlılıklar, ayrı geçici PostgreSQL, yerel mTLS ve sentetik taşıma kullanıldı. İlk Portal kopyasında çalışma alanının paket bağlantıları eksikti. `pnpm install --offline --frozen-lockfile --ignore-scripts` ile bağlantıları kurup testi tekrarladık. UptimeFinch’in sanal saatli testi için `hm_webhook` silme yetkisi yalnız tek kullanımlık birleşik test rolüne eklendi. Ürün ve üretim rollerine bu yetkiyi vermeyin.

**Kalan iş.** Önce her ürün kendi deposunda [sözleşme sabitlemelerini](../../../integrations/compatibility.md) ve test kurulumunu güncelleyip kendi CI’ında sınamalı. Bu sonuçlar ürünlerin toplu gönderimi veya imzalı bildirimi kullandığını göstermez. Bunları isteyen ürün ayrıca izin, keşif ve kurtarma deneylerini tamamlar. Aday veya ortam değişirse tekrar doğrulayın. T88 etkinleştirmesi, T100 için 24 saatlik hedef yükü ve bağımsız kabul açık. Uyumsuzlukta erişimi kapalı tutun ve son uyumlu revizyon, arşiv, sözleşme ve test ortamına birlikte dönün.

## PR 10 uyumluluğu

30 Aralık 2026 · Codex · M4f-03, M4f-15, M4f-16 ve M7-01…03 · T88, T100–101, T111–113. [Birleşen sürümün](../07-campaigns/implementation.md#birleşmiş-sürüm) (`5d57c66`, REST v2 2.2.0) işlemsel gönderim ve olay okuma uyumu iki ürünle sınandı. Her iki ürünün yerel commit’inde testler hâlâ `5380b20` ve `910e986c…` sözleşme özetine bağlıydı. Aşağıdaki değişiklikler yalnız geçici kopyalara uygulandı.

| Ürün ve denenen commit | Ürün deposuna taşınacak değişiklik | Sentetik doğrulama |
| --- | --- | --- |
| Relavium Portal · `c2cd3d9` | `tools/hodeconnect.mjs` içindeki `producer`, `archiveDigest` ve `schemaDigest` değerlerini aynı adaydan al. | `node tools/hodeconnect.mjs ../HodeConnect` ile 7/7 geçti. Kimlik, cihaz, fatura, mTLS kapsam ayrımı, kayıp 202, duraklatma, iptal, kota ve geç sonuç sınandı. |
| UptimeFinch · `f77ac4b` | `scripts/check-hodeconnect.mjs` içinde `revision` ve REST v2 özetini yenile. Test veritabanında geçişleri 001–013’ten 001–015’e tamamla ve aşağıdaki rol ayrımını uygula. | `npm run check:hodeconnect -- ../HodeConnect` ile hesap, uyarı, fatura ve operasyon için 6 + 6 + 2 + 16 Türkçe ve İngilizce örnek geçti. Kapsam ayrımı, tekrar, iptal, geç olay, saklama ve sentetik abonelikten çıkış da sınandı. |

**Ortam.** macOS arm64, Node 22.23.1, çevrimdışı bağımlılıklar, geçici PostgreSQL ve yerel mTLS kullanıldı. UptimeFinch’in [sanal saatli temizliği](../../../../src/storage/retention.ts) için `hm_webhook` silme yetkisi yalnız [tek kullanımlık birleşik test rolüne](#pr-8-uyumluluğu) verildi. Bu izni ürün veya üretim rollerine eklemeyin.

**Sonraki doğrulama.** Her ürün [sürüm sabitlemelerini](../../../integrations/compatibility.md) kendi deposunda güncelleyip CI sonucunu dağıtım adayı ve ortamla eşleştirmeli. İki sentetik başlık, yan etkisiz GET ve yinelenebilir POST denemesi gerçek DKIM, ticari izin veya gönderici onayı sağlamaz. Ürün etkinleştirmesi, 24 saatlik hedef yükü ve [M7 saha kabulü](../07-campaigns/README.md) açık. Uyumsuzlukta erişimi kapalı tutun. Ürün testinde önceki uyumlu revizyon, arşiv, sözleşme ve kurulum betiğini birlikte geri alın. Sunucu için [M7 geri dönüş koşullarını](../07-campaigns/implementation.md#birleşmiş-sürüm) izleyin.
