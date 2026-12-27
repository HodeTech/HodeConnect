# Uygulama ve Erişim Yönetimi

**M4f · 27 Aralık 2026.** [Güncel taslak ve üyelik](../04f-fleet/step2.md) profil, adres ve hak önerilerini ayrı tutar. [Kapsam sağlığı ve kotalar](../04f-fleet/step4.md) ayrıca izlenir.

M4d-01, M4d-02, M4d-03 · T03, T09, T32, T34, T39, T44, T45, T49–51 · Ürün, UX, erişim, katalog ve platform. Uygulama kapsamı. [Mevcut portal](../../../../staff/portal.js), [menü](../../../../staff/shell.js), [görev ekranı](../../../../staff/tasks.js), [özel API](../../../../contracts/staff.openapi.json) ve [yetki denetimi](../../../../src/platform/plan.ts) ile [uygulama yönetimi](../../../../staff/applications.js) birlikte çalışır. Aşağıdaki hedef deneyimin yerelde doğrulanan bölümleri belgenin sonunda kayıtlıdır.

## M4d-02 · Sayfa haritası

Aynı portal, aynı kurumsal oturum. Sol menüde **Kullanıcılar**, **Rol talepleri**, **Uygulamalar**, **Teslimat**, **Mesaj takibi**, **Şablonlar** ve **Finans** korunur veya görünür hale gelir. Hesabım ve çalışan denetim geçmişi ayrı kalır. Mevcut tekil “Uygulama” görünümü ilgili ayrıntıya taşınır. Kullanımda olan duraklatma ve iptal işlemleri ikinci bir uygulama mantığı oluşturmaz.

**Liste** · Yetkili ürün/proje, uygulama ve ortamda arama, durum ve sağlayıcı filtresi. Her satırda ürün adı, teknik kapsam, ortam etiketi, etkin rota, son istemci kontrolü, yaklaşan yenileme, bloke eden ilk neden ve ayrıntı. Bir uygulamanın farklı ortamları ayrı satırlardır. Salt isme güvenme. Üretimi yazı ve simgeyle belirt. Boş liste ile yetki eksikliği, filtre sonucu yokluğu ve veri alınamamasını ayır. Sunucuda yetki öncesi toplam sayısı döndürme.

**Ayrıntı** · Üstte sabit ürün adı, dört parçalı kapsam, ortam, son güncelleme, istenen ve uygulanan sürüm, bağlantı ve gönderim durumları. Birincil işlem eksik adıma götürür. Yetkili kullanıcı için **Bağlantıyı test et** ve **Erişimi durdur** sekmeler arasında kaybolmaz.

| Sekme | İlk bakışta yanıtladığı soru | İşlem ve sınır |
| --- | --- | --- |
| Genel bakış | Ürün bağlanabilir mi, e-posta gönderebilir mi? | Eksik kontrole, ilgili kılavuza ve son değişikliğe git |
| Ortamlar | Hangi kurulum ve ortamdayım? | Taslak aç, izinli hedefe geç, güvenli farkı karşılaştır. Ortamlar arası anahtar veya yetki kopyalama yok |
| API anahtarları | Hangi sunucu hangi hakkı kullanıyor? | Ad, iş yükü, maskeli kimlik, son kullanım, sahibi, süre, yenile, iptal et. Değer gösterme yok |
| Sertifikalar | Hangi sertifika ne zaman değişecek? | Veren otorite, kısa parmak izi, başlangıç, bitiş, sıradaki deneme, son sonuç, eski kimliğin kapanış zamanı |
| Gönderici adresleri | Hangi ürün hangi adresten yazıyor? | Gönderici profili, alan adı sahibi, DKIM, MAIL FROM, DMARC, yanıt adresi, doğrulama tarihi ve kayıt farkı |
| Şablon izinleri | Bu ürün hangi içeriği kullanabilir? | Ürün, marka, gönderici, anahtar, sözleşme sürümü, içerik sürümü, dil, değişkenler, kopya izni ve örnek önizleme |
| Sağlayıcı | Yeni gönderimler hangi hesaptan çıkar? | Geçerli ve aday rota, bölge, uygunluk, engel, bekleyen iş ve geçiş özeti. Başka uygulama etkilenmez. |
| Kota ve bütçe | Ne kadar kullanım hakkı kaldı? | En dar sınır, kaynak katmanı, kalan tutar, rezervasyon, para birimi, tarife ve Finans bağlantısı |
| Bağlantı durumu | Ürünün kendi sunucusu ulaşabiliyor mu? | [Denetim adımları](qualification.md), son güncel kanıt ve güvenli çözüm. Sağlayıcı testi ayrı |
| Erişim geçmişi | Kim, neyi, hangi kapsamda değiştirdi? | Zaman, işlem, aktör türü, sürüm, sonuç ve neden filtresi. Anahtar, mesaj gövdesi ve alıcı gösterme |

