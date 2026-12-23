# Amazon SES ile yerel gönderim

23 Aralık 2026 · M3-02, M3-03, M4b-01, M4b-02 · [Karar 0014](../decisions/0014-amazon-console.md) · [Sağlayıcı koşulları](ses.md#named-mailbox-tests)

**23 Aralık 2026 · [Stockholm durumu](../roadmap/phases/03-ses/qualification.md#stockholm-access-review).** Üretim erişimi kapalı. AWS’nin istediği ek bilgiler iletildi. Destek kaydındaki ilerleme tek başına gönderim izni sağlamaz. [Süreli denemede](../roadmap/phases/03-ses/qualification.md#timed-sandbox-test) AWS tarafında da zaman sınırı uygulandı. Onaylı test süresi dışında gönderimi kapalı tutun. `pnpm demo:staff` yalnızca sentetik deneme içindir.

## Başlatma

Bu kurulum tek kullanıcılı, güvenilir bir bilgisayarda Stockholm bölgesinde gerçek bir posta kutusu denemesi içindir. Gerçek e-posta ve AWS maliyeti oluşabilir. [Yerel araçlara](../engineering/delivery.md) ek olarak çalışan yerel Docker ve [tarayıcı oturumunu destekleyen AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html) gerekir. Önce aşağıdaki özel kurulum ve hesap onayı tamamlanmış olmalı.

```sh
pnpm dev:login
pnpm dev:check
pnpm dev
```

1. İlk kullanımda veya AWS oturumu sona erdiğinde `pnpm dev:login` çalıştırın. Tarayıcıda izin verilen hesabı seçin. Bölge sorulursa `eu-north-1` seçin. CLI, `hodeconnect` profili için `~/.aws/hodeconnect/config` kullanır. Anahtarları kaynak koduna, sohbet ekranına veya API konsoluna girmeyin.
2. `pnpm dev:check` AWS ve rol kontrollerini çalıştırır. İleti göndermez, kuyruktan olay almaz. Başarısız bir kontrolü atlamayın. `pnpm dev` aynı kontrolleri tekrarladığı için sonraki açılışlarda geçerli oturumla yalnız bu komut yeterlidir.
3. Terminaldeki **tam** `http://127.0.0.1:3201/#…` bağlantısını açın. Kişisel kod adres çubuğundan kaldırılır. Yenilemede aynı terminal bağlantısını tekrar açın. Konsol, 3200 portundaki mTLS API’sine bağlanır. Geçici bağlantıyı veya terminal çıktısını paylaşmayın.
4. Üstte **Amazon SES · Gerçek test gönderimi** yazdığını ve göndereni kontrol edin. `POST /v1/messages` altında tek örneği seçin. `to.address` alanına [SES’te doğrulanmış alıcıyı](#yeni-alıcı) girin. `monitor-change` için sentetik değerler kullanın. CC, BCC, giriş kodu ve ileri tarihli gönderim kapalıdır. İsterseniz şablon listesinden dili seçin. Gönder düğmesi veya klavye kısayolundan sonra son adresleri okuyup yalnız istediğiniz iletiyi onaylayın.
5. `202` uygulamanın kabulüdür. `msg_…` kimliğini saklayın. **Durumu sorgula** ile izleyin. `submitted` sağlayıcı kabulünü, `delivered` teslimat olayını gösterir. Gelen kutusu kontrolü ayrıdır. `queued` veya `retry_wait` için önce durum ve izinleri doğrulayın. İşçi kendiliğinden tekrar göndermez. Gerekirse aynı anahtar ve aynı gövdeyle yeniden onaylayın. Yeni anahtar ayrı bir gönderimdir. Belirsiz sonuçta durun ve [uzlaştırın](recovery.md).
6. [Personel paneli](http://127.0.0.1:3202/) için terminalde yazan `node scripts/staff-code.mjs … operations` komutunu ikinci terminalde çalıştırın. Kullanıcı, parola ve tek kullanımlık kodu girin. `support` veya `finance` için son sözcüğü değiştirin. [Rol kapsamları](staff.md) geçerlidir. Düzenleyici ve şablon yazma yetkisi bu oturumda yoktur. Maliyetler yerel tarifeden tahmindir.
7. İşiniz bitince önce bekleyen sonuçları kontrol edin, ardından `Ctrl+C` ile durdurun. `pnpm dev:logout` CLI oturumunu kapatır. Geçici rol oturumları ayrı sürelerle sınırlıdır. Kalıcı durdurma için test yığınının gönderim iznini de kaldırın.

## Yeni alıcı

Konsoldaki **SES’te adres doğrula** bağlantısı [Stockholm kimliklerini](https://eu-north-1.console.aws.amazon.com/ses/home?region=eu-north-1#/identities) açar. HodeConnect’te sabit bir alıcı listesi yoktur. Her istekte bir adres kullanın.

- Doğrulanmış bir alan adındaki mevcut posta kutularını ayrı ayrı doğrulamanız gerekmez. Alan adının gönderici kimliği olarak doğrulanması o alan adına gelen postanın teslim edilebilir olduğunu göstermez.
- Başka bir alan adı için **Create identity → Email address** seçin. Test adresini yazın ve **Create identity** ile AWS doğrulama e-postasını isteyin. Adres sahibinin bağlantıya tıklamasından sonra **Verified** durumunu kontrol edin. Aynı bölgede doğrulanmış bir adresi her gönderimde tekrar doğrulamanız gerekmez.
- Yeni bir kimlik ekledikten sonra bekleyen sonuçları kontrol edin ve `Ctrl+C` ardından `pnpm dev` ile yeni bir oturum açın. Kabul edilen adresler başlangıçtaki doğrulamalardan ve son kontrolde hâlâ geçerli kimliklerden oluşur. AWS doğrulama iletisi HodeConnect test iletisinden ayrıdır.
- [SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) sınırları bölgeseldir. Üretim erişimi alıcı doğrulamasını kaldırır. Bu oturum üretime kendiliğinden geçmez. Üretime geçmeden önce test rolünü kapatın ve ürün gönderimini [ayrı yetkilendirin](rollout.md).

## Özel kurulum

- Platform sorumlusu, onaylı test kapsamını `.local/amazon/staging.json` içine kaydeder. Dizin `0700`, dosyalar `0600` olmalı. [Sentetik örnekte](../../scripts/amazon/check.mjs) gösterildiği gibi üst düzeyde `application` ve `bindings` vardır. `application`, `credentials` ve `workload` hariç [uygulama profili](../../src/access/registry.ts) ile [ses-sandbox rotasını](../../contracts/examples/ses-sandbox-route.json) içerir. Yeni istemci sertifikası ve geçici anahtar açılışta üretilir. Tek `alerts` göndericisi, tek etkin `monitor-change` sürümü ve Türkçe desteği gerekir. `bindings` içinde `senderRole`, `intakeRole`, `policy` ve `stack` adları bulunur.
- Profilin tam dosya baytlarının gözden geçirilmiş SHA-256 özetini `review.sha256` içine kaydedin. Bu yerel değişiklik kontrolüdür. Hesap sahibinin alıcı, ücret, süre ve tekrar sayısı onayı ayrıca gereklidir. Dosyaları, gerçek hesap adlarını, alıcıyı veya oturum verilerini depoya eklemeyin.
- Önceden incelenmiş test yığınında yalnız yetkili hesap sahibi `DispatchEnabled` ve `SandboxRecipients` ayarlarını açabilir. Önceki posta kutusu parametresini geri dönüş için koruyun. Gönderim rolü, bölgede izin verilen kimliklere sabit From adresiyle erişir. Oturum politikası alıcıları AWS’de doğrulanmış adres ve alan adlarıyla sınırlar. Uygulamayı kapatmak AWS rolünü kalıcı olarak devre dışı bırakmaz. Kalıcı durdurma için `DispatchEnabled=false` ayarlayın. Alan adı, gönderici, alıcı kimliği, yapılandırma seti ve [SES IAM koşulları](https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html) eşleşmeli. Şifreli SNS konusuna bağlı ayrı test kuyruğu, `-dlq` son ekli boş hata kuyruğu ve bu kuyruğa özel tüketici gerekir. Eski tüketicileri durdurun ve bekleyen kanıtları kendi kayıtlarıyla uzlaştırın. Bir ürün kuyruğunu bağlamayın. Komutlar IAM, DNS veya yığın ayarı değiştirmez.
- `pnpm dev` en çok bir saatlik ayrı gönderici ve okuyucu oturumları ister. API ve personel paneline AWS yetkisi verilmez. Stockholm sandbox profilinde 24 saatte en çok 200 deneme, saniyede bir ve aynı anda bir gönderim geçerlidir. Uygulama defteri retleri de sayar. AWS hesabının kalan kotası, bastırma ve aylık maliyet kontrolleri ayrıca geçerlidir. Geçici rol politikası AWS boyut sınırını aşarsa izinleri genişletmeden durun. Yetkiler sona ermeden bir dakika önce servisler kapanır.
- PostgreSQL 16, `hc-amazon-staging` adlı kalıcı yerel Docker konteynerinde çalışır. Defter ve `.local/amazon/database.json` birlikte korunmalıdır. Yerel hesap ve Docker erişimini sınırlandırın. Oturum bitince konteyneri durdurabilirsiniz. `pnpm dev` aynı konteyneri yeniden başlatır. Kimlik veya profil uyuşmazlığında yeni defter açmayın. Önce eski kayıtları ve onay kapsamını inceleyin.

Gönderici rolünün denetlenen politikasında iki ayrı izin bulunmalıdır. `ses:SendEmail` mevcut gönderici ve kaynak sınırlarını korur. [Takip izni](ses.md#tracking-permission) yalnızca iki takip ayarı da kapalı olduğunda geçerlidir. Süre sınırını iki eyleme de uygulayın. `pnpm dev:check` eksik veya farklı takip izninde durur. Rolü güncelledikten sonra yeni oturum açın. Geçici oturum politikası da iki izni içerir. Bir sonraki test için eski tek izinli şablonu kullanmayın.

## Sorun ve geri dönüş

API’den `401` alınca terminaldeki geçerli bağlantıyı kullanın. API’den `403` alınca seçili posta kutusu ve kopya alanlarını kontrol edin. `ses_busy` için ilk isteğin sonucunu bekleyin. `ses_not_ready` için bekleyen gönderim, son 24 saatin denemeleri, kuyruk sağlığı, geri dönüş veya şikâyet kaydı ve AWS oturumunu inceleyin. Yeni bir anahtar üretmeyin. Bağlantı kesilirse uygulama defterinden son durumu sorgulayın.

API `202` döndürdükten sonra durum `failed` olursa işçi terminalini kontrol edin. `SES mailbox handoff denied 403 AccessDeniedException`, SES’in gönderimi reddettiğini gösterir. Varsa `sender-identity`, `recipient-identity`, `shared-identity` veya `configuration-set` etiketiyle belirtilen kaynağı, rolü ve geçici oturum politikasını inceleyin. `tracking-override` etiketinde önce rol ve oturumun `ses:ApplyTrackingConfigurationOverrides` iznini kontrol edin. Etiket yalnızca ipucudur. IAM simülasyonunda gönderim anını, `aws:RequestedRegion=eu-north-1` değerini, TLS’i, göndereni ve alıcıyı belirtin. Kuruluş politikalarını içeren rol değerlendirmesini ve oturum politikasını ayrı inceleyin. Başarılı simülasyon gerçek SES kabulünü garanti etmez. Ham AWS hatasını paylaşmayın. Yetkiyi genişletmeden ve yeniden göndermeden önce nedeni doğrulayın.

Durdurmak için önce yeni gönderimleri duraklatın. İşçiyi kapatın, gönderici yetkisini kaldırın ve [kuşkulu girişimleri inceleyin](ses.md#named-mailbox-tests). Geciken olaylar için SNS, SQS, hata kuyruğu, asıl defter ve anahtarları saklayın. Gerekirse [yalıtılmış okuyucuyu](private.md) aynı kayıt ve yeni dönemle ayrı çalıştırın. Duruş sırasında gelen olaylar kuyruk saklama süresine tabidir. Çalışan bir tüketici olmadan canlı takibi varsaymayın. `pnpm demo:staff` yalnız sentetik örneklerle 3100–3102 portlarında çalışır.
