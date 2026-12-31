# İlk ürün öncesi bağlantı, durdurma ve kabul

**31 Aralık 2026 · [İki özel CX23 ile ilk kurulum](two-host.md)** güncel üretim planıdır. Aşağıdaki kayıtlar kendi tarihlerindeki çalışmalar içindir. Yeni ortamda eski sunucu, veri, kimlik veya ortak servis kullanılmaz.

**M4f · 27 Aralık 2026.** Bu ilk bölüm güncel çalışma yolunu, sonraki M4d kayıtları ise kendi doğrulama tarihindeki kapsamı açıklar. [Güncel bağlantı teslimi](../../../integrations/onboarding.md) her işlem kimliğinin denetimini ve etkinleşme sonrasındaki keşfi ayrı izler. Tek bir erişim denetimi kapsamın tamamını açmaz.

M4d-10, M4d-11, M4d-12 · T05, T09, T12, T16–17, T23, T46–48, T58–60 · 25 Aralık 2026 · Ürün, operasyon, yayın ve bağımsız inceleyen. Yerel doğrulama sonuçları bu belgenin sonunda. Gerçek ürün bağlantısı ve M4d saha kabulü açık.

## M4d-10 · Ürünün kendi sunucusundan doğrulama

Kurulum çıktısı özel API kökeni, sabit beklenen kapsam, güven paketinin sürümü, iş yükü adı, kimlik dosyalarının yolları, izinli gönderici profilleri, içerik ve dil sürümleri, gerekli haklar ve destek yolunu içerir. Portalda anahtar, yetki belirteci, özel sertifika anahtarı veya gizli bağlantı dizesi gösterme. [Ürün rehberi](../../../integrations/product.md) ve [özel ağ adımları](../../../integrations/network.md) bu girdilerin kullanımını açıklar. İstekler için [OpenAPI sözleşmesini](../../../../contracts/v2.openapi.json) izleyin.

**Örnek · yalıtılmış sentetik istemci.** Dosyalar güvenilir aracı tarafından sağlandıktan sonra ürünün kendi ağında ve kendi hizmet kullanıcısıyla çalıştırılacak. Bu örnek ortam sağlanmadan bağlantı kurulmaz.

~~~sh
export HC_MAIL_ORIGIN=https://api.dev.example.org
export HC_EXPECTED_SCOPE=hodetech/sample/backend/development
export HC_TOKEN_FILE=/run/hc/write/token
export HC_MAIL_TLS_DIR=/run/hc/write/tls
pnpm mail:check
~~~

[Mevcut kontrol](../../../../scripts/integration/check.ts) her hak için `GET /v2/capabilities` kullanır. Şablonları yalnız etkin yazar `GET /v2/templates` ile ayrıca doğrular. Okuyucu veya olay tüketicisine sırf kontrol için `messages.write` verme. Salt okur kimliğiyle izinli keşif ve rol doğrulaması yeterlidir.

| Denetim | Kaynak ve kanıt | Olumsuz sonuçta gösterilecek eylem |
| --- | --- | --- |
| Özel ad ve geçit | Ürünün kendi çalışma ortamından doğru hedefe ulaşım | “Ürün sunucusu bağlanamadı. Özel ağ ve DNS’i kontrol edin.” |
| TLS | Sunucu adı, güven zinciri, geçerlilik, istemci kimliği ve iş yükü | “Sertifika kabul edilmedi. Yenileme durumunu inceleyin.” |
| Anahtar ve kapsam | Beklenen dört parça, süre, haklar ve etkin politika sürümü | “Kapsam veya anahtar uyuşmuyor. Kurulum kaydını karşılaştırın.” |
| İçerik | Tekil yetkili gönderici, ürün, şablon, sürüm, dil ve parametre şeması | “Seçili dil için izin bulunamadı. Şablon izinlerini inceleyin.” |
| Gönderim hazırlığı | Sunucunun ayrı durum özeti. DNS, hesap, kota, geri bildirim, durdurma ve yayın koşulları | “Bağlantı doğrulandı. Gönderim için eksik koşullar var.” |

**Panelden bağlantı denetimi · REST v2.** Yalın `pnpm mail:check` keşif yapar. Panele makbuz üretmek için operatör ilgili kimlik için denetimi başlatır. İki dakika içinde ürünün gerçek çalışma ağında, ilgili hizmet kullanıcısı ve dosyalarıyla [`pnpm mail:check --probe`](../../../integrations/network.md) çalıştır. Panel ürün sunucusunda komut çalıştırmaz.

