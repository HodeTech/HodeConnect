# Katalog dağıtımı, izin iptali ve geri dönüş

**M2c · REST v1 · Yerel geliştirme.** Bu prosedürü yalnız yalıtılmış geliştirme ortamında uygulayın. Platform mühendisi dağıtımı yürütür. Ürün ve içerik sahipleri metni ve hedefi, güvenlik sorumlusu izin ve veri kapsamını inceler. M2c-05, 07 ve 08 kanıtları tamamlanmadan üretime çıkılmaz.

[v2 yönetilen şablonları](../integrations/template-library.md#v2-şablon-yönetimi) kendi kapsamlarında yayımlanır. v2 doğrudan içerik yolunda bu katalog kurulumu gerekmez.

## 0.7.0 · Kapsam geçişi

008 yüklüyse [009 ve yeni çalışma ayarlarını](../engineering/delivery.md#hodeconnect-07) uygulayın. Eski adımları yeniden çalıştırmayın. Eski kapsam ayarını kullanan ve 008 öncesindeki verisi korunacak kurulumlarda önce ilgili sürümün geçiş ve mutabakat adımlarıyla 008’i tamamlayın. Ardından 009’u uygulayın. Geçerli sürüm için 009 sonrasında, yetkileri uygulamadan ve süreçleri başlatmadan önce [010 geçişini](../engineering/delivery.md#schema-010--m4b-02) tamamlayın. Yeni kurulumlarda geçişlerin tamamı gerekir.

## 0.6.0 · Veritabanına geçiş

1. Önceki sürümün sahiplik koşullarını kontrol edin. Trafiği ve gönderimi durdurun. Geri yüklenebilir bir yedek alın. [Dağıtım sırasıyla](../engineering/delivery.md) güncel 007’den [008](../../db/008.sql), [009](../../db/009.sql) ve [010](../../db/010.sql) geçişlerini birer kez uygulayın. Kapsam başına onaylı kayıtları, şema ve anahtarları koruyun. Rol yetkilerini yeniden uygulayın. Eski ikili dosyayla karışık çalıştırmayın.
2. İki OpenAPI dosyasını aynı sürümde dağıtın. Önce API’yi başlatın. Aynı nesil ve kapalı uygulamalar dahil her ürün revizyonu ilk çalışmada sürüm 1 olarak içeri alınır. Tekrar başlatma düzenlemeleri ve silme kararlarını korur. Uyuşmazlıkta durun. Eski satırı değiştirmek yerine uyumlu sözleşmeyi veya yeni onaylı ürün revizyonunu inceleyin.
3. Kapsam başına sürüm sayısını, son yayınları, iki dili ve keşfi kontrol edin. Önceki işleri ilk içerik özetleriyle karşılaştırın. Katalog izni ve veritabanı yayını birlikte gerekir. Güncel işçi ve geri bildirim süreçlerini gönderim kapalıyken başlatın. Kütüphane düzenleme iznini yalnız [ayrı yerel anahtara](../integrations/template-library.md) verin. Yetkiyi geri almak için ilgili kimliği [iptal edin](access.md).
4. Metin geri dönüşünde güncel `ETag` ile önceki içerik sürümünü yayınlayın. Hatalı sürümle bekleyen işler durmalıysa önce şablonu kapatın. Bu karar o kimliğe ait tüm bekleyen sürümleri kalıcı durdurur. Aynı kaynağın diğer şablonları için ayrı karar verin. Tümünü durdurmak için katalog iznini kaldırın. Kapatılmış veya silinmiş kimlikleri yedekten yanlışlıkla açmayın.
5. İkili dosya geri dönüşünde 008, 009, 010 ve tüm geçmişi koruyun. Gönderimi dondurun ve uyumlu ileri düzeltme yapın. Aşağıdaki dosya arşivi prova aracıdır. Veritabanı sürümlerini ve yayın kararlarını ayrıca yedekleyip [kurtarma kontrolünü](recovery.md) tamamlayın.

## 0.5.0 geçişi

1. Tüm kapsamların onaylı kaynak dosyalarını ve her metin sürümünün gerçek sahibini karşılaştırın. Kullanılmayan ve `draining` sürümler dahil her `catalog.products[]` kaydına doğrulanmış tam `owner` değerini yazın. Kapsamı bilinmeyen bir kayda üst dizinin adını otomatik eklemeyin. Başka üründen kopyalanmış bir metni incelemeden yeniden etiketlemeyin.
2. Önceki dosya yeni süreçte sahiplik olmadan açılmaz. Yalnız sahiplik beyanı eklemek mevcut nesil, sürüm ve kuyruk özetlerini korur. SQL veya yetki değişikliği gerekmez. Profil dosyasının ve OpenAPI'nin arşiv özetleri değişir. Eski paketi ve doğrulayıcısını saklayın. Güncel [katalog kilidini](../../contracts/catalog/uptimefinch.lock.json) karşılaştırın. Eski SES profili onayını taşımayın. Dosyayı, planı ve izinleri tekrar inceleyin.
3. Kopyaları varsayılan olarak kapalı tutun. Yetki gerekiyorsa yeni bir `alerts` metin sürümü, `allowCopies: true`, açık dil izni ve daha yüksek nesil kullanın. Hesabı her alıcı için ayrı yapın. İzinli gerçek posta kutusu testlerinde bu seçenek yasaktır. İptal için bekleyen sürümü `draining` bırakırsanız gönderebilir. Engellemek için izni kaldırın.
4. Eski ve yeni süreçleri karıştırmayın. Gönderimler kapalıyken API, ardından aynı dosyayla işçi ve geri bildirim süreçlerini başlatın. Yazma yetkili anahtarla `GET /v1/templates` sahiplik, dil, parametre ve kopya sınırlarını doğrulayın. Sorunda kabul ve taşımayı durdurun. Bekleyen her kimliği uzlaştırın. Onaylı dosya ve uyumlu derleme ile daha yüksek nesilde düzeltin. Eski işçiyi kopyalı işlerle çalıştırmayın.

## Başlangıç ve şema önkoşulları

1. Kuruluş, proje, uygulama ve ortamın tamamını doğrulayın. Bilinen son sağlam uygulama derlemesini, gözden geçirilmiş içerik paketini, veritabanı geri yükleme noktasını ve değişiklik kaydını belirleyin. Anahtarları, ham istekleri veya kayıt dosyasını iş takip sistemine eklemeyin.
2. İlk katalog aktivasyonunda üreticiyi durdurun. Mevcut pilot işlerinin tamamlanmasına izin verin. Gerekirse yetkili istemciyle bekleyen işi iptal edin. `queued`, `scheduled`, `retry_wait` ve `dispatching` sayıları sıfırlanmalıdır. Uzun vadeli işler için geçişi erteleyin. `unknown` ve `submitted` için özgün kanıt yolunu koruyun. Yeni sağlayıcıya taşımayın.
3. Önceki sürümün tüm yazıcılarını, API ve işçilerini durdurun. [Dağıtım sırasına](../engineering/delivery.md) göre eksik geçişleri tamamlayın. [005](../../db/005.sql) katalog kayıtlarını, [006](../../db/006.sql) kalıcı `content_revoked` işaretini, [007](../../db/007.sql) rol ve anahtar durumunu, [008](../../db/008.sql) sürüm ve yayın kayıtlarını, [009](../../db/009.sql) yeni kapsam ayarını, [010](../../db/010.sql) rapor zamanlarını sağlar. Kurulumu [birleşik pilot](../pilot.md) veya [özel rol yetkileriyle](../../db/roles.sql) doğrulayın. Özel modda yalnız API `hm_catalog_revision` tablosuna ekleme yapabilir ve `content_revoked` alanını günceller. Eski ikili dosya katalog neslini kontrol edemez. Yeniden başlatmayın.
4. Katalog hazırlanmamış uygulamalar güncel şemada 0 neslinde pilot kurallarıyla çalışabilir. İlk katalog neslini en az 1 seçin. [Örneklerden](../../contracts/catalog/examples.json) yararlanın. Kapsamı, izinli gönderici alan adını, hesap kökünü, destek adresini, renk ve iki dilde metni doğrulayın. Kimlik bilgilerini ayrı koruyun.
5. Korunan `HC_REGISTRY` dosyasını tüm süreçler için hazırlayın. Dosya doğrulamasında ve başlangıçta hata olursa trafiği açmayın. [Özel modda](private.md) nesli yalnız API yayımlar. Birleşik geliştirme yetkilerinde API veya işçiden ilk başlayan süreç etkinleştirir. Her uygulama ayrı bir işlem kullanır. Bir sonraki uygulamanın hatası önceki uygulamanın işlemini geri almaz. Bu nedenle her kapsamın etkin neslini ve özetini ayrı karşılaştırın.
6. Önce üretici kapalıyken API’yi, ardından aynı paketle işçiyi başlatın. Her kapsamda `GET /v1/capabilities` görünümünü izin listesiyle karşılaştırın. [Sentetik denemede](../integrations/catalog.md) tek kayıt, beklenen marka, son olay ve iz sürekliliğini doğrulayın. [Ölçümlerde](observability.md) bekleyen iş yaşı, döngü hataları, `503` ve politika sonuçlarını izleyin. Yeni kabulü yalnız uyumlu kapsamda açın.

## İçerik değişikliği örneği

| Nesil | İzinler | Beklenen davranış |
| --- | --- | --- |
| 1 | A etkin | Eski iş, A’nın marka ve metin sürümleriyle bağlanır. |
| 2 | A `draining`, B `active` | A ve B kayıtları birlikte tutulur. Yeni işler B, eski işler yalnız A ile hazırlanır. 1. neslin işçisi yeni iş seçemez. |
| 3 | A tekrar `active`, B `draining` | B güvenliyse eski bekleyen işleri tüketir. Yeni işler A ile hazırlanır. |
| 4 | A `active`, B izni yok | B artık yetkisizse henüz başlamayan B işleri gönderilmez. Güncel işçi geçerli ve uygun işi `failed / policy` ile kapatır. |

Yayın sırasında uygulama kilidi tek işlem boyunca tutulur. İşler 500 satırlık sayfalar halinde taranır. Büyük kuyruklar için bakım penceresi ayırın. Zaman aşımında önceki nesil yürürlükte kalır. İptali doğrulamadan gönderimi açmayın.

Her marka veya ürün metni değişikliğinde o kayda yeni `revision` verin. Eski adla farklı içerik, nesil artırılsa dahi reddedilir. Her izin, sıralama, rota, gönderici, destek, motor veya hesap kökü değişikliğinde `generation` değerini yükseltin. Önceki metnin gönderilebilmesi için kullanılan hedefler, motor ve gönderici bağları da korunmalıdır. Uyuşmazlıkta sürümü değiştirip yeniden denemeyin.

## Durdurma ve kurtarma

- Acil iptalde [uygulamayı duraklatın](access.md). Başlamış denemeleri ve belirsiz sonuçları ayrı izleyin. İlgili izni kaldıran daha yüksek nesli dağıtın. Kalan yetkileri doğrulayın. Güvenlik nedeniyle iptal edilen sürüm için `draining` kullanmayın. Anahtar iptali ile içerik izni iptali farklı işlemlerdir.
- Nesil gerideyse veya aynı neslin özeti farklıysa eski kopyayı trafikten çıkarın. Onaylı paketi eşitleyin. Hatalı bir yayını geri almak için son sağlam içeriği daha yüksek nesilde etkinleştirin. Sayaç düşürmeyin, 005–010 geçişlerini sökmeyin, sürüm tablosunu temizlemeyin. Katalog alanını silmek bir geri dönüş yöntemi değildir.
- Veritabanı sürümlü metni ve işlem geçmişini tutar. Marka ve izin dosyaları ayrıca gereklidir. Onaylı dosyaları, motoru ve hedef bağlarını iş, yeniden deneme, kanıt ve yedek kurtarma pencereleri boyunca ayrı koruyun. Eksik pakette ilgili kapsamın gönderimini kapalı tutun. Geri yüklenen eski veritabanı kendi başına en güncel nesli ve iptalleri kanıtlayamaz. [Kurtarma prosedüründe](recovery.md) dış kayıtlarla uzlaştırmadan dış erişim vermeyin.
- Sürüm, kapsam, izin farkı, karar sahibi, doğrulama zamanı, bekleyen iş sayıları ve geri dönüş sonucunu kısıtlı ortamda kaydedin. Üretim arşivinin korunması, bağımsız ikinci inceleme ve gerçek geri yükleme tatbikatı [M2c-08](../roadmap/phases/02c-catalog/README.md) kapsamındadır.

## M2c-08 · UptimeFinch paketini çevrimdışı sınama

[Arşiv aracı](../../scripts/catalog-release.mjs) yalnız `hodetech/uptimefinch/notifier/development` için depodaki sentetik `sink` örneğini işler. Kayıt dosyasını, gizli değerleri veya bir alıcı listesini araca vermeyin. Önce [önizlemeleri](../integrations/catalog.md) ve iki dildeki altı durum çıktısının [referans özetlerini](../../contracts/catalog/uptimefinch.lock.json) inceleyin.

```sh
pnpm build
node scripts/catalog-release.mjs inspect
archive=$(node scripts/catalog-release.mjs archive) &&
  node scripts/catalog-release.mjs restore "$archive" 3
```

1. `inspect` hesaplanan özetleri ve sürüm bilgilerini gösterir. `openapiDigest` ayrıştırılmış [OpenAPI belgesinin](../../contracts/openapi.yaml) tamamını, `schemaDigest` yalnız `components.schemas` bölümünü kapsar. Böylece bir başlık adı değişikliği de görülür. Profil, sözleşme, motor sürümü, marka, metin veya altı çıktıdan biri referanstan ayrılırsa hem arşivleme hem kurtarma durur. Farkı inceleyin. Referansı otomatik yenilemeyin. Sözleşme değişikliğini eski istemcilerle ayrıca sınayın.
2. `pnpm catalog:archive` derleme ve arşiv adımlarını birlikte çalıştırır. `archive` yeni bir özel dizinde `archive.json` dosyasına ikinci nesil örneği ve özetleri yazar. `restore`, güncel profil dosyasına ihtiyaç duymadan arşivden üretimi tekrarlar. Tam sözleşme özeti bulunmayan eski arşivler reddedilir. Özgün paketi, referansı, uyumlu derlemeyi, sözleşmeyi ve sentetik isteği koruyun. Yeni arşivi yalnız incelemeden geçmiş kaynaklardan üretin. Araç, girdideki referansı betiğe sabitlenmiş kanonik SHA-256 ile karşılaştırır. Referans değiştiğinde yalnız incelemeden sonra betikteki `referenceDigest` değerini de güncelleyin. Güvenilir araç ve derlemeyi arşivden ayrı koruyun. Betiğin kendisini değiştirebilen biri için bu denetim bağımsız imza yerine geçmez. Arşiv yazma ve okuma sınırı 512 KiB’dir. Kurtarma sembolik bağlantıları ve `O_NOFOLLOW` desteği olmayan ortamı reddeder.
3. Son parametre etkin nesildir. Örnekte üçüncü nesilde tüm izinler kaldırılmıştır. Araç veritabanına bağlanmaz. Etkin nesli, son iptalleri ve deneme kayıtlarını bağımsız doğrulayın. Kapalı dağıtım ve yeniden yetkilendirme için iki ayrı nesil gerekir. Etkin nesil 2147483645 değerini aşıyorsa kurtarma reddedilir. Sayacı sıfırlamayın ve gönderimi kapalı tutun.
4. Çıktı yeni bir özel dizinde `disabled.json` olur. Örnekte nesil 4, `enabled=false` ve `grants=[]`. Dosyada kimlik bilgisi yoktur. Araç kayıt yüklemez veya işi yeniden göndermez. Yalıtılmış ortamda kapalı nesli ayrı sağlanan deneme kimliğiyle kaydedin. Eski işçinin iş alamadığını, yeni isteğin reddedildiğini ve hiçbir teslimat başlamadığını doğrulayın.
5. Güncel izinleri ve alıcı engellerini ayrıca doğrulayın. Arşivdeki izinleri kopyalamayın. [Yerel test](../../test/catalog.test.ts) beşinci nesilde yalnız `en-US` için yeni bir sentetik izin tanımlar. Keşif yalnız bu dili gösterir. Türkçe yeni istek 403 alır. Aynı İngilizce niyet özgün kimliği korur ve yeni niyet arşivlenen çıktıyı üretir. Tatbikat bitince yalnız oluşturduğunuz sentetik dizinleri kaldırın. Gerçek dağıtım için [açık kanıtları](../roadmap/phases/02c-catalog/qualification.md) tamamlayın.

## Sözleşme değişikliği

Başlık, açıklama ve örnek gibi şema açıklamaları değişebilir. Değişken doğrulama kuralları, yer tutucular, kaynak metin veya motor değişiyorsa eski tanımı yerinde değiştirmeyin. Yeni ürün revizyonu ve daha yüksek katalog nesli hazırlayın. Yeni kabulleri durdurun, eski işleri uyumlu sürümde bitirin veya onayla iptal edin. Özel metinleri yeni tabanda yeniden inceleyin ve yayımlayın. Eski kayıtları silmeyin veya tekrar içe aktarmayın.

Onaylı taban tanımı uyuşmuyorsa başlatma başarısız olur. Çalışırken uyumsuz bir sürüm görülürse erişimi durdurup kimliği ve sürümü karşılaştırın. Böyle bir işe farklı içerik seçilmez, gönderim politika gerekçesiyle kapanır. Aynı sözleşmeyi kullanan sonraki işler için de uyumluluğu doğrulayın. Trafiği ancak yedek ve sürüm geçmişi mutabakatı tamamlandıktan sonra açın.

25 Aralık 2026 · M4d-13 · `sender.address` ve `senderAddresses` için örnek kilidin yalnız OpenAPI ve şema özetleri değişti. Profil, içerik ve izinler aynı. Eski arşivleri yeni sözleşmeyle otomatik açmayın. [Geçiş](ses-qualification.md#registered-alternate-senders) sırasında yeni nesil ve izinleri doğrulayın.
