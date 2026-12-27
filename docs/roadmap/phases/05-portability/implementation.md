# M5-01, M5-02 ve M5-03 · Sağlayıcı geçişi

27 Aralık 2026 · Platform ve operasyon · [Faz](README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Sürüm kaydı](../../../../CHANGELOG.md)

## İnceleme ve teslim planı

Taban `a364bb9`. [M4d kararı](../04d-application-access/providers.md), [M4f yenilemesi](../04f-fleet/renewal.md), [ortak defter](../../../decisions/0006-handoff.md), [v2 sözleşmesi](../../../integrations/v2.md), [geçiş ve dönüş](../../../providers.md) ile [yayın koşullarını](../../../runbooks/product-release.md) karşılaştırdık. [Karar 0022](../../../decisions/0022-provider-portability.md) incelemesinde tek uygulama bağını değiştirme riski, zaman damgasının imza dışında kalması ve sağlayıcıdan bağımsız tekilleştirme ele alındı. İki teslim adımı var.

1. M5-01 ve M5-02 için tek [sağlayıcı arayüzü](../../../../contracts/provider.ts), e-posta eşlemesi ve doğrulanmış olay girişi. Ürün API’si, veri tabanı ve çalışan hizmet değişmez.
2. M5-01…03 için kalıcı kanıt, karşılaştırma, seçili profilin geçişi, panel deneyimi ve yalıtılmış iki kapsamlı dönüş provası. Her adım iki bağımsız inceleme turundan geçer.

## Adım 1 · T06, T07, T10, T19, T84, T102, T103

[Gönderim](../../../../src/delivery/zoho/send.ts) sürümlü ve sırsız aday tanımını kopyalar. [İmzalı olaylar](../../../../src/delivery/zoho/events.ts) ve [ayrı HTTPS dinleyicisi](../../../../src/delivery/zoho/webhook.ts) yalnız bağlandığı Agent için çalışır. Ürün/panel sunucusunda dış uç açılmaz. Gönderim anahtarı ile imza anahtarı ayrı tutulur. Yanıt gövdesi 16 KiB, giriş 256 KiB ve grup 64 öğe ile sınırlıdır. Ham gövde, anahtar ve sağlayıcı hata metinleri kayda girmez. İmzalı karışık grupta kalıcı tüketici her öğeyi ayrı değerlendirir. Tekil arayüz kısmi başarıyı tam kabul olarak sunmaz.

**Yerel sonuç.** macOS arm64, Node 22.23.1, pnpm 12.18.0. `pnpm build && node --test dist/test/zoho.test.js` ile [altı test](../../../../test/zoho.test.ts) geçti. [Sentetik örnekler](../../../../test/zoho-fixture.ts) tek alıcı, iki içerik türü, yanıt adresi, görünür kopya, süre, sonuç kaybı, iki anahtar, saat farkı, yanlış Agent, grup ve yerel TLS girişinde başarısız kalıcı yazımı kapsar. Üretim gecikmesi ölçülmedi. [İşletim](../../../runbooks/zoho.md) ve [istemci etkisi](../../../integrations/README.md). Geri dönüşte giriş ve adaptörü çağıran bileşeni durdurun. Bu adım tek başına rota etkinleştirmez.

**İlk tur · 6d6e466.** İki inceleyicinin bildirdiği çelişkili makbuz, iptal edilen yanıt akışı, v2 adresi, grup sınırı, teslimat türü, TLS el sıkışma süresi ve değiştirilebilir dinleyici ayarlarını düzelttik. İmza anahtarı ve Agent sabitlenir. İmzalı gönderen özeti kalıcı eşleştirmeye taşınır. JSON boyutu ikinci adımda kabulden önce de sınanacak.

**İkinci tur · 35fe3c0.** İki yeni inceleyicinin doğruladığı tarife, hız, günlük kapasite ve posta kutusu tutarsızlıkları giderildi. Aday, ortak defterin [kapasite sınırlarını](../../../../src/access/capacity.ts) ve adaptörün adres denetimini kullanır. Aşırı uzun adresler ve hesaplama sınırlarını aşan değerler kabul edilmez.

Tek görünür alıcının adresi ve adı zarfla aynıysa görünürlük korunur. Sağlayıcının büyük-küçük harf farkı v2 ile aynı anahtara bağlanır. Ayrı gönderen, istek ve gövde özetleri sınandı.

Gövdeyi hazırlama süresi son teslim ve rota yetki süresinden düşülür. Süre hazırlıkta dolduğunda ağ çağrısı yapılmaz.

## Adım 2 · M5-01…03

