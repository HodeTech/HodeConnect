# M4g-01…12 · Uygulama ve inceleme kaydı

31 Aralık 2026 · Başlangıç `3abbd7f` · Platform ve operasyon · [Faz](README.md) · [Kabul](../../acceptance.md#m4g) · [Değişiklikler](../../../../CHANGELOG.md)

## M4g-05 · İşletim kayıtları

1 Ocak 2027 · [İki makinenin kurulumu](hosts.md) ve ağ, erişim, izleme, yayın ve kurtarma işlemleri için [kayıt süreci](../../../../CONTRIBUTING.md#operations-record) geçerlidir. IT-Devops içinde ürün envanteri, işletim kılavuzu ve tarihli değişiklik kaydı birlikte izlenir. Konsoldan yapılan hazırlıklar T117–129 saha kabulünü değiştirmez. Geri dönüşte yeniden gözlenen durum ayrı kayda eklenir.

## İnceleme ve sıra

[0025](../../../decisions/0025-two-cx23.md), [0026](../../../decisions/0026-independent-operation.md), [iki makine](../04d-application-access/two-host.md), [ürün yayın prosedürü](../../../runbooks/product-release.md), [yayın kuralları](../../../engineering/delivery.md), [M0](../00-scope/README.md) ve T117–129 birlikte değerlendirildi. Kurulumdaki tek makine seçeneği yalnız uygulama yerleşimidir. Eski yönetim imzası servisleri açamaz. Mevcut kayıt ve ürün denetimlerinin alt sınırı korunur. Eski işçi alarmı gerçekten boş envanter ile telemetri kaybını ayıramaz. Mevcut makineler için yeni VM siparişi varsayımı kaldırıldı.

1. M4g-01…04 · İmzalı boşluk ve kapsam geçişleri, rol gözetimi, uygulama yöneticisi görünümü. İmzayı, değişim sırasını, yeniden çalıştırmayı ve kapsam farkını sına.
2. M4g-05…07 · Ayrı kurulum, erişim ve çift yönlü arşiv. Bir değişiklik planını uygulamadan önce silme, kapsam dışı kaynak ve erişim kaybını engelle.
3. M4g-08…10 · Yenileme, izleme ve tek kullanımlık yayın. Eksik gözlem, süre ve yetki kaybı ayrı hata olmalı.
4. M4g-11…12 · Yük ve geri dönüş kanıtı, sağlayıcı denemesinin tek hakkı ve kapanış. Yerel araçları gerçek saha kanıtından ayır.

Her adım ayrı commit ve iki yeni otomatik inceleme grubuyla doğrulanır. Hedefte henüz doğrulanmayan işler açık kalır.

## Adım 1 · M4g-01, M4g-02, M4g-03, M4g-04

`20c3adc` üzerinden birinci otomatik incelemede üç alan incelendi. [Yönetici özeti](../../../../staff/dashboard.js) eski ölçümleri sağlıklı gösteriyordu. Gösterim süresi, yetkili işlem ve [320 px tarayıcı senaryoları](../../../../scripts/portal-check.mjs) düzeltildi. [Gözetmen](../../../../scripts/platform/supervisor.mjs) aynı adlı eski süreci değiştirmiyordu. [Ayrı başlatma izni](../../../../scripts/platform/supervisor-launch.mjs) ve role göre hizmet eklendi. [Defter provası](../../../../scripts/platform/journal-check.mjs) kesilen beş aşamayı, yeniden başlatmayı, eski kimlik kullanımını ve süreli devam kararını kapsar. İlk toplu çalışmada sonraki örneğin VPN eşini değiştiren test, her paket ayrı kopyalanarak düzeltildi.

[Kurulum denetleyicisi](../../../../scripts/platform/apply.mjs) `/etc/hc/inventory` altında bağımsız kök, imzalı aday, tarihçe ve aşama makbuzlarını okur. `node scripts/platform/apply.mjs apply` kısıtlı `/run/hc-inventory/request.json` çıktısını üretir. Bağımsız gözlemci o aşamadan sonra tüm koşulları sınayıp 30 saniyeden yeni imzalı makbuzu sağlamadan ilerlemez. Kayıp yanıtta aynı adayla çalıştır. Süre dolduktan sonra yalnız aynı işlem ve özete çevrimdışı imzalı `hc.inventory.resume.1` ile `continue` kullan. Önceki nesli, yeni ağ ve paneli, eski yetkilerin kapandığını bağımsız doğrula. [Sağlık derleyicisi](../../../../scripts/platform/health.mjs) rol, makine açılışı, nesil ve süreç sayılarını birleştirir. Gönderim yetkisi bunun dışındadır.

Node 22, yerel PostgreSQL 16 Docker, sentetik TR/EN `pnpm test:portal` ve `node --test scripts/platform/*.test.mjs` kullanılır. Bağımsız hedef hizmetleri, kuruluş sırasında komşu trafik, erişilebilirlik kullanıcı testi ve canlı kabul bekler. Arızada yeni hak verme, denetim kaydını sakla ve etkilenen kapsamı kapalı tut.

**İkinci tur · `841c1c3` incelemesi, `8e5d780` düzeltmesi.** Ayrı otomatik incelemelerde DB saati ve çağrı kimliği, çalışma dönemi üst sınırı, iptal edilmiş kimliklerin kontrolü, eski envanterin azaltılan kapasitede geri okunması, beklenen portföy, tanık yaşı ve sınırlı kalp atışı okuması ele alındı. `pnpm verify` ilk tur sonrası 370 hizmet ve 17 araç testini geçti. `841c1c3` üzerinde 7 platform kontrolü vardı. `8e5d780` sonrasında `pnpm build` ve 13 platform kontrolü geçti. Fiziksel sunucu, insan onayı veya canlı e-posta kanıtı oluşmadı.

**Çevrimdışı imza.** [İmza aracı](../../../../scripts/platform/approve.mjs) bağımsız güvenilir kurulumdan `node scripts/platform/approve.mjs GİRDİ İMZA ÇIKTI` ile çağrılır. Üç dizin farklı, kullanıcıya ait ve 0700 olmalı. Girdide `trust.json`, `owner.pub`, `observer.pub`, `decision.json` ve imzalı `prior.json` (yalnız ilk kararda JSON null), devamda ayrıca `pending.json` gerekir. Önceki özet, nesil, dönem, her uygulamanın anahtar özetleri, eşler ve kapasiteyi bağımsız doğrula. `KUR` yalnız kapalı kurulum içindir. `SÜRDÜR` önceki işlemin süresi dolduktan sonra aynı özeti ve işlem kimliğini kapsar. `owner.age` ayrı imza dizinindedir. Çıktı `approval.json` zaten varsa üzerine yazılmaz. Anahtarları hedefe veya depoya taşıma.

## Adım 2 · M4g-05, M4g-06, M4g-07

`85c07fb` ve `a83a139` için üçer otomatik inceleme. [İki tur bulguları ve geri dönüş](hosts.md) ağ ve makine kimlikleri, servis hesapları, arşiv, Keycloak ve kasa politikalarını kapsar. OpenTofu sahte sağlayıcı, yerel Linux, PG16 PITR ve sanal WebAuthn denetlendi. 1 Ocak'ta işletmeci ayrı prova ve 24 saatlik çalışmayı iptal etti. İki ayrılmış makinede herhangi bir işlem yapılmadı.

## Adım 3 · M4g-08, M4g-09, M4g-10

1 Ocak 2027 · [Yetki ve ölçüm](operations.md) ile [yayın](qualification.md) ayrıldı. 370 hizmet ve 35 araç testi, yerel promtool ve Ubuntu yapı denetimi geçti. Saat simülasyonu gerçek gözlem değildir. Gerçek oturum devri, iki dış kanal, hizmet kurulumu ve imza bekliyor. Geri dönüşte etkinleştirmeyi durdur, eski sağlam yapılandırmayı ve ayrı imzalı geri dönüş yolunu kullan.

**İlk tur · `60de89d`.** Üç ayrı otomatik inceleme yeni onayın yanlış süre alanıyla reddedilmesini, eski işlemin üstüne geçişi ve eksik izleme ile yenileme yetkilerini ele aldı. Ubuntu, PostgreSQL ve promtool yerel kontrolleri geçti. Erişim ve alıcı doğrulaması sahaya aittir.

**İkinci tur · `f6eea68`.** Üç yeni incelemede ikili yenileme onayı, kesilen kayıt devri, panel ve iki kaynaktan gözlem, gerçek paket içeriği, ağ sabitlemesi ve son yönetici kontrolü ele alındı. Yalıtılmış Ubuntu, Grafana, promtool ve yerel testler çalıştırıldı. Onaylı hedefin ölçümleri ayrıca beklenir.

## Adım 4 · M4g-11, M4g-12

1 Ocak 2027 · [İki makine kontrolü](../../../../checks/platform.sh), [bağımsız kabul](../../../../scripts/platform/qualification.mjs), [deneme hakkı](../../../../infra/host/trial.sql) ve [kapanış](../../../../scripts/platform/trial.mjs). [İmza testleri](../../../../scripts/platform/qualification.test.mjs) ve [iki eşzamanlı PostgreSQL oturumu](../../../../scripts/platform/trial-check.mjs) aynı hakkı ikinci kez kullandırmaz. Hata veya süre bitiminde [kapatma ve uzlaştırma](qualification.md) uygulanır. Tekrar gönderme yetkisi yoktur.

Apple M5 Max, Node 22.23.1, Docker PostgreSQL 16.15. İlk `node scripts/local.mjs fleet` kısa ölçümünde 2, 5, 10 sentetik kapsamda beşer tur, sırasıyla 4, 10, 20 süreç ve en kötü kimlik gecikmesi 74, 150, 269 ms. `node scripts/local.mjs load smoke` altı kısa koşuda toplam 168 kabul, koşu başına en yüksek p95 81,023 ms, p99 93,055 ms. Bunlar yalnız yerel örneklerdir. Ayrı uzun prova iptal edildi. Hedefte sürekli kapasite ve kurtarma süresi, yönetici ve alarm kanıtı, bağımsız yayın, gerçek sağlayıcı ve alıcı teyidi bekler.

Bu kısa yerel ölçüm [T128 hedeflerinin](qualification.md) kabul deneyi değildir. Isınma ve tam zaman serisi kaydı bulunmadığı için eski sayıların kanıt kapsamı yalnız ilk koşudur.

### İlk tur · d4052cc

[Bağımsız imza](../../../../scripts/platform/observer.mjs) ve [aşama kontrolleri](../../../../scripts/platform/apply.test.mjs) T120 ve T129 için aynı yolu kullanır. B'de `hc-observer.timer` kalıcı ve imzalı son kurulum kaydından `head.json` ve `witness.json` üretir. İlki gözetmenler ve deneme, ikincisi envanter değişikliği içindir. İlk boş başlık imzalı platform kurulumundan gelir. Geçerli bir başlığın yerine boş veya eski kayıt koyma.

1. A'da [hc-inventory@apply](../../../../infra/host/hc-inventory@.service) yalnız kurulum sahibinin çağırdığı, otomatik tekrarlanmayan birimdir. `/etc/hc/inventory` altında güven dosyaları, `database`, `candidate.json`, `current.json` (son özet), `history/<özet>.json` (imzalı envanter), `witness.json` ve `receipts` bulunur. Denetleyici ilk eksik makbuzda güvenli durur. `/run/hc-inventory/request.json` son aşama isteğidir. Girdileri ve yanıtları yalnız doğrulanmış özel yönetim yolunda atomik olarak taşı.
2. İşletmeci kurulum değişikliğini gerçekleştirir. B üzerinde onaylı aday ve önceki imzalı envanterle A'nın isteğini karşılaştır. `/etc/hc/observer/install` altında `candidate.json`, `previous.json`, `continuation.json` (ilk işlemde JSON `null`), `request.json` ve bağımsız `measurement.json` dosyalarını hazırla. Sonuncusu tam istek nesnesinin kanonik SHA-256 özetini `request`, UTC milisaniye ölçümünü `observed`, aşamadaki her koşulun bağımsız kanıt özetini `checks` nesnesinde taşır. İstek içindeki koşul adları tek başına kanıt değildir. Başarısız veya eksik doğrulamayı imzalama.
3. [hc-step](../../../../infra/host/hc-step.service) isteği yeniden üretir. İki makinenin aynı işlemi gördüğünü, ölçümün 30 saniyeden yeni olduğunu ve koşul listesini denetler. `/run/hc-step/receipt.json` çıktısını A'ya `receipts/<aşama>.json` olarak ilet. Asıl kanıtı B'de sakla. Adayı değiştirmeden aynı komutu yeniden çalıştır. Son `witness` aşamasında B'nin `/run/hc-step/witness.json` dosyasını da A'daki `/etc/hc/inventory/witness.json` konumuna al. A'da yeni imzalı kaydı tarihçeye ve `current.json` dosyasına yerleştir. B'deki `committed.json` ve `inventory.json` veritabanı işlemi kesinleşene kadar önceki nesli gösterir. Süresi dolmuş işlemi yalnız imzalı devam kararıyla `hc-inventory@continue` üzerinden bitir. Bu işlem deneme süresini uzatmaz.
4. A'da [hc-trial@](../../../../infra/host/hc-trial@.service) için `install`, `close` ve `reconcile` birimleri yalnız işletmeci çağrısıyla, ayrı `hc-trial` işletim sistemi hesabı ve işlem süresince sağlanan kurulum sahibi erişimiyle çalışır. B'deki imza anahtarı A'ya gelmez. Deneme işçisinin imzalı kısıtı ve kurulum dosyası uyuşmazsa süreç başlatılmaz. [Gözetmen testi](../../../../scripts/platform/supervisor-scope.test.mjs) kısıt kaybı ve süresi geçmiş devam kararını kapsar.

[İşçi ve v2 testi](../../../../scripts/platform/worker-trial.test.mjs) gerçek hazırlama, kapalı içerik, birincil rota ve sentetik SES bağdaştırıcısını birlikte sınar. Kopyalı ileti, eski kimlik, iptal veya farklı rota kabul edilmez. Sağlayıcı hız reddi ve gönderimden önce başarısız denetim denemeyi tekrar kuyruğa almaz. İptal ve sonucu belirsiz işlemin muhasebe kaydı korunur. Olağan ürünlerin tekrar politikası değişmez. Kapanış için kabul makbuzu, aynı denemenin teslimat olayı, kesin borç, kalıcı durdurma ve sonrasında kurulan boş envanter birlikte doğrulanır.

### İkinci tur · f12ef6a

1 Ocak 2027 · M4g-03, M4g-10, M4g-11 ve M4g-12. Üç yeni otomatik inceleme, [imzalı kurulum](../../../../scripts/platform/observer.mjs), [süreli devir](../../../../scripts/platform/supervisor.mjs), [çalışma dizini](../../../../infra/host/runtime.sh) ve [geri bildirim](../../../../scripts/platform/trial-check.mjs) üzerinden yürütüldü.

- Kurulum isteği beklerken A'daki üç rol dizininde aday `inventory.json` dosyasını aynı imzalı adayla hazırla. Sadece önceki geçerli başlıkla uyumlu, değişmeyen örnekler çalışmaya devam eder. Yeni süreç ve sağlık bildirimi bekler. A'daki işlem kesinleştikten sonra B'nin kalıcı başlığını yeni nesle ilerlet ve yeni `head.json` dosyasını her role önceki 30 saniyelik süre bitmeden taşı. Aşama tanığı yalnız kurulum için geçerlidir. Çelişki veya süre aşımında işlemi durdur ve kalıcı nesli bağımsız doğrula.
- [Başlatma denetimi](../../../../scripts/platform/runtime.mjs) ve [altı uygulama rolünün testi](../../../../scripts/platform/runtime.test.mjs) imzalı paketi, seçili dizini, revizyonu, SQL özetini ve panel dosyasını karşılaştırır. Ürün örneğinin başlatma izni de aynı kurulum ve imaja bağlıdır. [Sürüm denetimi](../../../../scripts/release.mjs) platform modüllerini ve şablon sözleşmesini zorunlu tutar. Arşivin tamamını özetle eşleştirme, değişmez dizine yerleştirme ve yayıma geçiş bağımsız kurucuda kalır.
- [İki oturumlu deneme](../../../../scripts/platform/trial-check.mjs) gerçek PostgreSQL ve sentetik SES verisiyle kayıp yanıtı, geç teslimat olayını, aynı olayın tekrarını ve tek borcu denetler. Kabul zamanı kurulumdan önce olamaz. Harcama anında geri bildirim sağlığı yeniden okunur. Süresi dolan deneme işçisi başlamaz, geç alım ayrı çalışır.
- [Yerel komutlar](../../../../scripts/platform/local.test.mjs) uzak Docker hedefini ve soket olmayan yolu reddeder. Üretim ağında deneme yapılmadı.

## 1 Ocak 2027 · Yerel sonuç ve saha teslimi

Yayın sahibi ve işletmeci için durum kaydı. Başlangıç `3abbd7f`, yerel uygulama adayı `20b0cb1`. Her adımda ilk commit sonrasında üç, ilk düzeltmelerden sonra üç yeni otomatik inceleyici çalıştı. Dört adımda sekiz tur yapıldı. İnsan onayı, birleştirme ve yayın ayrı kalır.

| Kapsam | Geliştirme | İlk tur düzeltmesi | İkinci tur düzeltmesi | Kalan saha kanıtı |
| --- | --- | --- | --- | --- |
| M4g-01…04 · T118–121 | `20c3adc` | `841c1c3` | `8e5d780` | [Boş envanter ve panel](runtime.md), iki makinede gerçek servis üyeliği, işletmeciyle klavye ve ekran okuyucu kontrolü |
| M4g-05…07 · T117, T122–124 | `85c07fb` | `a83a139` | `89a2809` | [İki hazır makineyle karşılaştırma](hosts.md), özel erişim, gerçek kasa ve sertifikalar, arşiv ile bağımsız kopyanın okunması |
| M4g-08…10 · T125–127 | `60de89d` | `f6eea68` | `c0b9946` | [Gerçek yetki yenilemesi ve alarm alıcısı](operations.md), kimlikle Grafana oturumu, imzalı sürüm, bağımsız iki gözlem |
| M4g-11…12 · T128–129 | `d4052cc` | `f12ef6a` | `20b0cb1` | [Kesintisiz boş gözlem ve sağlayıcı kararı](qualification.md), ayrı alıcı ve ücret onayı, gerçek olay ve boş envantere dönüş |

**Tekrar üretme.** Node 22.23.1, pnpm 12.18.0, Python 3.12, yerel Docker ve OpenTofu 1.13.13. [Yerel komutlar](../../../engineering/delivery.md#reproducible-checks) ve [kontrol paketi](../../../../checks/platform.sh) kullanılır.

- `pnpm verify` ile 370 hizmet testi, 62 araç testi, biçim, tip, sözleşme ve doküman denetimleri geçti. `pnpm test:pair` içinde 52 platform testi aynı araç testlerinin alt kümesidir. Ayrıca 13 sahte OpenTofu planı, plan sınırı, Ubuntu sözdizimi ve yerel SSH arşiv akışı, alarm kuralları, PG16 defterleri ve kısa sentetik yük geçti.
- Panelde iki süreç, TR/EN, altı rol, davet ve iptal doğrulandı. Keycloak deneyinde sanal WebAuthn kullanıldı. SES senaryoları sentetik çalıştı. Yerel izleme kesintisi, yalıtılmış geri yükleme ve belirli bir ana dönüş denetlendi. Ubuntu birim kontrolünde eksik servis bağımlılıkları için yer tutucular kullanıldı. Tam işletim sistemi açılışı çalıştırılmadı.
- İlk yerel pakette `pnpm release:check` temiz `20b0cb1` üzerinde 92 bağımlılık kaydı ve 59 olumsuz kontrolü geçti. Yerel paket özeti `18259410a05d728b14dd38dec556e074452384a7ca539fd9c1bcec12677e470b`. Süreli sentetik imzalar üretimde kullanılamaz.
- Geri dönüşte gerçek trafik açmadan dur. Bağımsız kayıtlar ve işlem durumunu uzlaştır. İlk kurulumda geri dönülecek çalışma sürümü yoktur. Sonraki geçişlerde yalnız uyumlu, doğrulanmış ve yeniden imzalanmış önceki sürüm seçilebilir. Denemeyi, eski yetkiyi veya sonuçsuz gönderimi yeniden başlatma.

**Karar.** 12 görevde yerel sonuç kaydedildi. [T117–129](../../acceptance.md#m4g) için saha kabulü verilmedi. İki hazır üretim makinesinde yıkıcı test yapılmayacak. Sürekli yük, kapasite ve kurtarma süresi ölçülmedi. Hedefe geçiş yeni onayla başlar.

## PR 11

1 Ocak 2027 · M4g-02, M4g-04…10 · İlk SonarCloud taramasının 36 kaydı. [Çıktı yolu](../../../../scripts/platform/identity.mjs) korumalı dizine sabitlendi. [Yazma testi](../../../../scripts/platform/identity.test.mjs) eski argümanları, izinleri, bağlantıyı ve aynı çıktının üzerine yazmayı denetler. [Dış gözlem](../../../../scripts/platform/attest.mjs) kanıt adlarını tam küme olarak karşılaştırır. [Linux test imajı](../../../../checks/pair.Dockerfile) varsayılan olarak ayrıcalıksızdır. Yalnız [ağsız makine testi](../../../../checks/pair-linux.sh) nftables ve geçici SSH sunucusunu kurmak için açıkça root kullanır.

[Özel tünel adresleri](../../../../scripts/platform/vpn.mjs) ağ üretimi ve ölçümlerde ortaktır. [Plan denetimi](../../../../infra/pair/check-plan.py), süreç denetleyicisi, yönetici ekranı ve teslimat kararları daha küçük işlevlere ayrıldı. [Kontrol şemasının](../../../../infra/host/inventory.sql) özet doğrulaması [deneme kayıtları](../../../../infra/host/trial.sql) ile ortaktır. [PostgreSQL testi](../../../../scripts/platform/journal-check.mjs) yanlış uzunluğu ve büyük harfi reddeder.

Doğrulama ortamı yukarıdaki yerel kurulumdur. `pnpm verify`, `pnpm test:pair`, `pnpm test:portal` ve `pnpm docs:change --base 5d57c66` ile denetle. T119 ve T121–127 saha kanıtları ayrıca gerekir. İkinci tarama sonrasında [süreç denetleyicisi](../../../../scripts/platform/supervisor.mjs) kapanışta yeni başlatmaları ve bekleyen zamanlayıcıyı aynı sinyalle durdurur. [T119](../../../../scripts/platform/supervisor-scope.test.mjs) beklemeden önce ve beklerken iptali sınar. Yalnız bu iki takip düzeltmesinde sözleşme değişmedi. PR 11 bütünü personel sözleşmesini 1.7.0’a yükseltir. `242930b` ayrıca M4g-12 ve T129 deneme yolunu etkiledi. Yeni kurulumda iki kontrol SQL dosyasını aynı sürümden sırayla kullan. Geri dönüşte imzalı önceki denetleyiciyi ve ona ait veritabanı dönüş noktasını birlikte doğrula. Sağlayıcı erişimi kapalı kalır.

### İki raporun yeniden değerlendirilmesi

1 Ocak 2027 · M4g-01…12, M4d-14 · T117–129 · [Bulgu, karar ve test eşlemesi](review.md). Karşılaştırma tabanı `5d57c66`, incelenen dal `ac2270d` ve işletim kuralı `c9f7a4a`. İlk 36 Sonar kaydına sonraki düzeltmenin taraması da dahil olduğunda [PR 11](https://sonarcloud.io/project/issues?id=HodeTech_HodeMail&pullRequest=11) için 37 kayıt kapalı. Bu bilgi yalnız yayımlanmış `ac2270d` sürümüne aittir. Yeni yerel adayın CI ve Sonar doğrulaması ayrıdır.

Kurulumda [makine adımları](hosts.md), [oturum ve alarm](operations.md), [gözetmen ve panel](runtime.md), [kabul ve kurulum sırası](qualification.md) birlikte değişti. Sahaya uygulanmadan önce geri çekilirse aday, kontrol SQL dosyaları, birimler ve belgeler birlikte geri alınır. Kalıcı şema ilerlediyse otomatik geri dönüş uygulanmaz. Kurulum, kurtarma ve gerçek teslimat kanıtları ayrı kalır.

### PR 11 · SonarCloud düzeltmeleri

1 Ocak 2027 · M4g-02…05, M4g-10, M4g-12 · T117, T119–122, T127, T129. [Kaynaklar, testler ve geri dönüş](review.md#sonarcloud--c3234d9). `c3234d9` üzerindeki 21 açık kayıt ve ayrı ana dal bakımı ele alındı. İki sunucunun gerçek durumu bu incelemeyle ilerletilmez.
## M4g-06 ve M4g-09 · Bağımsız alarm

2 Ocak 2027 · Platform ve operasyon · T123, T126 · [Karar](../../../decisions/0027-pair-alerts.md) · [Kurulum ve geri dönüş](operations.md#t126--bağımsız-alarm) · [Ağ](hosts.md#t123--alarm-çıkışı)

- [Üretici](../../../../scripts/platform/pair.mjs) yalnız onaylı alarm adreslerini ve süreç kimliklerini kullanır. [Gönderici](../../../../scripts/platform/alarm.mjs) yerelde Alertmanager kimliğini doğrular. [Alıcı](../../../../infra/monitoring/receiver.mjs) üç sinyali izler. Gelen olayın sırasını taşıma zamanından ayırır. Kapalı yapılandırma için aktif adres veya anahtar gerekmez.
- Node 22 ve Linux üzerinde [sinyal ve hata senaryoları](../../../../scripts/platform/alarm.test.mjs), [ağ senaryoları](../../../../scripts/platform/pair.test.mjs), `pnpm verify`, `pnpm test:pair` ve `pnpm docs:change --base 9fc2368` ile denetle. Otomatik inceleme sonrasında kısmi gövde, geç gelen bildirim, eşzamanlı hedef değişimi ve kural yönü ayrıca sınandı. Yapılandırılmış [e-posta çağrısında](https://developers.cloudflare.com/email-service/get-started/send-emails/) sağlayıcı kimliği aranır. Kimlik gerçek posta kutusu kabulü sağlamaz.
- [Ürün bağlantısı](../../../integrations/README.md) ve mevcut API sözleşmesi korunur. İşletim kayıtları ayrı tutulur. Gerçek düğümlerde izinli ağ geçişi, düzenli sinyaller, bağımsız bildirim, yedek yol ve nöbetçi teyidi ölçülmeden saha kabulü verilmez. Denetim durursa aktivasyonu beklet ve önceki onaylı kurallara dön.
