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
