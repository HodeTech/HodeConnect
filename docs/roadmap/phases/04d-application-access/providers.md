# DNS kayıtları, sağlayıcı seçimi ve maliyet

**M4f · 27 Aralık 2026.** [Güncel sağlayıcı koşullarında](../../../runbooks/product-release.md#gerçek-taşıma-için-ayrı-kontrol) üretim için DELIVERY_DELAY kanıtı da zorunludur. Yanıt kabul etmeyen bir alan adı yalnız açıkça onaylanmış, yanıt ve destek eşlemesi bulunmayan kullanımda değerlendirilebilir. Tarihsel DNS gözlemleri yetki sağlamaz.

M4d-07, M4d-08, M4d-09 · T06, T11, T13–15, T18, T19, T55–57 · 25 Aralık 2026 · Yerel uygulama, kaynak incelemesi ve saha koşulları. Alan adı sahibi, teslimat, operasyon ve finans. [Mevcut sağlayıcı sınırı](../../../providers.md) ve [M3 kaydı](../03-ses/qualification.md#production-access-granted).

**Uygulama sınırı · REST v2.** Aşağıdaki çok sağlayıcılı akış bir tasarım hedefidir. [Geçerli mesajlaşma ayarlarında](../../../../src/messaging/settings.ts) sentetik `sink` ve `ses-production` desteklenir. İkinci bir gerçek sağlayıcıya geçiş henüz uygulanmadı. Ürün [özel API](../../../integrations/network.md) üzerinden konuşur. Gönderici ve sağlayıcı DNS kayıtları ürünün bağlantı adresinden bağımsızdır.

## Hostinger’ı her geçişte değiştirmek gerekir mi?

**İki sağlayıcı da aynı gönderici için önceden doğrulanmışsa hayır.** Ürün hep HodeConnect’in özel API’sine gelir. Yönetici yalnız uygun sağlayıcılar arasından seçim yapar. İlk defa bir sağlayıcı veya gönderici alan adı eklerken gerekli DNS kayıtları yine yayımlanır. Kayıt değişimi, anahtar yenileme, doğrulama kaybı veya hizmetten çıkış ayrıca yönetilir.

~~~mermaid
flowchart LR
  A[Ürün A] --> API[HodeConnect]
  B[Ürün B] --> API
  API --> Policy[Uygulama ve ortam politikası]
  Policy -->|A için kayıtlı rota| SES[Amazon SES]
  Policy -. B için gelecekte uygun rota .-> Zoho[Zoho CPaaS]
  SES --> Inbox[Alıcı sunucusu]
  Zoho --> Inbox
  Inbox -. DKIM, SPF ve DMARC sorgusu .-> DNS[Yetkili DNS]
  SES -->|SNS ve SQS| Events[HodeConnect olayları]
  Zoho -. M5 doğrulanmış webhook .-> Events
~~~

**Örnek.** A ürününde SES, B ürününde Zoho, C ürününde başka bir adaptör seçilebilir hale gelsin. Bunun için her adaptörün, ilgili alan adının ve bildirim amacının ayrı ayrı uygun olması gerekir. Bugün Zoho ve üçüncü sağlayıcı etkin seçenek değildir. Bir alıcının posta kutusunu kimin barındırdığı giden sağlayıcıyı belirlemez.

## M4d-07 · Dört farklı sorumluluk

| Soru | Yetkili sistem | Plan |
| --- | --- | --- |
| Ürün nereye çağrı yapar? | HodeConnect özel servis adı ve mTLS | Sadece ürün backend’i. Genel DNS’te personel veya ürün API’si açılmaz. |
| Yeni ileti kime devredilir? | HodeConnect rota sürümü | Sunucu izinli adaptörü ve bölgeyi belirler. İstek gövdesinde sağlayıcı seçimi yok. |
| Gönderici hangi kimlikle doğrulanır? | Alan adının yetkili DNS’i ve sağlayıcı | DKIM seçicileri, MAIL FROM ve SPF kayıtları ile DMARC hizalamasını doğrula. |
| İnsan yanıtı ve teknik hata nereye gider? | Yanıt için `Reply-To` veya görünür `From` adresinin posta hizmeti. Teknik hata için zarf dönüş adresi ve sağlayıcı olayları | Birbirinden bağımsız iki yol. Teknik bounce alanı müşteri posta kutusu değildir. |

### Bugünkü iki alan adı

25 Aralık · [Salt okunur SES ve DNS kaydı](../03-ses/qualification.md#production-access-granted). `relavium.ai` ve `uptimefinch.com` için bulgular aynı. Kök MX `0 .`, DMARC `p=reject`, `bounce` altında Stockholm SES’e tek MX ve Amazon SPF. SES alan adlarını doğrulanmış, DKIM imzasını etkin ve özel MAIL FROM durumunu başarılı gösteriyor. Bunlar her alıcıda geçecek bir ileti başlığı kanıtı sağlamaz.

**Karar gereken risk.** Daha önce seçilen `info@…` adreslerini bu plan değiştirmez. Kök alanlar Null MX ile gelen posta kabul etmediklerini bildiriyor. [RFC 7505 bölüm 4.2](https://www.rfc-editor.org/rfc/rfc7505.html#section-4.2) bu tür bir alanın görünür gönderen olarak kullanıldığında ret riski taşıdığını açıklar. Ayrı bir `Reply-To` yanıtları uygun kutuya yöneltebilir, görünen alanın riskini ortadan kaldırmaz. [Mevcut canary](../../../../src/delivery/canary.ts) zaten gönderici alt alanı istiyor ve ayrı destek profiline izin vermiyor.

- **Kısa vadeli öneri.** İlk kontrollü bildirim için yanıta açık, sahipliği onaylanmış bir gönderim alt alanı ve izlenen posta kutusu seç. Görünen adresteki değişiklik ürün sahibinin incelemesini gerektirir. Kök, personel postası ve DMARC korunur. Örnek `alerts@notify.example.org`, SES dönüşü `bounce.notify.example.org`. Gerçek alan adı veya kaynak açma işlemi yapılmadı.
- **Tam `info@…` adresi korunacaksa** kökte uygun gelen posta hizmetini, MX geçişini, alıcı posta kutularını ve veri işleyen onayını ayrıca planla. Mevcut M3 ve M4 alt alanı koşullarını, alan adı doğrulamasını, kod ve testleri yeni ADR ile yeniden incele. Onay beklerken bu gönderici canlı seçimde kapalı görünür. HodeConnect’e SMTP sunucusu eklemek gerekmez.

### Birlikte çalışacak DNS kayıtları

Aşağıdaki adlar örnektir. Sağlayıcının ilgili bölge ve hesaptaki kesin değerleri kaynak alınır. `example.org` burada görünür gönderici alanıdır.

| Ad ve tür | SES | Zoho CPaaS |
| --- | --- | --- |
| `<seçici>._domainkey.example.org` | [Easy DKIM için sağlayıcının verdiği üç CNAME](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html) | [Farklı seçiciyle DKIM TXT](https://www.zoho.com/cpaas/help/domains.html) |
| `bounce.example.org` | [Özel MAIL FROM için tek bölgesel MX ve SPF TXT](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html). MX sorunu gönderimi durdurur | Aynı adı kullanma |
| Ayrı dönüş adı, örneğin `bounce-z.example.org` | Bu adı kullanma | Zoho’nun verdiği ve gerçekten desteklediği dönüş CNAME’i. Serbest ad seçiminin mümkün olduğu varsayılmayacak |
| `_dmarc.example.org` | Her iki sağlayıcı için görünür gönderenle hizalanmayı doğrula | Aynı politika. Geçiş için reddetme politikasını gevşetme |
| Kök MX | Giden rota seçimi için değiştirilmez | Gelen posta taşımak ayrı bir karardır |

[Zoho alan adı kılavuzu](https://www.zoho.com/cpaas/help/domains.html) DKIM ve dönüş CNAME’ini yeterli görüyor. [SPF kılavuzu](https://www.zoho.com/cpaas/help/spf-dkim-verification.html) ayrıca SPF tarif ediyor. Bu nedenle gerçek Agent, bölge ve kurulum ekranı doğrulanmadan kök SPF’e yeni değer ekleme. [Aynı ad için birden fazla SPF politikası yayımlama](https://www.rfc-editor.org/rfc/rfc7208.html#section-3.2). Mevcut göndericileri ve sorgu sınırını incele. [CNAME ile MX/TXT aynı adda kullanılamaz](https://www.rfc-editor.org/rfc/rfc2181.html#section-10.1). İki sağlayıcı aynı dönüş adını zorunlu tutarsa çakışmayı göster, alternatif ad veya ayrı gönderici alt alanı doğrulanana dek adayı kapalı tut.

[DMARC](https://www.rfc-editor.org/rfc/rfc9989.html) için görünen From ile hizalanan başarılı DKIM veya SPF gerekir. Her ikisini de hedefle. Üst alan politikasını, sıkı veya esnek hizalamayı ve alt alan etkisini kontrol et. Sağlayıcı tarafındaki onay, yetkili DNS yanıtları ve ayrı izinli testte alıcı sunucusunun `Authentication-Results` özeti üç ayrı kanıttır. Tam başlık ve kişisel veri saklama.

### Yönetim seçenekleri

| Seçenek | Değerlendirme |
| --- | --- |
| **M4d tercihi** · Hostinger yetkili DNS, HodeConnect kayıt farkı ve izleme | Panel beklenen ad, tür, değer, mevcut değer, çakışma, TTL ve son denetimi gösterir. Alan adı sorumlusu yalnız sahipli kayıtları uygular. HodeConnect’in tüm DNS bölgesini yazma yetkisi olmaz. |
| Hostinger API ile kısıtlı otomasyon | [DNS API’si](https://www.hostinger.com/support/10840865-what-is-hostinger-api/) mevcut. Belirli alan ve kayıtlarla sınırlandırma, değişiklik önizleme, eşzamanlı yazma ve geri dönüş güvenceleri doğrulanırsa ayrı yayımlayıcı değerlendir. Geniş hesap yetkisini panele verme. |
| Ayrı DNS bölgesi veya alt alan delegasyonu | Yetkili sağlayıcı destekliyorsa yönetim ayrı bir DNS hizmetine devredilebilir. [Hostinger hPanel kılavuzu](https://www.hostinger.com/support/1583249-how-to-manage-dns-records-at-hostinger/) alt alanlara özel NS tanımını desteklemediğini belirtiyor. Ayrıca `notify` devri kökün DKIM kayıtlarını kapsamaz. Yalnız rota seçimi için tüm alanın DNS’ini taşıma. |
| MX, A veya CNAME’i HodeConnect sunucusuna vermek | Giden API seçimini çözmez. MX değişikliği gelen postayı etkiler, sağlayıcının beklediği yetki ve dönüş kanıtları yine gerekir. Kendi posta sunucusunu veya yetkili DNS hizmetini işletmek bu fazın dışında. |

**İşletim sırası.** Onaylı alan envanterinden ad seç → mevcut kayıtları ve TTL’leri karşılaştır → ekleme ve kaldırmayı ayrı göster → yetkili kişi uygulasın → yetkili sunucular ve bağımsız çözümleyici üzerinden yayılımı doğrula → sağlayıcı ve hizalama kanıtı al → sürümlü uygunluğu yayımla. Alan adı listesini serbest ağ sorgusu aracına dönüştürme. Bir DNS hatasında başka sağlayıcıya geçme. Çakışma, doğrulama kaybı veya süresi geçmiş kanıt ilgili yolu durdurur. Geri dönüşte yalnız sahipliği ve eski durumu bilinen kayıtları, bekleyen posta ve geç olay penceresi kapandıktan sonra kaldır. Yeni DNS değeri önceki yetkiyi kendiliğinden canlandırmaz.

## M4d-08 · Rota yönetimi

Her ortamda proje ve uygulama için varsayılan rota belirle. Gönderici profili ve amaç bu rotayla uyumlu olmalı. İlk sürümde bir uygulama ortamının tek etkin giden rotası vardır. Çoklu kural önceliği veya yüzdesel dağıtım ekleme. Tarayıcıya ya da uygulama müşterisine sağlayıcı sırrı, serbest URL veya rol adı seçtirme.

1. **Aday oluştur.** Kapsam, sürüm, etkinlik zamanı, adaptör, hesap takma adı, bölge, gönderici, yetkili içerik, izinli amaç ve kopyalar, veri sınıfı, izleme, geri bildirim bağlantısı, tarife, bütçe, kanıt ve önceki sürüm referansını kaydet. Sırlar ayrı kasadadır. Aday kapalı başlar. Panel uygunsuz adayın nedenini açıklar.
2. **Yayınla.** Yalnız onaylı sağlayıcı ve mevcut üst politika içinde yönetici seçimi uygular. Yeni veri işleyen ve üretim yetkisi ayrı incelenir. Gerekli [ProviderPort](../../../../contracts/provider.ts) yeteneklerini, içerik boyutunu, TTL, yasaklı alıcılar, izin ve şikâyet aktarımını karşılaştır. Gönderim sağlığı ve maliyet kontrolü eksikse yayımlama.
3. **Kabul anında sabitle.** [Kabul işlemi](../../../../src/storage/admission.ts) rota sürümünü aynı işlemde sabitler. Aynı anahtarlı tekrar önceki sonucu bulur. Bekleyen ve belirsiz işler eski rota ile kalır. İzin kalkarsa işi durdur. Aynı gerçek iletiyi iki sağlayıcıya verme. Tekrar anahtarı rota sürümünden bağımsız kalsın. Eski rota ve yeni rota farklı tüketiciler gerektiriyorsa her ikisine ayrılmış olay erişimi bulunsun. İlk sağlayıcı yanıt vermediğinde otomatik yedek gönderim yapma.
4. **Geri al.** Yeni sürümle yalnız yeni niyetleri önceki uygun sağlayıcıya geçir. Eski bağın gönderim iznini kaldırırken geri bildirim erişimini koru. Gecikmiş şikâyeti eski iletiye bağla ve güncel ortak kısıta yansıt. Sürüm geçişi, iptal, gecikmiş olay, maliyet ve eşzamanlı iki yönetici testleri ikili sentetik adaptörle yapılır.
5. **M5’e devir.** M4d sürüm, seçim, geçmiş ve test altyapısını teslim eder. [M5-01…03](../05-portability/README.md) Zoho **CPaaS** adaptörü, gizlilik ve [imzalı webhook](https://www.zoho.com/cpaas/help/webhooks.html) kabulü, az sayıda gerçek alıcıyla geçiş ve dönüş kanıtını tamamlar. Webhook için ayrı yalıtılmış giriş gerekecek. Özel yönetim ve ürün API’sini ortak internete açma.

## M4d-09 · AWS erişimi, test ve bütçe

**Gözlem.** 25 Aralık’ta Stockholm için [GetAccount](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_GetAccount.html) ve alan adı sorguları üretim erişimini doğruladı. [Limitler](https://docs.aws.amazon.com/ses/latest/dg/manage-sending-quotas.html) hesap ve bölge bazında hareketli 24 saatte 50.000 alıcı, saniyede 14 alıcıdır. Bir iletide birincil alıcı ve iki kopya üç hak tüketir. [Sandbox çıkışı](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) alıcının SES’te tek tek doğrulanması şartını kaldırır. Gönderici doğrulaması, alıcının ileti beklentisi, ürün izinleri, şikâyet ve bütçe kontrolleri sürer.

**Hesap ayrımı.** Bugünkü hesap staging geçmişi taşır. [M4 kuralları](../../../runbooks/rollout.md) üretimde bağımsız hesap, oturum ve kaynaklar ister. Mevcut hesabı otomatik terfi ettirme. Varsayılan yol bağımsız üretim hesabında kimlikleri, olay yolunu, erişimi ve kotaları yeniden doğrulamaktır. Yeni hesaba bu kota taşınmış sayılmaz. Hesap sahipliği kararını M0 ve M3’e kaydet. Mevcut hesabı farklı amaçla kullanma önerisi önce bağımsız yalıtım ve karar incelemesinden geçer.

| Ekran veya deneme | Beklenen davranış |
| --- | --- |
| Bağlantı testi | Salt okunur keşif. SES çağrısı ve alıcı yok. |
| Yerel test | `sink` varsayılanı. Gerçek AWS kimliği gerekmez. `pnpm sandbox` [sandbox koşulu](../../../../scripts/amazon/aws.mjs) nedeniyle bu hesapla açılamaz. Koşulu kaldırma. |
| Sağlayıcı doğrulaması | Ayrı yetkili M3 ortamında [SES simülatörü](https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html). Hız sınırı ve ücret geçerli, günlük SES kotası ve itibar ölçümleri etkilenmez. HodeConnect yerel limiti yine uygulanır. |
| Gerçek posta kutusu testi | Panelde ayrı ve varsayılan kapalı. Yalnız uygun, yalıtılmış staging ortamında [isimli test](../../../runbooks/ses.md#named-mailbox-tests) politikası, kesin adres, tek niyet, kısa süre, maliyet ve açık onay ile. Sandbox çıkışı bu yolu kendiliğinden açmaz. |
| İlk ürün | [Mevcut M4 sınırları](../../../../src/delivery/canary.ts) korunur. Tek `alerts` profili, bir izinli şablon, kopya yok, en fazla 25 deneme, en fazla bir saat ve tek eşzamanlı devir. Daha geniş gönderim ayrı karardır. |

**Hesaplama.** [Beş kapasite katmanı](../../../../src/access/capacity.ts) kurum, sağlayıcı, gönderici, proje ve uygulamayı kapsar. Hesap/bölge kalan hakkı ve üst katmanların her biri sınırdır. Ürünlerin aynı hesabı farklı süreçlerde tüketmesi halinde tek atomik rezervasyon kaynağı veya toplamı üst sınırı aşmayan, devredilemeyen ön tahsis gerekir. Ayrı veritabanları için ilk tercih ön tahsistir. Diğer göndericiler ve yeniden denemeler için pay bırak. Eski gözlemle kapasiteyi büyütme. Kalan kota, saniyelik hız, eşzamanlılık, alıcı başı sınır ve ay bütçesini ayrı göster.

Kapasite örneği, bir uygulamaya 10 ve diğerine 8 alıcı/s verilirse ortak 14 sınırı aşılır. Panel bu tahsisi reddeder. Hesap sahibinin ilk tahmini iki ürün için toplam 50–100 ileti/gündür. Kopyalar nedeniyle alıcı sayısı farklı olabilir. Onaylı limit veya fatura tutarı sayılmaz. İç muhasebede sürümlü USD mikro birimi ve ayrı dış hizmet giderleri kullan. `unknown` rezervasyonu, gerçekleşen harcamayı ve sağlayıcı faturasını karıştırma. Önerilen uyarılar %70 ve %90, yeni devir durması %100. [AWS maliyet görünümü](https://docs.aws.amazon.com/cost-management/latest/userguide/ce-what-is.html) mutabakat içindir. Gerçek zamanlı harcama kilidi HodeConnect’tedir.

**İşletim.** [AWS koşulları](https://aws.amazon.com/service-terms/), [kullanım politikası](https://aws.amazon.com/aup/), [iyi gönderim uygulamaları](https://docs.aws.amazon.com/ses/latest/dg/best-practices.html) ve [izleme](https://docs.aws.amazon.com/ses/latest/dg/monitor-sending-activity.html) ilk açılışta tekrar incelenir. SEND, DELIVERY, REJECT, BOUNCE ve COMPLAINT olayları için SNS → şifreli SQS → intake → defter → kısıt yolunu ve hata kuyruğunu doğrula. Kalıcı ret veya şikâyette ilgili adresi aynı politika alanında durdur. Geri bildirim kaybı, izin veya hesap sağlığı değişiminde ilgili rota iznini kes. Alarmı gönderim hizmetinden bağımsız ilet. [İlk belirsiz denemeyi](../03-ses/qualification.md#named-mailbox-exercise) kanıtsız kapatma, yeniden gönderme veya rezervasyonu serbest bırakma.

**Doğrulama.** [SES inceleme testleri](../../../../test/ses-review.test.ts), [hesaplama](../../../../test/accounting.test.ts), [canary](../../../../test/rollout.test.ts) ve [sentetik Amazon](../../../../scripts/amazon/check.mjs) kontrollerini [M4d sağlayıcı kanıtı testleriyle](../../../../test/provider.test.ts) birlikte çalıştır. Yeni hesap kararı, gerçek bölge ve gönderici delilleri, kapasite tutarlılığı ve bağımsız geri dönüş doğrulanana dek sağlayıcı yetkisi kapalıdır.

## Yerel uygulama · 25 Aralık 2026 · M4d-07…09

[İmzalı istek](../../../../src/access/binding.ts) güncel arşiv makbuzunu ve kurulumu [personel görünümünde](../../../../db/staff/003.sql) sınar. [Kabul](../../../../src/storage/admission.ts) dil, sürüm, kopya ve rota seçimini alıcı başına saklar. [İşçi](../../../../src/storage/dispatch.ts) yetkiyi, gerçek tarife ve beş ortak havuz üstüne eklenen ikinci sınırı kontrol eder. İki yerel adaptörün geri bildirim ve kısıt alanı ortaktır. [Gönderici kontrolü](../../../../src/access/provider.ts) korunmuş ölçümde farkları ve tahsisleri denetler. Alan sahibinin onay ve yayın görevi sürer.

Yerel PostgreSQL üzerinde [geçiş ve sınır](../../../../test/provider-fixture.ts), [DNS ve ön tahsis](../../../../test/provider.test.ts) ve [portal](../../../../scripts/portal-check.mjs). 003 ve 011 yayımlanmamış paket içinde birlikte güncellendi. Bağımsız hesap, gerçek yetkili DNS ve dış çözümleme, yanıt alan posta kutusu, gerçek geç olaylar, eşzamanlı hesap tahsisi ve finans kabulü bekleniyor. Sorunda erişimi kapat, açık rezervasyonları uzlaştır ve daha yüksek sürümle son uygun rotayı yalnız yeni iletilere bağla.

İlk inceleme · ad19840. Taslak en son talebin arşiv makbuzunu geçersiz kılmaz. Yeni talep önceki sürümün yenilenmesini durdurur. Talep içermeyen ilk kontrol yalnız kimliği gösterir. Hesap gözlemi etkin gönderim, üretim durumu ve leaseRoute özetini içerir. Kota penceresi ve rezervasyon aynı anı kullanır. Süresi biten devir yetkisinde gönderilmeyen denemenin rezervasyonu iade edilir.

İkinci inceleme · 4b25b62. Bütçe indirimi ve kimlik süre sonu yeni kabulü engeller, tekrar aynı sonucu verir. Tek yetkili kimlikler seçilir. Ön izleme DNS değerlerini yalnız yöneticiye gösterir. Yayın girdisinin tamamı son arşivli talep görünümünden alınır. Etkin sürüm ve durum ekranı M4d-10 kaydında izlenir.
