# M0 ve M2c · Yedi kabul kararının incelemesi

22 Aralık 2026 · HodeConnect `development` · [29189a2](https://github.com/HodeTech/HodeConnect/commit/29189a26955ab23b490a8f13f0f42185f809d53f) · Kullanıcının yetkilendirdiği teknik inceleyen Codex. 22 Ocak 2027’de veya ürün kararı, sözleşme, marka, ortam ya da kapsam değiştiğinde yeniden incele.

**Karar.** M2c-08’in çevrimdışı teknik provasını kabul ettim (`local`). Diğer altı görev `active` kalıyor. Yedi görevin tümünde [tam kabul](../../README.md) için eksik kanıt var. Bu kayıt ürün sahibi imzası, harcama izni veya bağımsız yayın yetkisi sağlamaz. [M3](../03-ses/README.md) ve [M4](../04-rollout/README.md) kapalı.

| Görev | Kabul ettiğim kapsam | Tam kabulü engelleyen bulgu ve gereken kanıt |
| --- | --- | --- |
| M0-01 | S03 ile isteğe bağlı iç durum değişikliklerini yalnızca sentetik alıcıda deneme. Üretici başına aşağıdaki envanter ve geri dönüş sınırı. | UptimeFinch geçişi beklemede. Ürün ve içerik sahipleri bildirimleri, yetkiyi, önceki göndericiyi durdurmayı ve geri dönüşü imzalamalı. Platform alan adı sorumlusunu doğrulamalı. |
| M0-02 | Saniyede toplam 4, 8 ve 16 yeni niyeti sırasıyla normal, pik ve aşırı yük deneylerinde kullanma. Test sırasında ücretli çağrı yok. | Gerçek hacim, tekrarlar dahil pik, hizmet hedefleri, alarm eşikleri, izleme maliyeti, bölgeye ait tarife ve aylık üst sınır için platform ve finans onayı eksik. |
| M0-03 | Yalnız sentetik veriyle [yerel yaşam döngüsü](../../../engineering/data.md). Olay akışı 7 gün, sonuçlanmış üst veriler kabulden itibaren 30 gün. Belirsiz kayıtlar ve alıcı engelleri ayrı kurallara tabi. | Veri ve güvenlik sorumluları içerik, izinler, bölge, işleyiciler, anahtar yönetimi, saklama istisnaları ve yedeklerden silmeyi karara bağlamalı. Gerçek veri kullanımı kapalı. |
| M0-04 | Yalıtılmış okumaya 15 dakikada dönüş hedefi. Açıklanmamış fark varken gönderimi kapalı tutma. | Hizmet başına kesinti ve veri kaybı sınırı, asıl ve yedek nöbetçi, bağımsız çağrı ve eskalasyon kanıtı, güvenli gönderime dönüş süresi ve ikinci kişi onayı gerekli. |
| M2c-05 | [İki tarayıcı motorunda okunabilirlik ve metin eşliği](../02c-catalog/qualification.md). | Mevcut işaret marka rehberiyle uyuşmuyor. Onaylı marka veya açık e-posta istisnası, erişilebilirlik ve gerçek istemci incelemesi ile içerik ve sözleşme için ayrı yayın denetimleri gerekli. |
| M2c-07 | Üç durumun TR ve EN karşılıklarını S03 örneği olarak kullanma. | Ürün geçişi beklemede. Gerçek akış, metin, yetkili gönderici, şablon izni, bağımsız dil incelemesi ve ürünle birlikte geri alma provası eksik. |
| M2c-08 | [Üçüncü kapsam, izin iptali, kapalı geri yükleme, ayrı izin ve paket kontrolü](../02c-catalog/qualification.md) yerelde geçti. | Ayrı ekibin ürün kabulü, korumalı arşivden gerçek kurtarma, bağımsız imzalı teslim kaydı ve ortam onayı gerekli. |

## M0-01 · Ürünlerin kendi kayıtları

[UptimeFinch ürün kararı](https://github.com/HodeTech/UptimeFinch/blob/fa4ffb03329f983029ff34c9684717b04b3c1079/docs/reviews/owner.md#email-delivery--22-december-2026) HodeConnect’i gelecekteki servis olarak seçiyor. Mevcut kurulum korunacak. [Geçiş belgesi](https://github.com/HodeTech/UptimeFinch/blob/fa4ffb03329f983029ff34c9684717b04b3c1079/docs/integrations/hodemail.md) ve [Portal profili](https://github.com/HodeTech/relavium-portal/blob/c1d69e55dc7b4b946790e4fd30148bd116caac5b/docs/reference/hodemail.md) yerel Git kopyalarındaki sabit revizyonlardan okundu. Her ikisinin önceki HodeConnect karşılaştırması 0.2.0’a dayanıyor. Buradaki değerlendirme [güncel sözleşme](../../../../contracts/openapi.yaml) ve [katalog](../../../../contracts/catalog/examples.json) üzerinden yapıldı. GitHub konu aramasına erişilemedi. Harici onay varsayılmadı.

| Üretici ve akış | Uyum ve durdurma kararı |
| --- | --- |
| UptimeFinch · [S03 iç bildirim örneği](../../../integrations/monitoring.md) | En çok 15 dakika geçerli, üç geçiş ve iki dil. Bu kullanım için gerçek bir üretici bağı gösterilmedi. Durum sayfası ve bağımsız olay kanalını koru. Belirsiz bir işi ikinci kez gönderme. |
| UptimeFinch · yönetim ve ekip | Girişte 10 dakika geçerli 8 hane gerekiyor. `sign-in-code` v1 yalnız 6 hane alıyor. Kodu kısaltma. Başvuru ve ekip bildirimleri ayrı şablon ister. Mevcut hesap postasını değiştirme. |
| UptimeFinch · abonelik | Doğrulama 24 saat, duyuru sınırı 2 saat. EN/TR/DE/FR/ES, bakım, düzeltme, çözüm, tek tıkla ayrılma ve silme akışları gerekiyor. S03 bunları karşılamıyor. Yalıtılmış deneme kanalında kal. HTTP 202 tek başına teslim veya ücret kaydı oluşturmaz. |
| Relavium Portal · hesap ve yenileme | [Envanterdeki](relavium.md) süre, amaç, cihaz bildirimi ve beklenen USD tutarı gereksinimleri açık. Sentetik yakalamayı koru. Mevcut v1 giriş veya v2 yenileme örneğiyle gerçek gönderime geçme. |

[İstek doğrulayıcısını](../../../../src/api/openapi.ts) doğrudan çağırdım. Özgün giriş ve olay örnekleri geçti. Tek alan değiştirildiğinde sekiz haneli sentetik kod, `maintenance`, `correction` ve `de-DE`, `es-ES`, `fr-FR` değerlerinin her biri `422 invalid_message` üretti. Bu, UptimeFinch’in gerçek istekleriyle uçtan uca test kapsamına girmez. [Teslimat denetimlerinde](../../../engineering/delivery.md) 89 testin 89’u geçti.

## M0-02…04 · Yeniden ölçüm ve sınırlar

Darwin arm64, Node 22.23.1, pnpm 12.18.0, Docker, geçici PostgreSQL 16.15. [Kısa yük denemesinde](../../../engineering/performance.md) `pnpm bench:load` her ölçüm modunda 84 kabul ve 12 rezervasyon iadesiyle tamamlandı. Ölçümler açıkken 8 niyet/sn sunulan üç saniyelik pencerede 24 kabul için p95 19,839 ms ve p99 20,751 ms oldu. Önceki soğuk başlangıç ve aşırı yük sapmaları geçerliliğini koruyor. Bu örneklem sürdürülebilir kapasiteyi veya 24 saatlik dayanımı kanıtlamaz.

[SES deneme hesabı sınırları](https://docs.aws.amazon.com/ses/latest/dg/manage-sending-quotas.html) 24 saatte 200 ileti ve saniyede bir ileti. Yerel yük profilini buraya taşımayın. [Gönderici kimliği](https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html), [hesaba uygulanacak fiyatlandırma](https://aws.amazon.com/ses/pricing/) ve hedef ortam limitleri ayrıca doğrulanacak. Test bütçesindeki sentetik tarife gerçek fiyat hesabına temel oluşturmaz.

[Gerçekleştirilen geri yükleme](../../../runbooks/recovery.md) için `pnpm drill:restore` yalıtılmış okumayı 388 ms’de açtı. Anlık görüntüden sonraki bir ileti, altı olay, iki deneme ve iki eksik kontrol dahil farklar bulundu. Gönderim kapalı kaldı. Bu süre güvenli gönderime dönüşü ölçmüyor. Yedek saklama ve silme ayrıca doğrulanmalı.

**Etki ve geri dönüş.** Bu karar yalnız takip ve rehberleri değiştirir. Ürün depoları, REST, şablonlar, izinler, dağıtım ve veri aynı kaldı. Çelişki halinde ilgili yerel kararı geri çekin, görevi tekrar `active` izleyin, özgün kanıtı koruyun ve gönderimi açmadan [karar formunu](README.md) yenileyin. Kişi ve altyapı ayrıntılarını kısıtlı kayıtta tutun.

[Önceki kararlar ve testler](decisions.md) · [Kabul senaryoları](../../acceptance.md) · [Sürüm notları](../../../../CHANGELOG.md)

## M0-01 and M0-02 · 23 December 2026

PR 2 · Corrected the [UptimeFinch](https://github.com/HodeTech/UptimeFinch/blob/fa4ffb03329f983029ff34c9684717b04b3c1079/docs/integrations/hodemail.md) and [Relavium](relavium.md) references. Verified both blobs against the pinned local Git objects. The historical filenames predate the rename. No external integration or owner approval changed.
