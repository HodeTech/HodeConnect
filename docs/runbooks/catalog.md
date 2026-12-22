# Katalog dağıtımı, izin iptali ve geri dönüş

**M2c · Yerel geliştirme.** Bu prosedürü yalnız yalıtılmış geliştirme ortamında uygulayın. Platform mühendisi dağıtımı yürütür. Ürün ve içerik sahipleri metni ve hedefi, güvenlik sorumlusu izin ve veri kapsamını inceler. M2c-05, 07 ve 08 kanıtları tamamlanmadan üretime çıkılmaz.

## 0.5.0 geçişi

1. Tüm kapsamların onaylı kaynak dosyalarını ve her metin sürümünün gerçek sahibini karşılaştırın. Kullanılmayan ve `draining` sürümler dahil her `catalog.products[]` kaydına doğrulanmış tam `owner` değerini yazın. Kapsamı bilinmeyen bir kayda üst dizinin adını otomatik eklemeyin. Başka üründen kopyalanmış bir metni incelemeden yeniden etiketlemeyin.
2. Önceki dosya yeni süreçte sahiplik olmadan açılmaz. Yalnız sahiplik beyanı eklemek mevcut nesil, sürüm ve kuyruk özetlerini korur. SQL veya yetki değişikliği gerekmez. Profil dosyasının ve OpenAPI'nin arşiv özetleri değişir. Eski paketi ve doğrulayıcısını saklayın. Güncel [katalog kilidini](../../contracts/catalog/uptimefinch.lock.json) karşılaştırın. Eski SES profili onayını taşımayın. Dosyayı, planı ve izinleri tekrar inceleyin.
3. Kopyaları varsayılan olarak kapalı tutun. Yetki gerekiyorsa yeni bir `alerts` metin sürümü, `allowCopies: true`, açık dil izni ve daha yüksek nesil kullanın. Hesabı her alıcı için ayrı yapın. İzinli gerçek posta kutusu testlerinde bu seçenek yasaktır. İptal için bekleyen sürümü `draining` bırakırsanız gönderebilir. Engellemek için izni kaldırın.
4. Eski ve yeni süreçleri karıştırmayın. Gönderimler kapalıyken API, ardından aynı dosyayla işçi ve geri bildirim süreçlerini başlatın. Yazma yetkili anahtarla `GET /v1/templates` sahiplik, dil, parametre ve kopya sınırlarını doğrulayın. Sorunda kabul ve taşımayı durdurun. Bekleyen her kimliği uzlaştırın. Onaylı dosya ve uyumlu derleme ile daha yüksek nesilde düzeltin. Eski işçiyi kopyalı işlerle çalıştırmayın.

## Başlangıç ve şema önkoşulları

1. Kuruluş, proje, uygulama ve ortamın tamamını doğrulayın. Bilinen son sağlam uygulama derlemesini, gözden geçirilmiş içerik paketini, veritabanı geri yükleme noktasını ve değişiklik kaydını belirleyin. Anahtarları, ham istekleri veya kayıt dosyasını iş takip sistemine eklemeyin.
2. İlk katalog aktivasyonunda üreticiyi durdurun. Mevcut pilot işlerinin tamamlanmasına izin verin. Gerekirse yetkili istemciyle bekleyen işi iptal edin. `queued`, `scheduled`, `retry_wait` ve `dispatching` sayıları sıfırlanmalıdır. Uzun vadeli işler için geçişi erteleyin. `unknown` ve `submitted` için özgün kanıt yolunu koruyun. Yeni sağlayıcıya taşımayın.
3. Önceki sürümün tüm yazıcılarını, API ve işçilerini durdurun. [Dağıtım sırasına](../engineering/delivery.md) göre eksik geçişleri tamamlayın. [005](../../db/005.sql) katalog kayıtlarını, [006](../../db/006.sql) kalıcı `content_revoked` işaretini, [007](../../db/007.sql) rol ve anahtar durumunu sağlar. Kurulumu [birleşik pilot](../pilot.md) veya [özel rol yetkileriyle](../../db/roles.sql) doğrulayın. Özel modda yalnız API `hm_catalog_revision` tablosuna ekleme yapabilir ve `content_revoked` alanını günceller. Eski ikili dosya katalog neslini kontrol edemez. Yeniden başlatmayın.
4. Katalog hazırlanmamış uygulamalar güncel şemada 0 neslinde pilot kurallarıyla çalışabilir. İlk katalog neslini en az 1 seçin. [Örneklerden](../../contracts/catalog/examples.json) yararlanın. Kapsamı, izinli gönderici alan adını, hesap kökünü, destek adresini, renk ve iki dilde metni doğrulayın. Kimlik bilgilerini ayrı koruyun.
5. Korunan `HM_REGISTRY` dosyasını tüm süreçler için hazırlayın. Dosya doğrulamasında ve başlangıçta hata olursa trafiği açmayın. [Özel modda](private.md) nesli yalnız API yayımlar. Birleşik geliştirme yetkilerinde API veya işçiden ilk başlayan süreç etkinleştirir. Her uygulama ayrı bir işlem kullanır. Bir sonraki uygulamanın hatası önceki uygulamanın işlemini geri almaz. Bu nedenle her kapsamın etkin neslini ve özetini ayrı karşılaştırın.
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
- Nesil gerideyse veya aynı neslin özeti farklıysa eski kopyayı trafikten çıkarın. Onaylı paketi eşitleyin. Hatalı bir yayını geri almak için son sağlam içeriği daha yüksek nesilde etkinleştirin. Sayaç düşürmeyin, 005–007 geçişlerini sökmeyin, sürüm tablosunu temizlemeyin. Katalog alanını silmek bir geri dönüş yöntemi değildir.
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

