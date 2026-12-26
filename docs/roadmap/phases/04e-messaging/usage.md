# Kullanım raporları ve isteğe bağlı kotalar

**M4e-11 ve M4e-12 · 26 Aralık 2026 · Tasarım ve yerel uygulama.** [Faz](README.md) · [T79–82](../../acceptance.md#m4e-plan) · [Kabul ve teslimat](delivery.md) · [Operasyon](experience.md)

Bu kayıt tasarım hedeflerini ve alttaki uygulama sonuçlarını birlikte tutar. Kullanım için [güncel sözleşme](../../../integrations/v2.md) ve [yerel kanıtlar](qualification.md#yerel-sonuçlar) esas alınır.

**Yönetici ilk gün hiçbir kota girmeden kullanım görebilir.** Her yeni uygulama ve şablonda işletme kotası kapalı başlar. Sayaç toplama, alarm verme ve gönderimi sınırlama ayrı işlevlerdir. Uygulamayı devreye almak için zorunlu saniyelik, günlük, aylık, kişi başı veya maliyet kotası yoktur. Kuralın kapalı olması gönderme izni vermez.

**Tasarım kuralı.** Hacim, bütçe, alıcı sıklığı, dönem veya uyarı yüzdesi için üretim kodu, SQL, form ve başlangıç verisine sabit iş limiti eklenmez. Yönetici kota açmadan taslağı kaydedebilir ve diğer koşulları karşılayan ürünü etkinleştirebilir. Kural tanımlamak, değiştirmek ve kaldırmak için dosya, komut satırı, yeniden başlatma veya uygulama yayını gerekmez. Kimlik ve teslimat kontrollerini geçen gönderim sırf kural tanımlı olmadığı için bekletilemez.

## Mevcut sürümün sınırları

[Çalışan rapor](../../../integrations/v2.md#raporu-yorumlama) saat, gün, hafta ve ay sunar. Önceki dönemi ayrı sorgulayın. Dakika gruplaması, otomatik dönem karşılaştırması, önceden özetlenmiş uzun dönemler ve birden çok uygulamaya yayılan işletme kotası tasarım hedefidir. Ortak sağlayıcı kapasitesi bağımsız bir güvenlik kontrolüdür. Aşağıdaki hedefleri mevcut işlev saymayın. Aynı kapsamdaki kuralları yönetici seçer. Zaman ve eşik anlamı için [uygulama kaydını](#m4e-11--uygulama-kaydı) izleyin.

## Bugünkü bağımlılıkları kaldırma

| Bugünkü davranış | Uygulamada değişecek bölüm |
| --- | --- |
| [Panel](../../../../staff/applications.js) başlangıç sayıları atıyor. [Personel servisi](../../../../src/staff/applications.ts), [teklif](../../../../src/access/proposal.ts) ve [kurulum planı](../../../../src/platform/plan.ts) üst sınırları taşıyor | Yeni kayıttan zorunlu rakamları çıkar. Sihirbaz, düzenleme, imzalanan içerik, karşılaştırma, içe aktarma, OpenAPI ve komut satırında aynı açık modu kullan |
| [Kayıt](../../../../src/access/registry.ts) ve [kabul](../../../../src/storage/admission.ts) dakika ve alıcı/saat alanlarını dayatıyor. [Sorgu](../../../../src/storage/limits.ts) bu rakamlarla çalışıyor | Kural yoksa işletme kotası için sorgu, geçersiz alıcı hatası veya sanal dev sayı üretme. Ortak ölçüm kaydı her modda yazılır |
| [Kapasite](../../../../src/access/capacity.ts), [devir](../../../../src/storage/dispatch.ts), [009](../../../../db/009.sql) ve [011](../../../../db/011.sql) etkin rolü, yeniden açmayı ve harcamayı sayısal değerlere bağlıyor | Yetki geçerliliğini aylık rakamdan ayır. Sağlayıcı kapasitesini, işletme kuralını ve denetlenebilir maliyet defterini bağımsız değerlendir. SQL işlevlerini ileri geçişle güncelle |
| [Bugünkü rapor](../../../../src/staff/report.ts) tek kapsamda UTC 1, 7 veya 30 günlük kabul grubunu ve ayrı maliyet penceresini hesaplıyor. [Rapor rolü](../../../../db/reports.sql) mesajın şablon bağlarını okuyamıyor | İzinli özet görünümü, yeni personel sözleşmesi ve zaman serisi ekle. Alan izinlerini açıkça geçir. Gövde, serbest metin ve alıcı bilgisi rapor rolüne açılmaz |

Eski v1 uygulamalarının açık limitlerini kayıtlı kaynağıyla göster. Kullanıcı kararı olmadan eski kısıtları kaldırma. v1 keşfi sayısal alanları zorunlu tuttuğu için sınırsız bir değeri büyük bir sayıyla taklit etme. Geçiş ekranında v1 uyumluluk koşulunu ve v2’ye taşınacak istemcileri göster. v2 kullanan yeni kapsam v1 alanlarını doldurmaz. Geçişte iki API’nin ortak maliyeti, kısıtları ve sayaçları tek kapsamda tutulur. Son v1 yazıcısı kapatıldığında admin eski sayısal kuralları da kaldırabilir. Eski kayıtların okunması ve özgün kabulün sorgulanması sürer.

## M4e-11 · Kural ne zaman devreye girer?

| Mod | Panel | Etki |
| --- | --- | --- |
| Kapalı | “Kota yok” ve gerçekleşen kullanım. İlerleme yüzdesi ve geri sayım yok | Hacim veya tutar nedeniyle ret ya da bekletme üretilmez |
| Yalnız uyar | Ölçü, eşik, dönem, bildirim hedefi, alındı ve tekrar durumu | Eşik geçişinde bildirim. Gönderim sürer. Alarm servisi kesintisi gönderimi engellemez |
| Uygula | Aynı alanlara ek olarak sınır, geçerlilik, etki ve bir sonraki açılış | Yalnız seçilen ölçüde ve kapsamda uygulanır. İstenirse eşik uyarılarıyla birlikte çalışır |

- **Kapsam** uygulama ve ortamdır. Yönetici dilerse proje veya kurum ortak havuzu, şablon ailesi, belirli sürüm, doğrudan içerik, gönderici, teslimat sınıfı veya alıcı sıklığı seçer. Aile limiti her yeni sürümü kapsar. Aynı isimli diğer uygulama etkilenmez. Paylaşılan kural yalnız onu yönetme yetkisi olan kişinin açık seçimiyle eklenir. Etkin kuralların her birini ve hangi düzeyden geldiğini göster. Yerel kapatma ortak kuralı silemez.
- **Ölçü** kabul edilen alıcı, sağlayıcıya gönderilen alıcı veya tahmini maliyettir. Her birinin sayım anı farklıdır. Ölçü birimi her zaman, para birimi yalnız maliyet kuralında zorunludur. Uygulama API’sinin HTTP çağrı adedi ayrı izlenir. Farklı para birimleri toplanmaz. Maliyet tahmininin dış fatura üzerinde garanti sağlamadığını arayüzde belirt.
- **Zaman** yönetici tarafından seçilir. Kayan son N saniye, dakika, saat veya gün ile belirtilen saat dilimindeki takvim günü, haftası veya ayı farklı seçeneklerdir. Tek seferlik başlangıç/bitiş ve tekrarlayan etkin saatler tanımlanabilir. Gece yarısı geçişi ve yaz saati örneğini kaydetmeden göster. Kural etkinlik takvimi ile kullanım sayım penceresini ayır. Saatlerin tekrarı iki fiziksel aralığı da kapsar, atlanan yerel saat için sahte süre ekleme.
- **Sürüm** kapsam, ölçü, eşik, zaman, etki, başlangıç, isteğe bağlı son tarih, kural sahibi ve açıklamayı saklar. Kapalı olmak ayrı bir değerdir. Sıfır, eksik kayıt, süresi geçmiş karar ve bozuk politika farklı durumlardır. Bilinmeyen yetkiyi kotasız yorumlama. Geçerli kapalı politika için kota altyapısındaki sorgu hatasını gönderim koşuluna dönüştürme.
- **Etkinleştirme** öncesi aynı pencerede gerçekleşmiş kullanım dahil edilir. Özet yeterli değilse doğru sayaç yeniden kurulana kadar uygulama modunu açma. Kuralı düzenlemek, kapatıp açmak veya sunucuyu başlatmak sayacı sıfırlamaz. Mevcut kullanımdan düşük bir limit eski işleri iptal etmez. Etkilenecek yeni işlem ve bekleyen iş sayısını göster. Kapanış veya artırma sonrası sırayı adil çöz.

### Sayım ve eşzamanlılık

1. Önce kimliği, kapsamı ve aynı niyetin daha önce kabul edilip edilmediğini doğrula. Tekrar, önizleme, bağlantı testi, hatalı istek ve geri alınmış işlem yeni kullanım yazmaz. Gerçek test iletisi gönderildiyse işaretli olarak gerçek kapasite ve maliyete dahildir.
2. Kabul kuralında tüm To, CC ve BCC kayıtları aynı işlemde yer bulur veya hiçbiri kabul edilmez. Sonradan engellenen, iptal edilen veya süresi geçen bir kaydın ilk kabulü tarihçede kalır. Açılma zamanı biliniyorsa geçici aşımda `429`, `Retry-After` ve kararlı neden kodu döner. Bir isteğin kendisi dönem kotasından büyükse tekrar döngüsü oluşturma, `422` ve düzeltme yolunu döndür.
3. Gönderim ve maliyet kuralında vadesi gelen her zarf için aynı veritabanı işleminde ilgili kuralları ve sağlayıcı kapasitesini sabit sırayla kilitle. Güncel sürümü kontrol et, tahmini maliyetle ve bir alıcıyla yer ayır. Sınır doluysa ilgili zarf bekler. Son tarih dolunca `expired` olur. Sağlayıcıya ulaşmadan kesin biçimde duran iş veya kesin ret rezervasyonu serbest bırakır. Sağlayıcı kabulü bir kez kesinleşir. Belirsiz deneme incelemeye kadar yer tutar. Gecikmiş kanıt özgün denemenin dönemine yazılır. Sağlayıcı hız sayacı başarısız ağ denemesini de hesaba katabilir. Tutarı tek başına bütün dönem bütçesini geçen bir zarf kalıcı olarak beklememeli. Kabulde biliniyorsa düzeltilebilir hata, sonradan değişmişse operatör kararı ve son geçerlilik görünür.
4. Birden fazla işçi veya anahtar aynı kapsamı paylaşır. Süre ve dönem hesabında veritabanı saati kullanılır. Bekleyen rezervasyonlar dönem değişiminde kaybolmaz, iki kez borç yazılmaz. Kalıcı sayaç ve maliyet kaydı yetkilidir. Gecikmeli panel özeti, Prometheus ve tarayıcı kararı gönderimi engelleyemez.
5. Uygulama kotası kapalıyken dahi sağlayıcının canlı hızı, alıcı engeli, kaynak doygunluğu ve onaylı deneme penceresi çalışır. Kapasite doluysa uygun işi beklet ve nedenini göster. [HTTP trafik korumasını](../../../../src/api/traffic.ts) ayrı operasyon ayarı olarak yönet. Bunu gizli bir iş kotasına dönüştürme. [SES kotaları](https://docs.aws.amazon.com/ses/latest/dg/quotas.html) hesap ve bölgeye göre doğrulanır. Bu bilgi son okunma zamanı ve kaynağıyla ayrı kapasite kartında yer alır. Sağlayıcı değerini her uygulamaya ayrı ayrı tanımlayarak ortak kapasiteyi çoğaltma.

### Panelden kural oluşturma

1. İlgili uygulama ve ortamda **Kotalar → Kural ekle** seçilir. Kapsamı, ölçüyü, süreyi ve modu yönetici belirler. Yalnız uyarı seçildiğinde durdurma ayarı gösterilmez. Kota tanımı olmayan uygulamada sayısal alan doldurmak gerekmez.
2. **Geçmişte dene** seçilen dönemde kaç zarfın hangi saatte etkileneceğini ve ilk aşım anını gösterir. Tahmini sonuç, tarihsel verinin kapsadığı aralık ve modelin varsayımları ayrıca gösterilir. Daha önce reddedilmiş bir isteğin teslim edileceği varsayılmaz. Prova bildirim, rezervasyon veya gerçek durdurma oluşturmaz.
3. **Uygula** önce bekleyenler ve etkilenmeyecek diğer uygulamalarla birlikte değişiklik özetini gösterir. Kaydetme sonrası yönetici yeni sürümün hangi süreçlerde etkin olduğunu görür. Yarım kalmış bir değişiklik başarılı gösterilmez.
4. Yönetici kuralı durdurabilir, düzenleyebilir, ileri tarihli bitirebilir veya kaldırabilir. Önceki kullanım ve karar geçmişi korunur. Uyarı eşiği, hedefi, aynı dönem için tekrar davranışı ve iyileşme bildirimi değiştirilebilir. Bir kuralın süresi dolunca diğer kurallar bağımsız çalışır.

**Yönetici örneği.** Bir uygulamanın tüm iletilerini izle. Tek bir şablonda son bir saatte 500 gönderimi aşınca uyar. Sonra yalnız o şablon için takvim gününde 2.000 sağlayıcı kabulü sınırı seç. Gönderim sayacı 1.999 iken iki işçi aynı anda gelirse yalnız bir yer ayrılır. Diğer zarfın bekleme nedeni görünür. Kabulü doğrulanan zarf üst sınırı doldurur. Kesin ret olursa boşalan yer tekrar kullanılabilir. Kural kapatılınca geçerliliği sürenler tekrar değerlendirilir. Bu sayılar test verisidir, uygulama varsayılanı değildir.

## M4e-12 · Yönetici paneli

**Kullanım** tüm yetkili uygulamaların karşılaştırmasını açar. **Uygulamalar → Uygulama → Kullanım** aynı görünümü ilgili kapsama süzer. **Şablonlar → Şablon → Kullanım** aile ve sürüm ayrımını açar. **Kotalar** sekmesi grafikte seçilen kapsamla başlar. Grafik dönemi bir kurala kendiliğinden dönüşmez.

| Görünüm | Kullanıcının cevaplayacağı soru | İşlem |
| --- | --- | --- |
| Özet ve eğilim | Hangi saatte hangi uygulama kaç e-posta gönderdi? | Bugün, son 24 saat, hafta, ay veya özel başlangıç ve bitiş. Saat dilimi, dakika, saat, gün, hafta, ay kırılımı ve önceki eş dönemle karşılaştırma |
| Uygulama tablosu | Hacim ve hatalar nereden geliyor? | Organizasyon, proje, uygulama ve ortam. Niyet, alıcı, gönderilen, teslim, geri dönüş, belirsiz, geciken, iptal, bekleyen ve maliyet. Sıralama ve alt detaya geçiş |
| Şablon tablosu | Hangi şablonun hangi sürümü kullanılmış? | Aile → sözleşme → içerik sürümü → gerçekleşen dil. Gönderici, sınıf, rota ve alıcı rolü filtresi. Doğrudan içerik, arşivlenmiş şablon ve eksik geçmiş ayrı. Hazır postada dil belirtilmediyse “Belirtilmedi” göster. Gövdeyi inceleyerek şablon veya dil tahmin etme |
| Zaman çizelgesi | Seçilen aralıkta ne oldu? | Grafikten aralığı seç, alttaki erişilebilir tabloyu güncelle. Yetkiliyse maskeli mesaj takibine git. Geri dönünce filtreler korunsun |
| Kural ve uyarılar | Sınır gerekli mi, devredeyse ilk kim etkilenecek? | Mevcut, bekleyen, kalan, dönem sonu, uyarı, etkilenebilecek işler, son değişiklik ve kaynak. Geçmiş dönemde dene, farkı incele, şimdi veya ileri tarihte uygula, kapat veya önceki kuralı yeni sürümle geri getir |

### Örnek ekran sonucu

**Soru** · 1–7 Şubat 2027 arasında hangi uygulama hangi şablondan kaç ileti gönderdi? Örnek seçimde saat dilimi `Europe/Istanbul`, zaman sütunu sağlayıcıya devir, kırılım gün, bitiş 8 Şubat 00.00 hariçtir. Aşağıdaki sentetik değerler seçilen dönemde sağlayıcı tarafından kabul edilmiş alıcıların son kontrol anındaki teslim kanıtlarını gösterir.

| Uygulama | Şablon | İçerik sürümü | Gönderilen | Teslim kanıtı | Kural |
| --- | --- | --- | ---: | ---: | --- |
| A | Rapor hazır | 2 | 120 | 118 | Yok |
| A | Rapor hazır | 3 | 80 | 80 | Yok |
| A | Doğrudan içerik | — | 25 | 24 | Yok |
| B | Rapor hazır | 1 | 40 | 39 | Yalnız uyarı |
| **Toplam** | | | **265** | **261** | |

A uygulamasında aile toplamı 200, tüm gönderimler 225 olmalı. B uygulamasındaki aynı ad ayrı tutulmalı. Teslim kanıtı gelmeyen dört zarf otomatik olarak başarısız sayılmaz. Yönetici bir hücreyi seçince saatlik dağılımı, aynı seçimle mesaj durumlarını ve yetkisi varsa maliyeti görür.

**Örnek sayım.** Tek istekte bir asıl, bir CC ve bir BCC var. İstek aynı anahtarla tekrarlandı. İki zarfı sağlayıcı kabul etti, biri engellendi. Kabul edilenlerden birine teslim kanıtı geldi. Panel 1 niyet, 3 kayıt, 2 gönderilen, 1 teslim, 1 engellenen ve 1 teslimat sonucu bekleyen gösterir. İstek ve kopya sayıları toplanarak yeni bir gönderim toplamı oluşturulmaz.

### Raporun ölçüm sözleşmesi

- Varsayılan **Gönderilen** doğrulanmış sağlayıcı kabulü olan tekil alıcı zarfıdır. İlk doğrulanmış denemenin devir zamanı kullanılır. **Deneme** tüm sağlayıcı çağrılarını ayrı gösterir. Kabulü kanıtlanmayanları başarılı sayma. **Teslim** alıcı posta sunucusunun kabul kanıtıdır. Gelen kutusu veya okuma bilgisi olarak gösterme. Daha sonra şikâyet gelirse teslim olayı kaybolmaz, son durum şikâyet olur.
- **Dönemdeki hareket** ölçüyü kendi zamanına göre gruplar. Kabul zamanı, gerçek devir denemesinin zamanı ve geri bildirim olay zamanı ayırt edilir. **Grubun sonucu** seçilen aralıkta HodeConnect’e kabul edilen veya sağlayıcıya gönderilen zarfların son bilinen sonuçlarını gösterir. Hangi başlangıç olayının kullanıldığı başlıkta sürekli görünür. Her iki görünümde tekil niyet toplamını temel kayıtlardan hesapla. Aynı niyetin farklı saatlerde ilerleyen zarflarını toplarken niyet sayısını iki kez artırma. Teslim oranı aynı grubun doğrulanmış teslim sayısı / sağlayıcı kabul sayısıdır. Payda boşsa “hesaplanamıyor”. Zamanı bilinmeyen veya çelişkili kanıtı ayrı göster. Toplanamayacak olay oranlarını üst üste yığma.
- Sorgu aralığı başlangıç dahil, bitiş hariçtir. İstemci IANA saat dilimini seçer, API UTC sınırlarını ve dilimi döner. Yaz saati geçişinde aynı görünen saatleri UTC farkıyla ayır. Tamamlanmamış son aralığı ve verinin son güncellenme anını işaretle. Sentetik veriyi gerçek trafikten ayrı tut.
- Değişmez kapsam, gönderici, şablon ve sürüm kimliklerini kabulde sakla. Dönem özetini kalıcı olaylardan tekilleştirerek üret. Geç gelen olay ilk dönemi düzeltir. Günü yeniden hesaplamak sonucu değiştirmez. Olay ve mesaj temizlenmeden önce gerekli sayısal geçmişi ayır. Geri yükleme sonrasında tekilleştirme ve düzeltme konumunu uzlaştır. Geçmişi eksik bir sürümü güncel şablona yazma.
- İzinli zaman aralığını veri saklama politikası belirler. Kullanıcıya en eski mevcut tarihi, eksik aralığı ve yükleme hatasını göster. Tam doğrulukta olmayan saatleri günü bölerek tahmin etme. Ayrıntılı verinin süresi dolmuşsa uygun çözünürlüğü sun. Dönem özeti, düzeltme kayıtları ve dışa aktarımlar için ayrı imha takvimi M0-03’e kaydedilir.
- [Personel API’sinde](../../../../contracts/staff.openapi.json) `usage` toplamı, zaman serisini ve kırılımı birlikte döndürür. Dışa aktarma aynı işlemde `export: true` gerektirir. `simulate` ve `quota` sırasıyla etki hesaplar ve yeni sürüm yazar.
- Admin kendi yetkili uygulamalarının tamamını karşılaştırabilir ve değiştirebilir. Finans maliyetleri, operasyon kuyruk ve teslimatı, editör kendi şablon kullanımını, destek yetkili olduğu mesajı görür. Rapor izni ileti gövdesini veya yetki dışındaki kapsamların toplamını açmaz. Yöneticiye rutin kural değişikliği için ek çalışan onayı gerekmez. Değişiklikte kapsam, sürüm, etki, kim, ne zaman ve gerekçe görünür. Eşzamanlı değişiklikte farkı getir.

**Doğrulama.** [Personel](../../../../test/staff.test.ts), [HTTP](../../../../test/staff-http.test.ts), [maliyet](../../../../test/accounting.test.ts), [erişim](../../../../test/private.test.ts) ve [portal](../../../engineering/experience.md) deneylerine T79–82 eklenir. Politika hizmeti, rapor işçisi, panel ve veri geçişi ayrı kesilir. Karar doğru kalmalı. Hatalı kuralı denetlenmiş yeni sürümle geri al, hatalı raporu veri tazeliği uyarısıyla sınırla ve kalıcı kayıttan yeniden oluştur. Gönderim ve geri bildirim geçmişini silme.

## M4e-11 · Uygulama kaydı

26 Aralık 2026 · [Kural motoru](../../../../src/messaging/quota.ts) uygulama kilidi altında kabul ve rezervasyon anını ayırır. [Eşzamanlı kabul](../../../../test/messaging.test.ts) tek kalan yerde ikinci yazarı durdurdu. Kural yoksa bu işletme sınırı uygulanmaz. İlk doğrulama yerel PostgreSQL, üretim ve ortak havuz ölçümü ayrıca değerlendirilir. Eski kuralı silmeden yeni revizyonda kapatın. [Kapasite muhasebesi](../../../../db/012.sql) aynı göndericinin adres özetine ve kayıtlı sınıfa göre ilerler.

**26 Aralık 2026 · M4e-11.** İkinci turda bloke işlerin ardında ilerleme, etkin saatler ve v2 gönderici uygunluğu düzeltildi. `621c617` sonrasında [kota](../../../../src/messaging/quota.ts), [devir](../../../../src/storage/dispatch.ts), [sağlayıcı profili](../../../../src/delivery/ses/profile.ts), [metrikler](../../../../src/observability/metrics.ts), [deneyler](../../../../test/v2quota.test.ts) ve [ayrı roller](../../../../test/messaging-roles.test.ts) yeniden incelendi. 16 engelli seçimden sonra sonraki tur kayıt sırasından devam eder, canlı kararlar tekrar denetlenir. İşçiyi yeniden başlatmak yalnız bu sıralama bilgisini sıfırlar. Geri dönüşte mevcut kararları ve finans defterini koruyun. Yeni kimliklerin canlı sağlayıcı uygunluğu ayrı bir saha kanıtıdır.

M4e-11 · Tam koşu 247 servis ve 7 ek testle geçti. Sürekli geçerli bir bütçeye tek başına sığmayan zarf için kabul öncesi 422 testi eklendi. Kabulden sonra daraltılan bütçe yalnız ilgili işleri bekletir.

## M4e-12 · Uygulama kaydı

26 Aralık 2026 · Panel ve veri · `1a157dd` sonrası. [Ölçüm ve kural işlemleri](../../../../src/staff/usage.ts), [panel](../../../../staff/usage.js), [komut sözleşmesi](../../../../contracts/staff.openapi.json) ve [bağımsız veri rolleri](../../../../test/usage.test.ts). Dönem başlangıcı dahil, bitişi hariç. İlk kayıt zamanına göre grup, ilk sağlayıcı kabulüne göre grup ve hareket bazlı rapor sunulur. Olay zamanı eksikse hareket uydurulmaz. Son durum ve eksik kanıt ilgili grubun sonucunda incelenir. Alıcı başına kuralın zirve değeri dışında hiçbir hedef bilgisi raporlama kullanıcısına açılmaz. Eski v1 kayıtları için kesin niyet kimliği olmadığından niyet sayacı v2 olarak etiketlenir. Tarih aralığı en çok 32 gün, ayrıntı saklama garantisi 30 gün. Eksik sonuç ve yüksek boyut açıkça gösterilir.

Kural geçmişi yalnız yöneticiye görünür. Sürüm çakışması 409 döner. Yalnız uyarı ulaşımı engellemez. Kuralı geri almak için mevcut kuralları okuyun, ilgili kuralı kaldırıp yeni sürüm yazın. Önceki dönem ve defter korunur. `pnpm test:console`, `pnpm test:staff`, `pnpm observe:rules` ve ayrı rollü sentetik PostgreSQL testi geçti. Hedef yük ve veri saklama kararı açık.
