# Mevcut kısıtlar, yetkiler ve geçiş modeli

> **27 Aralık 2026 · Tasarım ve uygulama geçmişi.** Bağlantı için [güncel REST v2 rehberini](../../../integrations/v2.md) kullanın. Önceki uyumluluk hedefleri ve deneyler etkin ürün yolları değildir.

**M4e-01…03 · 26 Aralık 2026 · Tasarım incelemesi.** [Faz](README.md) · [Yerel karar](../../../decisions/0019-common-messaging.md) · [Kabul senaryoları](../../acceptance.md#m4e-plan). İnceleme tabanı `cd65a7c`. İlk tasarım hedeflerini aşağıdaki uygulama kaydı ve [son yerel doğrulama](qualification.md#yerel-sonuçlar) ile birlikte okuyun. Saha kabulü ayrıdır.

Bu kayıt tasarım hedeflerini ve alttaki uygulama sonuçlarını birlikte tutar. Kullanım için [güncel sözleşme](../../../integrations/v2.md) ve [yerel kanıtlar](qualification.md#yerel-sonuçlar) esas alınır.

## M4e-01 · Kısıtı hangi düzeye taşıyoruz?

[Uygulama ve platform sorumlulukları](../../../decisions/0019-common-messaging.md#sorumluluk-sınırı) her iki yolun temelidir. `content` hazır postadır. `template` uygulamanın HodeConnect’ten istediği isteğe bağlı içerik üretimidir. İkisi aynı teslimat hattına girer.

| Mevcut bağ ve kanıt | Neyi karşılıyor? | v2 kararı ve sahibi |
| --- | --- | --- |
| [Üç gönderici ve şablon](../../../../src/messages/templates.ts), [sabit veri tipleri](../../../../src/messages/model.ts), [OpenAPI üzerinden eşleme](../../../../src/api/openapi.ts) | İlk üç işlemin parametre doğruluğu | Anahtar ve parametreleri uygulama tanımlar. Platform ortak tipleri ve teslimat sınıflarını yönetir |
| [İki zorunlu çeviri, sabit konu, tek satır ve her alanı tam bir kez kullanma](../../../../src/messages/engine.ts) | Çıktı üretimini kolaylaştırıyor | Tek dille yayın, isteğe bağlı dil zinciri, çok satır, değişken konu ve bloklar. Yalnız ilgili bağlamda kaçış ve boyut kontrolü |
| [Her dil ve profilde tek etkin ürün, 16 marka, 32 ürün, 64 izin](../../../../src/messages/catalog.ts), [64 özel ad](../../../../src/storage/editor.ts) | Bellekte arama ve çakışmayı sınırlıyor | Sahipli dizin, anahtar ve sözleşme sürümüne göre seçim, indeksli sayfalama. Aynı göndericide birden fazla eşzamanlı şablon. [Keşif](../../../../src/api/templates.ts) ve uygulama teklifi için sabit liste sınırları yerine sürümlü, sayfalanmış yetki seçimi. Sayfa boyu toplam kayıt sınırı oluşturmaz |
| [Düzenleme yalnız geliştirme ve sentetik hedefte](../../../../src/messages/library.ts), [personel yetkisi geliştirmeye bağlı](../../../../src/platform/plan.ts) | Doğrulanmamış taslağın canlıya çıkmasını önlüyor | Yetkili ortamda düzenleme, ayrı önizleme ve yayın, hedefe özgü izinler. Ürünün gönderim anahtarıyla yönetim yapılamaz |
| [Adresler, alternatifler ve destek adresi](../../../../src/access/registry.ts) | Sahiplik ve alan adı uyumu | Yönetici doğrulanmış adres havuzları ve yanıt profilleri tanımlar. Uygulama izinli profili veya adresi seçer. Tek seçim varsa otomatik doldurulur |
| [Tek asıl, yalnız bildirimlerde dört CC ve dört BCC](../../../../contracts/openapi.yaml), [rota kontrolü](../../../../src/delivery/routing.ts) | Kopya gizliliği ve maliyet hesabı | İzinli sınıfta çoklu To, CC, BCC. Hassas tek alıcı akışı ve tekil sağlayıcı kanıtı sürer. Görünür liste paylaşımı açık seçimdir |
| [Yedi günlük ileri tarih, sabit süre ve iş etiketleri](../../../../src/messages/model.ts) | Bayat içeriği ve kişisel veri sızıntısını azaltıyor | Sınıfa göre ayarlanabilir süre, takvim, etiket şeması ve iptal. Uygulamanın verdiği iş bitişi uzatılamaz |
| [32 KiB JSON](../../../../src/api/http.ts), [128 KiB kodlanmış içerik beyanı ve görsel desteği kapalı](../../../../src/delivery/features.ts) | Kaynak tüketimi ve adaptör yeterliliği | Ortama göre ölçülmüş giriş, çıktı ve kaynak güvenlik sınırları. Ayrı dosya yükleme. Sağlayıcıya ve adaptöre uyumsuz özellik önceden görünür |
| [Zorunlu hız ve bütçe](../../../../src/access/capacity.ts), [sabit teklif alanları](../../../../src/access/proposal.ts) | Maliyet ve sağlayıcı hesabı korunuyor | İşletme kotası varsayılan kapalı. [Yönetici kuralı ve rapor](usage.md) ayrı. Sağlayıcının fiili sınırları görünür |
| [Tek üretim kapsamı](../../../../src/platform/plan.ts), [imzalı izinler](../../../../src/access/binding.ts) | Her ürünün kimlik ve sağlayıcı erişimini ayırıyor | Aynı makinede birden çok yalıtılmış uygulama. Ortak panelden sürümlü kurulum. Ürün başına ayrı kod ve elle dosya düzenleme gerektirmez |
| [Belirsiz kabulü POST ile arama](../../../integrations/operations.md) | Yanıt kaybında ikinci gönderimi önlüyor | Okuma amaçlı niyet sorgusu, yarışan iptal ve kalıcı tekrar engeli |
| [Tek kapsamlı rapor](../../../../src/staff/report.ts) | Kapsam ve finans ayrımı | Yetkili uygulamalar, zaman, şablon ve sürüm bazında eğilim, detay ve karşılaştırma. Gerçek gönderim ile deneme ayrılır |

**Sözleşmenin kaynağı.** v2 OpenAPI dosyası ortak zarfı, statüleri, hata sözlüğünü, anahtarları ve sürüm yollarını tanımlar. Her mesaj tipi için bu dosyaya yeni `oneOf` eklenmez. Yalnız yönetilen şablonlarda kapsamdan keşfedilen yayın kaydı değişken şemasını taşır. Hazır içerik için ortak zarf ve gövde biçimi yeterlidir. [OpenAPI 3.1 şema kuralları](https://spec.openapis.org/oas/v3.1.1.html#schema-object) ile uyumlu, tanımlı bir JSON Schema alt kümesi kullanılacak. Konsol, form, örnek üretici ve sunucu aynı sürümden beslenecek. Ürünler yalnız [REST v2](../../../../contracts/v2.openapi.json) kullanır.

## M4e-02 · Yönetici neyi değiştirebilir?

| Kontrol | Yönetim yeri | Uygulamanın seçimi |
| --- | --- | --- |
| Kimlik ve hak | Uygulama ve ortam, API anahtarı yetkileri, iş yükü, yenileme, iptal, durdurma | Beklediği kapsamı teyit eder. İstekle uygulama değiştiremez |
| Teslimat | İşlemsel, bildirim veya kimlik sınıfı, izinli rota, uygunluk, öncelik ve saatler | Kendi iş adını tanımlar. Yüksek öncelik için izinli sınıf gerekir |
| Gönderen | Doğrulanmış adres, görünen ad, marka, yanıt hedefleri, izinli adresler ve varsayılanlar | Profil veya izinli adres, yetkili yanıt seçimi. Farklı doğrulanmış alan adlarına ayrı profil açılabilir |
| İçerik | v2 gönderim hakkı ve varsa yönetilen şablonlara veya dosyalara erişim | Konu ve hazır metin veya HTML. Şablon seçilirse aile, sürüm, dil ve iş verileri |
| Teslim zamanı ve kopyalar | Sınıfa ve varsa seçilen şablona göre kopya, görünür grup, planlama, bekleme ve son geçerlilik | İzinli alıcılar ve gerçek iş zamanı. Ürün uygunluk ve iptal bilgisinin sahibidir |
| Kullanım ve maliyet | Kotasız başlat, isteğe bağlı kural ve bildirim seç. Yetkili tarifeyi sürümle | Etkin durumu okur. Başka ürünün tutarını veya kuralını göremez |
| Kaynak ve sağlayıcı | Yetkili platform yöneticisi ölçülmüş kapasiteyi, sağlayıcı kanıtını ve teknik ayarı yönetir | Uyumsuzluğun nedenini görür. Sağlayıcı rolü, özel anahtar veya ağ kuralı alamaz |

**Çözümleme sırası.** Doğrulanmış kurum/proje/uygulama/ortam → aynı kapsamdaki süreli iş yükü ve hak → yayımlanmış uygulama politikası → gönderici ve varsa seçilen şablon veya dosya yetkisi → sınıf koşulları → rota yeterliliği → güncel durdurma ve engeller. Her açık izin bir üst yetki içinde kalır. Yalnız yönetilen şablonun dilini çözerken istekteki izinli seçim, şablon ve uygulama sırası uygulanır. Hazır içerikte belirtilmemiş dili boş bırak. Çelişen zorunlu koşulları yayın öncesinde bildir. İptal her zaman geçerlidir. Bir seçim verilmediğinde tek geçerli varsayılan varsa onu kullan. Birden fazla olası gönderici ve varsayılan yoksa alan hatası ver.

**Üç katmanı ayır.** İş kurallarını uygulama, teslimat ayarlarını yetkili yönetici belirler. Teknik kaynak ayarı yetkili işletim ekranında doğrulanmış aralık, sağlık denetimi ve geri dönüşle değişir. Protokolün zorunlu davranışı, platform izolasyonu ve dış sağlayıcı sözleşmesi arayüzde gerekçesiyle görünür. Gönderim yetkisi, kimlik eşleşmesi, engel, son geçerlilik, tekilleştirme ve gizli kopya koruması kota kapatma işleminden etkilenmez.

**Değişiklik protokolü.** Kapsam, sürüm, kaynak, gerekçe, önce/sonra farkı, etkilenen bekleyen işler, uygulanma zamanı ve geri dönüş bilgisi kaydedilir. Güncel sürüm koşuluyla yaz, işlem kimliğiyle sonucu sorgula. Yetkili admin kendi kapsamındaki rutin ayarı doğrudan uygular. İmzalı üst yetkiyi genişleten bir değişiklik önce yeni kurulum kararı ister. İçeriği yeniden derlemek için dağıtım anahtarı verilmez. Yayınlanan politika özeti, kesintisiz artan revizyon ve çevrimiçi iptal kaydı birlikte denetlenir. Devre dışı kalmış ve süresi geçmiş izinler eski önbellekle açılamaz.

### Katalog bağımlılığını uçtan uca ayırma

Aşağıdaki eşleşmeler `f705969` tabanındaki v1 incelemesinden gelir. v1’in kapsam ve yetki denetimlerini koru. v2’de içerik kaynağını açıkça kaydet. Şablon izni bulunamayınca otomatik olarak doğrudan gönderime geçme.

| Bugünkü bağ | Şablonsuz v2 için gerekli değişiklik |
| --- | --- |
| [Personel işlemleri](../../../../src/staff/applications.ts) yazma hakkı için şablon izni bekliyor. [Üretim kaydı ve alternatif adresler](../../../../src/access/registry.ts) katalog arıyor | Kapsam, kimlik, etkin v2 gönderim yetkisi, doğrulanmış adres ve uygun rota yeterli. Boş katalog, alternatif göndereni veya kurulum kararını engellemez |
| [Bağlantı denetimi](../../../../src/storage/store.ts) ve [ürün istemcisi](../../../../scripts/integration/email.ts) yazıcıda dolu şablon listesi istiyor | v2 gönderimsiz denetimde iki adımı da yetenekler üzerinden aynı anahtar ve sertifikayla tamamla. Tek kullanımlık makbuz, kapsam, nesil, süre ve hak denetimi sürer. [Kurulum aracı](../../../../scripts/integration/check.ts) şablon argümanı istemez |
| [Kabul](../../../../src/storage/admission.ts), [iş seçimi](../../../../src/storage/dispatch.ts) ve [son devir kontrolü](../../../../src/storage/store.ts) şablon iznine dayanıyor | Hazır içerikte doğrudan v2 gönderim yetkisini girişte ve devirde denetle. Şablon seçilirse ayrıca ilgili sürüm iznini ara. İki yolda da iptal, alıcı engeli ve maliyet kaydı çalışır |
| [Sağlayıcı portu](../../../../contracts/provider.ts), [tek alıcı](../../../../src/delivery/ses/send.ts) ve [kopya yolu](../../../../src/delivery/ses/copies.ts) iki gövde parçası bekliyor | Tek veya iki parçayı aynı içerikle taşı. Eksik parçayı uydurma. Şablon motoru veya katalog çalışmasa da doğrudan gönderim ve takibi sürer |

## M4e-03 · Veritabanı ve uyumluluk

- **Kimlikler** tam kapsam ve değişmez yerel kimlikle anahtarlanır. Görünen ad güncellenebilir. Şablon ailesi, sözleşme sürümü, içerik sürümü, marka ve dosya sürümleri, gönderici profili, rota, izin ve kota politikası ayrıdır. İzin anahtarını serbest adların dize birleşiminden üretme. Ortak anahtarlar ve dış anahtarlar kapsama bağlıdır.
- **Kabulde** tek niyet ile sıralı zarf satırlarını, API sürümünü, kesinleşen seçimleri ve rapor boyutlarını aynı işlemde sakla. Kayıtta içerik kaynağı `direct` veya `template` olarak açıkça tutulur. `direct` için şablon, marka, çeviri, sürüm ve şablon izni bağı boş kalır. Sahte şablon oluşturma. Kaynak belirtilmemiş eski kaydı doğrudan sayma. Doğrudan içerik ve kişiye özel değerler şifreli, sonlu ömürlüdür. Raporlama için konu veya gövde saklama. Daha yeni içerik yayınlandığında eski işin çıktısı değişmemeli.
- **Geçişte** [008](../../../../db/008.sql) kütüphanesini, [009](../../../../db/009.sql) sınıfa bağlı fonksiyonları, [011](../../../../db/011.sql) bağlarını, [rapor](../../../../db/reports.sql) ve [rol izinlerini](../../../../db/roles.sql) incele. `accounts` adına bağlı kapasite ayrımını güvenilir teslimat sınıfına bağla. Adres ve profil başına ortak maliyet anahtarlarını gerçek seçilen adresle karşılaştır. Mevcut kaydın iş amacı, özeti ve sürümü yeniden yorumlanmaz.
- **İleri geçiş** sahibi yeni tabloları, indeksleri, korumalı görünümleri ve izinleri önce ekler. Uygulama, işçi, yayıncı, operasyon ve rapor rolünü ayrı sınar. Satır izolasyonunu hem kapsam hem yetkili bağlantı ile doğrular. Eski kayıtların yalnız kanıtlanabilen eşlemelerini kesintiden sonra sürdürülebilir işlemle aktarır. Sayı, özet, hak ve bekleyen tutar farklıysa yeni yazımları açmaz.
- **Yayın sırası** önce iki biçimi de okuyabilen süreçler, sonra v2 yeteneği kapalı karşılaştırma, ardından seçili sentetik kapsamlarda v2 yazımıdır. Geri dönüşte yalnız yeni girişleri kapat, v2 kayıtlarını anlayan okuyucuları koru. [Eski anlık görüntüye dönüş](qualification.md) güncel iptal ve harcama bilgisi olmadan gönderimi açmaz.

**Başlangıç testleri.** [API](../../../../test/api.test.ts), [katalog](../../../../test/catalog.test.ts), [özel erişim](../../../../test/private.test.ts) ve [yükseltme](../../../../scripts/upgrade-check.mjs). Temiz ve yükseltilmiş kurulumda aynı şablon adını iki kapsamda kullan. İptal, eski önbellek, salt okuma, kapsam değişimi, boş kurallar ve kaybolan güncelleme yanıtını sınayarak T61–64 ve T83–85 kanıtını ekle.

## M4e-01, M4e-02, M4e-03 · Tasarım incelemesi ve uygulama

26 Aralık 2026 · Platform ve API. Başlangıç sürümü `bd0ebd4`. [Karar 0019](../../../decisions/0019-common-messaging.md) yerel geliştirmeye alındı. Kapsam başına tek kuyruk ve olay akışı korunur. Ayrı sürüm, iş, şablon ve kota kayıtları aynı işlem ve kapsam kilidini kullanır. İkinci bir kuyruk iki API arasında aynı niyeti sıraya koymayı zorlaştırır. İstemci sürümünü anahtar üzerinde açıkça seçmek eski bir anahtara yeni yetki verilmesini önler. Erişim ve panel incelemesinde v1 şablon denetiminin bağlantı testi ve kopyaları da durdurduğu, veri incelemesinde yayın sırası ve rol sayımlarının 011'e bağlı olduğu doğrulandı. Önce tüm eski yazıcılar durur. Geri dönüşte yeni kabul kapatılır, 012 okuyucuları ve kanıtlar korunur. Üretim ve sağlayıcı izni ayrı kalır.

[M4e-01 keşif](../../../../src/messaging/policy.ts), [M4e-02 gönderici](../../../../src/messaging/settings.ts), [M4e-03 ileri geçiş](../../../../db/012.sql), [geçiş sırası](../../../engineering/data.md#m4e-03--forward-upgrade) ve [istemci](../../../integrations/v2.md). Yerel Node 22 ve PostgreSQL üzerinde [iki kapsamlı senaryo](../../../../test/messaging.test.ts) dahil `pnpm verify` geçti. Üretim yetkisi, gerçek sağlayıcı ve yük kabulü açık. Takip için T61–63 ve T83.

**26 Aralık 2026 · M4e-02.** İlk inceleme turunda kapsam, varsayılan adres ve geri yükleme düzeltmeleri uygulandı. `1f25701` üzerinde karma anahtarlarda v1 katalog izninin korunması, belirsiz varsayılanın reddi, v2 bağlantı sınamasının katalogdan ayrılması, geri yüklemede 20 tablo ve iptal engeli kontrolü eklendi. [İstemci](../../../../scripts/integration/email.ts) eksik veya yinelenen CC ve BCC makbuzlarını belirsiz sayar. [Regresyonlar](../../../../test/v2access.test.ts).

**26 Aralık 2026 · M4e-03.** İkinci turda ek karantina, yetki ve istemci kontrolleri eklendi. `89786a0` tabanında ayrı ajanlar şema, rol ve varsayılan gönderici davranışını doğruladı. Sürüm paketi ve yalıtılmış geri yükleme provası ilk turda, ek rol kontrolleriyle yerel entegrasyon ikinci turda geçti. Gerçek ortam onayı yok.