İstemci aynı sertifika ve anahtarla art arda iki `GET /v2/capabilities` çağrısı yapar. İlkinde `X-HodeConnect-Probe: pending`, ikincisinde ilk yanıtın aynı başlıkta verdiği UUID kullanılır. Hak ve politika revizyonu iki çağrıda aynı kalmalıdır. İkinci yanıtın ardından kapsam, hak ve makbuzu paneldeki kayıtla karşılaştır. Zaman aşımı olursa yeni işlem açmadan önce mevcut sonucu denetle. Bağlantı doğrulaması şablon, alıcı, gönderim, rezervasyon, müşteri olayı veya SES çağrısı gerektirmez. Üretime açma kararı ayrıca alınır.

## M4d-11 · Anında durdurma

| İşlem | Hemen ne değişir? | Ne korunur? |
| --- | --- | --- |
| Anahtarı veya sertifikayı iptal et | İlgili kimlikle yeni istekler, yeni oturum ve yenileme reddedilir | Diğer yetkili kimlikler ve önceden kabul edilen işler. Şüphede tam durdurma da seçilir. |
| Gönderimi duraklat | Yeni gönderim kabulü, kuyruktan seçim ve yeni devir engellenir | Yetkili durum, olay okuma, iptal, geç geri bildirim ve mutabakat |
| Uygulama erişimini durdur | Seçili uygulama ve ortamdaki tüm ürün kimlikleri, kayıt ve yenileme, özel API işlemleri ve gönderim kapatılır | İzole personel müdahalesi, geçmiş, mevcut rezervasyonlar, intake, denetim ve bağımsız alarm |

1. Kapsam ve etkileri tek teyitte göster. Acil durdurmayı ikinci çalışan kararı, DNS yayılımı, uygulama dağıtımı veya sır servisi yanıtına bağlama. İşlemi yetkili `admin` veya `operations` rolü yapabilir. Panel ulaşılamadığında [ayrı operatör yolu](../../../runbooks/access.md) çalışmalı.
2. Önce hizmet birincilinde kapsam kilidiyle durdurma ve iptal neslini kalıcılaştır. Kontrol ve denetim için asgari kaydı aynı işlemde yaz. Yayın sırasındaki eski etkinleştirmeyi geçersiz kıl. [Kabul](../../../../src/storage/admission.ts), [devir öncesi son kontrol](../../../../src/storage/store.ts), [izin](../../../../src/storage/gate.ts) ve tüm yetkili okumalar aynı gerçeği görmeli. Kullanılabilirlik uğruna eski izinle devam etme. Sağlık ve denetim için ayrı kimlikler korunur.
3. Operatör kanalı üzerinden ilgili devir yetkisini, kayıt aracısını, gerekiyorsa ağ eşini ve sağlayıcı gönderim yetkisini kapat. İptal ve sağlık kaydı tutulamıyorsa bağımsız Hetzner yönetim yoluyla erişimi sınırla, AWS tarafında gönderimi durdur, erişilebiliyorsa gönderim işçisini kapat ve bağımsız kanaldan uyar. Panel **Durdurma doğrulanamadı** gösterir. Her bileşenden teyidi ayrı topla. Ürün API’sini durdururken uygulamanın kendi anahtarına ihtiyaç duyma.
4. Kalıcı durdurma sonrasındaki hiçbir yeni yetki kararı başarılı olamaz. Daha önce son kontrolden geçmiş veya sağlayıcıya ulaşmış bir istek yine tamamlanabilir. Teslim edilmiş mesaj geri çağrılamaz. Bu işleri ayrı say, devir gerçekleşmediği kesin olanlarda güvenli iade uygula. `unknown` sonucu ve rezervasyonu koru. Geri bildirim yolunu kapatma.
5. Yeniden açma için nedeni, yeni kimliği, birikmiş işleri, izinleri, süreleri, ileti tercihlerini ve hesap sağlığını incele. Süresi dolan işi gönderme. Kapsamı daha yüksek nesille önce kontrol moduna al. Olay sonrası bağımsız karar ve doğrulama olmadan yeniden gönderim açma. Önceki anahtarlar kalıcı iptal edilmiş kalır.

