# İlk ürün öncesi bağlantı, durdurma ve kabul

M4d-10, M4d-11, M4d-12 · T05, T09, T12, T16–17, T23, T46–48, T58–60 · 25 Aralık 2026 · Ürün, operasyon, yayın ve bağımsız inceleyen. Aşağıdaki deneyler planlandı. Henüz M4d saha deneyi yapılmadı.

## M4d-10 · Ürünün kendi sunucusundan doğrulama

Kurulum çıktısı özel API kökeni, sabit beklenen kapsam, güven paketinin sürümü, iş yükü adı, kimlik dosyalarının yolları, izinli gönderici profilleri, içerik ve dil sürümleri, gerekli haklar ve destek yolunu içerir. Portalda anahtar, yetki belirteci, özel sertifika anahtarı veya gizli bağlantı dizesi gösterme. [İstemci kılavuzu](../../../integrations/email.md) geçerli sözleşmedir.

**Örnek · yalıtılmış sentetik istemci.** Dosyalar güvenilir aracı tarafından sağlandıktan sonra ürünün kendi ağında ve kendi hizmet kullanıcısıyla çalıştırılacak. Bu örnek ortam sağlanmadan bağlantı kurulmaz.

~~~sh
export HC_MAIL_ORIGIN=https://api.dev.example.org
export HC_EXPECTED_SCOPE=hodetech/uptimefinch/notifier/development
export HC_TOKEN_FILE=/run/hc/write/token
export HC_MAIL_TLS_DIR=/run/hc/write/tls
pnpm mail:check alerts monitor-change 1 en-US uptimefinch-copy-2
~~~

[Mevcut kontrol](../../../../scripts/integration/check.ts) yazıcı için `GET /v1/capabilities` ve `GET /v1/templates` kullanır. Okuyucu veya olay tüketicisine sırf kontrol için `messages.write` verme. Salt okur kimliğiyle izinli keşif ve rol doğrulaması yeterlidir.

| Denetim | Kaynak ve kanıt | Olumsuz sonuçta gösterilecek eylem |
| --- | --- | --- |
| Özel ad ve geçit | Ürünün kendi çalışma ortamından doğru hedefe ulaşım | “Ürün sunucusu bağlanamadı. Özel ağ ve DNS’i kontrol edin.” |
| TLS | Sunucu adı, güven zinciri, geçerlilik, istemci kimliği ve iş yükü | “Sertifika kabul edilmedi. Yenileme durumunu inceleyin.” |
| Anahtar ve kapsam | Beklenen dört parça, süre, haklar ve etkin politika sürümü | “Kapsam veya anahtar uyuşmuyor. Kurulum kaydını karşılaştırın.” |
| İçerik | Tekil yetkili gönderici, ürün, şablon, sürüm, dil ve parametre şeması | “Seçili dil için izin bulunamadı. Şablon izinlerini inceleyin.” |
| Gönderim hazırlığı | Sunucunun ayrı durum özeti. DNS, hesap, kota, geri bildirim, durdurma ve yayın koşulları | “Bağlantı doğrulandı. Gönderim için eksik koşullar var.” |

**Paneldeki düğme nasıl çalışır?** Sunucu tek kullanımlık, kısa süreli bir denetim kimliği oluşturur. Bu kimlik kapsam, iş yükü, ortam, amaç, gerekli adımlar ve sürüme bağlanır, erişim yetkisi taşımaz. Ürün tarafındaki kayıtlı yardımcı yalnız kendi bekleyen işini dışarı doğru açtığı kimlikli oturumda alır. Yerleşik salt okunur kontrolü o ürünün gerçek çalışma ağı, hizmet hesabı ve kimlik dosyalarıyla çalıştırır. İstemciye komut satırı, hedef URL veya betik gönderilmez. Sonuç, API’nin aynı iş yükü ve denetime bağladığı başarılı çağrılarla eşleştirilir. Önerilen geçerlilik iki dakika. Aynı makbuzu tekrar kullanma. Eski sürüm, tek taraflı beyan veya yanlış sertifika başarı oluşturmaz.

Yardımcı yoksa paketlenen yerel denetim komutunu ve işlem numarasını göster. Bugünkü `mail:check` tek başına panele makbuz üretmez. Ulaşılamayan istemcide **Yanıt alınamadı**, güncel kanıt yoksa **Bilinmiyor**, kimlik veya sürüm değişiminde **Tekrar doğrulayın** göster. Başarısız ağ adımının kanıtı gelmediyse belirli bir neden uydurma. Sağlık verisi gönderim yetkisi vermez. Kapsam başına aynı anda tek denetim, sonlandırma süresi, hız sınırı ve erişim kaydı gerekir. Testin mesaj, alıcı, rezervasyon, müşteri olayı ve SES çağrısı sayısı sıfır olmalı.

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