**Kapsam.** [Şema 014](../../../../db/014.sql), [profil kararı](../../../../src/delivery/portability.ts), [kabul](../../../../src/messaging/submission.ts), [işçi](../../../../src/delivery/worker.ts), [kanıt](../../../../src/storage/webhook.ts) ve [prova](../../../../src/delivery/zoho/rehearsal.ts). Ürün OpenAPI’si değişmedi. [Yönetici işlemleri](../../../../src/staff/routes.ts) ve [personel sözleşmesi](../../../../contracts/staff.openapi.json) [Göndericiler](../../../../staff/applications.js) bölümüne bağlıdır. Ayrı kontrol ve rapor hesapları, zorunlu kapsam yalıtımı ve son sürüm kontrolü uygulanır. V2’ye sağlayıcı seçimi, ürün kuralı veya yeni kota eklenmedi.

- **T06, T07, T19, T84, T102.** Doğrudan içerik ve yayımlanmış şablon, ağsız SES MIME ve Zoho JSON yollarında aynı zarfla sınandı. Aday tek alıcılı işlemsel profildir. Desteklenmeyen profil ve aşırı büyük tel biçimi teslimattan önce durur.
- **T08, T10, T15, T103.** İmza sonrası istek ve olay ayrı tekilleştirilir. İstek kimliği çakışması, yanlış alıcı, yanlış kapsam, bozuk öğe, erken teslimat, yanıt kaybı, geciken kanıt ve geç şikâyet sınandı. [Alarm girdisi](../../../../src/observability/diagnostics.ts) ve [kurallar](../../../../observability/prometheus/rules.test.yml) ayrı denetlenir. Bağımsız nöbetçi bildirimi doğrulanmadı.
- **T18, T19, T92, T104.** [Veritabanı testleri](../../../../test/portability.test.ts) iki kapsamda ileri ve geri değişikliği, aynı sürümde yarışmayı, karar tekrarını, profil bekletmeyi, başka profilin gönderimini, eski rezervasyonu, ücret ve engel geçmişini sınar. [Panel provası](../../../../scripts/portal-check.mjs) uyumsuz seçenek, kapsam onayı, geçiş, bekletme, dönüş ve 390 piksel genişliği kapsar. Karşılaştırma yalnız istendiğinde rapor okur. Bekleyen iş taraması sınırlı, gecikme kontrolü kısmi indeksli, rapor sorguları süre sınırlıdır.

