# Zoho CPaaS · M5 işletim ve kabul kaydı

**Yerel geliştirme.** [Karar 0022](../decisions/0022-provider-portability.md) ve [faz kanıtı](../roadmap/phases/05-portability/implementation.md). M4 kabulü, gerçek Agent ve harcama kararı bekleniyor. Bu kılavuz izin vermez.

## Hesap ve ağ

- Her kapsam için ayrı Agent, saklama süresi, kayıtlı içerik ve izleme ayarları, tarife sürümü, birim maliyet, kapasite, doğrulanmış gönderen ve yanıt kutusu kaydedin. [DNS hazırlığını](../roadmap/phases/04d-application-access/providers.md) ayrı tamamlayın. MX taşımayın. Bölgeye uygunluk ve veri işleyen kararı olmadan veri aktarmayın. Kod yalnız [belgelenen com uç noktasını](https://www.zoho.com/cpaas/help/api/email-sending.html) tanır. Bu değer veri yerleşimi kanıtı sağlamaz.
- Gönderim anahtarı yalnız işçiye, webhook imza anahtarı yalnız ayrı girişe aittir. Dış bağlantı kurmadan önce gönderim adresini, sabit hedefi, geçerliliği, günlük ve anlık kapasiteyi ve [yetki yenilemesini](product-release.md#etkin-kaydı-yenileme) doğrulayın. Gerçek Zoho bağı yayımlanamaz. Mevcut SES kaydı yetki sağlamaz.
- [Webhook](https://www.zoho.com/cpaas/help/webhooks.html) için ayrı TLS sonlandırma, ayrı özel anahtar, trafik sınırı, saat denetimi, gövdeyi kaydetmeyen ağ geçidi ve tek Agent kullanın. Yalnız `POST /events` ve JSON. Ürün API’si, panel ve özel ağlar dışa kapalı kalır. Sağlayıcının ilk URL doğrulama isteğini ayrıca sınayın. İmzasız olayı kabul etmeyin.

## Kanıt ve durdurma

[Gönderim](../../src/delivery/zoho/send.ts) tek POST yapar. Özgün deneme `client_reference`, sağlayıcı makbuzu `request_id`, bildirim `webhook_request_id` alanıdır. Beklenmeyen yanıt ve zaman aşımında rezervasyonu koruyun. Kanıt olmadan yeniden göndermeyin. Yalnız tanınan 400 ret biçimi kesin ret kabul edilir. 429 tek başına güvenli tekrar sağlamaz.

[İmza](../../src/delivery/zoho/events.ts) için anahtar en az 32 bayt olmalı. Önceki anahtarın geçiş aralığı, dönme anından itibaren beş dakikadır. İstek saati en çok ±5 dakika sapabilir. Teslimatın kendi zamanı daha eski olabilir. İmza ve ham gövdeyi, grup biçimini, olay adlarını, e-posta makbuzunu ve Agent kimliğini bağımsız olarak doğrulayın. Sözleşmede teslimat ve şikâyetin tam örnekleri eksik. Yerel olay örnekleri canlı doğrulamanın yerini tutmaz. Gerçek örneği depoya, günlüğe veya destek kaydına kopyalamayın.

401 imza veya zarf (boş ya da 64 öğeyi aşan grup dahil), 413 boyut, 415 biçim, 503 kalıcı kayıt sorunudur. Sorunda devirleri durdurun ve gecikmeyi, olay kaybını, anahtar devrini, teslimat ile şikâyet sayılarını ve bekleyen ücretleri inceleyin. Gönderim kapalıyken eski olayları almaya devam edin. [Dönüşte](../providers.md#switching-without-duplicate-mail) yalnız yeni niyetlere yeni sürüm verin. [Kurtarma](recovery.md) öncesinde açık makbuzları uzlaştırın.