## Yeni uygulama

Yeni kapalı kayıt için üç, kurulu uygulamanın ayarları için dört ekran. Yeni kayıtta içerik ve gönderici adımı kurulum sonrasına aittir. Her ekranda geri dönüş, ilerleme, doğrulama özeti ve açık **Taslak kaydet** işlemi bulunur. Başlık çalışma kapsamını sabit tutar. Uygulama adı değişebilir, kapsam kimliği tekrar kullanılamaz.

1. **Uygulama ve ortam.** Yetkili proje, anlaşılır ad, teknik ad, ortam, iş amacı, sorumlu ekip, yedek kişi. İki başlangıç yöneticisi ayrı kurulumda tanımlanır. Yeni ortam için ayrı onaylı kurulum seç. Otomatik üretim seçme. Test kurulumunda veri sadece sentetiktir. Yetkili dağıtım yoksa taslağı sakla, kurulum talebi aç.
2. **İçerik ve gönderici (yalnız kurulu uygulama).** Yalnız seçilen projenin doğrulanmış envanterinden alan, gönderici, yanıt profili ve şablon seç. Yeni gönderici önerisini ayrı doğrula. Şablon satırında marka, dil, sürüm, zorunlu parametreler, örnek çıktı ve izin vermenin sonucunu göster. Henüz doğrulanmamış içeriğe yayın izni verme.
3. **Erişim ve maliyet.** İş yüklerini ve görevlerini seç. Her anahtarın haklarını ayrı göster. Uygun sağlayıcı, bölge, hız, günlük alıcı ve aylık maliyet sınırını ayarla. Sunucu, üst sınırı ve seçim sonucundaki kullanılabilir kapasiteyi yeniden hesaplar. Mevcut harcama altına indirme yeni kabulü durdurur.
4. **Kontrol ve teslim.** Eski/yeni farkı, genişleyen haklar, etkilenen kuyruk, engeller ve ortamı özetle. **Kapalı oluştur** ile kayıt aç. [İş yükü kaydını](infrastructure.md) başlat, gizli olmayan kurulum bilgilerini teslim et. [Bağlantı kontrolünü](qualification.md) tamamla. “Bağlantı doğrulandı · Gönderim kapalı” geçerli bir sonuçtur. Bu ekran tek başına üretim açamaz.

**Örnek görünüm · sentetik**

~~~text
Örnek / backend          GELİŞTİRME     hodetech/sample/backend/development
Bağlantı doğrulandı · 2 dakika önce                 Gönderim kapalı
Etkin sürüm 7    Taslak 8    Değişiklik · 1 yeni dil
Gönderici   service         Şablon   report · sözleşme 1 · tr
Sağlayıcı   Yerel test      Dış teslimat yok
Sonraki adım   Yeni dilin içerik onayını incele
[ Değişiklikleri gör ]    [ Bağlantıyı test et ]    [ Erişimi durdur ]
~~~

## M4d-01 · Yetki ve veri sınırı

| Kim | Yetki |
| --- | --- |
| Proje içinde oluşturma yetkisi verilmiş yönetici | Yalnız belirlenen kurum, proje ve ortamda oluşturma. Yetki dar bir ek kayıttır. Başka uygulamaları listeleme, üyelik verme veya ileti gönderme hakkı sağlamaz. |
| `admin` | Atanmış kapsamda diğer rollerin tüm izinli ekranları, anahtar, gönderici, izin, bütçe, rota önerisi ve durdurma. Kendi rutin seçimi için çalışan rol onayı yoktur. |
| `operations` | Sağlık, maskelenmiş kimlik bilgileri, bağlantı denetimi, duraklatma, tek anahtar iptali ve acil durdurma. Hak genişletemez, durdurmayı kaldıramaz. |
| `editor` | Geliştirme ortamındaki kendi ürününe ait gönderici ve şablon kullanımını görür. İçerik düzenlemesi mevcut geliştirme `sink` sınırında kalır. |
| `finance` | Yetkili kapsamın maliyet ve kullanım verilerini görür. Bütçeyi veya erişim haklarını değiştiremez. |
| `support` | Seçili kapsamın güvenli durum özeti ve yetkili mesaj takibi. Teknik kimlik ve anahtar envanteri yoktur. |
| `approver` | Mevcut çalışan rol talepleri ile izinli denetim kaydı. Sağlayıcı, uygulama kimliği veya canlı yayın onayı veremez. |

