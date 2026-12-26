# HodeConnect · Personel paneli

**Tek personel arayüzü · 25 Aralık 2026.** Günlük işler için özel portalı, yerel inceleme için `pnpm demo:portal` komutunu kullanın. Menü, rapor, mesaj takibi, uygulama ve şablonlar ortak modüllerdir. Giriş yöntemi ve görünen işlevler ortama ve role bağlıdır.

| Başlatma | Personel | API konsolu | Kimlik ve veri |
| --- | --- | --- | --- |
| `pnpm dev` veya `pnpm demo:portal` | [3143](https://127.0.0.1:3143/) | [3141](http://127.0.0.1:3141/) | Sentetik kurumsal giriş, altı rol, geçici PostgreSQL, yalnız `sink` |
| `pnpm demo:staff` | [3143](https://127.0.0.1:3143/) | [3141](http://127.0.0.1:3141/) | `demo:portal` ile aynı yalıtılmış ortam |
| Özel kurulum | Yönetilen HTTPS adresi | Paket dışında | Gerçek kurumsal OIDC, kalıcı üyelik, kapsam yetkileri ve çalışan taleplerinin incelenmesi |

**Yalnız yönetim kurulumu.** Personel VPN’ine bağlanın. Onaylanmış panel adresini Safari’de açın ve kimlik sağlayıcısında parolanızla geçiş anahtarınızı kullanın. Sertifika uyarısında durun. Kişisel hesap sayfası ile panel ayrı uygulamalardır. İlk kurulumda **Uygulamalar** bölümünde taslak oluşturmak için yönetici üyeliğine ek olarak süreli oluşturma izni gerekir. Süre bittiğinde kalıcı üyelik devam eder. Önceki taslaklar salt okunur görünebilir. Yeni bir izin için kapsamı ve bitişi [dizin denetiminde](../roadmap/phases/04d-application-access/production.md#personel-dizini) yeniden onaylatın. Taslaklardaki kota önerileri sağlayıcı harcaması başlatmaz. Ürün API’si, gerçek gönderim ve ürün raporları ayrı kurulum gerektirir.

**Mesajı kontrol etme.** Konsoldan gönderim yanıtındaki `msg_…` kimliğini alın. Aynı ortamda `support`, `operations` veya `admin` ile **Mesaj takibi** ekranına yapıştırın. Tam kimlik gerekir. Alıcı, gövde ve giriş kodu gösterilmez. Geçmişte olay zamanı ile kanıtın alınma zamanını ayırın. Sonuç belirsiz veya gecikmişse yeni gönderim oluşturmayın. Kopyaları kendi kimlikleriyle sorgulayın.

**Bekleyen işlem.** Sonuç belirsizse yeni işlem başlatmayın. Aynı sekmede aynı hesap ve kapsamla sonucu sorgulayın. Bekleyen işlemi yalnız özgün içerik ve işlem kimliği korunuyorsa yineleyin. Sekme kapanmışsa son durumu yöneticiyle uzlaştırın. Tarayıcı kayıtlarına özel içerik yazılmaz. Oturum yenileme, hassas değişikliklerde gereken son beş dakika içindeki girişi yenilemez. Gerekirse önce taslağın güvenli kopyasını alın.

**Rapor ve kontrol.** `operations` dönem özetini ve ayrıntıları inceler. `finance` maliyet ve fatura farkını ayrı para birimlerinde görür. Eksik fatura sıfır tutar anlamına gelmez. **Uygulamalar** ekranında kapsam, rota, limit, devre dışı bırakma ve duraklatma durumlarını kontrol edin. Etkin bir uygulamada bile sağlayıcı veya kota gönderime izin vermeyebilir. `editor` yalnız geliştirmede şablon arar, iki dilde önizler ve sürüm yönetir. [Kılavuz](../integrations/email.md) aynı mesajın ürün tarafından takibini gösterir.

**M4c personel paneli.** `pnpm demo:portal` [yalıtılmış denemeyi](#yalıtılmış-panel-denemesi) açar. [Özel kurulum](#m4c-özel-kurulum) kurumsal giriş ve kalıcı üyelik kullanır. Aşağıdaki eski demo hesaplarını ve Amazon deneme kodlarını bu ortama taşımayın.

**Gerçek gönderim.** Yerel konsol sentetiktir. [Özel ürün kurulumu](private.md#m4e-17--product-activation) ayrıca doğrulanır.

## Kullanıcı ve davet yönetimi

`admin` seçili uygulama ve ortamda kullanıcıları yönetir, rol taleplerini değerlendirir ve geçmişi okur. Operasyon, destek, finans ve izinli editör işlemlerini kendi hesabıyla yapar. Rol değiştirmeniz gerekmez. Birden çok üyelik varsa önce ürün ve uygulamayı seçin. **Ürün değiştir** ile diğer üyeliklere geçin. Üstteki tam kapsamı her işlemden önce kontrol edin.

1. **Kullanıcılar → Kullanıcı ekle** ile kurumsal dizinde bu uygulama için tanımlı bir kişiyi seçin. Ad veya kimlik ile arayın. Aynı adlı kişileri kimliklerinden ayırın. Kişi yoksa kimlik yöneticisi onu tam dizin eşitlemesine eklemeli. E-posta yazarak hesap veya parola oluşturulmaz.
2. Rolün sağladığı izinleri okuyun. Süreliyse UTC bitişini girin. Boş bırakırsanız erişim süresiz olur. Örnek iş kaydı `OPS-123`. Son ekranda kişi, rol, yetki, süre ve kapsamı doğrulayın. Bu adımda ikinci bir çalışan gerekmez.
3. **Doğrudan ekle → Erişim ver** ile üyeliği hemen etkinleştirin. **Davet et → Davet oluştur** ile kabulü çalışana bırakın. İkinci yolda yalnız portalın giriş adresini kopyalayıp kurum kanalından paylaşın. Otomatik e-posta çıkmaz. Bağlantı tek başına erişim sağlamaz. Çalışan kendi kurumsal hesabıyla **Hesabım** ekranından kabul veya ret verir. Davet en geç 24 saatte veya daha yakın olan erişim bitişinde sona erer.
4. **Davet edildi** filtresinden daveti iptal edin. Yeniden davette rolü ve süreyi tekrar belirleyin. Etkin üyede **Düzenle** ile doğrudan rolü veya süreyi değiştirin, askıya alın ya da uygulamadan çıkarın. Bekleyen talep varsa önce sonuçlandırın veya iptal edin. Acil askıya alma ve çıkarma talebi de kapatır. Mevcut kapsam oturumları kapanır. Kendinizi değiştiremezsiniz. Başka süresiz yönetici yoksa son yöneticinin erişimi kaldırılamaz.

### Onaycı ne yapar?

`approver` yalnız kendi kapsamındaki **Rol talepleri** ve **Erişim geçmişi** ekranlarına, ayrıca kendi hesabına erişir. Kullanıcı ekleyemez. Çalışan **Hesabım → Rol değişikliği iste** ile destek, operasyon, finans ve uygun geliştirme ortamında editör arasında değişiklik isteyebilir. Yönetici ve onaycı rolleri bu yoldan istenemez. Çalışan karar verilmeden önce talebi geri çekebilir.

`admin` veya `approver` önceki ve istenen rolü, iş kaydını ve bitişi inceler. Karar kaydıyla onaylar veya reddeder. İsteyen kendi talebini onaylayamaz. Onay rolü tek işlemde değiştirir, eski oturumları kapatır ve süreyi uzatmaz. Ret, geri çekme ve talep zaman aşımı mevcut üyeliği değiştirmez. Yönetici atamaları bu kuyruğa düşmez. Eski 001 kurulumundan devreden onaysız davetler ilk kurallarıyla sonuçlandırılır.

### Uygulamalar

**Uygulamalar** menüsü seçili ürün ve ortamı açar. İşlem öncesi üstteki dört parçalı kimliği kontrol edin. Dar ekranda özetin hemen altındaki bölüm listesini kullanın.

1. **Uygulama listesi** ile yetkiniz olan kurulumları ürün, uygulama veya ortama göre arayın. **Geçiş yap** ile hedefi kontrol edip onaylayın. Hedefteki rolünüz menüye erişebiliyorsa Uygulamalar açılır. Alttaki **Taslaklar ve kurulum talepleri** seçili kapsamı ve oluşturma izniniz varsa bu kapsamdan başlattığınız, henüz kurulmamış diğer kapsamların kayıtlarını gösterir. Burada filtreleme veya inceleme oturumunuzu başka uygulamaya taşımaz.
2. **Yeni uygulama** için oluşturma izni gerekir. Teknik kimliği, amacı ve sorumluları girin. Yönetim kurulumunda önerilen rota sabittir. Taslak gönderim yetkisi sağlamaz. İşletme kotası isteğe bağlıdır ve **Kullanım** ekranından yönetilir.
3. **Ayarları düzenle** ile kurulu uygulamanın erişimini ve kopya yetkisini teklif edin. Doğrudan içerik için yayın gerekmez. Yönetilen içerikler için [E-posta stüdyosunu](../integrations/template-library.md) kullanın.
4. **Bağlantı** bölümünde uygun kimlikle denetimi açın ve [ürün sunucusu adımlarını](../integrations/email.md) izleyin. **İşlem geçmişi** uygulama olaylarını, ana menüdeki **Erişim geçmişi** personel işlemlerini gösterir.
5. **Gönderimi duraklat** yeni kabul ve gönderimi durdurur. **API anahtarları** bölümündeki iptal tek anahtarı etkiler. **Tüm erişimi durdur** tüm ürün erişimini sonlandırır. [Yeniden açma](private.md) için yeni kimlikler ve bağımsız inceleme gerekir.

### Görev ekranları

- **Teslimat** ekranında dönem ve veri zamanını kontrol edin. **İnceleme**, **Sırada** ve **Sağlayıcıda** gruplarında gönderici profili, durum, adet ve son değişiklikten beri en uzun süreyi karşılaştırın. Uygulama duraklatma ve anahtar iptalinde tam kapsamı ve iş kaydını doğrulayın. Tekrar açma bağımsız operatör işlemidir.
- **Mesaj takibi** tam kimlikle çalışır. Geçmişi yenileyebilir, mesaj kimliğini kopyalayabilirsiniz. Olay zamanı ile geri bildirimin varışını karıştırmayın.
- **Finans** ekranında gün aralığını ve para birimini seçilen satırdan doğrulayın. Farklı, eşleşmiş ve faturasız kalemleri filtreleyin. CSV tüm para birimlerini, tam kapsamı, UTC aralığını, sürümü ve mikro birim tutarlarını içerir. Bitiş hariçtir. Mesaj ayrıntısı dışarı aktarılmaz.
- **Şablonlar** ekranında [ürün, marka ve sürüm yönetimini](../integrations/template-library.md) izleyin. Stüdyo, HTML ve metin alanlarını destekler. Dosya yüklemesi panelde yoktur. Deneme, geliştirme kutusunda da gerçek bir yerel kabul oluşturur ve sayaçlara girer. Durdurulan kapsamda deneme yapılamaz.

## Başlatma

[Kurulumdan](../engineering/delivery.md) sonra `pnpm demo:portal` çalıştırın. Terminaldeki yerel hesap yönergelerini ve [yalıtılmış panel adımlarını](#yalıtılmış-panel-denemesi) izleyin. Bu ortam gerçek posta göndermez.

## Raporlar

Kabul dönemi UTC takvim günlerine göre bugünü içeren 1, 7 veya 30 gündür. İlk ve son zaman ile veri okuma anını ayırın. Gönderim bütçesinde 24 saatlik hareketli pencere geçerlidir. Her mesajı bir kez sayın. Sonradan gelen şikâyet aynı mesajın teslim kanıtını silemez. Geri bildirim tablosu alınma gününe göre olayları sayar. Eksik olay zamanını tahmin etmeyin. Kuyruk süresi ilk uygun zamandan ilk denemeye, aktarım süresi kabul gören denemenin başlangıcından o denemenin kaydına kadar milisaniye cinsindendir. Yeniden deneme bekleyişi ve sonradan gelen kanıtla kesinleşen ücret aktarım süresine girmez. Doğrudan onay zamanı eksikse örnek sayısı görünür. Teslim kanıtı bekleyen, geciken ve belirsiz mesajları ayrı izleyin. Çelişkili kanıtta oranlar gizlenir. Aynı fatura revizyonundaki çelişkili tutarları dosyada düzeltmeden raporu kullanmayın. Eksik veri, geçersiz payda ve gerçek sıfır farklıdır.

Fatura deneyi için yalnız sentetik kayıtları giriş dosyasının yanındaki `staff-audit.invoices` dosyasına JSON dizisi olarak koyun. Dosya aynı kullanıcıya ait, `0600` izinli, en fazla 64 KiB ve 128 kayıt olmalı. Hatalı dosyada yalnız defter verileri gösterilir. Aşağıdaki örneğin tarihlerini seçilen UTC dönemine uyarlayın. `end` hariçtir. Uygulama, dönem ve para birimi aynıysa en yüksek revizyon kullanılır. Fark, fatura eksi düzeltme eksi kesinleşen tahmindir. Rezervasyon ayrı kalır. Dosyadaki tutarlar tamsayı mikro birimdir. Panelde para birimiyle gösterilir. Örneğin `1234567` mikro birim Türkçe arayüzde `1,234567` olur.

```json
[{"scope":"hodetech/sample/backend/development","start":"2026-12-23T00:00:00.000Z","end":"2026-12-24T00:00:00.000Z","currency":"USD","revision":1,"total":112,"adjustment":2}]
```

## Sınırlar

Rapor dönemi UTC takvim günlerini kapsar. Bitiş sınırı hariçtir. `asOf` raporun okuma zamanıdır. Zamanı eksik kayıtlar ve henüz kesinleşmeyen teslimatlar sıfır gecikme veya başarı sayılmaz. Geçici retler ile bastırılan iletileri kalıcı retlerden ayrı inceleyin.

Anahtar iptali yalnız seçilen anahtarı etkiler. Kapsamı durdurmak için **Gönderimi duraklat** kullanın.

## M4c özel kurulum

Yalnız izole kurulumda, teslimat şeması 010 sonrası, yazıcılar kapalı ve geri okunmuş bağımsız yedekle ilerle. Ayrı NOINHERIT, yetkisiz ve grup üyeliği olmayan `hc_panel`, `hc_sync`, `hc_archive` hesapları aç. Sahip [personel 001](../../db/staff/001.sql), [002](../../db/staff/002.sql), [003](../../db/staff/003.sql), [hizmet 011](../../db/011.sql), [personel 004](../../db/staff/004.sql) ve [hizmet 012](../../db/012.sql) geçişlerinden yalnız eksik olanları sırasıyla birer kez, ardından [yetkileri](../../db/staff/roles.sql) uygular. Önce [002 geçiş denetimini](../engineering/delivery.md#staff-schema-002) tamamla. [Hizmet](../../db/roles.sql), [rapor](../../db/reports.sql) ve [operatör](../../db/operator.sql) izinlerini de yenile. [Kapalı kurulum ve yayın](private.md) sırasını tamamla. Her süreç yalnız kendi korumalı `HC_STAFF_DIR` dizinini görür. `node dist/src/staff/main.js` sonuna aşağıdaki modu ekle. Testte sentetik kimlik kullan. Başlangıçta yazma kapalıdır.

- Tümü için [onaylı plan ve bağımsız makine bağını](../../src/platform/plan.ts) `plan` ve `machine` dosyalarına, aynı uygulama kayıtlarını `registry` dosyasına bağla. Her gerekli bağlantıyı `<rol>/database` üzerinden sağla. `db.<panel alanı>`, ayrı oturum açma rolü, doğrulanmış TLS ve planın veritabanı adı zorunlu. İzin ve sahiplik için [özel kuralları](private.md) kullan.
- `sync` için `hc_sync` ve korunan `snapshot` gerekir. Kimlik sorumlusu bir tam kaydı atomik olarak en geç 30 saniyede bir yeniler. [Girdi şemasında](../../src/staff/sync.ts) `issuer, generation, sequence, at, reason, people` zorunlu. Kişi için `sub, label, factor, scopes` sağla. Faktör kurtarmada sayacı artır. Eksik kişi ayrılmış sayılır. Yalnız ilk çağrıda her kapsama `setup` dizisi içinde `scope, admins` sağla. İstersen bağımsız `approver` eşle. İki ayrı yöneticinin ve varsa bağımsız onaycının kimliğini MFA ile doğrula. İmzalı tek yetkili profilinde yalnız sabitlenmiş yöneticiyle başla. İlk kayıt yinelenemez. Kaynağın tamlığı veya imzası doğrulanmadığında eşitleme yapma. 60 saniye sonunda korumalı erişim kapanır.
- `panel` için `hc_panel`, kurumsal istemci `secret`, `cert.pem`, `key.pem` ve `invoices` (yoksa `[]`) sağla. Ürün bağlıysa ayrıca `hm_operator` ve `hm_reports` gerekir. `management` kurulumunda bu iki bağlantı açılmaz. Özel HTTPS 8443’e yalnız yönetilen giriş yönlendirilir. OIDC dönüşü `https://<panel alanı>/staff/v1/callback`. Geliştirmede varsa `editor/<tam kapsam>` dizininde `token, ca.pem, cert.pem, key.pem` ile `https://api.<panel alanı>` bağlantısı yapılır. Bu malzemeyi diğer ortamlara taşıma.
- `archive` için `hc_archive` ve bağımsız, silme ve değiştirmeye kapalı `archive` dizini gerekir. Sık çalıştır. Çağrı başına en fazla 100 olay aktarılır. 60 saniyeyi aşan gecikmede çıkış 2, hatada 1. İkisini de bağımsız alarm kanalına bağla. Arşiv ve MFA kabulü olmadan yazma açma. Yetkili operatör yazma iznini `staff.install.readonly` ile, tam kilidi `locked` ile yönetir. Panelin bu izinleri yoktur.
- Belirsiz işlemde önce bağımsız [durumu incele](access.md). `reconcile` için `hc_sync` ve iki kişi tarafından doğrulanmış `decision` içinde `id, scope, generation, reason, outcome` (applied veya denied) sağla. Kesin kanıt olmadan yeniden deneme veya sonuç yazma.
- Yedekten dönünce bağlantıları kapalı tut. Sahip [kurtarma betiğini](../../db/staff/recover.sql) `psql -v ON_ERROR_STOP=1` ile, dışarıdan yeni `new_generation`, `ticket` ve bağımsız `sequence_floor` vererek çalıştırır. Üyelikler askıya alınır. Yetki, işlem ve arşiv farklarını bağımsız karşılaştır. Onaylı güncel yöneticileri yeni revizyon ve denetimle eşleştirmeden kilidi açma. Eski panelle devam etme.

M4c-05 · Kilit ve yazma izni yalnız sahip tarafından değiştirilebilir. Eşitleme hesabı bunları değiştiremez. Arşiv süreci doğru güven neslini doğrular ve dosya ile klasörün kalıcı yazımı bitince teslim alındısını kaydeder.

## Keycloak dizin bağlantısı

Önce [yalıtılmış giriş provasını](../engineering/delivery.md#reproducible-checks) `pnpm test:keycloak` ile çalıştır. Deneme hesabı ve sanal anahtar yalnız bu testte kullanılır. Canlı kabulde aynı akışı kuruma ait iki ayrı geçiş anahtarıyla ve erişim iptaliyle doğrula.

Panelde **Kurumsal hesabımla giriş yap** kullanıcıyı kurumun özel Keycloak giriş sayfasına götürür. Geçiş anahtarı doğrulandıktan sonra kullanıcı panele döner ve yetkili olduğu kapsamı seçer. Kimlik yöneticisi hesabı ve doğrulama yöntemlerini yönetir. HodeConnect yöneticisi **Kullanıcılar** ekranından üyelik ve rol verir. Keycloak hesabı açılması tek başına panel yetkisi sağlamaz. Ürün API istekleri bu akışı kullanmaz.

**İlk hesap kontrolü.** Safari’de yeni bir oturumda `https://<kimlik alanı>/realms/<realm>/account/` adresini aç. Önce tarayıcının sunucu adına ve sertifika zincirine güvendiğini doğrula. TLS uyarısını geçme. İşletim sistemindeki adla sınırlı güveni her tarayıcı aynı biçimde değerlendirmeyebilir. Anahtar kaydı tamamlandığında oturumu kapatıp parola ve geçiş anahtarıyla tekrar giriş yap. Hata kaydından yalnız hata sınıfını al. Tam giriş adresi, çerez veya erişim kodu paylaşma.

Keycloak içe aktarmasında kişisel hesap işlemleri için `account` istemcisinin `view-profile` ve `manage-account` rollerini kullanıcıya açıkça ata. Hesap yönetiminde de `account-console` asgari ACR değerini `hc-webauthn` olarak doğrula. Hesap sayfasına giriş, HodeConnect yöneticiliği vermez. Dizin hesabına kişisel hesap rolleri verme. Geçici kurulum istemcisini kaldır ve normal servisle dizin okumasını yeniden dene.

1. Personel için ayrı bir realm kullan. Kurulumdaki `issuer` tam olarak `https://<kimlik alanı>/realms/<realm>` olsun. Özel CA'yı tarayıcıya ve ilgili Node süreçlerine (`NODE_EXTRA_CA_CERTS`) tanıt. Yalnız kimlik doğrulama uçlarını personel ağına aç. Yönetim API'sini bu girişten geçirme.
2. [Panel istemcisi](../../src/staff/oidc.ts) gizli istemcidir. Yalnız yetkilendirme kodu akışını ve PKCE S256'yı aç. Tam dönüş adresi `https://<panel alanı>/staff/v1/callback`. RS256 imzalı ID token içinde tek `aud` panel istemcisi, `sub` kalıcı kullanıcı UUID'si olmalı. `auth_time`, `nonce` ve `acr` alanlarını doğrula. [Keycloak ACR eşlemesini](https://www.keycloak.org/docs/latest/server_admin/) gerçek WebAuthn doğrulaması gerektiren seviyeye bağla. `hc-webauthn` sabit bir iddia olamaz. Yalnız parolayla bu seviyeye ulaşılamadığını sına.
3. Eşitleme için ayrı, yalnız servis hesabı kullanan gizli istemci oluştur. Etkileşimli giriş ve doğrudan parola akışını kapat. Yalnız personel realm'inde kullanıcı okuma yetkisi ver. Yalıtılmış provada `realm-management/view-users` kullanıldı. [Keycloak 26.8 geçişi](https://www.keycloak.org/docs/latest/upgrading/) için `kc-admin-api` istemci kapsamını mutlaka `Optional` türünde ata. Bu atama zorunludur. [Bağlayıcı](../../src/staff/keycloak.ts) bu kapsamı ister ve [Admin REST](https://www.keycloak.org/docs-api/latest/rest-api/index.html) üzerinden yalnız onaylı kimlikleri ve doğrulama yöntemlerini okur. Panel istemcisine bu yetkiyi verme.
4. `hc_sync` sürecinin korumalı dizinine ayrı `directory-secret` ve `keycloak` dosyalarını bağla. İkincisi tek bir JSON nesnesidir. İçindeki `people` alanı tam kullanıcı listesidir. `issuer`, `generation`, `reason`, `people` ve yalnız ilk çalışmada `setup` alanlarını yukarıdaki gibi doldur. `client` eşitleme istemcisinin adıdır. İsteğe bağlı `creators` süreli yetkileri her turda eksiksiz ver. Kişi başına `sub, label, scopes, factor` yanında onaylı kullanıcı kaydının `notBefore` değerini (yoksa 0) ve `credentials` özetini ekle. Bu özet korumalı ortamda kullanıcının `GET /admin/realms/<realm>/users/<sub>/credentials` yanıtından `credentialFingerprint` ile hesaplanır. İşlev bütün yöntemlerin yalnız tür ve kimliklerini kullanır. Geçiş anahtarı yoksa veya kayıt yinelenmişse sonuç geçersizdir. Ham yanıtı kaydetme. Yeni yöntemi bağımsız doğrula, `factor` sayacını artır ve onaylı listeyi atomik yenile. Değişen özeti otomatik kabul etme.
5. `node dist/src/staff/main.js keycloak` bir tur çalışır. İlk başarılı işlemden sonra `setup` alanını kaldır. Örneğin her 20 saniyede bir, önceki tur bitmişse başlat. Aynı anda dosyadan `sync` çalıştırma. Sürüm ve zaman damgası toplama başında üretilir. En çok 128 kişi, dörder paralel okuma ve toplam 15 saniye ağ süresi desteklenir. Bunlar personel dizinine aittir. Gönderim kotasını etkilemez.
6. Devre dışı hesap, bekleyen zorunlu işlem, farklı `notBefore` veya yöntem değişikliği kişiyi tam listeden çıkarır. Başarılı eşitleme ilgili oturumları, üyelikleri ve bekleyen davetleri iptal eder. Hesabı yeniden açmak eski rolleri geri getirmez. Kullanıcı silmeden önce listeden çıkar ve iptali doğrula. 404 dahil eksik veya hatalı okuma bütün yenilemeyi durdurur. Hatalı çıkışa alarm ver. Son başarılı kayıttan 60 saniye sonra korumalı erişim kapanır. Geri dönüşte eşitleme zamanlayıcısını durdur, istemciyi kapat ve yalnız aynı neslin yeni, tam ve daha yüksek sıra numaralı onaylı kaydıyla `sync` kullan. Eski oturumları geri yükleme.

[Personel 004 geçişi](../engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) sonrasında ilk Keycloak eşitlemesi, yöntem özeti veya onaylanan `notBefore` değiştiğinde olduğu gibi önceki oturumları kapatır. Yöntem değişikliğinde `factor` değerini artırma yükümlülüğü devam eder. Sayaç değişmemiş olsa bile oturum kapanır. Gelecekteki `notBefore` erişim sağlamaz. Tek yetkili kurulumunda ayrı bir `approver` davet edilebilir. Bu rol yönetici veya yayın yetkilisi olmaz. Oluşturma yetkisi dolan yönetici kendi yönetim alanındaki eski taslak ve kapalı isteklerini okuyabilir. Yeni kayıt ve düzenleme için süreli yetki gerekir.

## Yalıtılmış panel denemesi

`pnpm demo:portal` geçici PostgreSQL, sentetik kimlik sağlayıcısı, yerel API konsolu ve yalnız loopback HTTPS paneli açar. Varsayılan portlardan biri doluysa başlatıcı yalnız o port için boş bir yerel port seçer. Her iki bağlantıyı aynı terminalden alın. Eşzamanlı demolar aynı sunucu adında oturum çerezi paylaşabileceği için ayrı tarayıcı profilleri kullanın. Yalnız yerel portal denemesi geçici, kendinden imzalı sertifika kullanır. Kalıcı güven ayarlarınızı değiştirmeyin. Otomatik deneme için `pnpm test:portal` kullanın. Sentetik giriş ekranında **Ece Deniz · admin** ile `sample / backend` seçin. Can Derin’i desteğe davet edin. Ayrı profilde `guest` ile kabul edin. Onayı denemek için `guest` ile finans rolü isteyin ve `approver` ile inceleyin. Konsol yalnız `sample / backend` için mesaj üretir. `admin` ile `relavium / identity` veya `uptimefinch / notifier` seçerek bu ürünlerin örnek şablonlarını inceleyin. Kapanışta geçici kurulum silinir. Barındırılan panelin verisi kendi PostgreSQL’inde saklanır.

Ortam geçişleri yalnız bağımsız onaylı `destinations` listesinde aynı kurum, proje ve uygulamanın farklı ortamına yapılır. Her hedef için `scope` ve `domain` eşlenir. Kaynak oturum kapanır. Hedefin kimlik ve üyelik denetimi yeniden çalışır. Giriş sayfasını kişisel bilgi veya dönüş parametresiyle paylaşmayın.

Geri yüklemeden sonra önceki bekleyen işlemleri yeniden göndermeyin. `hc_sync` ile her birini dış kanıta göre, **yeni kurulum nesli** ve özgün işlem kimliğiyle uzlaştırın. Eşleştirme kurulumun güncel nesline bakar. Eski karar kimliği kayıtta korunur. Sonuç belirsizken yazılar kapalı kalır. Kapsam durdurma için ayrı acil işlem alanı vardır.

**Kurtarma ve işlem sonucu.** Yeni nesilde [sahip işlemini](recovery.md) kullan. İşlem kimliği sunucuda bulunamadığında panel onayla `result.closeMissing` gönderir. Kaydı olmayan kimlik için kalıcı ret kaydı açılır. Aynı kimlikle gecikmiş işlem artık uygulanamaz. Var olan kayıt güncellenmez. Bekleyen, başka kapsamda olan veya sonucu doğrulanamayan işlemi yeniden gönderme.

**Salt okunur kurulum kaydı.** Oluşturma yetkisi sona erdiğinde kayıt sahibi yönetici Uygulamalar listesinden kendi taslaklarını ve kapalı isteklerini inceleyebilir. Kapalı istekte kurulum ekibiyle kapsam, sürüm ve kayıt özetini korumalı kanalda karşılaştır. İstek başka yöneticilere veya yayın denetleyicisine otomatik yetki vermez. Eski nesildeki bir isteği kurulum kanıtı olarak kullanma.

## Staff integration · M4c-04

[Private OpenAPI](../../contracts/staff.openapi.json) is reserved to the staff BFF. The staff examples below cover staff access only. See [M4e](#m4e) for v2 studio and reporting commands. Use HTTPS same-origin JSON, the session cookie, `X-Staff: 1` and the profile CSRF proof. Read the current scope before each command. Supply a fresh UUID for mutations and the target revision. Read `result` after an interrupted write. Never retry an unknown external effect automatically. Regenerate with `pnpm build && node scripts/staff-contract.mjs write`. In staff 1.2, `profile` bootstraps the CSRF value. Every other action requires `X-CSRF`. `applicationStatus` and `applicationSave` manage proposals. `controls`, `probe`, `certificate` and `stop` handle access. The command `assign` grants access immediately. `request` creates an invitation for `accept` or `decline` by its subject. Only `requestRole` starts a new independent review. A reviewer uses `decide`, the applicant can `withdraw`. Use the membership revision to start an action, then the invitation ID and its own revision for a decision. See [staff procedures](../runbooks/staff.md).

Each example has a distinct synthetic operation ID. A second decision requires a fresh ID. A read-only panel returns 423 for invitation acceptance. For 403 with the reauth hint, sign in again and review before confirming.

Staff commands require an operation ID exactly when they change state. Profile, result and list queries omit it. A login may return 429 or 503 before redirecting.

[Private panel image verification](../engineering/delivery.md#reproducible-checks) includes the Keycloak reader. Host build permissions do not change the client API or the access requirements for runtime credentials.

## M4e

`pnpm demo:portal` ile yalıtılmış oturum açın. Başlıktaki kapsamı kontrol edin. **Uygulamalar** bölümünde kapalı bir v2 taslağı açmak gönderim yetkisi vermez. Şablon ve işletme kotası isteğe bağlıdır. Ürünlere yönetim anahtarı vermeyin.

- **E-posta stüdyosu** yerel geliştirmede kendi içeriğiniz veya yönetilen şablonunuz için [çalışan örnekleri](../integrations/v2.md) kullanır. Örnek adres ve veriyle deneyin. Kaydetmeden önce dili ve önizlemeyi, yayımlamadan önce sürümü kontrol edin. Gelişmiş tanımda değişken tipleri ve bileşenler bulunur. Çakışmada yaptığınız değişikliği güvenli yerde tutup son revizyonu okuyun. Deneme kutusunda yönetici alıcı durumunu yenileyebilir.
- **Kullanım** ekranında başlangıç dahil, bitiş hariç UTC aralığını ve gruplama saat dilimini seçin. Kabul edilmiş grup, gönderilmiş grup veya dönem içindeki hareket sorularını ayırın. Uygulama karşılaştırması yetkili yöneticide görünür. Şablon satırından sözleşme ve içerik sürümüne inin. Etkinlik olmayan dönemleri grafikten saymayın. Eksik geçmişi sıfır kabul etmeyin. Dışa aktarmadan önce filtreleri uygulayın. CSV kapsamı seçili uygulamadır.
- **Kural ekle veya düzenle** altında **Güncel kullanımı hesapla** seçeneği, mevcut pencerede kaydedilmiş kullanımı önerilen eşikle karşılaştırır. Geçmişte hangi iletilerin engelleneceğini tahmin etmez. **Eksik geçmiş** görürseniz uygulama tarihini ve geri yükleme kayıtlarını kontrol etmeden engellemeyi etkinleştirmeyin. Kuralın geçerli penceresi ve saat dilimini ayrıca inceleyin. Yalnız uygulanacak kural için engelleme seçin. Yetkili kapsam, gerekçe ve değişiklik özetini doğrulayın. Başka bir yönetici güncellediyse yeniden okuyun. Kuralı kaldırmak geçmiş kullanımı silmez. Sağlayıcının kapasitesi ve teknik korumalar devam eder.
- **Mesaj takibi** için makbuzdaki ilgili alıcının kimliğini kullanın. Sağlayıcı kabulü ile son teslimi ayırın. Belirsiz işlemde yeni ileti üretmeden önce [durumu uzlaştırın](../integrations/events.md). Üretimde menü görünürlüğü rol, kurulum ve etkin kimliklere bağlıdır.

`designWrite`, `trialSend` ve `quota` için personel işlem kimliğini, kapsamı ve özgün isteği koruyun. Sonuç belirsizse önce `result` okuyun. Aynı yetkiliyle aynı işlemi tekrar kullanın. Tasarım ve kota değişikliği işlem kimliği, sentetik gönderim aynı `intent` ile eşleşir. Sonuç makbuzu yalnız revizyon veya ileti kimliklerini taşır. Yetki değişmişse ya da aşağı akış kanıtı bulunamıyorsa işlemi beklemede tutup iki kaydı uzlaştırın. Yeni anahtar üretmeyin. Beş dakikalık yeniden doğrulama uyarısında taslağınızı güvenli biçimde koruyun. Oturum kapanınca kaydedilmemiş içerik silinir.

[Stüdyo bağlantıları](private.md#synthetic-trial-identity) ayrı yetki gerektirir. Şablon düzenleme ve sentetik gönderim için ayrı v2 kimlikleri kullanın. Erişim kayıttan önce ve gönderim sırasında kontrol edilir. Deneme reddedilirse önce seçili kapsamı, duraklatma durumunu ve deneme yetkisini doğrulayın. Önceki işlem belirsizse yeni deneme açmadan sonucunu kontrol edin. [Rapor tarihleri, kısmi sonuç ve kota anlamları](../integrations/v2.md#raporu-yorumlama) dışa aktarımlar için de geçerlidir.
