# Kurulum, geliştirme ve günlük işletim

**M4f · 27 Aralık 2026.** [Güncel ürün kurulumu](../../../runbooks/product-release.md) imzalı ağ ve kapsam envanteriyle yönetim çıktısına ayrı ürün girişini ekler. Önceki tek ürün bloğunu eşzamanlı çalıştırmayın.

> **27 Aralık 2026 · Tasarım ve uygulama geçmişi.** Bağlantı için [güncel REST v2 rehberini](../../../integrations/v2.md) kullanın. Önceki uyumluluk hedefleri ve deneyler etkin ürün yolları değildir.

**M4e-13…15 · Tasarım.** [Faz](README.md) · [Yönetici kullanım ve kota ekranları](usage.md) · [Şablon yönetimi](content.md) · [Saha sınırı](qualification.md)

Bu kayıt tasarım hedeflerini ve alttaki uygulama sonuçlarını birlikte tutar. Kullanım için [güncel sözleşme](../../../integrations/v2.md) ve [yerel kanıtlar](qualification.md#yerel-sonuçlar) esas alınır.

## M4e-13 · Aynı panelde kurulum

[Mevcut Uygulamalar bölümünü](../../../../staff/applications.js) genişlet. Kapsam, ortam, erişim durumu ve son veri zamanı her ekranda görünür. Ana menüdeki **Kullanım** karşılaştırmayı açar. Uygulama ayrıntısında **Genel bakış, Bağlantı, Göndericiler, İçerik, Teslimat, Kullanım, Kotalar, Geçmiş** bulunur. Özet ve düzenleme aynı kural kaynağını okur.

| Adım | Kullanıcıya ilk gösterilen | İhtiyaç halinde |
| --- | --- | --- |
| Uygulama | Ad, proje, ortam, sahip, amaç. Yeni uygulama veya var olan ayarlardan kopyalama | Teknik kimlik, yedek sorumlu, veri sınıfı. Kopyalamada tüm canlı haklar, adres izinleri ve sırlar temizlenir |
| Gönderim | Doğrulanmış gönderen, hazır metin veya HTML ile ilk gönderim | Yönetilen şablon, yanıt profili, alternatif adres, görünür grup, dosya, planlama ve teslimat sınıfı |
| Kullanım | “Kota yok · Kullanım izleniyor” ve varsa ortak kurallar | Yalnız uyar, sınır uygula, geçerli kural penceresini kontrol et, etkin saatler, bildirim hedefi |
| Bağlantı | Yetkili işlemler, kapsam, bağlantı profili, eksik ön koşullar, gönderimsiz test | Sertifika yenileme, anahtar değişimi, sağlayıcı uygunluğu ve rota geçmişi |
| İnceleme | Değişiklik özeti, etkilenecek işler ve bir sonraki işlem | Kimin yapabileceği, engelin nedeni, düzeltme bağlantısı, geri dönüş. Taslak kaydı ile gönderim açılışı ayrı |

İlk kez kurulumda gereksiz alanları gizle. Var olan yapılandırmayı kopyalarken kaynak adını ve taşınmayan hakları göster. Taslağı kesintiden sonra devam ettir. Ekran okuyucular ve yalnız klavye ile işlem, mobil tablo alternatifi, odak dönüşü, düzenlenen alan yanında hata ve sayfa başında hata özeti gerekir. Ortam geçişinde önceki sorguyu iptal et ve geç gelen yanıtı at. Başarısız kayıtta kullanıcı verisini kaybetme. Yükleniyor, henüz kullanım yok, erişim dışı, bağlantı kesildi ve eski veri ayrı görünür.

**Şablonsuz başlangıç.** Şablon sayısının sıfır olması eksik kurulum uyarısı üretmez. Konsolda “Kendi içeriğimi gönder” seçimi alıcı, konu ve gövdeyle açılır. Metin, HTML ve ikisi birlikte seçenekleri aynı gönderim hakkını kullanır. Hazır iletinin isteğe bağlı rapor dili gelişmiş ayarlardadır. Şablon seçici, çeviri dili ve parametreler yalnız “Şablon kullan” ile açılır. Gönderim öncesinde şablon listesi yüklenmesi veya önizleme onayı gerekmez.

**Geliştirici deneyimi.** Bir uygulama için tek kurulum paketi üret. Özel URL, ortam, beklenen kapsam, güven kökü referansı, kimlik edinme yöntemi, gerekli haklar, örnek ortam değişkeni adları, destek bağlantısı ve ilk gönderim adımlarını içerir. Parola, erişim anahtarı, özel sertifika anahtarı ve gerçek alıcı içermez. Bir paketle keşif, gönderimsiz kontrol, önizleme, sentetik gönderim, tekrar, durum ve iptal örnekleri çalışır. Başka ürünün ekibine aktarılacak başlangıç sayfası [genel standart](../../../integrations/README.md) olarak kalır.

[API konsolu](../../../../contracts/v2.console.json) API sürümüne ve yetkili keşfe göre örnek oluşturur. Form ve JSON aynı veriyi korur. Şablon, parametre, dil, gönderen, zamanlama ve etkin kural değiştikçe örneği güncellemeden önce değişikliği göster. Gizli başlıklar sunucuda tutulur. İstek ve hata örnekleri güvenli değerlerle kopyalanabilir. Geliştirme kutusunda yalnız o kapsamın sentetik postaları sınırlı süreyle tutulur. Gerçek alıcı verisiyle deneme kapalıdır.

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

## M4e-13, M4e-14 ve M4e-15 · Uygulama kaydı

26 Aralık 2026 · Portal ve platform · `1a157dd` sonrası. [Stüdyo](../../../../staff/studio.js), [uygulama sihirbazı](../../../../staff/applications.js), [yetkili komutlar](../../../../src/staff/work.ts) ve [tarayıcı senaryoları](../../../../scripts/portal-check.mjs). `pnpm demo:portal` ile yerel yönetici bağlamında **E-posta stüdyosu** seçilir. Örnek adresler ve geçici anahtarlar kullanılır. Kaydedilmiş kural, deneme makbuzu ve yayın geçmişi farklı kaynaklardır. İstek kutusu geçici olarak tarayıcı belleğindedir. Gerçek teslim kanıtı için mesaj takibini kullanın. Konsol yalnız v2 ürün işlemlerini sunar. [İşletim standardı](../../../integrations/v2.md).

### Ayrı ürün süreçlerinin ana makine planı

1. Yerel `pnpm build` sonrasında [plan derleyicisine](../../../../scripts/fleet.mjs) sistem sahibi tarafından okunabilen iki korumalı JSON dosyası verin. `node scripts/fleet.mjs <kurulumlar> <bağımsız-kimlikler>` yalnız inceleme çıktısı üretir. Giriş ilk dosyada her satırı `{plan,registry,peer,port,metrics}` olan dizi, ikinci dosyada aynı sıradaki bağımsız `{identity,peer,port,metrics}` kayıtlarıdır. `identity` değişmemiş [makine kimliğidir](../../../../src/platform/plan.ts). `metrics` her süreç için ayrı bir yerel port taşır, `api` ve `worker` zorunludur, `intake` yalnız SES içindir. Registry bir elemanlı dizi, peer ürün VPN adresi, port yalnız yerel dinleyici portudur. Kurulumun kendi kimlik gözlemini üretmesine izin vermeyin.
2. [Derleyici](../../../../src/platform/fleet.ts) tek ortam, proje, imaj, bölge ve ortak kapsamlı veri katmanında ayrı ürün planlarının kimlik, yetki, alan adı ve port çakışmalarını denetler. Farklı sağlayıcı kuyrukları ve uyumlu ortak kapasite gerekir. TLS geçişi yalnız eşleşen ürün IP adresi ve SNI ile yerel API’ye gider. Uygulama ayrıca sertifika ve anahtarı doğrular. Yönetim yayını bu ürün listesinden ayrı kalır.
3. Plan çıktısında özel DNS, ağ geçidi ve süreç eşlemesini denetleyin. Her ürün için VPN eşini, /32 kaynak iznini, özel DNS kaydını, sertifikayı, ayrı yetkili kimlikleri, metrik dinleyicilerini ve hizmet birimlerini eşleştirin. Mevcut tek eşli güvenlik duvarı şablonunu denetimsiz genişletmeyin. Yetkili yayında HAProxy doğrulaması ve erişim sınaması tamamlanmadan etkinleştirmeyin. Bu değişiklik canlı yapılandırma uygulamaz.
4. [Üç ürün, kararlı sürüm ve çakışma](../../../../test/platform.test.ts) deneyi sentetiktir. Yeni bağlantı açılmadan önce yedek ve erişim geri dönüşü sınanmalıdır. Geri dönüşte önce o kapsamın yeni kabulünü durdurun, bekleyen işlemleri uzlaştırın, eski onaylı yönlendirmeye dönün. Eski teslimat kanıtı alıcısını koruyun. Ürünler arası yük, gerçek DNS ve ağ geçidi uygunluğu sahada açık kalır.

M4e-13 · Yerel Chromium ile 320, 390 ve 1024 pikselde stüdyo ve kullanım akışı, ayrıcalık ve rol değişimleri, eski v1 sihirbazı ve yeni kotasız taslak `pnpm test:portal` ile geçti. `pnpm verify` 249 servis ve 7 ek testle geçti.

**26 Aralık 2026 · M4e-13.** İlk inceleme sonrasında çeviri düzenleme, rol denetimi ve saat dilimi ayrımı güçlendirildi. `98fec7d` sonrasında [rol ve kapsam](../../../../test/studio.test.ts), [rapor doğruluğu](../../../../test/usage.test.ts) ve [çeviri ekleme](../../../../scripts/portal-check.mjs) sınandı. Eski personel sunucusu desteklemediği komutları reddeder. Editör yalnız geliştirmede şablon kullanımını görür. Yönetilen içerik, yetişmeyen dil değişikliği ve bozuk tanımlar karşısında son geçerli taslağı korur. Tarayıcıda saat dilimi ve sürüm filtreleri ayrıdır. Yerel TR/EN, altı rol ve HTTPS deneyi geçti. Canlı yetki veya anahtar değişmedi.

**26 Aralık 2026 · M4e-15.** İkinci inceleme sonucunda ürün bağlantısı, alıcı takibi ve dönem raporu düzeltildi. `e5511d9` sonrası [uygulama planının](../../../../src/platform/fleet.ts) çıktısını `infra/host/haproxy.cfg` içindeki ürün bloğuna uygulamadan önce her iki kayıt, ayrı metrik portları ve üretilen revizyon eşleştirilir. Tam yapılandırmayı hedef ortamda doğrulayın. [Kullanım](../../../../staff/usage.js) ekranında 40 satırlık sayfalama, filtrelenmiş CSV ve kural düzenlemeleri, [deneme kutusunda](../../../../staff/studio.js) alıcı durumu yenilemesi sınanır. `pnpm bench:browser` ile geliştirme portalında TR/EN üç genişlik ve iki başlangıç biçiminde 30’ar gözlemde en yüksek p75 LCP 1432 ms, CLS 0,044 altında ve etkileşim 16 ms oldu. `pnpm bench:portal` 1000 uygulama okumasında p95 98,3 ms ve 1000 personel okumasında p95 15,3 ms altında kaldı. Bunlar rapor sorgusu veya gerçek kullanıcı ölçümü değildir.

**26 Aralık 2026 · M4e-15 · T76.** Yerel [işçi ölçümü](../../../../src/observability/diagnostics.ts) son 15 dakikada başarısız olan yönetilen v2 zarfını [kapsam uyarısına](../../../../observability/prometheus/rules.yml) dönüştürür. Gönderen, dil, şablon ve kullanıcı verileri metrik etiketi olmaz. Uyarı sahipleri [sürüm kırılımını](../../../runbooks/observability.md#templatefailure) inceleyebilir. [Kuralların testi](../../../../observability/prometheus/rules.test.yml) eksik ve bayat ölçümü, [işçi ve panel testi](../../../../test/usage.test.ts) doğrudan zarf, yönetilen zarf ve diğer uygulama ayrımını kapsar. Mevcut paneller ve defter mutabakatı korunur. Hatalı ölçümü geri almak için uyumlu sunucuyu koruyun ve yalnız yeni alarm kuralını geri alın. Bağımsız alarm teslimi üretimde ayrıca doğrulanmalıdır.
