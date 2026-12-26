# Kurulum, geliştirme ve günlük işletim

**M4e-13…15 · Tasarım.** [Faz](README.md) · [Yönetici kullanım ve kota ekranları](usage.md) · [Şablon yönetimi](content.md) · [Saha sınırı](qualification.md)

## M4e-13 · Aynı panelde kurulum

[Mevcut Uygulamalar bölümünü](../../../../staff/applications.js) genişlet. Kapsam, ortam, erişim durumu ve son veri zamanı her ekranda görünür. Ana menüdeki **Kullanım** karşılaştırmayı açar. Uygulama ayrıntısında **Genel bakış, Bağlantı, Göndericiler, İçerik, Teslimat, Kullanım, Kotalar, Geçmiş** bulunur. Özet ve düzenleme aynı kural kaynağını okur.

| Adım | Kullanıcıya ilk gösterilen | İhtiyaç halinde |
| --- | --- | --- |
| Uygulama | Ad, proje, ortam, sahip, amaç. Yeni uygulama veya var olan ayarlardan kopyalama | Teknik kimlik, yedek sorumlu, veri sınıfı. Kopyalamada tüm canlı haklar, adres izinleri ve sırlar temizlenir |
| Gönderim | Doğrulanmış gönderen, hazır metin veya HTML ile ilk gönderim | Yönetilen şablon, yanıt profili, alternatif adres, görünür grup, dosya, planlama ve teslimat sınıfı |
| Kullanım | “Kota yok · Kullanım izleniyor” ve varsa ortak kurallar | Yalnız uyar, sınır uygula, etkisini geçmiş dönemle karşılaştır, etkin saatler, bildirim hedefi |
| Bağlantı | Yetkili işlemler, kapsam, bağlantı profili, eksik ön koşullar, gönderimsiz test | Sertifika yenileme, anahtar değişimi, sağlayıcı uygunluğu ve rota geçmişi |
| İnceleme | Değişiklik özeti, etkilenecek işler ve bir sonraki işlem | Kimin yapabileceği, engelin nedeni, düzeltme bağlantısı, geri dönüş. Taslak kaydı ile gönderim açılışı ayrı |

İlk kez kurulumda gereksiz alanları gizle. Var olan yapılandırmayı kopyalarken kaynak adını ve taşınmayan hakları göster. Taslağı kesintiden sonra devam ettir. Ekran okuyucular ve yalnız klavye ile işlem, mobil tablo alternatifi, odak dönüşü, düzenlenen alan yanında hata ve sayfa başında hata özeti gerekir. Ortam geçişinde önceki sorguyu iptal et ve geç gelen yanıtı at. Başarısız kayıtta kullanıcı verisini kaybetme. Yükleniyor, henüz kullanım yok, erişim dışı, bağlantı kesildi ve eski veri ayrı görünür.

**Şablonsuz başlangıç.** Şablon sayısının sıfır olması eksik kurulum uyarısı üretmez. Konsolda “Kendi içeriğimi gönder” seçimi alıcı, konu ve gövdeyle açılır. Metin, HTML ve ikisi birlikte seçenekleri aynı gönderim hakkını kullanır. Hazır iletinin isteğe bağlı rapor dili gelişmiş ayarlardadır. Şablon seçici, çeviri dili ve parametreler yalnız “Şablon kullan” ile açılır. Gönderim öncesinde şablon listesi yüklenmesi veya önizleme onayı gerekmez.

**Geliştirici deneyimi.** Bir uygulama için tek kurulum paketi üret. Özel URL, ortam, beklenen kapsam, güven kökü referansı, kimlik edinme yöntemi, gerekli haklar, örnek ortam değişkeni adları, destek bağlantısı ve ilk gönderim adımlarını içerir. Parola, erişim anahtarı, özel sertifika anahtarı ve gerçek alıcı içermez. Bir paketle keşif, gönderimsiz kontrol, önizleme, sentetik gönderim, tekrar, durum ve iptal örnekleri çalışır. Başka ürünün ekibine aktarılacak başlangıç sayfası [genel standart](../../../integrations/README.md) olarak kalır.

