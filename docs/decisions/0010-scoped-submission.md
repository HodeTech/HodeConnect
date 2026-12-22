# 0010 · Uygulama doğrulaması, şablon sahipliği ve kopyalar

23 Aralık 2026 · M1-01, M2c-03 · Yerel sözleşme kararı. [0005](0005-catalog.md) kapsamındaki dosya tabanlı yayıma ve tek alıcılı sağlayıcı işlemlerine devam edilir.

[0011](0011-template-library.md) geliştirme ortamında veritabanından metin düzenleme ve yayınlama adımlarını ekler.

## Kimlik ve keşif

Uygulama anahtarı ve özel ortamda iş yükü kimliği yetkiyi belirler. İstemci beklediği kapsamı ayrıca belirtir. Bu karşılaştırma yanlış anahtarı erken yakalar. Bir isteğe kurum seçme yetkisi verilmez. Önceki profil dizgesi geçerlidir. Tüm işlemlerde kapsam başlığı kullanılabilir.

Şablon tanımının sahibi tam uygulama kapsamıdır. Her ürün sürümünde açıkça belirtilir ve izinlerden önce doğrulanır. Kapsam içerik bağında ve veritabanı anahtarında zaten yer alır. Aynı değerin tekrarı eski özetleri değiştirmez. Yanlış sahipli bir sürüm yayımlanamaz. İzinli değişkenler REST şemasından, gövde belirteçleri motordan okunur. Katı yetenek okuyucularını korumak için ayrıntılar yazma yetkisi isteyen ayrı salt okunur işlemle alınır. Metni değiştirmek ve izni yayımlamak [katalog prosedürüne](../runbooks/catalog.md) tabidir.

## Alıcı modeli

Tek sağlayıcı çağrısında birçok alıcı aynı makbuzu paylaşır. Mevcut kuyruk ve geri bildirim modeli alıcı başına kota, kısıtlama, maliyet ve kanıt gerektirir. Ayrı istemci çağrıları ise yarım kayıt bırakabilir.

```mermaid
flowchart LR
  A[Önceki tek alıcı] --> B[Bir iş ve bir makbuz]
  C[Yetkili bildirim] --> D{Tek veritabanı işlemi}
  D --> E[Asıl iş]
  D --> F[CC başına iş]
  D --> G[BCC başına iş]
  E --> H[İş başına tek zarf ve kanıt]
  F --> H
  G --> H
```

Kopya izni yalnız açıkça seçilen izleme şablonu sürümünde geçerlidir. Giriş ve ödeme verileri kopyalanmaz. Her liste en çok dört adres alır. Kabul ve tekrar tek niyettir. İptal, gönderim, kısıt ve sonuç her alıcı için bağımsızdır. Gönderimin tamamı için tek teslimat garantisi verilemez. To ve CC tüm alıcılarda görünür. BCC yalnız kendi zarfında kalır. Tekil denemeler farklı ileti kimlikleri alabilir. Kısıtlama gönderimi durdurur, diğer alıcılara gösterilecek To ve CC başlıklarını değiştirmez.

Platform, ürün ve güvenlik sorumluları gerçek kopya alıcıları, toplu iptal, yeni veri sınıfları veya zincir halinde yazışma gerektiğinde kararı yeniden inceler. [SES](https://docs.aws.amazon.com/ses/latest/dg/send-email-raw.html) için zarf ve görünen başlıklar sentetik olarak ayrıştırılır. Canlı posta kutusu denemelerinde kopyalar kapalı kalır. Yeni bir rota açılmaz.
