# Katalog dağıtımı, izin iptali ve geri dönüş

**M2c · Yerel geliştirme.** Bu prosedürü yalnız yalıtılmış geliştirme ortamında uygulayın. Platform mühendisi dağıtımı yürütür. Ürün ve içerik sahipleri metni ve hedefi, güvenlik sorumlusu izin ve veri kapsamını inceler. M2c-05, 07 ve 08 kanıtları tamamlanmadan üretime çıkılmaz.

## Başlangıç ve 005 geçişi

1. Kuruluş, proje, uygulama ve ortamın tamamını doğrulayın. Bilinen son sağlam uygulama derlemesini, gözden geçirilmiş içerik paketini, veritabanı geri yükleme noktasını ve değişiklik kaydını belirleyin. Anahtarları, ham istekleri veya kayıt dosyasını iş takip sistemine eklemeyin.
2. İlk katalog aktivasyonunda üreticiyi durdurun. Mevcut pilot işlerinin tamamlanmasına izin verin. Gerekirse yetkili istemciyle bekleyen işi iptal edin. `queued`, `scheduled`, `retry_wait` ve `dispatching` sayıları sıfırlanmalıdır. Uzun vadeli işler için geçişi erteleyin. `unknown` ve `submitted` için özgün kanıt yolunu koruyun. Yeni sağlayıcıya taşımayın.
3. Önceki sürümün tüm yazıcılarını, API ve işçilerini durdurun. [Dağıtım sırasına](../engineering/delivery.md) göre eksik geçişleri tamamlayın. [005](../../db/005.sql) sonrasında katalog sürüm tablosundaki çalışma izinlerini yalnız okuma ve eklemeyle sınırlayın. [Güncel pilot kurulumundan](../pilot.md) tüm rollerin geçiş ve yetkilerini doğrulayın. Eski ikili dosya katalog neslini kontrol edemez. Yeniden başlatmayın.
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
- Sürüm, kapsam, izin farkı, karar sahibi, doğrulama zamanı, bekleyen iş sayıları ve geri dönüş sonucunu kısıtlı ortamda kaydedin. Üretim arşivinin korunması, bağımsız ikinci inceleme ve gerçek geri yükleme tatbikatı [M2c-08](../roadmap/phases/02c-catalog/README.md) kapsamındadır.

## M2c-08 · UptimeFinch paketini çevrimdışı sınama

[Arşiv aracı](../../scripts/catalog-release.mjs) yalnız `hodetech/uptimefinch/notifier/development` için depodaki sentetik `sink` örneğini işler. Kayıt dosyasını, gizli değerleri veya bir alıcı listesini araca vermeyin. Önce [önizlemeleri](../integrations/catalog.md) ve iki dildeki altı durum çıktısının [referans özetlerini](../../contracts/catalog/uptimefinch.lock.json) inceleyin.

```sh
pnpm build
node scripts/catalog-release.mjs inspect
archive=$(node scripts/catalog-release.mjs archive) &&
  node scripts/catalog-release.mjs restore "$archive" 3
```

1. `inspect` yalnız hesaplanan özetleri ve sürüm bilgilerini gösterir. `pnpm catalog:archive` derleme ve arşiv adımlarını birlikte çalıştırır. Profil, OpenAPI şemaları, motor sürümü, marka ve metin özetleri ile altı çıktıdan herhangi biri referanstan ayrılırsa arşivleme durur. Farkı inceleyin. Referansı otomatik yenilemeyin. İçerik değişirse yeni sürüm, izin ve nesil için değişiklik kaydı açın. Sözleşme değişikliğini ayrıca eski istemcilerle sınayın.
2. `archive` yeni bir özel dizine `archive.json` yazar. Arşivde ikinci nesil örnek ve özetler vardır. `restore`, güncel örnek dosyasına ihtiyaç duymadan arşivden üretimi tekrarlar. Referans dosyası, motoru içeren uyumlu derleme, sözleşme ve sentetik istek ayrı saklanmalıdır. Referansla arşivi birlikte değiştirebilen bir kişi için bu denetim bağımsız onay sağlamaz.
3. Örnekte üçüncü nesilde tüm izinler kaldırılmıştır. Son parametre etkin nesildir. Araç veritabanına bağlanmaz. Etkin nesli, son iptalleri ve deneme kayıtlarını önce bağımsız doğrulayın. Eski veya hatalı arşivde, sayaç sonuna ulaşıldığında ya da sürüm uyuşmazlığında gönderimi kapalı tutun.
4. Çıktı yeni bir özel dizinde `disabled.json` olur. Örnekte nesil 4, `enabled=false` ve `grants=[]`. Bu dosyada kimlik bilgisi yoktur. Araç kayıt yüklemez veya işi yeniden göndermez. Arşivdeki geçmiş izinleri kopyalamayın. İlgili kapsamın güncel izinlerini ve alıcı engellerini ayrıca doğrulayın. Yalnız onaylı içeriği uygun bir ileri nesilde etkinleştirin. Kapalı nesil kaydedildiyse izinleri açmak için bir sonraki nesli kullanın.
5. [Yerel test](../../test/catalog.test.ts) yalnız sentetik etkinleştirmede aynı isteğin eski sonucunu koruduğunu, komşu ürünün devam ettiğini ve yeni işin ilk çıktıyı ürettiğini doğrular. Tatbikat bitince yalnız oluşturduğunuz sentetik dizinleri kaldırın. Gerçek dağıtım için [açık kanıtları](../roadmap/phases/02c-catalog/qualification.md) tamamlayın.