- Proje yetkisini ilk aşamada kuruluşun korumalı işletim süreci süreli ve denetlenebilir biçimde atar. Sıradan kapsam üyeliğinden türetme. Yeni proje açma ve kuruluşlar arası erişim yok. Oluşturma, aktif yönetici oturumunda ayrıca yetkilendirilir. Pasif veya projesiz oturum oluşturamaz. Oluşturucu kendini veya başka birini bu yolla otomatik yönetici yapamaz. [Mevcut başlangıç ve atama kuralları](../04c-platform/access.md) ile dizindeki sorumlu önceden belirlenir.
- Üretim envanterinde her kayıt ayrı dağıtımı gösterir. Proje listesi yalnız yetkili, imzalı asgari üst veriyi içerir. Sağlık ve değişiklik için hedefin kendi kökeninde yeniden yetkilendir. Yeni kapsam için ayrı kurulum ve imzalı hedef planı yayımlanmadan o kapsama çalışma izni verme. Oturum, çerez, anahtar, taslak veya veritabanı hesabı aktarılmaz. Geri gelen eski yanıt seçili kapsamı değiştiremez.
- **Yönetim deposu** uygulama, ortam, sahiplik, proje izni, iş yükü, taslak, politika sürümü, sağlayıcı uygunluk kaydı, işlem makbuzu ve denetim olayını tutar. Kapsam `organization/project/application/environment` tekildir. Durum geçişleri sürüm karşılaştırmalı ve kayda alınmış olmalı. **Hizmet deposu** uygulanmış sürümü, doğrulayıcıları, iptal ve durdurma kayıtlarını, gönderim bağlarını ve defterleri korur. Veritabanı sahipleri ve çalışma yetkileri ayrıdır.
- İstenen politika `taslak → doğrulandı → kuruluyor → uygulandı` yolunu izler. Başarısız veya eski sürüm “uygulanmadı” kalır. Erişim `kapalı → yalnız kontrol → etkin → durduruldu → arşivlendi` olarak ayrıca izlenir. Durdurma her aşamada önceliklidir. Arşivleme için canlı yetki, bekleyen teslim, açık rezervasyon ve geç olay penceresi kalmamalı. Kimliği tekrar kullanma.
- Yönetim kararı ile yayın talebi aynı veritabanı işleminde yazılır. Yayımlayıcı hedefi, imzayı, sürüm ve geçerlilik süresini denetler. Kapsam kilidiyle önceki sürüm koşulunu doğrular. Tüm zorunlu bileşenler aynı sürümü teyit etmeden genişleyen hak etkinleşmez. Daraltma için önce etkin kapsamı kısıtla. Gecikmiş eski sürümün devreye girmesini önle. Zaman aşımında aynı işlem kimliğiyle sonucu uzlaştır.

## M4d-03 · Sözleşme

[Personel komut zarfını](../../../../src/staff/service.ts) ve [sözleşme üreticisini](../../../../scripts/staff-contract.mjs) birlikte genişlet. `POST /staff/v1/command` için kurumsal oturum, aynı köken, `X-Staff: 1` ve profil sonrası `X-CSRF` korunur. Liste ve oluşturma için ayrı proje yetkisi kontrolü zorunlu. Boş `scope` sınırsız yetki sağlayamaz. Özel işlemler için yeni doğrulama, kapsam teyidi, neden, önceki revizyon ve tekil işlem kimliği iste.

[Güncel personel sözleşmesinde](../../../../contracts/staff.openapi.json) `applicationStatus` liste ve envanteri, `applicationSave` taslak veya sürümlü talebi, `controls` yürürlükteki durumu verir. `probe`, `certificate` ve `stop` denetim, sertifika iptali ve tam durdurma içindir. İlk sorgu örneği aşağıdadır.

~~~json
{
  "scope": "hodetech/sample/backend/development",
  "command": {
    "action": "applicationStatus"
  }
}
~~~

