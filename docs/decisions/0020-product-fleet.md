# 0020 · Ürün sınırı, operasyon ve imzalı kurulum

27 Aralık 2026 · [M4f](../roadmap/phases/04f-fleet/README.md) · Yerel tasarım kararı. Platform ve ürün sahipleri canlı bağlantıyı ayrıca değerlendirir. [0019](0019-common-messaging.md) içerik sorumluluğu ve [0018](0018-manual-management.md) boş yönetim yayını korunur.

## Kapsam ve teslimat

Mevcut tüketici taslaklarında yedi bildirim profili yedi farklı uygulamaya ayrılmış. Aynı altyapıda aynı yetkilerle yürütülen işlerde bu seçim bağlantı, sır, süreç ve olay tüketimi maliyetini çoğaltıyor.

```
Mevcut taslak    7 kapsam → 7 VPN kimliği → 7 × (API + worker + intake)
Hedef örnek      2 bağımsız ürün → ürün başına bir üretim kapsamı
                  ├─ bir ağ kimliği, iş yükü ve olay sahibi
                  ├─ işlem başına anahtar → izinli gönderici profilleri
                  └─ bir süreç grubu → bir geri bildirim hattı
Ortak kaynaklar  panel, veritabanı, hesap kapasitesi ve engelleme
```

Aynı işletmeci, erişim, olay görünürlüğü ve veri yaşam döngüsüne sahip tek arka uç bir kapsam kullanabilir. Ayrı ürün, ortam veya bağımsız okuyucu, iptal, iş yükü ve güven sınırı ayrı kapsam gerektirir. Profil yazma izni okuma yalıtımı sağlamaz. Olay tüketimini kapsam başına bir mantıksal sahip koordine eder ve kalıcı olarak dağıtır. Kapsamlar arasında eski anahtar, imleç, bekleyen iş veya mükerrerlik kaydı taşınmaz. Geçişte yeni kabulü kapat, eski işleri uzlaştır, yeni kayıtları ayrı aç. İki kapsam ve sekiz kimlik başlangıç örneğidir. Eşzamanlı kimlik geçişinde sayı artabilir.

Tek süreçte tüm üretim kimliklerini tutmak arızanın etkisini büyütür. Kapsam başına ayrı sunucu sabit maliyeti artırır. İlk seçim ortak makinede ayrı süreçler. 2, 5, 10 kapsam için bağlantı, bellek, kuyruk gecikmesi ve işlemciyi ölç. Kapasiteyi aşınca önce yeni kapsamı beklet, darboğazı ölç ve ancak sonra havuz veya daha büyük makineyi değerlendir. Profil bir gönderim ve raporlama boyutudur. Bildirim sınıfını içerikten çıkarmayız. Yetkisiz veya doğrulanmamış gönderici aktif olamaz.

## Yetki ve sözleşme

Panel yapılandırma niyetini kaydeder. Plan, ağ, kimlik, sağlayıcı, yazılım ve veri şeması bağları aynı sahibin ayrı imzalı kararıyla doğrulanır. Tek personel dizini ve nesli altında bağımsız ürün planları ile eş atamaları birlikte doğrulanır. İlk açılışta da her işlem kimliği için gönderimsiz kontrol gerekir. Kurulum kararı ile gönderim açma kararını ayır. Elle ürün yayını yalnız birleştirilmiş ve denetimleri geçen sürüm için, doğrulanmış yedek ve sahibi tarafından ayrıca imzalanmış tek kullanımlık kararla yapılabilir. Yönetim kararı ürün açamaz. Yönetim ağını ürün erişiminden ayır. Hazırlık, çevrimdışı prova ve hedef makine gözlemi ayrı kanıtlardır. Otomatik yedeklemeyi veya GitHub ayarlarını değiştirme. Tek yetkilide bağımsız insan kontrolü yoktur.

Mevcut katı istemciler için varsayılan v2 yanıtları korunur. Ayrı istekle kanıt ayrıntısı sağla. İptal isteği kesin ret sonrası yeni denemeyi engeller. Belirsiz iletimde iptal veya teslim iddiası üretme. Abonelik tercihi, alıcının izni, HTTPS uç noktası ve tekil bağlantı uygulamaya aittir. Platform yalnız izinli posta başlıklarını taşır. [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html#section-4) gereği iki başlığı da kapsayan geçerli DKIM imzasını gerçek çıktı üzerinde doğrulamadan canlı yetenek ilan etme. Üretim dışı denemeler yalnız sentetik.

## Yeniden açma

Kapsam paylaşımı değişirse, ikinci sağlayıcı bağlanırsa, personel yetkileri ayrılırsa, imza veya kurtarma cihazı değişirse ya da yük testi başarısızsa kararı yeniden incele. İlgili kapsamı durdur, geri bildirimi koru, belirsiz işi yeniden gönderme. Defterleri silmeden uyumlu sürüme yeni imzayla dön. Ürün, platform, finans ve operasyonun kalan doğrulamaları [kabul kaydında](../roadmap/acceptance.md#m4f) izlenir.

Sınıflandırma için gövdeyle silinen etiketler yerine sınırlı tür ve sürüm metadatası kullan. Abonelik URL’si yalnız tek alıcı için şifreli zarfta kalır. Kabul ve teslim zamanı için doğrulanmış Send ve Delivery olaylarını kullan.
