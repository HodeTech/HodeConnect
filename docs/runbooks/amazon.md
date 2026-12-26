# Amazon SES ve yerel geliştirme

Ürün entegrasyonunda [REST v2](../integrations/v2.md) kullanılır. Yerel denemeler `pnpm demo:portal` veya `pnpm demo:ui` ile sentetik çalışır. Eski yerel sandbox gönderim konsolu kapalıdır. Bu işlem bir AWS hesabını veya kuyruğunu değiştirmez.

**Salt okunur durum.** Beklenen 12 haneli hesabı bağımsız envanterden `HC_EXPECTED_AWS_ACCOUNT` olarak ayarla. STS kimliği eşleşmezse kontrol durur. Mevcut CLI oturumunda `pnpm mail:status relavium.ai uptimefinch.com` yalnız Stockholm hesabını ve verilen gönderici alan adlarını okur. Anahtar üretmez, rol üstlenmez, kuyruk okumaz, ileti göndermez. `sending` hesabın gönderim durumudur. `mail:status` sayısal kota döndürmez. Yetkili hesap sahibi kota için aynı bölgenin [GetAccount](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_GetAccount.html) yanıtındaki `SendQuota` alanını ayrıca kontrol eder. `mailFrom` hem `bounce.<alan>` doğrulamasını hem MX hatasında reddetme ayarını arar. Başarılı çıkış sorgunun tamamlandığını gösterir. `productionAccess`, `review` ve her alanın sonuçlarını ayrıca okuyun. `pnpm sandbox:check` ve üretim kabulünün yerine geçmez. Hesap üretime geçince sandbox başlatıcısı kontrol gereği durur.

## Başlatma

[Yerel örneği](../integrations/email.md) çalıştırın. `pnpm test:amazon` sentetik sağlayıcı ve işletim kontrollerini yürütür. Gerçek API çağrısı veya alan adı onayı sağlamaz.

## Yeni alıcı

Ürün alıcı izninden ve içeriğinden sorumludur. Kişisel adresleri yerel komutlara ve örneklere eklemeyin.

## Özel kurulum

[Ürün etkinleştirmesinde](private.md#m4e-17--product-activation) yalnız onaylı `ses-production` rotası gerçek gönderime uygundur. Yerel test ayarlarını üretim erişimi için kullanmayın.

### Başlangıç ve yeniden açma denetimleri

[SES kanıtlarını](ses-qualification.md), doğrulanmış gönderenleri, kapasiteyi, geri bildirimleri ve durdurma yolunu her ürün ortamında kontrol edin.

## Sorun ve geri dönüş

Yeni gönderimleri durdurun. Önceki denemeleri, kuyruk kayıtlarını ve belirsiz sonuçları [uzlaştırın](../integrations/operations.md). Yetki eksikliğinde başka hesaba otomatik geçmeyin. Mevcut deneme kayıtlarını saklama kararına kadar koruyun.