Yanıtın `scope` değeri seçili ortamdır. `create` proje oluşturma hakkını, `inventory` kullanılabilir kayıtları, `preview` rol izin veriyorsa korumalı sağlayıcı gözlemini taşır. `items` ve `more` ile sayfala. `controls.head` boşsa imzalı kurulum yoktur. `head.proposal` ile `items[].digest` eşleşmesini ve süreyi denetle. `checks` geçmişi gönderim hazırlığı kararı vermez.

- Tekrarlanan yazmada aynı işlem ve içerik aynı sonucu döndürür. Farklı içerik veya eski sürüm çakışmadır. `401` yeniden giriş, `403` kapsam göstermeyen ret, `409` güncel fark, `429` bekleme ve `503` sonucun denetlenmesi olarak sunulur. Otomatik yeni yazma yapma.
- [Ürün hakları](../../../integrations/v2.md#işlem-ve-yetki) için imzalı bağlantıda her belirteç tek hak taşır. Olay tüketicisinin kurtarma için gereken `messages.read` erişimini ayrı kimlikle sağla. Yönetilen şablonlarda `templates.manage` ayrı verilir. Panelden deneme gönderimi yalnız geliştirmedeki `sink` ortamındadır. REST v2 çağrılarının tümünde `X-HodeConnect-Expected-Scope` zorunludur.
- Gönderici, katalog sahibi, etkin izin, sözleşme, içerik, dil ve kanal birlikte doğrulanır. Kopyalar ayrıca yetkilendirilir. [Şablon yönetimi](../../../integrations/template-library.md) ile kullanma izni ayrılır. Başka markadan kopyalanmış kimliği reddet. Kullanımdan kaldırılan izin için bekleyen işi son devir öncesinde durdur, metni yeni sürümle değiştirme.

## Deneme ve geri dönüş

[Panel](../../../../scripts/portal-check.mjs), [kimlik](../../../../test/identity.test.ts), [platform](../../../../test/platform.test.ts) ve [ürün](../../../../test/integration.test.ts) testlerine her rol, iki proje, iki ortam, aynı adlı uygulamalar, eski sekme ve iki eşzamanlı düzenleme eklenir. TR/EN, klavye, ekran okuyucu, 320–1440 px, büyütme ve bağlantı kaybı denenir. Alan hatasını girdide ve özette göster. Mobilde sekmeleri erişilebilir seçiciye dönüştür. Kaydedilmeyen değişiklikte uyar. İptal geri alınmış gibi gösterilmez. [Deneyim hedefleri](../04c-platform/experience.md) korunur.

Eski ekranı geri getirirken yeni yazmaları kilitle, bekleyen işlemleri karşılaştır, yalnız uyumlu sürümü kur. Hak, durdurma, geçmiş veya taslak kaybı varsa salt okunur kal. Yeni sözleşme ve geçiş dosyaları uygulama adımında birlikte üretilecek.

**Veritabanı geçişi.** Hizmet 010 ve personel 002 üzerinden ileri yönlü değişiklikleri [geçiş defterine](../../../../scripts/migrations.mjs) ekle. Önce tablolar ve ayrı roller, sonra kapalı içe aktarım, işlem kayıtları ve kapsam sayımı, en son yazıcı geçişi. Eski şema ve yetki dosyalarını yerinde değiştirme. Her kapsamlı tabloda erişim politikalarını ve [başlangıç ayrıcalık kontrolünü](../../../../src/access/database.ts) birlikte sına. Listeyi kapsam, durum ve sabit imleçle, olay geçmişini kapsam, zaman ve tekil sıra ile indeksle. Denetim saklama ve silme süresini M0-03 belirler.

## Yerel uygulama · 25 Aralık 2026 · M4d-01…03

[003](../../../../db/staff/003.sql) ve [dizin](../../../../src/staff/sync.ts) ile aktif yöneticinin aynı proje ve ortamda süreli oluşturma izni var. [Personel API](../../../../src/staff/applications.ts) işlem sonucunu, değişmez öneriyi ve denetimi birlikte kaydeder. [Sihirbaz](../../../../staff/applications.js) kurulu ürünün katalog seçeneklerini ve izin farkını gösterir. Yeni bir kapsam için yalnız kimlik ve kapasite önerisi kaydedilebilir. İki ilk yönetici ayrı kurulumda atanır. Taslak veya talep hizmete hak vermez.

macOS arm64, Node 22, geçici PostgreSQL 16 ve Brave. [İki oturum](../../../../test/identity.test.ts), [panel provası](../../../../scripts/portal-check.mjs), [defter](../../../../scripts/migrations.mjs). Kabul için gerçek dizin, ikinci kullanıcı turu, arşiv ve imzalı yayın doğrulaması gerekiyor. Sorunda yazmayı kapat, önceki üyelik ve satırları koru, uyumlu sürüme dön.

**M4d-01…03 · İlk tur** · `f63a9e3`. Hedef kurulumdan sonra ilk oluşturucuya görünürlük, eski yetkiyle dizin eşitleme, yanlış teknik ad, mobil seçim ve işlem sırasında düzenleme düzeltildi. 184 test geçti. [Dağıtım testi](../../../../scripts/deploy-check.mjs) 12. satırda kesinti ve korunmuş çalışan verisiyle devamı sınar. [Tarayıcı testi](../../../../scripts/portal-check.mjs) onay penceresi ve durum etiketini doğru hedefledikten sonra geçti.

**M4d-02, M4d-03 · İkinci tur** · `b550c30`. Sözleşme ve [yayındaki içerik sürümü](../../../../src/staff/work.ts) ayrı bağlandı. İptal edilmiş anahtarlar, eski nesil, eksik SES kapasitesi, ilk düzenlemede sayfalama ve ekran okuyucuda ayırt edilemeyen satırlar düzeltildi. [İzin testi](../../../../test/platform.test.ts) sürüm değişimi ve eksik kapasiteyi sınar. [Rapor yetkileri](../../../../db/reports.sql) yalnız içerik dizini ve etkin sürüm üst verisi için genişler.

## M4d-02 · Uygulama yönetimi deneyimi

25 Aralık 2026 · `development` · `7f3c0dd` sonrası · T49–51, T58–59. [Personel kılavuzu](../../../runbooks/staff.md#uygulamalar) yönetici yolunu anlatır.

- [Menü ve uygulama seçimi](../../../../staff/portal.js) mevcut oturumun yetkili kurulumlarını yeniden kullanır. [Genel bakış](../../../../staff/applications.js) seçili kaydı `currentOnly` ile ister. Diğer kurulumların durumu sorgulanmaz. Kurulu uygulama, henüz uygulanmamış talep ve kapalı kayıt ayrıdır. Her işlem kendi hedefi ve yetkisiyle doğrulanır.
- [Bölüm seçimi](../../../../staff/portal.css) kullanılabilir genişliğe uyar. [İşlem kontrolleri](../../../../staff/tasks.js) anahtar, sertifika ve bağlantı işlemlerinden sonra ilgili bölüme döner. Envanter yüklenemezse mevcut bağımsız durdurma yolu korunur. Süresi geçen denetim yeniden doğrulama ister.
- Yeni kurulumda boş izin adımı atlanır. Kurulu uygulamada şablon filtresi seçimi korur. Yetki, kopya, rota, kota ve bütçe değişiklikleri kayıt öncesinde gösterilir. USD girişinde en çok altı basamak kullanılır. API tam sayı `monthlyMicros` almaya devam eder. Özel API, yetki modeli, şema ve ürün sözleşmesi değişmedi.

**Yerel doğrulama.** macOS arm64, Node 22, Brave ve yalıtılmış PostgreSQL 16. [Tarayıcı provası](../../../../scripts/portal-check.mjs) üç sentetik uygulamada arama, kapsam değiştirme, taslak, kapalı oluşturma, yetki farkları, tutar doğruluğu, iptal, geçmiş, envanter hatası ve dar ekranları kapsar. İlk geçişte filtre seçeneği ve satır aynı metni taşıyordu. Seçiciler ayrıldı. Yalnız şablon yetkili örnekle gönderim yetkili örnek ayrı kontrol edildi. Ana menü ve uygulama geçmişinin aynı isimle görünmesi giderildi. `pnpm test:portal` ve `pnpm test:staff` geçti. `pnpm verify` ile 189 hizmet ve 3 yardımcı test geçti. `pnpm docs:change --base 7f3c0dd` değişiklik kaydını doğruladı.

**Kalan kanıt ve geri dönüş.** T50 için iki bağımsız kullanıcı turu ve gerçek ortam kabulü açık. Sorunda personel paneli varlıklarını birlikte önceki uyumlu sürüme döndürün. Kayıtları, durdurma durumunu ve erişim nesillerini koruyun.
