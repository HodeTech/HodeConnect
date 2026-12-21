# Katalog dağıtımı, izin iptali ve geri dönüş

**M2c · 0.4.0.** Bu prosedürü yalnız yalıtılmış geliştirme ortamında uygulayın. Platform mühendisi dağıtımı yürütür. Ürün ve içerik sahipleri metni ve hedefi, güvenlik sorumlusu izin ve veri kapsamını inceler. M2c-05, 07 ve 08 kanıtları tamamlanmadan üretime çıkılmaz.

## Başlangıç ve 005 geçişi

1. Kuruluş, proje, uygulama ve ortamın tamamını doğrulayın. Bilinen son sağlam uygulama derlemesini, gözden geçirilmiş içerik paketini, veritabanı geri yükleme noktasını ve değişiklik kaydını belirleyin. Anahtarları, ham istekleri veya kayıt dosyasını iş takip sistemine eklemeyin.
2. İlk katalog aktivasyonunda üreticiyi durdurun. Mevcut pilot işlerinin tamamlanmasına izin verin. Gerekirse yetkili istemciyle bekleyen işi iptal edin. `queued`, `scheduled`, `retry_wait` ve `dispatching` sayıları sıfırlanmalıdır. Uzun vadeli işler için geçişi erteleyin. `unknown` ve `submitted` için özgün kanıt yolunu koruyun. Yeni sağlayıcıya taşımayın.
3. Önceki sürümün tüm yazıcılarını, API ve işçilerini durdurun. [Dağıtım sırasına](../engineering/delivery.md) göre eksik geçişleri tamamlayın. Şema sahibinin [005](../../db/005.sql) işlemi başarılı olunca çalışma rolüne yalnız `GRANT SELECT, INSERT ON public.hm_catalog_revision TO hodemail` ekleyin. [Yedi tablo ve operatör izinlerini](../pilot.md) doğrulayın. Eski ikili dosya katalog neslini kontrol edemez. Yeniden başlatmayın.
4. Katalog hazırlanmamış uygulamalar 005 sonrasında 0 neslinde pilot kurallarıyla çalışabilir. İlk katalog neslini en az 1 seçin. [Örneklerden](../../contracts/catalog/examples.json) yararlanın. Kapsamı, izinli gönderici alan adını, hesap kökünü, destek adresini, renk ve iki dilde metni doğrulayın. Kimlik bilgilerini ayrı koruyun.
5. Korunan `HM_REGISTRY` dosyasını tüm süreçler için hazırlayın. Dosya doğrulamasında ve başlangıçta hata olursa trafiği açmayın. API veya işçiden ilk başlayan süreç her uygulama için ayrı bir işlemde nesli etkinleştirir. Bir sonraki uygulamanın hatası önceki uygulamanın işlemini geri almaz. Bu nedenle her kapsamın etkin neslini ve özetini ayrı karşılaştırın.
6. Önce üretici kapalıyken API’yi, ardından aynı paketle işçiyi başlatın. Her kapsamda `GET /v1/capabilities` görünümünü izin listesiyle karşılaştırın. [Sentetik denemede](../integrations/catalog.md) tek kayıt, beklenen marka, son olay ve iz sürekliliğini doğrulayın. [Ölçümlerde](observability.md) bekleyen iş yaşı, döngü hataları, `503` ve politika sonuçlarını izleyin. Yeni kabulü yalnız uyumlu kapsamda açın.

## İçerik değişikliği örneği

| Nesil | İzinler | Beklenen davranış |
| --- | --- | --- |
| 1 | A etkin | Eski iş, A’nın marka ve metin sürümleriyle bağlanır. |
| 2 | A `draining`, B `active` | A ve B kayıtları birlikte tutulur. Yeni işler B, eski işler yalnız A ile hazırlanır. 1. neslin işçisi yeni iş seçemez. |
| 3 | A tekrar `active`, B `draining` | B güvenliyse eski bekleyen işleri tüketir. Yeni işler A ile hazırlanır. |
| 4 | A `active`, B izni yok | B artık yetkisizse henüz başlamayan B işleri gönderilmez. Güncel işçi geçerli ve uygun işi `failed / policy` ile kapatır. |

Her marka veya ürün metni değişikliğinde o kayda yeni `revision` verin. Eski adla farklı içerik, nesil artırılsa dahi reddedilir. Her izin, sıralama, rota, gönderici, destek, motor veya hesap kökü değişikliğinde `generation` değerini yükseltin. Önceki metnin gönderilebilmesi için kullanılan hedefler, motor ve gönderici bağları da korunmalıdır. Uyuşmazlıkta sürümü değiştirip yeniden denemeyin.

## Durdurma ve kurtarma

- Acil iptalde [uygulamayı duraklatın](access.md). Başlamış denemeleri ve belirsiz sonuçları ayrı izleyin. İlgili izni kaldıran daha yüksek nesli dağıtın. Kalan yetkileri doğrulayın. Güvenlik nedeniyle iptal edilen sürüm için `draining` kullanmayın. Anahtar iptali ile içerik izni iptali farklı işlemlerdir.
- Nesil gerideyse veya aynı neslin özeti farklıysa eski kopyayı trafikten çıkarın. Onaylı paketi eşitleyin. Hatalı bir yayını geri almak için son sağlam içeriği daha yüksek nesilde etkinleştirin. Sayaç düşürmeyin, 005’i sökmeyin, sürüm tablosunu temizlemeyin. Katalog alanını silmek bir geri dönüş yöntemi değildir.
- Veritabanı yalnızca özetleri tutar. Onaylı dosyaları, motoru ve hedef bağlarını iş, yeniden deneme, kanıt ve yedek kurtarma pencereleri boyunca ayrı koruyun. Eksik pakette ilgili kapsamın gönderimini kapalı tutun. Geri yüklenen eski veritabanı kendi başına en güncel nesli ve iptalleri kanıtlayamaz. [Kurtarma prosedüründe](recovery.md) dış kayıtlarla uzlaştırmadan dış erişim vermeyin.
- Sürüm, kapsam, izin farkı, karar sahibi, doğrulama zamanı, bekleyen iş sayıları ve geri dönüş sonucunu kısıtlı ortamda kaydedin. Otomatik arşiv, bağımsız ikinci inceleme ve gerçek geri yükleme tatbikatı [M2c-08](../roadmap/phases/02c-catalog/README.md) kapsamındadır.
