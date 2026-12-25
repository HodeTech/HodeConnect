# M4d-13 · Ürünlerden önce üretim kurulumu

25 Aralık 2026 · [Karar ve geri alma](../../../decisions/0017-production-onboarding.md) · M0-02…04, M4-01, M4d-01, M4d-09, M4d-12.

- İşletme kararı mevcut kaynakları kullanmak, yeni ücretli hizmet açmamak, ilk ürünü sonradan bağlamak ve yerel testleri sentetik yürütmektir. Önceki 50–100 ileti/gün tahmini bütçe onayı değildir.
- Yeni CX23 ayrı projede görünüyor. İlk konsol girişi ve makine kimliği, özel ağ, ikinci kurtarma yolu, dış şifreli yedek ve izleme kanıtları açık. Ortak CX33 için yalıtılmış kurulum izni verildi. Gerçek kaynak ve erişim doğrulaması açık.
- Mevcut SES hesabı yalnız üretime ayrılacak. Sağlayıcı erişimi tek başına canlı bağlantı kanıtı sayılmaz. Alıcı, gerçek kullanıcı veya özel altyapı bilgilerini bu kayda ekleme.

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

Ürün kurulacağı zaman yeni imzalı envanterde o ürüne ait sabit eş adresini doğrula. İki tünelli tam [sunucu şablonlarını](../../../../checks/host.sh) ayrı doğrula. Yalnız yönetim haline dönüş için etkin işi önce durdur, belirsiz denemeleri uzlaştır ve geri bildirim korunana kadar ağı daraltma. OpenTofu v1.13.13 ile yerelde 10 taklit sağlayıcı senaryosu geçti. Gerçek Hetzner ağı uygulanmadı.

## Kurulum kimlikleri

Seçilen ad alanı `hodeconnect.internal`. Personel tünelindeki özel DNS, `panel` ve `kimlik` adlarını kendi özel uçlarına, ürün tünelindeki DNS yalnız o uygulamaya ait `api` adını yetkili kapsama çözer. Aynı ad alanını genel DNS'e gönderme. [ICANN özel alan kararı](https://www.icann.org/en/board-activities-and-meetings/materials/approved-resolutions-special-meeting-of-the-icann-board-29-07-2024-en) adlandırmanın dayanağıdır. Bu adlar için özel CA ve SAN denetimi gerekir. İstemciye yalnız gerekli güven kökünü dağıt. Anahtar paylaşma veya TLS doğrulamasını kapatma. `.internal` adreslerini gönderen olarak kullanma. Veri tabanı adı mevcut sözleşmede `db.` ile planın tam alan adının birleşimidir.

M4c-03/08/09. `solo` yalnız tek sunuculu staging ve production planlarında bulunabilir. Makinenin bağımsız sabitlediği plan özeti `ownerId` sayısal GitHub kimliğini, `adminSubject` için `fingerprint({issuer,sub})` değerini, `releaseKey` ve çevrimdışı `recoveryKey` için farklı SHA-256 SPKI DER parmak izlerini içerir. İlk dizin eşitlemesinde yalnız o OIDC öznesini yönetici olarak tanımla. Kurtarma anahtarının kaydı tek başına giriş veya dağıtım hakkı vermez. Kurulumdan önce ayrı çevrimdışı kopya ve konsol erişimiyle hesap kurtarmayı prova et.

[Koruma ve iş akışı](../../../../.github/workflows/release.yml) için `HC_SOLO_OWNER_ID` aynı kullanıcı olmalıdır. `main` için PR zorunlu, insan inceleme sayısı 0, son gönderen onayı kapalı, yöneticilere uygulama ve sıkı CI açık olmalıdır. Tek yetkili profilinde `synthetic` ve `SonarCloud Code Analysis` zorunludur. GitHub Actions ile SonarCloud uygulamalarını sonuç kaynağı olarak sabitle. İki kontrolden biri zorunlu olmaktan çıkarsa başarılı bir analiz olsa bile yayın durur. Yayın sunucusu GitHub’dan birleştirilen PR, sahibi, test ve SonarCloud sonucu, sabit imaj ve üretim kararı kanıtlarını yeniden okur. Üretim ortamı onay açıklaması `sha256:<64 küçük onaltılık karakter> #<iş akışı deneme numarası>` biçimindedir. Birden çok üretim kararı, yanlış kullanıcı veya farklı özet yayını durdurur. GitHub ortamı ve birleştirme işlemi depo sahibine aittir. `hc-owner-v1` kararı aynı plan ve imajı, yedeği, provayı ve geçerlilik süresini kapsar. Korunan `owner.key` açık anahtarı ve `owner.signature` imzasını denetle. Diğer planlar `hc-install-v1` ve iki ayrı imza ister. Eski sürece dönüş için plan, imza ve GitHub kuralları birlikte geri alınır.

## Gönderen seçimi ve sınamalar

M4d-03, M4d-07, M4d-13. [Adres seçimi](../../../../src/messages/senders.ts), [OpenAPI](../../../../contracts/openapi.yaml), [istemci](../../../../scripts/integration/email.ts), [portal ve konsol](../../../../scripts/portal-check.mjs) ortak kapsam kullanır. [Entegrasyon](../../../integrations/email.md) ve [SES](../../../integrations/ses.md) kılavuzlarını izle. Sentetik kontrolde 198 uygulama testi, 3 makine ve gözlem testi, iki panel kopyası, gerçek PostgreSQL üzerinde şifreli kuyruk ve bellekte yakalanan SES komutu sınandı. [Kurulum provası](../../../../scripts/deploy-check.mjs) yanlış yayın anahtarı, başka kişinin onayı ve başka imaja ait kararı reddeder. Bu sonuçlar gerçek CI/CD, yedek ve teslimat kanıtı yerine geçmez.

## Yerel yayın provası

25 Aralık 2026 · M4d-12, M4d-13. `0404fa3` için temiz [imaj oluşturma ve çalıştırma](../../../../scripts/image.mjs), 16 sentetik SES sınaması, Prometheus kuralları, kota, [geri yükleme](../../../../scripts/restore.mjs) ve [zamana göre geri dönüş](../../../../scripts/pitr.sh) geçti. Her iki kurtarma provasında yazma veya teslimat kapalı kaldı. Yerel `pnpm bench:portal` ölçümünde 1.000 okuma için p95 uygulamalarda 96,83 ms, personelde 13,99 ms ve yetki iptali 104 ms oldu. Bunlar saha hedefi veya gerçek yedek kanıtı değildir.

## Tek yetkili kurtarma

25 Aralık 2026 · M4d-13, M4c-10 · [Kurtarma işlemi](../../../../db/staff/recover.sql) o anda etkin olan süresiz yöneticiler için askıya alma olayı üretir. [Kurtarma aracı](../../../../scripts/reinstate.mjs) yalnız bağımsız sabitlenmiş kurtarma anahtarının imzasıyla, güncel ve uygun dizin üyesini aynı nesil ve yetki sürümünde salt okunur açar. [Uygulama ve geri alma](../../../runbooks/recovery.md#single-owner-recovery) ayrı yürütülür. Yetki veya şema geçişi yoktur. Eski kurtarma betiğiyle üretilen kayıtta kanıt eksikse kilidi koru.

[PostgreSQL provasında](../../../../scripts/deploy-check.mjs) farklı anahtar, yanlış yönetici, eski nesil, uyuşmayan faktör, süresi geçmiş işlem ve tekrar reddedildi. Gerçek çevrimdışı anahtar gözetimi, geçiş anahtarı kaybı ve CX33 arşivinden dönüş açık.
