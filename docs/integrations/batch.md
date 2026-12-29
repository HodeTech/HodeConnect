# Bağımsız içerikleri birlikte gönderme

**Ne zaman kullanılır?** Aynı kapsamda, her biri ayrı kabul edilebilen birden fazla işiniz varsa kullanın. Aynı içeriği aynı anda birden çok alıcıya kabul ettirmek için [tekil gönderim](v2.md#birden-çok-alıcı) yeterlidir. Birlikte kabul edilmesi gereken farklı içerikler için dağıtık işlem garantisi yoktur. Kararı değişebilen işi ürün kuyruğunda tutun.

## Keşif ve yetki

[Bağlantı](network.md) ve `GET /v2/capabilities` denetiminden sonra aynı kimlikle `GET /v2/extensions` çağırın. Yanıttaki `scope` kurulumla aynı olmalı. `batch` alanı `null` ise bu kimlikle toplu kabul kullanılamaz. Yazma hakkını, etkin bağı, izinli profilleri ve anahtarı kontrol edin. Önceki sürümün 404 yanıtında da tekil yolu koruyun. Bir istek yapıldıktan sonra sonucunu uzlaştırmadan başka yola geçmeyin.

Yazıcı için tam keşif yanıtı örneği `{"scope":"example/mail/backend/development","batch":{"maxItems":8,"maxBytes":32768},"notifications":null}`. Bildirim hedefinin yetkisini [ayrı okuyucuyla](notifications.md) doğrulayın. Operasyon, onaylı kayıt içinde yalnız ilgili REST v2 `messages.write` kimliğine `"batch":true` ekler. Ayrı haklar, mTLS, profil ve iptal kontrolleri değişmez. Teslimat denemesi kimliği kullanılamaz. Yerel birleşik denemede kayıt değişir ve hizmet yeniden başlatılır. İmzalı ortamda bu seçenek de kayıt özetine dahildir. Ekleme ve kaldırmada [imzalı kurulumu](../runbooks/product-release.md) yenileyin, API ve işçileri aynı onaylı kayıt ve kimlik eşlemesiyle güncelleyin. Yalnız `batch` alanını kaldırmak tekil yazmayı korur. Kimliği iptal etmek o anahtarın tüm işlemlerini durdurur. Ürün anahtarı veya profil adı tek başına izin sağlamaz.

## İstek ve sonuç

Önce her öğeyi özgün anahtarı ve gövdesiyle kalıcı kaydedin. `POST /v2/submissions/batch` için olağan kimlik, kapsam ve JSON başlıklarını kullanın. Üst düzey `Idempotency-Key` göndermeyin. Örnek varsayılan profil ve geçerlilik süresi tanımlı bir kapsam içindir.

~~~json
{"items":[
  {"key":"demo_batch_item_00","message":{"to":[{"address":"reader@example.org"}],"content":{"subject":"Kayıt hazır","text":"Kayıt hazır"}}},
  {"key":"demo_batch_item_01","message":{"to":[{"address":"reader@example.org"}],"content":{"subject":"Your report is ready","text":"Your report is ready"}}}
]}
~~~

- Gerçek anahtarları ürün üretir. Özgün, 16–96 karakterlik anahtar tekil ve toplu yolda aynı niyeti gösterir. `message`, [tekil gövdedir](v2.md). Doğrudan içerik ve [yayınlanmış şablon](template-library.md) birlikte kullanılabilir. Her öğenin gönderen, sınıf, zaman, alıcılar, dosya, kota ve maliyet hesabı ayrıdır. [Dosya izni](v2.md#ekler-ve-satır-içi-dosyalar) ayrıca gerekir.
- UTF-8 olarak kodlanan isteğin tamamı, dış zarf ve boşluklar dahil en çok 32.768 bayt olabilir. 1–8 öğe gerekir. Dış zarf dahil JSON derinliği en fazla 15 olabilir. `message` alanının eksikliği zarf hatasıdır. Alan varsa, `null` dahil geçersiz içerik yalnız o öğede 422 üretir. Bozuk zarf, eksik anahtar veya gövde, yinelenen anahtar ve sınır aşımı ilk yazmadan önce 400 veya 413 döndürür. İlk birim istek girişinde, ek birimler zarf doğrulandığında kaynak ve anahtarın o anki bir saniyelik pencerelerinden birlikte düşülür. Tek bir sınırın dolması halinde iki tarafta da ek birim düşülmez. Yanlış içerik veya aynı anahtarla değişmiş gövde yalnız kendi sonucunu etkiler.
- HTTP 200 içindeki `results` dizisini girişle birebir eşleştirin. Sıfırdan başlayan `index` ve öğe sayısını denetleyin. `status: 202` ile her öğenin kendi `receipt` makbuzunu kaydedin. Tek makbuzdaki tüm alıcılar birlikte kabul edilir. Teslimatı alıcı başına izleyin. Hata örneği `{"index":1,"status":422,"code":"invalid_message","field":"/to"}`. Alan yolu öğenin içindedir. Anahtar ve içerik yanıta kopyalanmaz.
- Yalnız 429 sonucunda `retryAfter` bulunur. Belirtilen saniye kadar bekleyin. 409 için kayıtlı işi sorgulayın. Kalıcı hatayı düzeltmeden tekrarlamayın. Başarılı öğeleri yeni anahtarla göndermeyin. Öğe 403 ile iletiye özgü bir yetki ihlalini, 413 boyut aşımını, 422 doğrulama hatasını, 429 kota veya hız reddini bildirir. Önceki kurulumdan kalan kimliklerle birlikte uygulanan alıcı ve dakika sınırları öğe düzeyinde `throttled` üretebilir. [HTTP hatalarını](operations.md) ayrıca ele alın. İstek düzeyinde 400, 413, 415 veya 429 ile liste işlenmeden ret mümkündür. 401, yetki veya bağ kaynaklı 403 ve 5xx bütün isteği keser. Önceki öğeler kaydedilmiş olabilir. Hata yanıtında sonuç dizisi beklemeyin.
- Eksik, tutarsız veya kayıp yanıt, bağlantı kesintisi, kimlik süresinin dolması ya da hizmet hatası durumunda bir kısmı kabul edilmiş olabilir. `POST /v2/submissions/lookup` için `messages.read` yetkili kimlikle her özgün anahtarı ayrı sorgulayın. Geçerli ve hâlâ istenen işi [sınırlı tekrar](operations.md) ile aynı anahtar ve gövdeyle deneyin. Süresi dolmuş işi başlatmayın. Ürün durdurmak istiyorsa `POST /v2/submissions/cancel` çağrısını `messages.cancel` yetkili kimlikle her ilgili anahtar için yapın. Yalnız yazma hakkı bu işlemleri sağlamaz. Belirsiz aktarımı yeniden göndermeyin.

[TypeScript istemcisinde](../../scripts/integration/email.ts) `v2.extensions()` ve `v2.batch(JSON.stringify({items}))` kullanılır. [Konsolda](../integration.md) “Ek yetenekler” ve “Bağımsız mesajlar gönder” işlemlerini açın. İkinci öğede `to` dizisini boşaltıp kısmi sonucu sınayın. Yeni örnek yeni anahtarlar üretir. İsteği yinelemek için mevcut gövdeyi koruyun. Belirsiz sonuçta özgün gövde yalnız açık sekmenin belleğinde tutulur. Bağlantı koparsa her öğeyi “Sorgula” ile ayrı ayrı kontrol edin. “Bağımsız mesajlar gönder” işlemine döndüğünüzde tüm sorgu düğmeleri aynı anahtarlarla görünür. İşlemler arasında geçiş isteği tekrar göndermez. Sekme kapanmadan önce kalıcı ürün kaydını kontrol edin.

**İzleme.** `hodeconnect_batch_items_total` sayacının durum kodu dağılımını ve `operation="batch"` HTTP sürelerini izleyin. Tekrarlar da sayılır. Faturalama için [kullanım kayıtları](v2.md#panelde-kullanım-takibi-ve-kota) geçerlidir. Hata takibinde istek kimliği ve sıra numarası yeterlidir. İçerik, adres veya ham anahtar kaydetmeyin.

Konsolun istek öncesi betikleri öğe anahtarlarını değiştiremez. Öğe gövdesi için üretilen değerler aynı sıralı anahtar listesiyle yinelendiğinde oturumdaki sınırlı önbellekten okunur. Sekmeyi yenilemeden önce gövdeyi koruyun. Gerçek uygulamanın kalıcı çıkış kaydı bu önbelleğe bağlı olmamalıdır.