**Ölçüm.** İstemci teyidi, veritabanı işlemi, son izin kararı ve her bileşen teyidini ayrı zamanla. Tasarım hedefi sağlıklı iki API ve iki işçide teyitlerin p95 ≤5 saniyede gelmesi. İşlemden sonra yeni izin sayısı sıfırdır. Beş saniye bir ek gönderim penceresi değildir. Ölçülemeyen dış iptal veya devam eden devir ayrıca işaretlenir. Durdurma ve anahtar değişikliği açık HTTP bağlantısında, yeniden başlatmada ve eski yedekten dönüşte tekrar sınanır.

**Erişim geçmişi.** Başarılı ve reddedilen kayıt, doğrulama, son kullanım, yetki değişikliği, iptal, yenileme, sağlayıcı seçimi ve test için UTC zaman, kapsam, aktör türü, güvenli kimlik, işlem, sürüm, sonuç ve sabit neden kodu kaydet. Değişiklik farkını izinli alanlarla sınırla. Personel ve ürün olaylarını ayır. Arama ve dışa aktarımı yetkilendir ve denetle. Gizli anahtar, doğrulayıcı, adres, istek gövdesi, OTP, özel anahtar veya ham sertifika kaydetme. Olağan isteklerin hacmini, anonim retlerin toplulaştırılmasını, maliyeti ve saklama sürelerini M0-03 ile onayla. Değişiklik kayıtlarını bağımsız arşive aktar. Arşiv kaybında normal hak artışını kilitle, acil durdurma kullanılabilir kalsın.

## M4d-12 · Ürün öncesi kabul

**Tek sunucu deneyi · M4d-04, M4d-12.** [CX23 planındaki](infrastructure.md) kararları T16, T40, T52 ve T60 ile doğrula. OpenTofu testleri yapay sağlayıcıyla tek sunucu ve eski dört düğümlü profilin planlarını doğrular. Gerçek devralma, boş ikinci plan, silme koruması ve ortam ayrımı T40 ve T52 saha işidir. Genel girişte yalnız WireGuard erişilebilir. İki örnek ürün istemcisi test ağındadır. Tek üretim kapsamı kuralı korunur. Sağlıklı iki süreçle durdurma süresini ölçmek ayrıca gerekir.

**Arıza ve boyut değişimi.** Test projesinde aynı boyutlu tek VM’i durdur. Sunucudan bağımsız alarm, sağlayıcıyı durdurabilme, dış yedekten temiz hedefe dönüş ve tek etkin yazıcıyı doğrula. CX33’e geçişte duruş süresini, kaynak farkını ve maliyeti kaydet. Stok yoksa gerçek geçişi yapılmış sayma. Mevcut boyutun kapasite ve kurtarma kabulünü ayrı değerlendir. İlerideki yükseltme, yetersiz kapasiteyi bugün kabul etmek için dayanak olamaz.

**Yerel sıra.** [Teslim komutlarını](../../../engineering/delivery.md) ayrı veri, geçici sertifikalar ve sentetik sağlayıcılarla çalıştır. [İstemci](../../../../test/integration.test.ts), [personel](../../../../test/staff.test.ts), [özel erişim](../../../../test/private.test.ts), [sağlayıcı](../../../../test/provider.test.ts) ve [dağıtım](../../../../scripts/deploy-check.mjs) denetimlerinin kapsamını aşağıdaki yerel sonuçlarla karşılaştır.

| Saha deneyi | Gereken sonuç | Sorumlu |
| --- | --- | --- |
| İki farklı örnek ürün, iki ortam, iki yönetici ve kapsam değişikliği | Yabancı ürün verisi, yetkisi ve yanlış ortam işlemi sıfır. Uzak ürün kendi ağından bağlanır. | Ürün ve kimlik |
| Gerçek VPN, kurum OIDC, MFA, denetim ve dış alarm | Onaylı cihaz, ayrılan personel, kopan tünel ve kurtarma hesabı sınanır. Özel panelin yayını ve erişim sınırları kanıtlanır. | Platform ve güvenlik |
| İki sertifika yenilemesi, anahtar geçişi, kasa ve eski sürüm kesintisi | Süre aşımı, hak genişlemesi ve eski erişimin yeniden açılması yok. Yetki doğrulanamıyorsa ilgili işlem durur. | Kimlik ve operasyon |
| Bir ürün sınırına dayanırken ikinci ürün etkin, geri bildirim eksik veya geç | Üst sınır aşımı, yinelenen devir ve kayıp kısıt sıfır. Geciken kanıt doğru eski bağa işlenir. | Finans ve teslimat |
| İmzalı kurulum, geri alma ve yalıtılmış zaman noktasına dönüş | Dışarıdan dondur, güven neslini değiştir, eski izin ve oturumları kapat. İptaller, anahtarlar, teslim, izin ve maliyet kayıtlarını bağımsız arşivle uzlaştır. [Abone kurtarma](../../../integrations/events.md) ve [RTO/RPO](../../../runbooks/recovery.md) onayını göster. | Yayın ve veri |
| İki tur çalışan denemesi | [M4c kullanıcı hedefleri](../04c-platform/experience.md) ile uygulama oluşturma, şablon seçme, erişim hatasını açıklama ve durdurma. İkinci turda görev başına en az %90 yardımsız başarı. Kritik yanlış kapsam sıfır. | UX |
| Portal ve teslimat yükü | 10.000 sentetik kayıt ve 20 eşzamanlı kullanıcıyla en az 1.000 sayfalanmış liste isteği, p95 ≤400 ms. Her dil ve aygıtta p75 LCP ≤2,5 sn, INP ≤200 ms, CLS ≤0,1. [M2-07](../../../engineering/performance.md) yükü ve iki kat pikte teslimat etkisi ayrıca ölçülür. | Performans |