1. `inspect` hesaplanan özetleri ve sürüm bilgilerini gösterir. `openapiDigest` ayrıştırılmış [OpenAPI belgesinin](../../contracts/openapi.yaml) tamamını, `schemaDigest` yalnız `components.schemas` bölümünü kapsar. Böylece bir başlık adı değişikliği de görülür. Profil, sözleşme, motor sürümü, marka, metin veya altı çıktıdan biri referanstan ayrılırsa hem arşivleme hem kurtarma durur. Farkı inceleyin. Referansı otomatik yenilemeyin. Sözleşme değişikliğini eski istemcilerle ayrıca sınayın.
2. `pnpm catalog:archive` derleme ve arşiv adımlarını birlikte çalıştırır. `archive` yeni bir özel dizinde `archive.json` dosyasına ikinci nesil örneği ve özetleri yazar. `restore`, güncel profil dosyasına ihtiyaç duymadan arşivden üretimi tekrarlar. Tam sözleşme özeti bulunmayan eski arşivler reddedilir. Özgün paketi, referansı, uyumlu derlemeyi, sözleşmeyi ve sentetik isteği koruyun. Yeni arşivi yalnız incelemeden geçmiş kaynaklardan üretin. Araç, girdideki referansı betiğe sabitlenmiş kanonik SHA-256 ile karşılaştırır. Referans değiştiğinde yalnız incelemeden sonra betikteki `referenceDigest` değerini de güncelleyin. Güvenilir araç ve derlemeyi arşivden ayrı koruyun. Betiğin kendisini değiştirebilen biri için bu denetim bağımsız imza yerine geçmez. Arşiv yazma ve okuma sınırı 512 KiB’dir. Kurtarma sembolik bağlantıları ve `O_NOFOLLOW` desteği olmayan ortamı reddeder.
3. Son parametre etkin nesildir. Örnekte üçüncü nesilde tüm izinler kaldırılmıştır. Araç veritabanına bağlanmaz. Etkin nesli, son iptalleri ve deneme kayıtlarını bağımsız doğrulayın. Kapalı dağıtım ve yeniden yetkilendirme için iki ayrı nesil gerekir. Etkin nesil 2147483645 değerini aşıyorsa kurtarma reddedilir. Sayacı sıfırlamayın ve gönderimi kapalı tutun.
4. Çıktı yeni bir özel dizinde `disabled.json` olur. Örnekte nesil 4, `enabled=false` ve `grants=[]`. Dosyada kimlik bilgisi yoktur. Araç kayıt yüklemez veya işi yeniden göndermez. Yalıtılmış ortamda kapalı nesli ayrı sağlanan deneme kimliğiyle kaydedin. Eski işçinin iş alamadığını, yeni isteğin reddedildiğini ve hiçbir teslimat başlamadığını doğrulayın.
5. Güncel izinleri ve alıcı engellerini ayrıca doğrulayın. Arşivdeki izinleri kopyalamayın. [Yerel test](../../test/catalog.test.ts) beşinci nesilde yalnız `en-US` için yeni bir sentetik izin tanımlar. Keşif yalnız bu dili gösterir. Türkçe yeni istek 403 alır. Aynı İngilizce niyet özgün kimliği korur ve yeni niyet arşivlenen çıktıyı üretir. Tatbikat bitince yalnız oluşturduğunuz sentetik dizinleri kaldırın. Gerçek dağıtım için [açık kanıtları](../roadmap/phases/02c-catalog/qualification.md) tamamlayın.