**Yerel çalışma.** macOS arm64, Node 22.23.1 ve yalıtılmış PostgreSQL 16. `pnpm test` ile 311 test, `pnpm test:portal` ve `pnpm observe:rules` geçti. İlk şifreli geri yüklemede eski 20 tablo beklentisi durdu. [Prova](../../../../scripts/restore.mjs) 22 tablonun yalıtımını, okuyucu sınırını, profil bekletme ve karantina kaydının korunduğunu sınayacak şekilde genişletildi. `pnpm drill:restore` tekrarında şifreli dönüş başarılı, gönderim kapalı. [Geçiş sırası](../../../engineering/delivery.md#m5--service-014-and-staff-004), [işletim](../../../runbooks/zoho.md), [uyumluluk](../../../integrations/compatibility.md). Geri dönüşte yeni kabulleri durdurup özgün rotadaki belirsiz denemeleri uzlaştırın. Uygun önceki hedefe yalnız yeni işler için artan sürümle dönün. Veritabanını düşürmeyin.

**Dış kanıt.** Tüm gerçek rota ve yayın kararları kapalı. M4 kabulü ve ilgili M4f kanıtlarına ek olarak gerçek CPaaS bölgesi, veri sorumlusu, özel Agent, alan adı, gizlilik ayarları, imzalı sağlayıcı örnekleri, harcama, ayrı erişim ve giriş, yük ve bağımsız kurtarma onayları gerekiyor. Gerçek hesapla kurulacak taşıma ve giriş işlemleri için imzalı dağıtım bağının ayrıca yeterliliği kanıtlanmalıdır. Ortak deneme tarifesi canlı maliyet karşılaştırması sağlamaz.

### Adım 2 · ilk inceleme

27 Aralık 2026 · M5-01…03 · Üç bağımsız inceleyici `c0a3df5` üzerinde işlem tekrarını, kuyruk adaletini, sağlayıcı maliyetini, veri yalıtımını ve paneli inceledi. [Deneme bağında](../../../../src/storage/accounting.ts) makbuz Agent düzeyinde tekilleşir. Gönderen doğrulaması ayrıdır. Çelişen makbuz aynı gruptaki diğer kayıtları geri alamaz. Ortak engel kilitleri ücret uzlaştırmasından önce sıralanır. Bekletilen profil taramada bir defada atlanır. Kabul ve devirde MIME ile sağlayıcı JSON boyutunun büyüğü kullanılır.

İlk işlem kaydı ayar değişikliğinden sonra okunabilir. Eski panel ayarlarıyla yeni karar yazılamaz. Çelişkili ücret, eski plan, önceki sürüm ve kayıt zamanı panelde görünür. Yazım sonrası okuma kesintisi aynı kararın yeniden gönderilmesini gerektirmez. [Tarayıcı provası](../../../../scripts/portal-check.mjs) okuma hatasını ve işlem geçmişi sözleşmesini sınar. Ayrı çalışma süreçlerinde prova kapalıdır. Henüz yayımlanmamış 014 geçişinde dar sağlık görünümüne kayıtlı ayar özeti eklendi. Önceki 013 ve altındaki geçişler değişmedi.

### Adım 2 · ikinci inceleme

27 Aralık 2026 · Codex · M5-01…03 · T102–T104. Üç yeni inceleyici `0ce7d5e` üzerinde teslimatı, paneli ve kanıt zincirini değerlendirdi. İki takip kontrolünde görünüm yenileme ve örnek boyutu sınırlarını da sınadık.

- [Ayar denetimi](../../../../src/storage/catalog.ts) kapasiteyi, tarifeyi ve gönderen bağını kapsar. Çözülmemiş işler varken kayıt değişikliği engellenir. Bir profil eksikse işçi o profili atlayarak diğerlerine devam eder. Bekleyen işi özgün ayarlarda uzlaştırın. [Profil kararını](../../../runbooks/zoho.md) artan sürümle geri alın.
- [Karşılaştırma](../../../../src/staff/routes.ts) güncel durdurma kararını okur. [Ağsız örnek](../../../../src/delivery/zoho/rehearsal.ts) MIME ve JSON sınırlarını, gönderim makbuzunu ve imzalı teslimat olayını doğrular. Karar yazılırken örnek yeniden çalışır. Rapor engel, hata, süre aşımı ve iptali ayırır.
- [Tarayıcı provası](../../../../scripts/portal-check.mjs) kayıp yanıttan sonra bekleyen ve reddedilen kararları ayırdı. Kayıt doğrulandıktan sonra okuma kesilirse seçilen profil korunur. Yeni bir işlem açmadan karşılaştırmayı yenileyin.

**Doğrulama ortamı.** macOS arm64, Node 22.23.1, pnpm 12.18.0 ve geçici Docker PostgreSQL 16. [Altı adaptör](../../../../test/zoho.test.ts) ve [15 geçiş testi](../../../../test/portability.test.ts) genel pakete dahildir. `pnpm verify` ile 319 hizmet ve 10 araç testi, sözleşme, biçim ve tür denetimleri geçti. `pnpm docs:change` ile faz tabanı `a364bb9` ve `origin/main` karşılaştırıldı. `pnpm test:portal`, `test:console`, `test:amazon`, `test:integration`, `observe:rules`, `observe:check`, `drill:restore`, `drill:pitr`, `bench:quota` ve `bench:messaging` faz boyunca yerelde geçti. Son şifreli geri yükleme ve panel provası kayıt korumasıyla tekrarlandı. Yük ve gözlem sonuçları yerel hizmete aittir. Gerçek sağlayıcı ve bağımsız nöbetçi kabulü açık.

## M5-01 · Bölge doğrulaması

27 Aralık 2026 · Codex · T102 · `8ec0d3e` sonrası. [Adaptör](../../../../src/delivery/zoho/send.ts) [karar 0022](../../../decisions/0022-provider-portability.md) uyarınca Avrupa ve ABD hedeflerini ayırır. İstemci, şema, eski işler ve SES davranışı değişmedi. [Ağsız test](../../../../test/zoho.test.ts) yapılandırma sonradan değiştirilse bile tek isteğin ilk onaylı hedefte kaldığını ve bağlantı hatasının başka bölgeye gönderilmediğini doğrular. Eksik, yabancı veya serbest biçimli hedef reddedilir. macOS arm64, Node 22.23.1 üzerinde `pnpm build` ve `node --test dist/test/zoho.test.js` ile yedi test geçti. `pnpm verify` ile 320 hizmet ve 10 araç testi geçti.

İki ayrı Agent’ın alan adı kayıtları doğrulandı. İçerik saklama kapatıldı, iki profilde de izleme kapalı. Avrupa hesabının müşteri doğrulama formu gönderildi. Hesap incelemesi sürüyor. Bir DNS panelinde ilk DKIM yazımıyla silinen üç koruma kaydı geri eklendi. [İşletim kontrolüne](../../../runbooks/zoho.md#hesap-ve-ağ) yetkili sunucu karşılaştırması eklendi. Zoho müşteri onayı, canlı yetkiler, teslimat ve imzalı kanıt kabulü açık. Sorunda yeni adayı durdurun. Avrupa anahtarını ABD hedefine taşımayın. Eski olayları kendi bağlarında uzlaştırın.