Karar kaydına tarih, sürüm, ortam, kapsanan T kimlikleri, sorumlu ve bağımsız inceleyen, sayılar, örneklem, gözlem aralığı, başarısız denemeler, açık risk, kanıtın korumalı konumu ve geri dönüş sonucu girilir. M4c saha kanıtını yalnız aynı ortam, sürüm ve güven sınırı doğrulanmışsa tekrar kullan. Eksik veya geçersiz kanıtta **beklet**, güven kaybında **durdur**, tüm kontrollerde **yalnız belirtilen ürünün entegrasyonuna izin ver**. Bu karar gerçek alıcıya gönderim açmaz. [İlk ürün sırası](README.md) ve [M4](../04-rollout/README.md) ayrıca uygulanır.

## Yerel uygulama · 25 Aralık 2026 · M4d-10…12

[Portal](../../../../staff/applications.js), [operatör](../../../../src/access/control.ts), [API](../../../../src/api/http.ts) ve [gerçek istemci yardımcısı](../../../../scripts/integration/check.ts) aynı uygulama ve kimlik nesline dayanır. [Yalıtılmış test](../../../../test/provider-fixture.ts) geçici sertifikalar ve PostgreSQL ile iki denetim talebini yarıştırır, makbuzu tekrar kullanmayı reddeder, mesaj, olay ve rezervasyon tablolarını kontrol eder. Sertifika iptali, tüm kapsamı kapatma, aynı istemci ve yeni süreçten tekrar erişim denemeleri kapsandı. Durdurma ayrı bir personel işlem yuvası kullanır. Denetim servisi çalışmıyorsa özel operatör girişini kullan.

[İlk portal deneyi, sihirbaz öncesi](../../../../scripts/portal-check.mjs) · macOS arm64, Node 22 ve geçici PostgreSQL. 10.000 üye ve 10.000 sentetik uygulamada 20 oturumla liste başına 1.000 okuma. Üye p95 15,83 ms, uygulama p95 208,80 ms. Bu tek yerel ölçüm sunucu kapasitesini veya tarayıcı deneyimini kanıtlamaz. Gerçek VPN, ikinci operatör, istemci ağları, bağımsız dış alarm, tam iptal, arşiv, VM kaybı, geri yükleme ve kullanıcı deneyimi denemeleri olmadan T58–60 saha sonucu bekletilir. Sorunda operatör üzerinden durdur, kapalı kurtarma uygula. Eski kimlikleri yeniden yükleme.

İlk tur · 6df3031. M4d-10…12. Şablon yanıtı ile makbuz aynı veritabanı işleminde doğrulanır. Okuyucu ve yazıcı ayrı geçici sertifikalarla sınandı. İptalden sonra eski veya doğrulanmamış kimlikle etkinleştirme reddediliyor. Envanter kaybında acil durum denetimleri ayrı kalır. Yeni operatör yetkileri [bağımsız müdahale kılavuzunda](../../../runbooks/access.md) yer alır. Arşiv kilidindeki değişim yalnız OpenAPI özetidir. Önceki paketler eski doğrulayıcıyla saklanır.

