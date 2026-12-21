# 0005 · İlk ürün entegrasyonundan önce sürümlü katalog

**22 Aralık 2026 · D09 · M2c.** Faz sırası kararlaştırıldı. Uygulama yerel doğrulamada. İçerik ve canlı gönderim onayları açık.

## Gerekçe

İlk ürünü sabit pilot metinleriyle bağlayıp marka, yetki ve içerik sürümlerini sonradan eklemek, üretimde bekleyen işleri dönüştürmeyi gerektirirdi. İşçi, kabul ile gönderim arasında güncellenmiş bir dosyayı okuduğunda yanlış metin veya marka kullanabilirdi. İlk ürün bu sorumlulukları sınamak için gerçek bir kabul adımı gerektirir.

## Karar ve bağımlılıklar

[M0 ve M1](../roadmap/README.md) M2c çıkışının ön koşullarıdır. M1 tabanı üstünde M2, M2b ve M2c sentetik geliştirmeleri paralel ilerler. M2c motor, marka profilleri, ürün metinleri, izinler, sürüm koruma ve ilk ürünün onaylı paketinden sorumludur. M3 öncesinde üç fazın da kabul edilmesini istiyoruz. Böylece SES simülatöründe doğrulanan içerik M4’te devreye alınacak içerikle eşleşir. M4 girişinde M2c ve M3 kayıtları tekrar denetlenir. M6 sonraki kullanım senaryolarını genişletir. Önceki M6-05 ve M6-07 kimlikleri yeniden kullanılmaz.

[Kod sınırlarını](0004-module-boundaries.md) koruyoruz. [Uygulama kaydı](../engineering/catalog.md) güvenilir, kapsamı sabit, sürümlü içerik ve izinler taşır. İşlem kararları ürün uygulamasında kalır. Veritabanı nesli, sürüm özetlerini ve işin içerik bağını saklar. [İşçi](../engineering/queue-worker.md) sağlayıcıya devretmeden önce güncel yetki ve özgün içeriği denetler. İstemci marka seçemez. Birebir tekrar ikinci gönderim doğurmaz.

## Seçenekler ve maliyetler

| Seçenek | Değerlendirme |
| --- | --- |
| Katalog işini M6’da tutmak | İlk sürümü hızlandırır. İlk kullanıcıya özel geçici davranış ve ikinci bir kuyruk geçişi gerektirir. |
| HTML veya marka seçimini ürüne bırakmak | Ürünler hızlı değişir. Yetki, hedef ve içerik kararlarını birden çok istemciye dağıtır. |
| Her kuyruğa hazır HTML koymak | Eski dosyaya bağımlılığı azaltır. Gizli alanların ek kopyalarını, yedek boyutunu ve silme maliyetini artırır. İzin iptali yine denetlenmelidir. |
| Yönetim servisi ve bağımsız içerik veritabanı açmak | Canlı yayın akışını kolaylaştırabilir. Şu anda ikinci bir yetki yüzeyi, yayın tutarlılığı ve kurtarma süreci gerektirir. |
| Seçilen sunucu paketi ve kalıcı özetler | Beş REST işlemi korunur. Her yayında başlangıç doğrulaması ve nesil değişikliği, eski sürümler için ayrı arşiv ve kontrollü dağıtım gerekir. |

## Sınırlar ve yeniden değerlendirme

Bir uygulama için etkinleştirme, kabul ve seçim aynı işlem kilidiyle sıralanır. Farklı uygulamaların toplu yayını atomik değildir. Süreç çökmesi, yedekten dönüş, silinmiş kaynak paketi ve bağımsız onaylar [M2c kontrol listesinde](../roadmap/phases/02c-catalog/README.md) ayrıca izlenir. Dosyanın güvenilir kaynaktan gelmesi operasyonun sorumluluğudur. Renk, ad ve metin işareti görsel varlık onayını karşılamaz.

Platform ve güvenlik ekipleri aynı anda birden çok açık sözleşme sürümü, bağımsız yayın gereksinimi, dış müşteri içeriği veya ölçülmüş işçi gecikmesi ortaya çıktığında kararı yeniden değerlendirir. [Bugünkü akış ve hedef](../engineering/product-architecture.md) ile [geri dönüş](../runbooks/catalog.md) birlikte güncellenir.