[API konsolu](../../../../contracts/openapi.console.overlay.yaml) API sürümüne ve yetkili keşfe göre örnek oluşturur. Form ve JSON aynı veriyi korur. Şablon, parametre, dil, gönderen, zamanlama ve etkin kural değiştikçe örneği güncellemeden önce değişikliği göster. Gizli başlıklar sunucuda tutulur. İstek ve hata örnekleri güvenli değerlerle kopyalanabilir. Geliştirme kutusunda yalnız o kapsamın sentetik postaları sınırlı süreyle tutulur. Gerçek alıcı verisiyle deneme kapalıdır.

## M4e-14 · Bir kurulumda birden çok ürün

Bugünkü [yönetim yayını](../04d-application-access/production.md#imzalı-yönetim-yayını) kapalı taslaklarla çalışır. Hedef topolojide yönetim kurulumu korunur. Ayrı yetkili ürün kurulumları aynı işletim yüzeyinden yönetilir. İlk hedef mevcut kaynaklarla çalışmaktır. Yeni ücretli hizmet ve makine artışı bu planla onaylanmaz.

~~~mermaid
flowchart LR
  Staff[Personel VPN] --> Panel[Panel ve personel servisi]
  Panel --> Plans[Yetkili kurulum ve içerik kararları]
  Plans --> Controller[Kurulum yöneticisi]
  A[Uygulama A] --> Edge[Ürün özel ağı ve TLS geçişi]
  B[Uygulama B] --> Edge
  Edge --> A1[A API, işçi ve olay alıcı]
  Edge --> B1[B API, işçi ve olay alıcı]
  Controller --> A1
  Controller --> B1
  A1 --> Data[(Kapsamlı veriler ve ortak kapasite)]
  B1 --> Data
  Data --> Reports[Yetkili kullanım özetleri]
  Reports --> Panel
~~~

- [Tek kapsamlı üretim planını](../../../../src/platform/plan.ts) koruyarak aynı onaylı imajdan uygulama başına plan ve süreç seti üret. Yeni uygulamayı eklemede kimlik, kapsam, özel ad, ağ bağlantısı, süreç yöneticisi, sertifika, izleme, kuyruk ve sağlık denetimi tek sürümlü işlemle hazırlanır. İlerleme ve başarısız adım görünür. Aynı işlem tekrarlandığında kaynaklar çoğalmaz.
- Özel erişimde ürün ağı personel ve yönetim ağlarından ayrıdır. [Bağlantı standardını](../../../integrations/network.md) her uygulamaya uygula. Uygulama adresi özel DNS ve TLS geçişinde yönlendirir. Yetkiyi istemci sertifikası, anahtar, beklenen kapsam ve geçerli bağ belirler. Ortak ağ geçidi başka uygulamanın hakkını taşımaz. Geçerli hesapta yeni uygulama için ayrı alan adı satın alınmaz.
- Yönetim paneli korumalı yayıncıya yalnız doğrulanmış, yetkili değişiklik iletir. Yönetim servisine sağlayıcı oturumu veya rastgele sistem komutu yetkisi verme. Değişmez üst izinleri kurulum kararı belirler. Dil, içerik veya işletme kotası gibi yetki içindeki değişiklikler için imaj dağıtımı ve tüm süreçleri yeniden başlatma gerekmez.
- [Ürün oturumları](../../../../src/delivery/ses/production.ts), anahtarlar, veritabanı rolleri, olay kaynakları ve işlem izinleri ayrılır. Kapsama özel bağlantı rolünün yalnız kendine atanmış satırları okuyabildiğini doğrula. Personel raporu yetkili kapsamları ayrı okuyup birleştirir. Ortak hesap rezervasyonlarını tek birincil veritabanında atomik tut. Oturum önbelleğini farklı uygulamalar arasında paylaşma.
- Oluşturma durumları taslak → kapalı kurulum → bağlantı kontrolü → kullanıma hazır → etkin şeklindedir. Yalnız gerekli kanıtlarla ilerle. Etkinleştirme, duraklatma, tam durdurma, yeniden yetki ve arşiv ayrı işlemlerdir. Kapalı veya süresi geçmiş bağ gönderime izin vermez. Önceden devredilen zarfların geri bildirimi kapanışta da işlenir.
- Kapsam başına bellek, boşta sorgu sayısı, bağlantı havuzu, sertifika yenileme, işçi sayısı ve günlük büyümesini [yük deneyinde](qualification.md) ölç. Yeni kurulum mevcut hizmet hedefini bozacaksa kullanıcıya ölçümü ve alternatifleri göster. Ürün adedini kaynak kodda sabitleme.

## M4e-15 · Tanı ve müdahale

[Yönetici kullanım raporu](usage.md) ürün ve finans sorularını yanıtlar. [Operasyon ölçümleri](../../../integrations/observability.md) servis sağlığını izler. Keyfi şablon adı, uygulama etiketi, mesaj kimliği ve adresi metrik boyutuna dönüştürme. Şablon kırılımları yetkili kalıcı sorgudan gelir. Sınırlandırılmış neden kodlarıyla kabul, işçi, geri bildirim ve rapor gecikmesini ilişkilendir. Müşteri verisini log, iz ve alarma ekleme.

| Belirti | Panelde görünmesi gereken | Müdahale |
| --- | --- | --- |
| Kabul var, sağlayıcıya çıkmıyor | Vade, kuyruk yaşı, en yakın son zaman, bekleme kaynağı ve etkilenen kapsam | Planlama, isteğe bağlı kota, sağlayıcı kapasitesi, kimlik veya geri bildirim ayrımına göre ilgili ayarı aç |
| Belirli bir dil veya sürüm başarısız | Yayın zamanı, alan yolu, hata sınıfı, seçilen sürüm ve önceki dönem farkı | Yeni kabulü ilgili içerikte kes. Uygun eski sürümü yeni yayınla seç. Sıradaki işleri ayrı değerlendir |
| Geri bildirim durmuş veya sonuç belirsiz | Son sağlıklı olay okuması, açık denemeler, rezervasyon yaşı ve bağlantı durumu | Etkilenen rotayı durdur, kanıtı uzlaştır. İkinci bir devir başlatma |
| Maliyet farklı veya rapor geç | Dönem, tarife sürümü, para birimi, bekleyen ve kesin tutar, fatura düzeltmesi ve veri zamanı | Kesin kaydı karşılaştır. Gecikmiş veri ile gerçek sıfırı ayır. Yetkili raporu yeniden oluştur |
| Bir uygulama diğerlerini bekletiyor | Kapsam başına gecikme, ortak havuz doluluğu ve işçi bekleme nedeni | Adil seçim ve kapasiteyi kontrol et. Yönetici onayıyla ilgili uygulamaya geçici kural uygula |
| Yetkisiz işlem veya durdurma sonrası eski bağlantı | Etkilenen kapsam, erişim nesli ve son güvenilir işlem | İlgili bağı durdur, bağımsız kanaldan haber ver, yeniden açma koşullarını doğrula |

Alarm hedefleri, önem, takvim, tekrar bastırma, eşik ve iyileşme bildirimi yönetilebilir. Kritik uyarı yalnız HodeConnect’e bağlı kalmaz. [Mesaj takibinde](../../../../src/staff/report.ts) rol bazında maskeli durum, deneme, iptal, teslimat ve sonradan düzeltilen kayıt gösterilir. Çözüm ekibi olayın kaynağını içerik açmadan bulabilmeli.

**Kanıt ve geri dönüş.** [Portal](../04c-platform/experience.md), [erişim testleri](../../../../test/private.test.ts), [personel HTTP](../../../../test/staff-http.test.ts) ve [gözlemlenebilirlik](../../../../test/observability.test.ts) T63, T69, T74–76 ve T83–85 ile genişletilir. Hatalı kapsamın kurulumunu durdur. Sağlıklı ürünlerin dinleyicilerini, mevcut paneli ve geri bildirim yolunu koru. Kayıtlı son güvenilir kararı yeni sürümle doğrula.