İkinci tur · 82a300c. Kontrol kipindeki işçi gönderim seçmeden bekler. Yeniden açma aynı güven paketi ve veren kimliği gerektirir. [Kapsam testleri](../../../../test/private.test.ts) uygun bir devirden hemen önce durdurmayı, iade ve içeriği korumayı, henüz kullanılmamış denetim kimliğinin nesil değişiminde reddini kapsar. [Yedek provasında](../../../../scripts/restore.mjs) açık bir denetimle dönen ikinci kapsam kapatıldı ve eski kimlik daha yüksek nesilde reddedildi. [Aracı](../../../../scripts/machine.mjs) belirsiz imzayı tekrar istemez. [İlk kurulum](../../../runbooks/private.md) yalnız hazırlık kipinde imzasız çalışabilir.

## Yerel doğrulama özeti · 25 Aralık 2026

M4d-01…12 · T49–60 · [İnceleme kaydı](README.md) · `development`, `34f58fd`…`39c208a`, macOS arm64, Node 22.23.1, pnpm 12.18.0, PostgreSQL 16 ve yalıtılmış test verisi. Aşağıdaki sayılar yerel örneklemdir. Kapasite ve kullanıcı kabulü için saha ölçümü gerekir.

| Kapsam | Sonuç ve sınır |
| --- | --- |
| Sözleşme ve hizmet | `pnpm verify` ile 189 hizmet testi, iki makine aracısı testi ve bir gözlem alıcısı testi geçti. `pnpm test:integration` iki testte üç ürün akışını kapsadı. `pnpm test:amazon` ve `pnpm ses:drill` sentetik verilerle çalıştı. Gerçek e-posta gönderilmedi. |
| Panel | `pnpm test:portal` ile iki işleyici, altı rol, TR/EN ve 320, 390, 768, 1024, 1440 piksel genişlikler denendi. `pnpm test:console` ve `pnpm test:staff` geçti. Eski durum başlığını bekleyen test güncellenip tekrar çalıştırıldı. |
| Listeleme | `39c208a` üzerinde [`pnpm bench:portal`](../../../../scripts/portal-check.mjs) ile 10 bin üyede ve 10 bin uygulamada ayrı ayrı 20 oturum × 50 okuma. Üyeler p95 15,03 ms, uygulamalar p95 129,32 ms. Ölçüm hizmet katmanında yapıldı. |
| Tarayıcı | `82a300c` üzerinde [`pnpm bench:browser`](../../../../scripts/portal-perf.mjs) ile iki dil, üç genişlik, ilk ve tekrar açılış için 12 grup × 30 deneme. Grup p75 değerleri LCP 828–852 ms, yerleşim kayması 0,00029–0,00284 ve tek betikli etkileşim 16–24 ms. Gerçek kullanıcı INP ölçümü açık. |
| Altyapı | OpenTofu testlerinde tek VM için sekiz, önceki yerleşim için üç senaryo geçti. Gerçek ağa uygulanmadı. `pnpm bench:load` kısa yük denemesini, `pnpm observe:rules` ve `pnpm observe:check` alarm kurallarını ve yerel kesinti sonrası toparlanmayı doğruladı. |
| Kurtarma | `pnpm catalog:preview` ve `pnpm catalog:archive` geçti. Rol izni düzeltildikten sonra `pnpm drill:restore` ile güvenli okuma 853 ms ve gönderim kapalı. `pnpm drill:pitr` ile üç sınırdan ikincisine 670 ms içinde dönüldü, yazma kapalı kaldı. Bu ölçümler saha RTO veya RPO taahhüdü vermez. |

**Karar · beklet.** [Mevcut CX23 envanteri](infrastructure.md) ve yerel provalar kaydedildi. Gerçek tünel, bağımsız kimlik ve sır hizmetleri, otomatik sertifika devri, [hesap ve gönderici kabulü](providers.md), dış alarm ve arşiv, bağımsız geri yükleme, uzun yük ve kullanıcı denemeleri açık. Yalnız onaylı test ortamında iki sentetik ürünle doğrula. Üretim ve gerçek ürün bağlantısı için ayrı kayıt gerekir.

**M4d-12 · PR 4.** Yukarıdaki tarihsel örneklerin aralığı `39c208a` ile biter. `2d9c567` sonrası ölçüm, düzeltilen varsayımlar ve eksik kanıtlar için [inceleme kaydına](pr4-review.md) bakın.

## Ürün deposuna entegrasyon teslimi

