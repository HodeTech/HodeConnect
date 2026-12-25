# M4d-13 · Ürünlerden önce üretim kurulumu

25 Aralık 2026 · [Karar ve geri alma](../../../decisions/0017-production-onboarding.md) · M0-02…04, M4-01, M4d-01, M4d-09, M4d-12.

- İşletme kararı mevcut kaynakları kullanmak, yeni ücretli hizmet açmamak, ilk ürünü sonradan bağlamak ve yerel testleri sentetik yürütmektir. Önceki 50–100 ileti/gün tahmini bütçe onayı değildir.
- CX23 ayrı projede. İki sunucunun ilk girişi ve [tünel deneyi](#özel-ağ-deneyi) tamamlandı. Özel ağın nihai denetimi, ikinci kurtarma yolu, dış şifreli yedek ve izleme kanıtları açık. Ortak CX33 için yalıtılmış kurulum izni verildi.
- Mevcut SES hesabı yalnız üretime ayrılacak. Sağlayıcı erişimi tek başına canlı bağlantı kanıtı sayılmaz. Alıcı, gerçek kullanıcı veya özel altyapı bilgilerini bu kayda ekleme.

## Özel ağ deneyi

25 Aralık 2026 · M4d-04, M4d-13 · T52, T60 · Platform ve operasyon. Gerçek CX23 ve ortak yardımcı sunucuda ED25519 makine kimlikleri, saat eşitlemesi ve kullanılabilir kaynaklar kontrol edildi. Yardımcı sunucuya ürün verisi yüklenmedi. Bu ölçüm üretim yükü veya felaket kurtarma deneyi sayılmaz.

- CX23 üzerinde geçici yönetim erişimi tek kaynakla sınırlandı. SSH parola girişi kapatıldı. Geri alma zamanlayıcısı, yeni anahtarlı bağlantıdan etkin kurallar doğrulandıktan sonra kaldırıldı.
- macOS personel tüneli tek özel hedefe erişti. Varsayılan rota korundu. Sunucuda WireGuard el sıkışması ve iki yönde trafik gözlendi. İki ölçümde toplam 7/7 ICMP yanıtı alındı. Uygulama TLS ve kimlik akışı henüz sınanmadı.
- Ayrı sunucular arası tünelde iki yön de 3/3 yanıt verdi. Sadece yeni tünel servislerini yeniden başlattıktan sonra 4/4 ve 3/3 yanıt alındı. Ortak makinedeki mevcut servislerin başlangıç zamanları değişmedi. Tünellerde yönlendirme kapalı tutuldu. Makineye bağlı şifreli servis dosyaları merkezi kasa kabulü sağlamaz.
- [Tek sunucu envanteri](../../../../infra/single/main.tf) ve [makine kuralları](../../../../infra/host/hc.nft) yeni yardımcı bağlantıyı henüz kapsamıyor. Adres ailesini, hizmet bazlı izinleri, kontrollü çıkışı ve kurtarma yolunu eşleştirmeden bu şablonları çalışan sunucuya uygulama. T52 ve T60 açık. Yalnız VPN girişi, yeniden başlatma, erişim iptali, gerçek yük ve bağımsız geri yükleme doğrulanmalı.
- Geri alırken önce bağımsız konsolu doğrula. Etkilenen HodeConnect tünelini durdur, otomatik açılışını kapat ve yalnız o eşe ait kuralı, servis eklerini ve kimliği kaldır. Paylaşılan sunucuda genel bir güvenlik duvarı sıfırlaması yapma. Adresler, kimlikler ve erişim dosyaları özel işletim kaydında kalır.
- Yönetim için ayrı WireGuard tünelinde Mac’ten her iki sunucuya 3/3 yanıt ve sunucu başına ayrı anahtarla SSH girişi doğrulandı. Bu çalışma için açılmış geçici genel SSH izinleri kaldırıldı. Ortak sunucudaki diğer erişimler korunuyor.
- Yardımcı sunucuda toplam 2 GiB bellek sınırı altında yalıtılmış Keycloak ve PostgreSQL, [OpenBao kasası](#kasa-ve-sertifika-kurtarma) ve 15 GiB ayrılmış şifreli yedek alanı hazırlandı. Sunucular arası tünelde yalnız ilgili kaynaktan yedek hizmetine TLS erişimi eklendi. [Restic sunucusu](https://github.com/restic/rest-server) ekleme modunda. Kimliksiz okuma reddedildi. Sentetik dosya iki kez geri yüklendi ve özet eşleşti. Bu, üretim veritabanının veya çevrimdışı kopyanın kurtarıldığını göstermez. Ortak bölge kaybı, bağımsız kurtarma, sertifika yenileme ve iş yükü kimlikleri açık. Geri almada yalnız bu hizmetleri durdur, yedekleri koru ve ilgili ek ağ iznini kaldır.

## Kasa ve sertifika kurtarma

25 Aralık 2026 · M4d-05, M4d-13 · T12, T19, T52, T53, T60. Platform ve operasyon. Yalıtılmış OpenBao denemesinde doğrulama öncesi kesilen geçişten sonra eski anahtar, tamamlanan geçişten sonra yeni anahtar çalıştı. Yardımcı sunucuda kasa başlatıldı. Aynı açma anahtarının farklı parolalarla korunan iki kopyası etkinleştirmeden önce denetlendi. Geçişten sonra kasa yeniden açıldı ve geçici bakım erişimi kaldırıldı. Harici kopyadan bağımsız geri yükleme açık.

macOS ve OpenSSL 3 ile geçici bir HTTPS zincirinde dört iç hizmet adı doğrulandı. İzinli alan dışındaki adlar, IP adresleri ve istemci amacı reddedildi. Her iki şifreli deneme kopyası açıldı. Yanlış parola, parola tekrarı ve var olan kök üzerine yazma engellendi. Gerçek istemcilerde güven, ara otorite kısıtları ve otomatik yenileme ayrıca sınanacak.

[Kurtarma sırası](../../../runbooks/recovery.md#vault-and-certificate-recovery) kimlik doğrulama ve geri yükleme kanıtlarını ayırır. Denetim hedefleri, süreli yönetim erişimi, ilk yönetici yetkisinin iptali ve yalıtılmış veri dönüşü doğrulanana kadar ürün trafiğini kapalı tut. Ürün API’si, şema ve uygulama izinleri değişmedi.

## Personel dizini

25 Aralık 2026 · M4d-13, M4c-03 · T41, T42. [Mevcut OIDC oturumu](../../../../src/staff/oidc.ts) ile [Keycloak okuyucusu](../../../../src/staff/keycloak.ts) aynı sağlayıcı ve kalıcı kullanıcı kimliğini kullanır. [Yeni komut](../../../../src/staff/main.ts) onaylı kişileri doğrulayıp [mevcut eşitleme işlemine](../../../../src/staff/sync.ts) gönderir. [Kurulum ve geri alma](../../../runbooks/staff.md#keycloak-dizin-bağlantısı) ayrı servis istemcisi gerektirir. Şema, ürün sözleşmesi ve panelin veritabanı izinleri değişmedi.

[Bağlayıcı testleri](../../../../test/keycloak.test.ts) güncel yöntemleri, değişiklik ve iptali, sınırları ve kısmi okuma hatalarını kapsar. macOS üzerinde geçici Keycloak 26.8.4 konteyneriyle yalnız yerel HTTPS üzerinden sentetik personel dizini okundu. Ayrı istemciye `kc-admin-api` kapsamı eklendikten sonra belirteç, iki hesap ve bir yöntem sorgusu başarılı oldu. Devre dışı ve geçiş anahtarsız hesaplar dışarıda kaldı. [Tekrarlanabilir tarayıcı provası](../../../../scripts/keycloak/check.mjs) için `pnpm test:keycloak` çalıştır. [Tek kullanımlık realm](../../../../scripts/keycloak/fixture.mjs) ve PostgreSQL üzerinde sanal WebAuthn anahtarı kaydedildi. Eşitleme onaylanmamış yöntemi reddetti. Onaydan sonra girişte yeni WebAuthn doğrulaması, OIDC dönüşü, salt okunur yönetici ve üyelik kaldırılınca sonraki isteğin reddi doğrulandı. Bu prova [CI](../../../../.github/workflows/verify.yml) içinde de çalışır. Geri almak için test çağrısını kaldırmak yeterli. Canlı realm, fiziksel cihazla giriş, ilk yönetici, eşitleme kesintisi, erişim iptali ve hesap kurtarma saha kabulü gerektirir.

## Tek yetkili işletim

M4c-03, M4c-04, M4c-08, M4c-09. Sahip tek yetkili seçeneğini istedi. Bu profilin makineye kurulması ve kurtarma provası açık. İkinci bir insanın incelemesi yapılmış gibi kayıt üretme.

1. Yönetici günlük giriş için OIDC ve WebAuthn kullanır. Kurtarma için ayrı, çevrimdışı saklanan bir geçiş anahtarı ve tek seferlik kurtarma süreci gerekir. İkinci oturum veya kurtarma hesabı bağımsız inceleyen sayılamaz. Son yöneticiyi devre dışı bırakmadan önce kurtarma erişimi sınanır. Ürün istemcileri personel hesabını kullanmaz.
2. `main` dalında doğrudan yazma ve zorla güncelleme kapalı kalır. PR, güncel dal üzerinde başarılı sentetik test, tam SonarCloud ve denetlenmiş aynı imaj özeti gerekir. Tek kişi kendi PR'ını onaylayamayacağı için insan inceleme sayısını değiştirmek ve bağımsız onay şartını yeniden tanımlamak ayrı bir yönetişim kararıdır. [GitHub dal koruması](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) ve [dağıtım ortamları](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) birlikte yapılandırılır.
3. Önerilen tek yetkili profilinde birleştirmeyi kullanıcı yapar. Özel ortamda sentetik prova, imaj kaynağı ve yedek doğrulaması tamamlanır. Kullanıcı üretim için özeti ve değişiklikleri tekrar görür ve çevrimdışı korunan ayrı yayın anahtarıyla imzalar. GitHub ve makine kanıtını ayrı bir doğrulayıcı denetler. Aynı kişi iki farklı imzayla insan incelemesini taklit etmez. Kanıt yoksa yayın durur. Kod deposunda sunucu anahtarı tutulmaz. Acil durdurma bekleme süresine bağlı değildir.
4. Bu tasarım üçüncü kişinin hatayı yakalama olasılığını ve kişi yokken sürekliliği sağlayamaz. İkinci yetkili geldiğinde bağımsız onayı ve yedek nöbetçiyi etkinleştir, kurtarma erişimini yeniden sınayıp kişisel geçici yetkileri kaldır. Mevcut çift imzalı planlar [yayın denetiminde](../../../../scripts/pull.mjs) ve [kurulum imzalarında](../../../../scripts/deploy.mjs) varsayılan olarak korunur.

## Uygulama ve kanıt

- [Kurulum planı](../../../../src/platform/plan.ts), [panel](../../../../src/staff/main.ts), [uygulama kaydı](../../../../src/staff/applications.ts) ve [yerel tarayıcı provası](../../../../scripts/portal-check.mjs) yönetim kapsamını ve kapalı ürün isteğini ayırır. [Plan testi](../../../../test/platform.test.ts) geçersiz ortam, boş olmayan kayıt ve değişen tavanları kapsar.
- [SES yolu](../../../../src/delivery/ses/production.ts), [gönderim](../../../../src/delivery/ses/send.ts) ve [testleri](../../../../test/rollout.test.ts) kimlik yenilemesini, yanlış rolü, amaç ve alıcı seçimini kapsar. [Kılavuz](../../../runbooks/rollout.md#continuous-production) ve [kabul](../../acceptance.md) ile birlikte doğrula.
- Yerel ortam macOS arm64, Node 22, PostgreSQL test konteyneri ve sentetik taşıma. Şema geçişi yok. `pnpm dev` çevrimdışı paneli ve API konsolunu açar. Geçmiş sandbox komutları ayrı test hesabı için `pnpm sandbox` altında tutulur.
- AWS incelemesi iki mevcut alan adı için üretim erişimi, gönderim, DKIM ve özel MAIL FROM durumunu, hesap düzeyinde ret ve şikâyet engellerini, şifreli olay hedeflerini doğruladı. Eski test okuyucusunun yalnız test kuyruğundaki iki izni yedeklenip kaldırıldı. Kuyruk tüketilmedi. İleti gönderilmedi. Yeniden yetkilendirme ancak ayrı değişiklik kararı ve hesap kontrolünden sonra korumalı yedekten yapılır.
- Saha gereksinimleri arasında süreklilik hedefi, günlük ve aylık politika, veri saklama, yanıt adresi, geri bildirim ve oturum yenileme tatbikatı, VPN, kimlik, yedekten dönüş, fiziksel erişim kaybı ve bağımsız alarm bulunur. Ürün kaydı kendi sahibiyle ayrıca sınanır.

## Yönetim ağı

M4d-04, M4d-05, M4d-13. Tek sunucu [envanterinde](../../../../infra/single/main.tf) yönetim için `product` açıkça `null` olmalıdır. [Plan denetimi](../../../../scripts/platform-plan.mjs) bunu yalnız imzalı `management` planıyla eşleştirir. Ürünün gelecekteki IP adresi yerine örnek adres kullanma. [Şablon üreticisini](../../../../infra/host/management.sh) `bash infra/host/management.sh haproxy` ve `bash infra/host/management.sh nft` ile ayrı dosyalara çalıştır. Şablonların gerçek sunucuya uygulanması ayrıca incelenir. Yalnız personel tünelini kur. Ürün için 51821 UDP, ikinci HTTPS dinleyicisi ve ürün servisleri kapalı kalır. Özel ağda erişilebilir DNS ve zaman sunucusu, denetimli çıkış ve ayrı kurtarma yolu yoksa uygulamayı durdur. Konsol erişimini ve otomatik geri dönüşü doğrulamadan yönetim bağlantısını kapatma.

Ürün kurulacağı zaman yeni imzalı envanterde o ürüne ait sabit eş adresini doğrula. İki tünelli tam [sunucu şablonlarını](../../../../checks/host.sh) ayrı doğrula. Yalnız yönetim haline dönüş için etkin işi önce durdur, belirsiz denemeleri uzlaştır ve geri bildirim korunana kadar ağı daraltma. OpenTofu v1.13.13 ile 26 Aralık yerel kontrolünde 11 taklit sağlayıcı senaryosu geçti. Gerçek Hetzner ağı uygulanmadı.

## Kurulum kimlikleri

Seçilen ad alanı `hodeconnect.internal`. Personel tünelindeki özel DNS, `panel` ve `kimlik` adlarını kendi özel uçlarına, ürün tünelindeki DNS yalnız o uygulamaya ait `api` adını yetkili kapsama çözer. Aynı ad alanını genel DNS'e gönderme. [ICANN özel alan kararı](https://www.icann.org/en/board-activities-and-meetings/materials/approved-resolutions-special-meeting-of-the-icann-board-29-07-2024-en) adlandırmanın dayanağıdır. Bu adlar için özel CA ve SAN denetimi gerekir. İstemciye yalnız gerekli güven kökünü dağıt. Anahtar paylaşma veya TLS doğrulamasını kapatma. `.internal` adreslerini gönderen olarak kullanma. Veri tabanı sunucusunun adı `db.<domain>`, veritabanı adı `plan.database` değeridir.

M4c-03/08/09. `solo` yalnız tek sunuculu staging ve production planlarında bulunabilir. Makinenin bağımsız sabitlediği plan özeti `ownerId` sayısal GitHub kimliğini, `adminSubject` için `fingerprint({issuer,sub})` değerini, `releaseKey` ve çevrimdışı `recoveryKey` için farklı SHA-256 SPKI DER parmak izlerini içerir. İlk dizin eşitlemesinde yalnız o OIDC öznesini yönetici olarak tanımla. Kurtarma anahtarının kaydı tek başına giriş veya dağıtım hakkı vermez. Kurulumdan önce ayrı çevrimdışı kopya ve konsol erişimiyle hesap kurtarmayı prova et.

[Koruma ve iş akışı](../../../../.github/workflows/release.yml) için korumalı `staging` ortamındaki [yayın politikası](../../../engineering/delivery.md#release-authority) aynı kullanıcının kimliğini taşımalıdır. `main` için PR zorunlu, insan inceleme sayısı 0, son gönderen onayı kapalı, yöneticilere uygulama ve sıkı CI açık olmalıdır. Tek yetkili profilinde `synthetic` ve `SonarCloud Code Analysis` zorunludur. GitHub Actions ile SonarCloud uygulamalarını sonuç kaynağı olarak sabitle. İki kontrolden biri zorunlu olmaktan çıkarsa başarılı bir analiz olsa bile yayın durur. Yayın sunucusu GitHub’dan birleştirilen PR, sahibi, test ve SonarCloud sonucu, sabit imaj ve üretim kararı kanıtlarını yeniden okur. Üretim ortamı onay açıklaması `sha256:<64 küçük onaltılık karakter> #<iş akışı deneme numarası>` biçimindedir. Birden çok üretim kararı, yanlış kullanıcı veya farklı özet yayını durdurur. GitHub ortamı ve birleştirme işlemi depo sahibine aittir. `hc-owner-v1` kararı aynı plan ve imajı, yedeği, provayı ve geçerlilik süresini kapsar. Korunan `owner.key` açık anahtarı ve `owner.signature` imzasını denetle. Diğer planlar `hc-install-v1` ve iki ayrı imza ister. Eski sürece dönüş için plan, imza ve GitHub kuralları birlikte geri alınır.

## Gönderen seçimi ve sınamalar

M4d-03, M4d-07, M4d-13. [Adres seçimi](../../../../src/messages/senders.ts), [OpenAPI](../../../../contracts/openapi.yaml), [istemci](../../../../scripts/integration/email.ts), [portal ve konsol](../../../../scripts/portal-check.mjs) ortak kapsam kullanır. [Entegrasyon](../../../integrations/email.md) ve [SES](../../../integrations/ses.md) kılavuzlarını izle. 25 Aralık ara kontrolünde 198 uygulama testi, 3 makine ve gözlem testi, iki panel kopyası, gerçek PostgreSQL üzerinde şifreli kuyruk ve bellekte yakalanan SES komutu sınandı. [Kurulum provası](../../../../scripts/deploy-check.mjs) yanlış yayın anahtarı, başka kişinin onayı ve başka imaja ait kararı reddeder. Bu sonuçlar gerçek CI/CD, yedek ve teslimat kanıtı yerine geçmez.

## Yerel yayın provası

25 Aralık 2026 · M4d-12, M4d-13. `0404fa3` için temiz [imaj oluşturma ve çalıştırma](../../../../scripts/image.mjs), 16 sentetik SES sınaması, Prometheus kuralları, kota, [geri yükleme](../../../../scripts/restore.mjs) ve [zamana göre geri dönüş](../../../../scripts/pitr.sh) geçti. Her iki kurtarma provasında yazma veya teslimat kapalı kaldı. Yerel `pnpm bench:portal` ölçümünde 1.000 okuma için p95 uygulamalarda 96,83 ms, personelde 13,99 ms ve yetki iptali 104 ms oldu. Bunlar saha hedefi veya gerçek yedek kanıtı değildir.

## Tek yetkili kurtarma

25 Aralık 2026 · M4d-13, M4c-10 · [Kurtarma işlemi](../../../../db/staff/recover.sql) o anda etkin olan süresiz yöneticiler için askıya alma olayı üretir. [Kurtarma aracı](../../../../scripts/reinstate.mjs) yalnız bağımsız sabitlenmiş kurtarma anahtarının imzasıyla, güncel ve uygun dizin üyesini aynı nesil ve yetki sürümünde salt okunur açar. [Uygulama ve geri alma](../../../runbooks/recovery.md#single-owner-recovery) ayrı yürütülür. Yetki veya şema geçişi yoktur. Eski kurtarma betiğiyle üretilen kayıtta kanıt eksikse kilidi koru.

[PostgreSQL provasında](../../../../scripts/deploy-check.mjs) farklı anahtar, yanlış yönetici, eski nesil, uyuşmayan faktör, süresi geçmiş işlem ve tekrar reddedildi. Gerçek çevrimdışı anahtar gözetimi, geçiş anahtarı kaybı ve CX33 arşivinden dönüş açık.

## PR 5 oturum yenileme incelemesi

25 Aralık 2026 · M4d-13, M4-01 · T09, T15, T19, T60. [Yenileme](../../../../src/delivery/ses/production.ts) iki ayrı dosya değişimi arasına rastlayan okumada çifti bir kez yeniden denetler. [İşçi](../../../../src/delivery/worker.ts) son izin kontrolünden önce onaylı oturumu alır. [SES istemcisi](../../../../src/delivery/ses/send.ts) imzalama sırasında aynı oturumu kullanır. Yenileme başarısızsa gönderilmemiş işin rezervasyonu bırakılır. Gerçek aktarım belirsizse otomatik tekrar yapılmaz. [Kayıt doğrulaması](../../../../src/access/registry.ts) birincil ve ek gönderenleri kontrol eder. [Konsol](../../../../contracts/openapi.console.overlay.yaml) Stockholm üretim hesabını yerel denemeden ayırır.

macOS arm64, Node 22 ve geçici PostgreSQL üzerinde [dosya geçişi, rezervasyon ve tek sentetik gönderim](../../../../test/rollout.test.ts) ile [64 ve 65 karakter sınırı](../../../../test/catalog.test.ts) doğrulandı. [İşletim adımları](../../../runbooks/rollout.md#continuous-production) gerçek oturum değişimi ve kesintide ayrıca sınanacak. Şema değişmedi. Geri dönüşte aktarımları durdur, sonucu bilinmeyenleri uzlaştır, önceki imaj ile onaylı kayıtları birlikte yükle ve oturum çiftini açılıştan önce doğrula.

## PR 5 kalite incelemesi

25 Aralık 2026 · M4d-13, M2-09 · T15, T42, T46. `48c4804` için SonarCloud kalite eşiği geçildi, altı bakım bulgusu incelendi. [Personel komutları](../../../../src/staff/main.ts) panel başlangıcından ayrıldı. [Gönderim](../../../../src/delivery/ses/send.ts) oturum sağlayıcısındaki gereksiz asenkron tanım kaldırıldı. [Geçersiz tarih testi](../../../../test/rollout.test.ts) bozuk süre ile gönderim yapılamadığını kapsıyor. [Yayın denetimi](../../../../scripts/pull.mjs), [yerel başlatıcı](../../../../scripts/local.mjs) ve [uygulama rota açıklaması](../../../../staff/applications.js) sadeleştirildi. Kimlik sağlayıcısı, rol, ürün sözleşmesi veya veritabanı değişikliği yok. Geri dönüş için son doğrulanmış paketi kullan. PR ve birleşme sonrası ana dal SonarCloud sonuçlarını ayrı kontrol et.

## Kısıtlı dosya izinleriyle imaj

25 Aralık 2026 · M4d-13, M4c-08 · T46, T60. macOS ve Linux arm64 konteynerinde `2122a48` imajı varsayılan izinlerle çalıştı. `umask 077` altında derlenen pakette panel kodunu uygulama kullanıcısı okuyamadı. [İmaj](../../../../infra/delivery/Containerfile) artık paket içindeki dizinleri 0550, dosyaları 0440 olarak hazırlar. Sahip root, grup node. [Ağsız imaj denetimi](../../../../scripts/image-smoke.mjs) Keycloak modülünü yükler ve izinleri örnekler. [CI](../../../../.github/workflows/verify.yml) kısıtlı izinlerle başlar. Canlı sır bağları ve ürün sözleşmesi değişmedi. Geri dönüşte önceki doğrulanmış imajı kullan. Çalışan makinedeki izinleri genişletme.

### Başlatma ve yenileme takibi

25 Aralık 2026 · M4d-13 · T42, T60. [Yerel başlatıcı](../../../../scripts/local.mjs) Keycloak deneyi için gereken modülü iptal denetiminden önce yükler. İptal denetimiyle konteyneri başlatma arasında asenkron bekleme yoktur. [Yenileme adımları](../../../runbooks/rollout.md#continuous-production) değiştirilen dosyaların görünmesi için her role ayrı salt okunur dizin bağlar. Yanlış bağda gönderimi durdur, süreçten yeni çifti doğrula ve gerekiyorsa doğru dizinle yeniden başlat. Gerçek iş yükü yenileme provası açık.

**26 Aralık 2026 · M4d-13.** [İki raporun değerlendirmesi ve güncel doğrulama](production.md#pr-5-review). Önceki commit sonuçları tarihsel kayıttır.

## PR 5 review

26 Aralık 2026 · M4d-13, M4d-03…05, M4d-07, M4c-03, M4c-08…09, M4-01, M2-09 · Platform, teslimat ve kimlik ekipleri. [PR 5](https://github.com/HodeTech/HodeConnect/pull/5) için iki rapor `d738bc1` üzerinde karşılaştırıldı. [Kabul senaryoları](../../acceptance.md#production-onboarding) ve saha kaydı ayrı izlenir.

### Doğrulanan davranış ve değişiklikler

- **B-1, M-1…2, P1-2, P2-7…8, m-20…24.** [Yayın](../../../../.github/workflows/release.yml) korumalı ortam politikasını okur. [Sunucu](../../../../scripts/pull.mjs) ve iş akışı gerekli kontrolün kaynağını ve aynı revizyonun doğrulama işini eşleştirir. Tek yetkili için PR yazarı, birleştiren ve onay veren sabittir. [Dağıtım provası](../../../../scripts/deploy-check.mjs) yanlış uygulama, eksik onay, eski karar ve birden çok PR durumlarını kapsar. [İmaj kontrolü](../../../../scripts/image-smoke.mjs) uygulama dosyalarını özyinelemeli denetler. [Kurtarma](../../../../db/staff/recover.sql) kilitliyken ikinci nesle izin vermez (P2-2). SQL hem sürücü hem psql ile çalıştığından hata durdurma seçeneği [çağrıda](../../../runbooks/recovery.md#staff-recovery-lock) verilir.
- **M-8, P1-1, P1-3, P2-3, P2-6, P2-9…10, m-01…06.** [İşçi](../../../../src/delivery/worker.ts) oturumu rezervasyondan önce doğrular. [Oturum](../../../../src/delivery/ses/production.ts) ilk okumada da bir kez yenilenir. [Test](../../../../test/rollout.test.ts) başarısız okumalardan sonra aynı iletinin teslimini, devre dışı kapsamın yenilenmiş kanıtla olay almasını ve değişen istemcinin kapatılmasını doğrular. [Üretim kanıtı](../../../runbooks/rollout.md#production-review-file) test adresi kabul etmez. İzleme mevcut işçi döngüsü hata sayacını ve hazırlık sinyalini kullanır. Tanı çıktısı sınırlı kodlardan oluşur.
- **M-5, M-13, P2-1, m-09…17.** [Dizin](../../../../src/staff/keycloak.ts) onaylı kimlik yöntemleri ile geçerlilik zamanını [eşitlemeye](../../../../src/staff/sync.ts) bağlar. [Kimlik testleri](../../../../test/identity.test.ts) oturum iptalini, oluşturma izni biten yöneticinin kendi kayıtlarını salt okunur görmesini ve diğer yöneticiden ayrımı doğrular. Kapalı kayıt düzenlenemez. Ürün yetkisi veya açık kurulum dışa aktarımı eklenmedi. [Panel provası](../../../../scripts/portal-check.mjs) iki dilde yönetim ve dar/geniş ekranda gönderici seçimi içerir.
- **M-7, M-9…12, P2-4…5, m-08, m-26…31, m-33.** [Sözleşme](../../../../contracts/openapi.yaml), [konsol](../../../../contracts/openapi.console.overlay.yaml), [örnek](../../../../scripts/example.mjs) ve [istemci](../../../../scripts/integration/email.ts) kayıtlı seçimde aynı kurala uyar. İki arşiv testi açıklama değişikliğinden sonra eski özeti reddetti. Katalog girdisi ve ürünler değişmeden sözleşme ve [kilit](../../../../contracts/catalog/uptimefinch.lock.json) özetleri yenilendi. [Çevrimdışı görünüm](../../../../scripts/prototype-check.mjs) 216 yerleşimde odak, grafik ve tablo erişimini sınar. Yük ve izleme beklemeleri kapanışta iptal edilebilir.
- **M-14…16, P2-11, m-18…19, m-25, m-34.** [Ağ şablonu](../../../../infra/host/management.sh) işaretli ürün bloklarını sayar. [OpenTofu](../../../../infra/single/single.tftest.hcl) 11 yerel senaryoda eş adreslerini ve ürünsüz staging reddini sınar. [Karar](../../../decisions/0017-production-onboarding.md), [işletim](../../../engineering/delivery.md#release-authority) ve [adres kılavuzu](../../../integrations/ses.md#registered-alternate-senders) güncellendi.

### Ayrı değişiklik gerektirmeyen noktalar

- **M-3.** Geçen koşular 30 dakikalık süre içinde. Keycloak adımı zorunlu doğrulama içinde kalır. Süre artarsa işlerin ayrılmasını yeniden değerlendir.
- **M-4, m-13, m-15.** Tek 15 saniyelik sinyal bütün tura zaten ortaktı. Boyut aşımında akış yineleyicisi kapanıyor. [Regresyon testleri](../../../../test/keycloak.test.ts) her iki davranışı doğrular.
- **M-6.** Sürekli üretime denemenin tek profil, saat ve alıcı sınırlarını taşımak 0017 ile çelişir. Katalog, kapasite, kapsam ve onay zorunlulukları korunur.
- **m-07.** Bağlantı kabul etmeyen düz metin alanlarında şema benzeri iki noktalı sözcükler de reddedilir. Yorum farkı yaratmamak için bu kural korunur.
- **m-10, m-16.** Düzenleme zaten taslakla sınırlıydı. Hesap menüsü tüm rollere ayrıca ekleniyor. Ayrı onaycı tek yetkiliye ikinci yönetici hakkı vermez.
- **m-19, m-32.** Yönetim ile ürün eşinin bağı plan doğrulamasında var. Prototip yalnız sabit sentetik içerik işler. Harici veri alınmaya başlanırsa metin düğümlerine geçmeden yayımlama.
- **M-17.** PR sonucu ana dal sonucunu değiştirmez. Birleşen revizyonun SonarCloud kapısı geçmeden yayın kapalı kalır.

### Doğrulama ve geri dönüş

macOS, Node 22, Docker PostgreSQL 16, yalıtılmış Keycloak ve Chromium tabanlı tarayıcı ile `pnpm verify`, `pnpm test:integration`, `pnpm test:keycloak`, `pnpm test:portal`, `pnpm test:console`, `pnpm test:staff`, `pnpm test:amazon`, `pnpm test:prototype` ve kısa sentetik yük provası çalıştırıldı. 205 uygulama testi ve 3 ek test geçti. Sonuçlar bu kaydı içeren düzeltme ağacına aittir. Gerçek SES, Hetzner, kimlik sağlayıcısı ve korumalı yayın onayı kapsam dışındadır.

[Geçiş sırasını](../../../engineering/delivery.md#m4d-01-and-m4d-06--ordered-upgrade) izle. Özel kurulumda [personel 004](../../../../db/staff/004.sql) 15. kayıt olur. Yazıcıları durdur, dış yedeği doğrula, yetkileri yenile ve yeni plan imzala. Sorunda gönderimi ve yazmayı durdur, olayları koru. Yalnız yeni şema, iptaller ve imzalı planla uyumlu önceki pakete dön. Defteri kısaltma, eski oturumları veya iptal edilen üyelikleri geri yükleme. Uyum kanıtlanamazsa kapalı kal.

### SonarCloud · 130524b

26 Aralık 2026 · M4d-13, M4-01, M2-09 · T09, T15, T42, T46, T60. `130524b` için PR kalite kapısı geçti. 15 bakım bulgusu ayrıca ele alındı. [İşçi döngüsü](../../../../src/main.ts) ve [örnek istemci](../../../../scripts/example.mjs) için gecikme, bağdaştırıcı, tanı kodu ve işlem adı kararları ayrıldı. [Yönetim şablonu](../../../../infra/host/management.sh) adlandırılmış parametre, [kontrol](../../../../checks/host.sh) Bash koşulları, [prototip](../../../../prototype/index.html) adlandırılmış bölüm kullanıyor. Kural istisnası eklenmedi. [Oturum testi](../../../../scripts/machine.test.mjs) bir saati aşan süreyi, [panel testi](../../../../test/identity.test.ts) süresi dolan yetkiyle taslak ve kapalı kaydın okunmasını kapsar. Kurulum ekibi kapsam, sürüm ve özeti kayıt sahibiyle karşılaştırır. Otomatik yayına yalnız imzalı akış girebilir. Geri dönüş için aynı şema ve erişim kontrolleri gerekir.

### İlk kurulumda bütçe ve ağ

26 Aralık 2026 · M4d-13, M4d-02, M4d-04 · T50, T52, T57. [Sihirbazda](../../../../staff/applications.js) sabit rota gösterilirken üç bütçe alanı atlanıyordu. [Yerel tarayıcı provası](../../../../scripts/portal-check.mjs) 320 pikselde Türkçe taslağa girilen değerleri 1280 pikselde İngilizce yeniden açar. [Tam ağ şablonu](../../../../infra/host/hc.nft) `product_peer` gerektirir. [Yönetim çıktısı](../../../../infra/host/management.sh) bu açıklamayı da dışarıda bırakır. `4b998a1` ile yerel karşılaştırmada kurallar ve üretilen dosyalar aynı kaldı. [Sunucu kontrolü](../../../../checks/host.sh) yalıtılmış ortamda çalışır. Canlı ağ ve gönderim yetkisi değişmez. Geri dönüşte şablon ve üreticiyi birlikte geri alın, paneli önceki uyumlu paketine döndürün.
