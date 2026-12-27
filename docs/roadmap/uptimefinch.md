# UptimeFinch · İzleme bildirimi adayı

**M0-01 ve M2c-07 · Yalnız çevrimdışı örnek.** [Ürün sahibinin geçişi bekletme kararı ve uyum incelemesi](../roadmap/phases/00-scope/review.md) geçerli. Mevcut hesap postasını koruyun. Bu örneği abonelik doğrulaması, bakım veya genel durum duyuruları için kullanmayın.

[UptimeFinch bildirim servisi](../roadmap/phases/00-scope/decisions.md) şirket içinde isteğe bağlı, kritik olmayan durum güncellemeleri için seçildi. Eski gönderici onaylı geçişe kadar sorumlu kalır. Nöbet çağrıları ve HodeConnect kesinti alarmı için ayrı kanal gerekir. Henüz gerçek ürün bağlantısı veya gönderim onayı yok.

[Kopya örneği](../../contracts/examples/alert-copies.json) yalnız konsol kataloğunda açıktır. UptimeFinch’in mevcut ürün izni kopya içermez. CC tüm alıcılara görünür. Aboneleri birbirine açıklayacak bir CC listesi oluşturma. İzinli bir iç alarmda bile her alıcının erişim hakkını denetle.

Abonelik kararları ve durum yayını UptimeFinch’e aittir. [Relavium Portal](relavium.md) ile alıcı listesi, uygulama anahtarı veya olay konumu paylaşma. S03 örneği genel durum sayfası bildirimlerini tek başına doğrulamaz.

1. `notifier` servisine `alerts` profili ve `messages.write` tanımla. Her alıcı için ilgili aboneliği ve tercihleri ürün kontrol eder. Bir durum geçişi ve alıcı için bir iş anahtarı sakla. Aynı olayın farklı geçişlerinde farklı anahtar kullan.
2. [Bildirim örneğini](../integrations/monitoring.md) temel al. İzlenen bileşenin görünen adını, yeni durumu ve gerekiyorsa opak olay referansını ürün belirler. Tam URL, yetkilendirme başlığı, yanıt gövdesi veya hata yığını gönderme.
3. Ürün art arda gelen aynı durumları birleştirir ve geçiş sırasını tutar. En fazla 15 dakikalık geçerlilik tanımla. `sendAt` yasaktır. Bir iyileşme halinde önceki bekleyen mesaj gerekiyorsa ayrı iptal yetkisiyle iptal edilebilir. Aktarılmış e-postaların geliş sırası garanti edilmez.
4. [Olay tüketicisi](../integrations/events.md) `events.read` ile mesaj sürümlerini izler. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili durum okuyucusunu kullan. Farklı mesajların sürüm sayıları bir olayın iş sırasını göstermez. Hizmet kesintisi, 429, 503 veya geç kalmış mesajda bağımsız olay kanalını kullan. HodeConnect hataları sınırsız e-posta döngüsü başlatmamalı.

**İçerik.** [Önceki marka örnekleri](../../contracts/catalog/examples.json) tarihsel test verisidir. Ürün, doğrudan içerik veya kendi kapsamında yayımladığı bir [şablon](../integrations/template-library.md) seçer. Şablon adı, sürüm ve dil seçenekleri etkin bağlantıda keşfedilir.

**Doğrulama.** [Katalog demosunda](../integrations/catalog.md) `pnpm demo:catalog uptimefinch` sürecinin yazdığı kapsam ve dosya yolunu ikinci terminale aktar. `node scripts/example.mjs incident` ile sentetik teslimatı sına. Gerçek entegrasyonda hızlı durum değişimini, tekilleştirmeyi, eski bildirimin süresini ve ikincil alarm kanalını ayrıca doğrula.

**Durdurma.** Kapsam uyuşmazlığında, izinsiz içerikte veya mükerrer teslimatta yeni olayları durdur. Zaman aşımı ya da `unknown` halinde aynı işi başka kanaldan tekrar gönderme. Bekleyen kimlikleri [uzlaştır](../engineering/queue-worker.md). [İçeriği geri yükledikten](../runbooks/catalog.md) sonra yalnızca doğrulanmış yeni niyetleri tek bir yetkili göndericiye aç. [İnceleme kaydı](../roadmap/phases/02c-catalog/qualification.md) açık onayları gösterir.

## M4-02 · Yerel geçiş deneyi

**Tarihsel kayıt.** Bu bölümdeki canary yolu kapalıdır. Kurulum veya gönderim talimatı olarak kullanılmaz. Yeni bağlantı için [ürün kaydı](../integrations/onboarding.md) ve [güncel istemci akışı](../integrations/product.md) geçerlidir.

[Sentetik üretici](../../scripts/rollout/product.ts) yalnız örnek adresle çalışır. [Test](../../test/rollout.test.ts) kayıt sonrası yanıt kaybını ve aynı anahtarla geri dönüşü, belirsiz kabulde izin iptalinin gönderimi durdurmasını, iptali ve tüketici kurtarmasını sınar. Gerçek üründe tek yetkili göndericiyi ve güncel izni ürün işlemi içinde doğrulayın. Tek seferlik deneme rotası her çağrıda `X-HodeConnect-Expected-Scope` ve kabulde kapsamlı `sender` ister. Yalnız `alerts`, tek onaylı alıcı ve varsayılan içerik geçerlidir. Keşifte sunulan varsayılan içerik kimliği ve 1. sürüm açıkça seçilebilir. Kapalı pencere ve kapsam uyuşmazlığında 403 sonrası durun. [Canlı geçiş](../runbooks/rollout.md) kapalı.

Belirsiz kabulde aynı gövde ve anahtarla süre sonrasında yalnız bir kez sonucu sorgula. Belirsiz kabul çözülmeden başka bir işi gönderme. Aynı işin aynı anahtarla sorgulanması mümkün kalır. Bekleyen iptal veya belirsiz kabul varken hiçbir işin yan etkisini işleme ya da onaylama. Geri yükleme sonrasındaki inceleme kilidi normal eşitlemeyle kalkmaz. Yan etkileri iş kimliğiyle tekilleştir. İşlem tamamlanıp onay kaybolursa yeniden çağrılabilir.

[Entegrasyonlar](../integrations/README.md)