**27 Aralık 2026 · M4d-10 ve M4e-16.** Aşağıdaki 26 Aralık kayıtları o tarihte çalıştırılan provaları anlatır. Güncel `mail:check` yalnız [yetenekleri](../../../../src/messaging/policy.ts) okur. Şablon keşfi için etkin yazıcıyla [kataloğu](../../../../src/messaging/library.ts) ayrıca okuyun. [REST v2 yerel sonuçlarını](../04e-messaging/qualification.md#rehber-ve-bağlantı-incelemesi) kullanın.

26 Aralık 2026 · M4d-10 · T09, T23, T58 · Ürün ve platform. [Başlangıç rehberi](../../../integrations/product.md), [özel ağ adımları](../../../integrations/network.md) ve [teslim formu](../../../integrations/template.md) ürünün kendi arka ucunda tamamlanacak işleri ve platformdan beklenen girdileri ayırır. [Olay tüketicisi](../../../integrations/events.md) boş sayfa ve geri yükleme davranışını açıklar. Durdurma ve kurtarma için M4d-11 ve M4d-12 kapsamındaki T59 ve T60 geçerlidir.

- **Dayanak** · [İstemci](../../../../scripts/integration/email.ts), [TLS](../../../../src/access/tls.ts), [imzalı bağ](../../../../src/access/binding.ts), [iki aşamalı denetim](../../../../src/storage/store.ts) ve [ürün girişini dışarıda bırakan yönetim şablonu](../../../../infra/host/management.sh). Protokol, servisler, ağ ve sağlayıcı yetkileri değişmedi.
- **Yerel kanıt** · macOS, Node.js 22.23.1, pnpm 12.18.0, Docker PostgreSQL 16. `pnpm verify` kapsamında 205 hizmet testi ve 7 ek test geçti. `pnpm test:integration` ile [iki test](../../../../test/integration.test.ts) geçti. UptimeFinch geliştirme kataloğunda `mail:check` doğru yayını buldu, `incident` sentetik teslimatı doğruladı. Rehberdeki JSON güncel son zamanla aynı anahtar üzerinden iki kez gönderildi ve tek kimlik döndü. [Özel erişim](../../../../test/private.test.ts) ve [denetim düzeneği](../../../../test/provider-fixture.ts) gerçek ürün ortamından ayrı çalışır.
- **Açık kabul ve geri alma** · Gerçek ürün deposundaki işçi, özel eş, gönderimsiz panel makbuzları, kurum kararı, kesinti provası ve sağlayıcı geri bildirimi için saha kanıtı gerekir. [Yönetim yayını](production.md#imzalı-yönetim-yayını) ürün erişimi açmaz. Doküman düzeltmesi için rehber ve dizin bağlantılarını birlikte geri al. Ürün tarafında geçişi durdurursan mevcut kimlikleri ve olay konumunu koruyarak uzlaştır.

## Uygulamadan bağımsız entegrasyon standardı

26 Aralık 2026 · M4d-10 · T09, T23, T58. [Ortak standart](../../../integrations/README.md) kapsam, sözleşme, özel bağlantı, durum ve olay yönetimi için tek başlangıç noktasıdır. [Hata kararları](../../../integrations/operations.md) kabul belirsizliğini, sağlayıcı belirsizliğini ve yönetim yazmalarını ayırır. [Gözlemlenebilirlik](../../../integrations/observability.md) uygulamaya ait sinyalleri ve alarm sorumlularını açıklar. Ürün envanterleri ve sağlayıcı prosedürleri kapsam dışında ayrı tutulur.

- **Dayanak ve etki** · [Keşif](../../../../src/api/templates.ts), [erişim ve denetim](../../../../src/storage/store.ts), [HTTP hata zarfı](../../../../src/api/http.ts), [olay tüketicisi](../../../integrations/events.md) ve [şablon akışı](../02c-catalog/library.md). Ürün API’si, çalışan servisler ve dağıtım değişmedi.
- **Yerel kontrol** · macOS, Node 22.23.1, pnpm 12.18.0, Docker PostgreSQL 16. `pnpm test:integration` içinde [üç test](../../../../test/integration.test.ts) geçti. Belge testi ortak JSON ve HTTP örneklerini sentetik katalog ve OpenAPI ile karşılaştırır. Üç kullanım için keşif ve komut satırı örnekleri, varsayılan ve özel yayınla aynı anahtarı kullanarak tekrar doğrulandı. Üç ürünlü mTLS testi korunuyor.
- **Kalan kanıt ve geri alma** · Her uygulama kendi ağ, üretim yetkisi, alıcı, telemetri, alarm ve kurtarma sonuçlarını [formda](../../../integrations/template.md) kaydeder. Saha kabulü açık. Belge değişikliğini geri alırken taşınan sayfaları, referansları ve örnek testini birlikte geri getir.
