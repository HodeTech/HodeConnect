# HodeConnect · Yerel personel paneli

**Tek personel arayüzü · 25 Aralık 2026.** Günlük işler için özel portalı, yerel inceleme için `pnpm demo:portal` komutunu kullanın. Menü, rapor, mesaj takibi, uygulama ve şablonlar ortak modüllerdir. Giriş yöntemi ve görünen işlevler ortama ve role bağlıdır.

| Başlatma | Personel | API konsolu | Kimlik ve veri |
| --- | --- | --- | --- |
| `pnpm demo:portal` | [3143](https://127.0.0.1:3143/) | [3141](http://127.0.0.1:3141/) | Sentetik kurumsal giriş, altı rol, geçici PostgreSQL, yalnız `sink` |
| `pnpm demo:staff` | [3102](http://127.0.0.1:3102/) | [3101](http://127.0.0.1:3101/) | Geçici parola ve tek kullanımlık kod, dört rol, yalnız `sink` |
| `pnpm dev` | [3202](http://127.0.0.1:3202/) | Terminalde verilen tek kullanımlık 3201 bağlantısı | Amazon deneme rolleri, kalıcı staging verisi ve onaylı gerçek gönderim riski |
| Özel kurulum | Yönetilen HTTPS adresi | Paket dışında | Gerçek kurumsal OIDC, kalıcı üyelik, kapsam yetkileri ve ikinci kişi onayı |

**Mesajı kontrol etme.** Konsoldan gönderim yanıtındaki `msg_…` kimliğini alın. Aynı ortamda `support` veya `operations` ile **Mesaj takibi** ekranına yapıştırın. Tam kimlik gerekir. Alıcı, gövde ve giriş kodu gösterilmez. Geçmişte olay zamanı ile kanıtın alınma zamanını ayırın. Sonuç belirsiz veya gecikmişse yeni gönderim oluşturmayın. Kopyaları kendi kimlikleriyle sorgulayın.

**Rapor ve kontrol.** `operations` dönem özetini ve ayrıntıları inceler. `finance` maliyet ve fatura farkını ayrı para birimlerinde görür. Eksik fatura sıfır tutar anlamına gelmez. **Uygulama** ekranında kapsam, rota, limit, devre dışı bırakma ve duraklatma durumlarını kontrol edin. Etkin bir uygulamada bile sağlayıcı veya kota gönderime izin vermeyebilir. `editor` yalnız geliştirmede şablon arar, iki dilde önizler ve sürüm yönetir. [Kılavuz](../integrations/email.md) aynı mesajın ürün tarafından takibini gösterir.

**M4c personel paneli.** `pnpm demo:portal` [yalıtılmış denemeyi](#yalıtılmış-panel-denemesi) açar. [Özel kurulum](#m4c-özel-kurulum) kurumsal giriş ve kalıcı üyelik kullanır. Aşağıdaki eski demo hesaplarını ve Amazon deneme kodlarını bu ortama taşımayın.

**Amazon SES denemesi.** [`pnpm dev` ile başlatılan ortamda](amazon.md) panel 3202 portunu kullanır. Terminaldeki `operations` giriş komutuyla aynı kalıcı test defterini görüntüleyin. `support` ve `finance` da kullanılabilir. Düzenleme ve yayınlama bu profilde kapalıdır. Gönderim API konsolunda ayrıca onaylanır. Aşağıdaki 3102 kurulumu çevrimdışı demo içindir.

## Başlatma

[Kurulumdan](../engineering/delivery.md) sonra `pnpm demo:staff` çalıştırın. Bu komut `demo:ui` yerine aynı API’yi, API konsolunu ve ek olarak [personel panelini](http://127.0.0.1:3102/) başlatır. Üç port da yalnız `127.0.0.1` üzerindedir. Güvenilir, tek kullanıcılı bir makine kullanın. Port yönlendirmesi yapmayın.

Terminaldeki `node scripts/staff-code.mjs … editor` komutunu ikinci terminalde çalıştırın. Kullanıcı, geçici parola ve altı haneli kodu girin. Yeni kod için sonraki 30 saniyelik dönemi bekleyin. Son sözcüğü aşağıdaki rollerden biriyle değiştirebilirsiniz. Parolayı, kodu ve dosya içeriğini paylaşmayın. Sekmeyi yenilemek oturumu tarayıcıdan kaldırır. Sunucuda oturum 15 dakika geçerlidir. Çıkış yapınca veya aynı rolle yeniden girince önceki oturum kapanır.

| Kullanıcı | Deneme |
| --- | --- |
| `operations` | **Teslimat ve maliyet** ekranında UTC dönemini seçin. API konsolundan örnek gönderin, mesaj kimliğiyle arayın. Uygulama sekmesinde kapsamı, göndericileri, rota türünü ve sınırları doğrulayın. Duraklatma veya anahtar iptalini en son deneyin. |
| `support` | Yalnız `msg_…` kimliğiyle durum ve olay zamanlarını okuyun. Adres ve içerik aranamaz. Son 50 olay alınma zamanına göre listelenir. Eksik zamanlar en sondadır. Daha eski kayıtlar varsa uyarı çıkar. |
| `finance` | Yalnız deneme ve maliyet toplamlarını inceleyin. Fatura yoksa fark boş kalır. |
| `editor` | İki dilde [şablon geliştirin](../integrations/template-library.md). Yönetim anahtarı sunucuda kalır. |

Değişikliklerde üstte gösterilen kapsamı tam olarak girin. Gerekçeyi temsil eden iş kaydı biçimi `OPS-123`. Yeni kabul ve aktarımı durdurma ya da kimlik bilgisi iptali mevcut [operatör komutlarını](access.md) kullanır. Yeniden açma panelden yapılamaz. Denetim sürümü çakışırsa (409) durumu yenileyin ve işlemin hâlâ gerekli olduğunu doğrulayın. Şablon çakışmasında (412) yerel değişiklikleri güncel sürümle karşılaştırın. Taslak kaydı için verdiğiniz onay yayınlama, kapatma veya silme izni vermez. Yanıt kaybolursa tekrar göndermeyin. Panel yazmalarını durdurun. Geçici dizindeki `staff-audit` içinde başlangıç ve sonucu işlem kimliğiyle eşleştirin. Servis geçmişiyle kapsamı, hedefi, işlemi ve sürümü, `hm_control` kaydıyla ayrıca gerekçe kodunu karşılaştırın. Panel işlem kimliği servis kayıtlarına yazılmaz. Sonuçsuz `pending` kaydını incelemeden devam etmeyin.

## Raporlar

Kabul dönemi UTC takvim günlerine göre bugünü içeren 1, 7 veya 30 gündür. İlk ve son zaman ile veri okuma anını ayırın. Gönderim bütçesinde 24 saatlik hareketli pencere geçerlidir. Her mesajı bir kez sayın. Sonradan gelen şikâyet aynı mesajın teslim kanıtını silemez. Geri bildirim tablosu alınma gününe göre olayları sayar. Eksik olay zamanını tahmin etmeyin. Kuyruk süresi ilk uygun zamandan ilk denemeye, aktarım süresi kabul gören denemenin başlangıcından o denemenin kaydına kadar milisaniye cinsindendir. Yeniden deneme bekleyişi ve sonradan gelen kanıtla kesinleşen ücret aktarım süresine girmez. Doğrudan onay zamanı eksikse örnek sayısı görünür. Teslim kanıtı bekleyen, geciken ve belirsiz mesajları ayrı izleyin. Çelişkili kanıtta oranlar gizlenir. Aynı fatura revizyonundaki çelişkili tutarları dosyada düzeltmeden raporu kullanmayın. Eksik veri, geçersiz payda ve gerçek sıfır farklıdır.

Fatura deneyi için yalnız sentetik kayıtları giriş dosyasının yanındaki `staff-audit.invoices` dosyasına JSON dizisi olarak koyun. Dosya aynı kullanıcıya ait, `0600` izinli, en fazla 64 KiB ve 128 kayıt olmalı. Hatalı dosyada yalnız defter verileri gösterilir. Aşağıdaki örneğin tarihlerini seçilen UTC dönemine uyarlayın. `end` hariçtir. Uygulama, dönem ve para birimi aynıysa en yüksek revizyon kullanılır. Fark, fatura eksi düzeltme eksi kesinleşen tahmindir. Rezervasyon ayrı kalır. Dosyadaki tutarlar tamsayı mikro birimdir. Panelde para birimiyle gösterilir. Örneğin `1234567` mikro birim Türkçe arayüzde `1,234567` olur.

```json
[{"scope":"hodetech/sample/backend/development","start":"2026-12-23T00:00:00.000Z","end":"2026-12-24T00:00:00.000Z","currency":"USD","revision":1,"total":112,"adjustment":2}]
```

## Sınırlar

Rapor dönemi UTC takvim günlerini kapsar. Bitiş sınırı hariçtir. `asOf` raporun okuma zamanıdır. Zamanı eksik kayıtlar ve henüz kesinleşmeyen teslimatlar sıfır gecikme veya başarı sayılmaz. Geçici retler ile bastırılan iletileri kalıcı retlerden ayrı inceleyin.

[SES staging panelinde](amazon.md) yalnız seçilen anahtar iptal edilir. Yeniden başlatmada oluşturulan yeni anahtar bu iptalden etkilenmez. Kalıcı durdurma için kapsamı duraklatın. `pnpm demo:staff` ve `pnpm demo:portal` için `Ctrl+C` veya bir saat sonunda geçici veritabanı silinir. `pnpm demo:staff` geçici hesap dosyalarını da kaldırır. Panel hatasında servis bağımsız çalışabilir. Komut satırı ve API kontrolünü ayrıca doğrulayın. `pnpm demo:staff` tek makinede parola ve TOTP üretir. İki faktörün bağımsız teslimi, gerçek personel kimliği ve ayrıcalık artışı onayı, korumalı denetim arşivi, kişisel veriler, gerçek faturalar ve erişilebilirlik kullanıcı çalışması [M4b](../roadmap/phases/04b-console/README.md) kabulünde ayrıca doğrulanır. Bu sunucuyu yayınlamayın.

## M4c özel kurulum

Yalnız izole kurulumda, teslimat şeması 010 sonrası, yazıcılar kapalı ve geri okunmuş bağımsız yedekle ilerle. Ayrı NOINHERIT, yetkisiz ve grup üyeliği olmayan `hc_panel`, `hc_sync`, `hc_archive` hesapları aç. Sahip [personel 001](../../db/staff/001.sql) geçişini bir kez, ardından [yetkileri](../../db/staff/roles.sql) uygular. `hm_reports` ve `hm_operator` için mevcut dar izinler korunur. Her süreç yalnız kendi korumalı `HC_STAFF_DIR` dizinini görür. `node dist/src/staff/main.js` sonuna aşağıdaki modu ekle. Testte sentetik kimlik kullan. Başlangıçta yazma kapalıdır.

- Tümü için [onaylı plan ve bağımsız makine bağını](../../src/platform/plan.ts) `plan` ve `machine` dosyalarına, aynı uygulama kayıtlarını `registry` dosyasına bağla. Her gerekli bağlantıyı `<rol>/database` üzerinden sağla. `db.<panel alanı>`, ayrı oturum açma rolü, doğrulanmış TLS ve planın veritabanı adı zorunlu. İzin ve sahiplik için [özel kuralları](private.md) kullan.
- `sync` için `hc_sync` ve korunan `snapshot` gerekir. Kimlik sorumlusu bir tam kaydı atomik olarak en geç 30 saniyede bir yeniler. [Girdi şemasında](../../src/staff/sync.ts) `issuer, generation, sequence, at, reason, people` zorunlu. Kişi için `sub, label, factor, scopes` sağla. Faktör kurtarmada sayacı artır. Eksik kişi ayrılmış sayılır. Yalnız ilk çağrıda her kapsama `setup` dizisi içinde `scope, admins, approver` sağla. İki yöneticinin ve bağımsız onaylayanın kimliğini MFA ile ayrı doğrula. İlk kayıt yinelenemez. Kaynağın tamlığı veya imzası doğrulanmadığında eşitleme yapma. 60 saniye sonunda korumalı erişim kapanır.
- `panel` için `hc_panel, hm_operator, hm_reports`, kurumsal istemci `secret`, `cert.pem`, `key.pem` ve `invoices` (yoksa `[]`) sağla. Özel HTTPS 8443’e yalnız yönetilen giriş yönlendirilir. OIDC dönüşü `https://<panel alanı>/staff/v1/callback`. Geliştirmede varsa `editor/<tam kapsam>` dizininde `token, ca.pem, cert.pem, key.pem` ile `https://api.<panel alanı>` bağlantısı yapılır. Bu malzemeyi diğer ortamlara taşıma.
- `archive` için `hc_archive` ve bağımsız, silme ve değiştirmeye kapalı `archive` dizini gerekir. Sık çalıştır. Çağrı başına en fazla 100 olay aktarılır. 60 saniyeyi aşan gecikmede çıkış 2, hatada 1. İkisini de bağımsız alarm kanalına bağla. Arşiv ve MFA kabulü olmadan yazma açma. Yetkili operatör yazma iznini `staff.install.readonly` ile, tam kilidi `locked` ile yönetir. Panelin bu izinleri yoktur.
- Belirsiz işlemde önce bağımsız [durumu incele](access.md). `reconcile` için `hc_sync` ve iki kişi tarafından doğrulanmış `decision` içinde `id, scope, generation, reason, outcome` (applied veya denied) sağla. Kesin kanıt olmadan yeniden deneme veya sonuç yazma.
- Yedekten dönünce bağlantıları kapalı tut. Sahip [kurtarma betiğini](../../db/staff/recover.sql) `psql -v ON_ERROR_STOP=1` ile, dışarıdan yeni `new_generation` ve `ticket` vererek çalıştırır. Üyelikler askıya alınır. Yetki, işlem ve arşiv farklarını bağımsız karşılaştır. Onaylı güncel yöneticileri yeni revizyon ve denetimle eşleştirmeden kilidi açma. Eski panelle devam etme.

M4c-05 · Kilit ve yazma izni yalnız sahip tarafından değiştirilebilir. Eşitleme hesabı bunları değiştiremez. Arşiv süreci doğru güven neslini doğrular ve dosya ile klasörün kalıcı yazımı bitince teslim alındısını kaydeder.

## Yalıtılmış panel denemesi

`pnpm demo:portal` geçici PostgreSQL, sentetik kimlik sağlayıcısı, yerel API konsolu ve yalnız loopback HTTPS paneli açar. Varsayılan portlardan biri doluysa başlatıcı yalnız o port için boş bir yerel port seçer. Her iki bağlantıyı aynı terminalden alın. Eşzamanlı demolar aynı sunucu adında oturum çerezi paylaşabileceği için ayrı tarayıcı profilleri kullanın. Yalnız yerel portal denemesi geçici, kendinden imzalı sertifika kullanır. Kalıcı güven ayarlarınızı değiştirmeyin. Otomatik deneme için `pnpm test:portal` kullanın. Sentetik giriş ekranında `admin` ile Can Derin için destek talebi oluşturun. Ayrı tarayıcı profilinde `approver` ile inceleyin, sonra `guest` ile kabul edin. Kapanışta geçici kurulum silinir. Barındırılan panelin verisi kendi PostgreSQL’inde saklanır.

Ortam geçişleri yalnız bağımsız onaylı `destinations` listesinde aynı kurum, proje ve uygulamanın farklı ortamına yapılır. Her hedef için `scope` ve `domain` eşlenir. Kaynak oturum kapanır. Hedefin kimlik ve üyelik denetimi yeniden çalışır. Giriş sayfasını kişisel bilgi veya dönüş parametresiyle paylaşmayın.
