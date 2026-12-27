# Adım 1 · Kapsam ve kapasite

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-01 · T86

Ürün, ortam ve iş yükü sınırı. Aynı arka uçta birden çok profil, anahtara bağlı yazma izni ve ortak olay sahibi. İzinsiz açık ve varsayılan profil reddedilir, ayrı API kimlikleri olan uygulamalar aynı Idempotency-Key değerini bağımsız kullanır.

## M4f-02 · T87

2, 5, 10 kapsam için ayrı süreç, havuz bütçesi, boşta ve karma yük ölçümü. Bellek, CPU, disk, bağlantı ve kimlik gecikmesi ölçülür. Komşu eklenirken mevcut işler sürer.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

## Ön inceleme

7937775 üzerinde 15 rehber, ilgili kararlar, kurulum, panel ve teslimat akışı incelendi. Özgün makbuz, şablon dilleri, kapasite, denetim aralığı ve kurtarma belgeleri düzeltildi. ADR incelemesinde tek işletmeci, farklı kimlikler, ayrı kurulum onayı, tek alıcı, kanıt zamanları ve T100–101 ayrıldı. Uygulama geçişi tüketici tarafında tekil gönderici varsayımı ile olay sahipliğinin güncellenmesini gerektirir. Canlı kanıt açık.

## Yerel uygulama

[Profil politikası](../../../../src/messaging/policy.ts), [kabul ve tekrar](../../../../src/messaging/submission.ts), [regresyonlar](../../../../test/messaging.test.ts), [bağlantı planı](../../../../src/platform/resources.ts) ve [ölçüm](../../../../scripts/bench-fleet.mjs). İlk deneme kurulumdan sonra gönderici tanımını değiştirince sürüm koruması doğru şekilde engelledi. Test ayrı kapsamı önce hazırlıyor. Salt gönderim kimliğine isteğe bağlı profil sınırı eklendi. İşçi sürekli üretim rotasında yoğunken beklemeyi kaldırır, boşta 100–1100 ms arası bekler. Ortak sağlayıcı rezervasyonu korunur. Geri dönüş için [sınırlar ve önceki kurulum](../../../runbooks/private.md).

27 Aralık 2026 · Yerel Mac, Node 22.23.1 ve Docker PostgreSQL, beş tur, bir komşuda tur başına sekiz bildirim, diğerlerinde birer kimlik iletisi. İki, beş ve on kapsam için boşta toplam RSS 422, 949, 1750 MiB, tur sonu 435, 791, 1756 MiB. İş yükünde süreç CPU toplamı 393, 667, 955 ms. Bağlantı 4, 10, 20. Veritabanı büyümesi 933888, 729088, 1400832 bayt. En yavaş kimlik kabul ve sentetik işleme süresi 115, 443, 205 ms. Eşzamanlı yerel testler sonucu etkileyebilir. Kapsam başına iki Node süreci, gerçek depolama ve sentetik teslimat. TLS, intake, gerçek makine ve 24 saatlik kabul açık. Ölçüm canlı sunucu boyutlandırması sağlamaz.

İlk inceleme · Katalogda yetkisiz profil adlarını kaldırdık. İptal onayı profil kümesini gösterir. Deney kapanışı süreli, boşta işçi yoklaması ve yüksüz kıyas eklendi. Üstteki sonuçlar ilk koşuma aittir.

İkinci inceleme · Sertifika ve anahtar iptali ayrı gösterilir. Denetim aralığı tamamlanma anına bağlıdır. Deneyde sekiz bekleyen bildirim önünde aynı kapsamdaki kimlik iletisi de seçilir. Bağlantı sayısı tur sonudur.

Tekrar ölçümü · Yerel beş turda 2, 5 ve 10 kapsam için boşta RSS 426, 1079 ve 1924 MiB, tur sonu 438, 1095 ve 1948 MiB. İş yükü CPU toplamları 325, 423 ve 670 ms. Bağlantılar 4, 10 ve 20. Veritabanı büyümesi 647168, 827392 ve 1441792 bayt. Kimlik iletisinin gözlenen en uzun süresi 66, 100 ve 151 ms. Bunlar API ve işçi süreçlerinin tek yerel örneklemidir. Canlı TLS, geri bildirim, diğer hizmetler ve hedefte 24 saatlik sürekli yük dahil değildir. Bu ölçümle sunucu boyutu onaylanmadı.
