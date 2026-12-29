# REST v2 ile yerel geliştirme

[Uygulama entegrasyon standardı](integrations/README.md) · [API başvurusu](application-api.md) · [OpenAPI](../contracts/v2.openapi.json)

## API konsolu

Konsolu yalnız güvendiğiniz, tek kullanıcıya ait bir bilgisayarda çalıştırın. Aynı bilgisayarda çalışan süreçler konsolun geçici API kimliğiyle işlem yapabilir. Portu paylaşmayın veya başka bir adrese yönlendirmeyin. Üretim kimlikleri kullanmayın. Deneme sonunda işlemi kapatın.

[Kurulumdan](../CONTRIBUTING.md) sonra Docker açıkken `pnpm demo:ui` çalıştırın. [Konsol](http://127.0.0.1:3101/) yerel API'ye `127.0.0.1:3100` üzerinden bağlanır. Personel paneliyle birlikte çalışmak için ayrı bir oturumda `pnpm demo:portal` kullanın. Bu oturumun [konsolu](http://127.0.0.1:3141/) ve [paneli](https://127.0.0.1:3143/) kendi geçici verilerini kullanır. Bu iki adres varsayılandır. Port doluysa `demo:portal` için terminalde yazdırılan adresleri kullanın. Demolar gerçek alıcıya göndermez.

1. Bağlantıyı kontrol edin. `apiVersion: 2`, kapsam, izinler ve kullanılabilir gönderenleri doğrulayın.
2. Doğrudan içerik örneğini seçin. Gövde ve izin verilen başlıkları değiştirin. Konsol yetki ve kapsamı kendisi ekler. [İstemciyle denemek](integrations/email.md) için terminaldeki dosya yollarını kullanın.
3. Teknik doğrulamayı, ardından gönderimi çalıştırın. Kabulden sonra anahtarı ve gövdeyi koruyun. Aynı isteğin tekrarı aynı makbuzu döndürür. İçeriği değiştirecekseniz yeni iş başlatın.
4. Durum için makbuzdan `msg_` kimliğini seçin. Belirsiz kabul ve tüm alıcıları iptal için özgün niyet anahtarını kullanın. Olayları `after` ile izleyin. Alıcıyı seçip **Teslimat kanıtı** ile iptal isteğini ve varsa doğrulanmış zamanları sorgulayın. Sentetik örnekte sağlayıcı zamanı eksik olabilir. [İptal ve hata kararları](integrations/operations.md) ürünün sorumluluğundadır.
5. [Şablon yönetimi](integrations/template-library.md) açıksa önce önizleme, ardından taslak ve yayın komutlarını deneyin. Aktif sözleşmeyi yazıcıyla keşfedin. Doğrudan içerik için yayın gerekmez.

## Uygulama ve kopyalar

Uygulama kimliği bağlantıdan gelir. `sender` alanı izinli profil ve adresi seçer. `to`, `cc` ve `bcc` alıcı dizileridir. [Görünürlük ve alıcı kurallarını](integrations/v2.md) denetleyin. Her `role` ve `index` için ayrı `messageId` saklayın. `sub_` tüm niyeti belirtir.

## Konsol belgesi ve kuralları

[Üretici](../scripts/v2-contract.mjs) ve [işlem açıklamaları](../contracts/v2.console.json) tek OpenAPI belgesini oluşturur. Değişiklik sonrası `pnpm build`, `node scripts/v2-contract.mjs --write` ve `pnpm test:console` çalıştırın. `x-hodeconnect-console` alanındaki önce ve sonra kuralları JSON'dur. Örneğin `expect` ile durum, `save` ile yanıt alanı kontrol edilir. Çalıştırılabilir betik veya gerçek kullanıcı verisi eklemeyin.

## Özel ortama geçiş

[Özel bağlantı denetimi](integrations/network.md) ve [açılış formu](integrations/template.md) tamamlanmadan ürün trafiğini açmayın. Geri yüklemede yeni olay nesli açın, her aboneyi yetkili durumla daha düşük revizyonları da kabul ederek [uzlaştırın](integrations/events.md).

[Bağımsız toplu istek](integrations/batch.md) örneğinde tekilleştirme anahtarları gövdededir. Her sonuç için ilgili anahtarı elle seçin.

Tekil gönderim için sorgulama ve tüm alıcıları iptal örnekleri, aynı sekmede en son gönderim denemesinde kullanılan anahtarı gösterir. İsteği göndermeden önce anahtarı makbuzla karşılaştırın. Gönderilmemiş taslak için üretilen yeni anahtar, son denemenin anahtarını değiştirmez. Şablon ayrıntısı düğmesinde şablon adı ve sözleşme sürümü bulunur. İzinli dosya denemeleri için [ekler](integrations/v2.md#ekler-ve-satır-içi-dosyalar) bölümünü kullanın. Yerel konsolda dosya uçları gizlidir.