**Tek sunucu deneyi · M4d-04, M4d-12.** [CX23 planındaki](infrastructure.md) kararları T16, T40, T52 ve T60 ile doğrula. OpenTofu testleri yeni tek VM, mevcut makineyi değiştirmeden devralma, boş ikinci plan, ayrı ortam ve eski dört özel düğüm profilini kapsar. Genel girişte yalnız WireGuard erişilebilir. İki örnek ürün istemcisi test ağındadır. Tek üretim kapsamı kuralı korunur. Sağlıklı iki süreçle durdurma süresini ölçmek ayrıca gerekir.

**Arıza ve boyut değişimi.** Test projesinde aynı boyutlu tek VM’i durdur. Sunucudan bağımsız alarm, sağlayıcıyı durdurabilme, dış yedekten temiz hedefe dönüş ve tek etkin yazıcıyı doğrula. CX33’e geçişte duruş süresini, kaynak farkını ve maliyeti kaydet. Stok yoksa gerçek geçişi yapılmış sayma. Mevcut boyutun kapasite ve kurtarma kabulünü ayrı değerlendir. İlerideki yükseltme, yetersiz kapasiteyi bugün kabul etmek için dayanak olamaz.

**Yerel sıra.** Ayrı veri, geçici sertifikalar ve iki sentetik sağlayıcı kullan. [Teslim komutları](../../../engineering/delivery.md) kapsamında `pnpm verify`, `pnpm docs:change --base <başlangıç>`, `pnpm test:integration`, `pnpm test:portal`, `pnpm test:amazon`, `pnpm ses:drill` ve yalıtılmış geri yükleme çalıştırılacak. [İstemci](../../../../test/integration.test.ts), [personel](../../../../test/staff.test.ts) ve [dağıtım](../../../../scripts/deploy-check.mjs) testleri yeni görevleri bugün kapsamaz.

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

[Portal deneyi](../../../../scripts/portal-check.mjs) · macOS arm64, Node 22 ve geçici PostgreSQL. 10.000 üye ve 10.000 sentetik uygulamada 20 oturumla liste başına 1.000 okuma. Üye p95 15,83 ms, uygulama p95 208,80 ms. Bu tek yerel ölçüm sunucu kapasitesini veya tarayıcı deneyimini kanıtlamaz. Gerçek VPN, ikinci operatör, istemci ağları, bağımsız dış alarm, tam iptal, arşiv, VM kaybı, geri yükleme ve kullanıcı deneyimi denemeleri olmadan T58–60 saha sonucu bekletilir. Sorunda operatör üzerinden durdur, kapalı kurtarma uygula. Eski kimlikleri yeniden yükleme.

İlk tur · 6df3031. M4d-10…12. Şablon yanıtı ile makbuz aynı veritabanı işleminde doğrulanır. Okuyucu ve yazıcı ayrı geçici sertifikalarla sınandı. İptalden sonra eski veya doğrulanmamış kimlikle etkinleştirme reddediliyor. Envanter kaybında acil durum denetimleri ayrı kalır. Yeni operatör yetkileri [bağımsız müdahale kılavuzunda](../../../runbooks/access.md) yer alır. Arşiv kilidindeki değişim yalnız OpenAPI özetidir. Önceki paketler eski doğrulayıcıyla saklanır.

İkinci tur · 82a300c. Kontrol kipindeki işçi gönderim seçmeden bekler. Yeniden açma aynı güven paketi ve veren kimliği gerektirir. [Kapsam testleri](../../../../test/private.test.ts) uygun bir devirden hemen önce durdurmayı, iade ve içeriği korumayı, henüz kullanılmamış denetim kimliğinin nesil değişiminde reddini kapsar. [Yedek provasında](../../../../scripts/restore.mjs) açık bir denetimle dönen ikinci kapsam kapatıldı ve eski kimlik daha yüksek nesilde reddedildi. [Aracı](../../../../scripts/machine.mjs) belirsiz imzayı tekrar istemez. [İlk kurulum](../../../runbooks/private.md) yalnız hazırlık kipinde imzasız çalışabilir.
