# M7-01, M7-02, M7-03 · Ticari e-posta taşıma kaydı

29 Aralık 2026 · Platform, ürün ve operasyon · [Faz ve senaryolar](README.md) · [Karar 0024](../../../decisions/0024-commercial.md) · [Kabul](../../acceptance.md#m7-yerel-doğrulama) · [Sürüm notları](../../../../CHANGELOG.md)

[Birleşmiş sürüm ve dosya özetleri](#birleşmiş-sürüm) · [PR #10 kabul kaydı](../../acceptance.md#pr-10-merge)

`development` üzerinde `5129754` kararını izleyen tek teslim adımı. Teklif, taşıma ve durdurma birlikte uygulandı. Teklif kaydetmek erişimi etkinleştirmez. Üretime yayın veya sağlayıcı onayı verilmedi.

| Görev | Uygulama ve kullanıcı etkisi | Doğrulama |
| --- | --- | --- |
| M7-01 · T09, T19, T20, T111 | [Kayıt](../../../../src/access/commercial.ts), [filo](../../../../src/platform/fleet.ts), [teklif](../../../../src/access/proposal.ts), [imzalı bağ](../../../../src/access/binding.ts) ve [sağlayıcı kanıtı](../../../../src/access/provider.ts). [Panelde](../../../../staff/applications.js) tek sınıf, açık gönderici, eksik hak ve kökenler. [Stüdyoda](../../../../staff/studio.js) ticari şablon. | [Testler](../../../../test/commercial.test.ts) karışık profil, yetkisiz yazıcı, alan çakışması, eksik imzalı kanıt ve [keşif](../../../../src/messaging/policy.ts) ayrımını sınar. [Tarayıcı](../../../../scripts/portal-check.mjs) teklif, mobil görünüm ve sınıfı sınar. |
| M7-02 · T05, T20, T94, T95, T112 | [Kabul ve kayıtlı zarf](../../../../src/messaging/submission.ts), [erişim](../../../../src/messaging/commercial.ts), [işçi](../../../../src/delivery/worker.ts) ve [SES](../../../../src/delivery/ses/send.ts) aynı niyeti taşır. [Ürün](../../../integrations/subscriptions.md) alıcı tercihlerini saklar. Yeni alıcı listesi veya tercih tablosu yok. | Doğrudan içerik, şablon, toplu 422/202, özgün anahtar, yanıtsız kabul, iptal, belirsiz sonuç, geç teslimat ve tekrarlı kanıt. Ürün GET ve POST davranışı örnek bellekte sınanır. Ürünün belirteçleri ve bağlantıları günlüklerden çıkardığı sahada ayrıca doğrulanır. |
| M7-03 · T11, T16, T72, T79, T97, T113 | [Kapasite](../../../../src/access/domains.ts), [kuyruk](../../../../src/storage/dispatch.ts), [son aktarım denetimi](../../../../src/storage/store.ts) ve [rapor](../../../../src/staff/usage.ts). İşlemsel alan ve ticari kapsam ayrıdır. Aynı proje ve ortamda teknik şikâyet engeli korunur. | Aynı veritabanında ticari kuyruk sürerken kısa ömürlü kimlik iletileri ve bağımsız duraklatma. Kapsam bazında maliyet, iptal, geç geri bildirim ve teslimat sayımları. |

## Ölçüm ve sınırlar

İlk uygulama `e57473f` ve iki düzeltme turu ayrı test kümeleri kullandı. [T113 ölçümü](../../../../test/commercial.test.ts) için `pnpm test` çıktısındaki `claimP95ms` kaydına bakın. Her aşamada 30 saniye geçerli 12 kimlik iletisinin kabul tamamlandıktan sonra başlatılan `claim()` çağrısı ölçülür. Bu örneklemde en yakın sıra p95, 12 ölçümün en büyüğüdür. Yerel örneklem saha gecikme garantisi vermez.

## Yayın ve dönüş

[REST v2 2.2.0](../../../../contracts/v2.openapi.json) ve [personel 1.6.0](../../../../contracts/staff.openapi.json) birlikte doğrulanır. [Dağıtım](../../../engineering/delivery.md) ve [işletim sırası](../../../runbooks/commercial.md) aynı şema, kapalı kurulum, yetki kaydı, ayrı saha kontrolü, açık yayın kararı ve sonrasında kontrollü trafik gerektirir. Yeni sınıfı tanımayan istemcileri önceden güncelleyin. Hata halinde kapsamı duraklatın. Niyetleri, faturayı, iptal ve geri bildirimi uzlaştırın. Boş olsa dahi ticari akış başlatıldıysa geçmişi koruyarak ileri düzeltme yapın.

M4, M4f-10 ve M6-06 saha kanıtları, gerçek üründe kalıcı tercih ve kesinti deneyi, iki başlığın tek geçerli DKIM imzasıyla doğrulanması, hesap ve IP ayrımı, performans hedefi, bağımsız işletme ve kullanıcı yayın kararı açıktır.

## Birinci inceleme

Üç ayrı Codex incelemesi `e57473f` üzerindeki erişim, teslimat ve kullanıcı akışlarını değerlendirdi. Tekrarlanan bulgular birleştirildi. [Kapsam sabitleme](../../../../src/storage/transaction.ts), sertifika süresi, ortak sağlayıcı tavanı, bekleme sonrasında yetki süresi, işçi rezervasyon sırası, taslak sınıfı, etkin yetki gösterimi, iptal uyarıları, personel sözleşmesi örneği ve [işletim sırası](../../../runbooks/commercial.md) düzeltildi. [Ayrı rollü veritabanında](../../../../test/commercial.test.ts) başlangıç, arşiv, dört bağlantı kontrolü, etkinleştirme ve duraklatma denendi. Eski tanıkla yeniden bağlantı reddedildi. Dış kararın beklenen özetiyle yeniden başlatıldığında durum, iptal ve olay okuma çalıştı. Dolmuş ortak havuzda ikinci ticari iş beklerken kimlik işi alındı. Bu prova gerçek sağlayıcı veya insan onayı sağlamaz.

## Son inceleme

29 Aralık 2026 · İkinci tur. İlk tur düzeltmesi `b5e3676` sonrasında üç yeni Codex incelemesi yetki, teslimat ve panel akışlarını baştan değerlendirdi. Ticari ve işlemsel kapsamın aynı projedeki teknik engelleri, istemci sertifikalarının sırası ve geçişi, sağlayıcı kullanımını iki kez düşme riski, arşivli kaydın korunması ve kota okuması sırasındaki yetki kaybı için düzeltmeler yapıldı. Panel geçersiz ve yedek kimlikleri etkin saymıyor. Desteklenmeyen ikinci rota ve deneme kimliği önerileri kaldırıldı. İki dilde ticari sağlayıcı ekranı, kurulum rotası ve kapalı kayıt tarayıcıda sınandı.

[Ayrı rollü prova](../../../../test/commercial.test.ts) aynı niyeti iki kez kabul etmeyi denedi. İmzalı işçiden sentetik SES adaptörüne tek çağrı, deftere tek borç kaydı geldi. İki sertifikanın ters sırada gelmesi yenilemeyi durdurmadı. Duraklatmada yeni çiftlerle denetim ve etkinleştirme tekrarlandı. Eski sertifika reddedildi ve durum okuması sürdü. Sanal saatli kota beklemesinde süre dolunca kabul veya rezervasyon yapılmadı. Harici sağlayıcı gözlemi, gerçek alıcı ve zamanında yenileme denetleyicisi saha kapsamındadır.

## Yerel doğrulama kaydı

29 Aralık 2026 · M7-01…03 · Codex · `development`. Karar `5129754`, uygulama `e57473f`, birinci tur düzeltmesi `b5e3676`, ikinci tur düzeltmesi `5f0e9fc`. Her turda üç farklı otomatik inceleme yapıldı. Bağımsız insan, ürün sahibi ve yayın onayları ayrıca gerekiyor.

**Aday kod** · `5f0e9fc2d61f77bcac61246428bafdec929a5473`. macOS, Apple M5 Max, Node 22.23.1, pnpm 12.18.0, Docker 29.8.2 ve yalıtılmış PostgreSQL 16. Git 2.54.0 ile tam `git archive --format=tar` ve iki OpenAPI dosyası ölçüldü. Bu tablo yalnız bu commit için geçerli. Birleşme veya belge değişikliği de arşiv özetini değiştirir.

| Çıktı | SHA-256 |
| --- | --- |
| [REST v2 2.2.0](https://github.com/HodeTech/HodeConnect/blob/5f0e9fc2d61f77bcac61246428bafdec929a5473/contracts/v2.openapi.json) | `b593d5ff4d2fefb144e978452ebd5c73757894e79517c8efb98866930aa5fe48` |
| [Personel 1.6.0](https://github.com/HodeTech/HodeConnect/blob/5f0e9fc2d61f77bcac61246428bafdec929a5473/contracts/staff.openapi.json) | `294a4ee7ba532d3af1d00a21e6d10f55289ab765108feeb516f2df089b25919c` |
| Tam kaynak arşivi | `37d2dad1ca7482a0b65cb713d868af461bc37215fd53f2acecc36b230908e6a9` |
| Yerel imzalı prova paketi | `1743f671150370ac6d1b859073bd1368ef1aa318cbfcb1061a6da40759dce977` |

| Deney | Sonuç |
| --- | --- |
| `pnpm verify` | Biçim, TypeScript, belgeler, sözleşme üretimi, 367 servis testi ve 10 araç testi geçti. |
| [Yerel test ortamı](../../../../scripts/local.mjs) | 7 entegrasyon testi, yalıtılmış Keycloak ile OIDC ve sanal WebAuthn, yönetim panelinde altı rol, davet, oturum iptali, iki dil ve mobil ekran geçti. Eski panelin sentetik senaryoları ve 216 çevrimdışı prototip yerleşimi geçti. |
| [Panel ölçümü](../../../../scripts/portal-check.mjs) | 10.000 uygulama kaydı ve 10.000 kişilik dizin üzerinde 20 eşzamanlı oturum ile 1.000’er sorguda uygulama listesi p95 128,61 ms, üye listesi p95 25,88 ms. |
| [Tarayıcı kısa provası](../../../../scripts/portal-perf.mjs) | 390, 768, 1440 piksel, TR ve EN, ilk ve tekrar yükleme, grup başına 3 ölçüm için `node scripts/local.mjs portal-perf --smoke` kullanıldı. Tam çalışma 30 ölçüm alır. 4 kat işlemci yavaşlatması ve 100 ms ağ gecikmesinde grupların en yüksek p75 değerleri LCP 1388 ms, yerleşim kayması 0,0431 altında, etkileşim 72 ms, sihirbaz 348,12 ms altında. Saha ölçümü ayrıca gerekir. |
| Konsol ve işletim | 320, 390 ve 1440 pikselde API konsolu, sentetik SES, Prometheus kuralları ve yalıtılmış geri yükleme geçti. Geri yükleme provasında v2 anlık kopyası doğrulandı ve aktarım kilitli kaldı. |
| [Yayın provası](../../../engineering/delivery.md) | Temiz koddan 92 paketle yeniden üretim, 50 geçersiz varyantın reddi ve ayrı doğrulamada aynı paket özeti. Geçici test anahtarları kullanıldı. |

**Doğrulama sırasında giderilenler.** Personel sözleşmesindeki gömülü örnek yeniden üretildi. Tarayıcıdaki kayıp yanıt deneyi ticari kayıttan ayrıldı. Kapalı kayıt doğrulamasında personel rolünün satır erişimi aynı kapsamda kuruldu. Bölüm bağlantısı düzeltildi. Bağımsız paket doğrulamasında çevrimdışı derleyicinin mutlak yolu `HC_RELEASE_PNPM` ile verildi. Denetim kuralları korunarak kontroller tekrarlandı.

**Sahaya devir.** [İstemci uyum deneyi](../../../integrations/compatibility.md), ürünün kalıcı iptal kuyruğu, gerçek sağlayıcı ve izin kaydı, teknik engellerin eşgüdümü, kapasite ve geri dönüş aynı saha adayı üzerinde doğrulanmalı. Bu kanıtların hiçbiri bu yerel kayıtla kapanmaz.

## PR 10 incelemesi

29 Aralık 2026 · M7-01…03 · Codex · İki harici rapor ve satır içi yorumlar aynı `f44e1ba` revizyonunda karşılaştırıldı. Yukarıdaki altı otomatik inceleme `e57473f`–`5f0e9fc` kodunu kapsar. `f44e1ba` belge değişikliğidir. Bağımsız insan onayı bekleniyor.

### Sonuçlar ve kapsam

| Senaryo | Yerel kanıt | Saha koşulu |
| --- | --- | --- |
| T09, T19, T111 | [Kimlik ve profil](../../../../test/commercial.test.ts) testleri, pay tavanı, imzalı sertifikalar ve son yetki anı. [Personel API’si](../../../../src/staff/applications.ts) ilk kontrol ve etkin nesilde veritabanı süresine göre 423 verir. [Panel](../../../../scripts/portal-check.mjs) gerçek HTTP hatasını sentetik bağ ile sınar. | Ürün mTLS kimlikleri, operatör, alan adı ve itibar kanıtı. |
| T05, T20, T94, T95, T112 | [Kabul, iptal, geç kanıt ve REST v2 istemcisi](../../../../test/commercial.test.ts). [İade](../../../../src/storage/transaction.ts) tek bir kontrol değişiminde aynı birincil ve önceki tanığı arar. [Geri yükleme](../../../../scripts/restore.mjs) duraklatılmış ticari kuyruğu denetler. | Ürün POST, GET ve kalıcı tercih deneyi ile gerçek DKIM sonucu. |
| T11, T16, T72, T79, T97, T113 | [Yük ve ayrık maliyet](../../../../test/commercial.test.ts), [kota](../../../../src/messaging/quota.ts), [429](../../../../test/ses-mailbox.test.ts), [alarm provası](../../../../observability/prometheus/rules.test.yml). | Hedefte iki kat yük, işçi kaybı, geri dönüş, gecikme, yedek kapasite ve maliyet onayı. |

**Karar verilen sınırlar**

- Yazıcı iptali ve şablon yönetimi kuyruk durdurma komutu değildir. İleti alımını ve gönderimi kapsam duraklatması keser. [Karar 0024](../../../decisions/0024-commercial.md) yeniden bağlama ve bakım ayrımını açıklar.
- Gizli profil keşifte yoktur ve `422 sender_unavailable` döner. Daha önceki sınıf denetimini kaldırıp 403 üretmedik. Kurulum envanterindeki anahtarlar gelecek yayın içindir. Etkinlik için güncel çift, süre ve iptal durumunu ayrıca inceleyin.
- Yetki ve maliyet alarmlarında yeni alıcı, şablon veya sertifika etiketi yoktur. Mevcut kapsam metrikleri, paneldeki 423 ve bağımsız dış defter birlikte okunur. İki başlık ve URL’nin korunması yerel zarf testidir. Canlı posta kutusu veya tüm günlüklerin redaksiyon onayı değildir.
- Alıcı tercih sunucusu, belirteç üretimi ve uzun vadeli tercih saklama ürün sorumluluğundadır. HodeConnect bu URL’yi çağırmaz. İstemci gösterimi için gönderilebilir sabit bir ticari adres eklenmedi. [Sözleşme örneği](../../../../contracts/v2.openapi.json) yalnız sentetik veri içerir.
- [Üç deneme](../../../../src/messages/transitions.ts) politikası ve ileti son tarihi korunur. Sürenin ötesinde yeniden deneme ve belirsiz sonucu otomatik gönderme yoktur. İşçi son işlemden sonra başlayan aktarımı geri alamaz.
- SonarCloud ana dalında 77 eski bildirim incelendi. 50 kayıt yayımlanmış PostgreSQL geçişlerini PL/SQL olarak yorumlayan tekrar ve satır sonu kurallarıdır. Geçiş özetleri korunur. Dört IP kaydı özel ağ sözleşmesi ve yalıtılmış örneklere aittir. İki `tabindex` kaydırılabilir yanıt ve rehberin klavyeyle erişimini sağlar. Bir kayıt [personel JSON testi](../../../../test/staff-wire.ts) içindir. Bu test tarih ve tanımsız alanların JSON aktarımını özellikle sınar. Kalan 20 kayıt için koşul, kalıp ve işlev ayrımları uygulandı. [Birleşme sonrasında](../../acceptance.md#pr-10-merge) önceki 77 kaydın 14’ü kapandı. Altı karmaşıklık kaydı dahil 63 bakım kaydı açık kaldı.

**Tarihsel paket** · `f44e1baf52b1d4e64b7ea4d7080d797b6647b5f4` için REST v2, personel sözleşmesi ve yerel paket özetleri yukarıdaki `5f0e9fc` değerleriyle aynıydı. Git tar arşivi `1c4ac4b74e0e1a87b843bc076cccd4dd14294cad7b09e62bd8e5347846353e98`, SQL `ca5f0b7aa45e49614b5284ccd7766e3520218c6c74eba4ca22d8b5efcc7d472a`, yerel linux/amd64 imajı `e01f0ee495241f91e4ec1bf2716778919fa50409b49198b7a35850391a412758`. Kayıt deposuna yayın yapılmadı. Dağıtım ve iki ürünün CI sabitlemeleri için seçilen yeni commit’i yeniden ölçün.

**29 Aralık 2026 · Düzeltmelerin yerel doğrulaması** · macOS arm64, Node 22.23.1 ve yalıtılmış PostgreSQL 16 üzerinde `pnpm verify` ile 370 servis ve 10 araç testi geçti. Yedi entegrasyon testi, TR/EN portalında altı rol ve 423 akışı, API konsolu, sentetik SES, Prometheus kuralları ve şifreli geri yükleme provası geçti. Kimlik iletilerinin kuyruktan alınma p95 süresi tek yerel koşuda başlangıçta 28,1 ms, yük altında 122,5 ms, ticari duraklatmada 29,0 ms ölçüldü. Üretim kapasitesi için hedef ortam deneyi gerekir. Güncel adayın sözleşme ve paket özetleri [PR 10](https://github.com/HodeTech/HodeConnect/pull/10) üzerinde revizyonla eşleştirilir.

**29 Aralık 2026 · M7-01…03 · SonarCloud ikinci kontrolü** · `fa45dd8` üzerinde ilk on kayıt kapanırken dokuz yeni uyarı çıktı. [Personel sözleşmesi üreticisi](../../../../scripts/staff-contract.mjs) koşullu JSON Schema alanlarını tek nesnede kurar. `fa45dd8` iki OpenAPI çıktısını da değiştirdi. Sonraki `9da1376` bu iki özeti korudu. [Örnek denetimi](../../../../checks/contract.py) yinelenen başlığı reddeder. [İşçi](../../../../src/delivery/worker.ts) seçilen sağlayıcıyı her seferinde denetler. [Son zaman kontrolü](../../../../src/storage/store.ts) geçersiz ölçümü ve eşitliği reddeder. [Panelde](../../../../staff/applications.js) taslak başlangıcı ile inceleme yetkisi ayrı okunabilir. Hatalı ticari yapılandırmalar için [test](../../../../test/commercial.test.ts) beklenen ret nedenini de arar. `pnpm verify` yeniden geçti. Saha ve geri dönüş şartları korunur.

### Aday doğrulaması

29 Aralık 2026 · M7-01…03 · Codex. [`9da1376`](https://github.com/HodeTech/HodeConnect/commit/9da1376f4f4bfede720a54622b8383c47cd14f7a) için SonarCloud PR kalite kapısı geçti. Açık bulgu ve incelenecek güvenlik kaydı kalmadı. İki dilde 390, 768 ve 1440 piksel tarayıcı deneyi, altı rol, yedi entegrasyon testi, sentetik SES, Prometheus ve şifreli geri yükleme yeniden geçti. Linux amd64 yerel paketi iki kez aynı özeti verdi. 52 olumsuz senaryo reddedildi.

| `9da1376` tarihsel yerel prova | SHA-256 |
| --- | --- |
| REST v2 · 2.2.0 | `5a84fc3387a08ee4d40dae5ffa5dd1fd83333408f4f0cbd89c699fa7d19be8dc` |
| Personel · 1.6.0 | `4971b9cb89ea2f68ab6eaa463b0b8c0d24d0dbcbeaa42b7d3bbb280d18e92ffb` |
| Paket | `12e6a205f4e362c0ac685ff2ebf91096bec985e7f22a1b0a18c4a3775fafde92` |

Bu revizyonda PR karşılaştırması doküman kontrolünü geçti. Önceki gönderime göre karşılaştırmada faz özeti ve değişiklik notları aynı değişiklik kümesinde eksikti. Onlarla birlikte istemci tekrarları ve durdurma doğrulaması da güncellendi. Her yeni gönderimde `pnpm docs:change --base origin/main` ve gönderim öncesi `origin/development` karşılaştırmasını ayrı çalıştırın. Son adayın CI durumu ve derleme özetleri [PR #10](https://github.com/HodeTech/HodeConnect/pull/10) üzerinde izlenir.

### Duraklatma sırasında sonuç kaydı

29 Aralık 2026 · M7-02 · T112 · Codex. `fd1d2da` üzerindeki otomatik incelemeyi [sentetik SES ve ayrı PostgreSQL rolleriyle](../../../../test/commercial.test.ts) sınadık. Sağlayıcı çağrısı içinde duraklatma kaydedildiğinde işçi olumlu yanıtı alıyor ancak eski erişim tanığıyla işlemi sonuçlandıramıyordu. Düzeltme öncesi bu senaryo tek başına başarısız oldu.

[İşçi işlemi](../../../../src/storage/transaction.ts) aynı birincilde ve aynı bağda tek bir duraklatma veya yetki iptalinin [önceki tanığını](../../../../src/access/control.ts) doğrular. Yalnız mevcut denemenin [sonucunu kaydetme veya gönderilmemiş rezervasyonunu bırakma](../../../../src/storage/store.ts) bu yolu kullanır. İşçi yeni iş alamaz. API, kuyruk ve son aktarım denetimleri önceki tanıkla açılmaz. Sözleşme ve şema değişmedi. Birincil, bağ ya da birden çok kontrol değiştiyse [kapalı durumda uzlaştırma](../../../runbooks/commercial.md#tanığı-uzlaştırma) gerekir. Geri dönüşte duraklatmayı koruyun ve önce devam eden aktarım sonuçlarını dış kayıtla karşılaştırın.

Düzeltme sonrasında aynı senaryo tek sağlayıcı çağrısını, kayıtlı kabul kimliğini ve zamanını, tek borcu, diğer işin rezervasyon iadesini ve yeni aktarımın engellendiğini doğruladı. macOS arm64, Node 22.23.1 ve PostgreSQL 16 üzerinde `pnpm verify` ile 370 servis ve 10 araç testi geçti. İki doküman karşılaştırması da geçti. Canlı sağlayıcı yanıtı kullanılmadı.

### PR 10 ikinci inceleme

30 Aralık 2026 · M7-01…03 · Codex. [İncelenen sürüm](https://github.com/HodeTech/HodeConnect/commit/9934296e79026261438a9f811d4de6dd2d40b79f) için geçmiş kontrol kaydı aşağıdadır. Tablo yeni dağıtım adayı için kullanılamaz.

**Bu düzeltmenin sözleşmeleri.** REST v2 2.2.0 için SHA-256 `528aba2c816d1f8cc69c2824cf0f762e6697afaec1f63dee4e574f11db2e95b8`, personel 1.6.0 için `61deb333ab996c4e17984e61c5eb065e7a64b8e6d9c886ab44c05c0ec196f8ee`. [PR #10](https://github.com/HodeTech/HodeConnect/pull/10) açıklamasındaki arşiv ve imaj değerlerini yalnız orada belirtilen commit için kullanın. [Birleşen revizyon](#birleşmiş-sürüm) için yeniden ölçülen değerleri kullanın.

| `9934296` geçmiş kanıt | SHA-256 |
| --- | --- |
| REST v2 · 2.2.0 | `5a84fc3387a08ee4d40dae5ffa5dd1fd83333408f4f0cbd89c699fa7d19be8dc` |
| Personel · 1.6.0 | `4971b9cb89ea2f68ab6eaa463b0b8c0d24d0dbcbeaa42b7d3bbb280d18e92ffb` |
| Git tar arşivi | `324eb2be9b6771fc0977bff152b8e52fa8e47a13d988c1ba274d4aa6aed1cda5` |
| Paket | `043d5488d3c4801dc0170044adbde58fc8ad94e29e57d9883e677d23c4cfb01c` |
| SQL | `ca5f0b7aa45e49614b5284ccd7766e3520218c6c74eba4ca22d8b5efcc7d472a` |
| linux/amd64 | `50972a3bb761cadb9f907c4eabb84e2798c6e81667d4ec84dd70c07bae4a5458` |

**M7-01.** [Kurulum envanteri](../../../../src/staff/work.ts) sonraki nesil için yedek kimlik içerebilir. [Panel](../../../../staff/applications.js) etkin yazıcı için güncel çiftleri, veritabanı süresini ve üç yaşam döngüsü hakkını arar. Kilitli taslağı korur, eksik kurulumu seçilmemiş haktan ayırır. [Personel sözleşmesi](../../../../scripts/staff-contract.mjs) ortam ve rota eşlemesini, kapalı oluşturmayı ve yayın haklarını ayırır. JSON Schema iki dinamik kapsamın eşitliğini karşılaştıramaz. Kurulu hedef için boş listeyi sunucu reddeder. [Sağlayıcı kanıtında](../../../../src/access/provider.ts) SES havuz tavanı tüm rotalarda denetlenir. [Ticari rotalarda](../../../../src/staff/providers.ts) duraklatmayı gölgeleyen ikinci bir bekletme yazılamaz.

**M7-02.** [İlk düzeltme](#duraklatma-sırasında-sonuç-kaydı) tek duraklatmada sonucu zaten koruyordu. [İşi alan işçi](../../../../src/storage/store.ts) aynı denemenin bellekteki özgün kaydını bir kez kullanabilir. Kopya, başka işçi, yeni bağ, tam durdurma veya ikinci değişiklik bu istisnayı kullanamaz. [Kabul](../../../../src/messaging/submission.ts) tüm rotalarda kota sonrası süreyi yeniler. [SES beklemesi](../../../../src/delivery/ses/send.ts) sayısal ve mutlak tarihi aynı ufukla sınırlar. [Kurtarma](../../../../scripts/restore.mjs) ticari durumu imzalı karşılaştırmaya katar. [Bakım sırasını](../../../runbooks/commercial.md#tanığı-uzlaştırma) izleyin.

**M7-03.** [İşçi ölçümü](../../../../src/observability/diagnostics.ts) ve [HTTP sayacı](../../../../src/observability/metrics.ts) ayrı alarmlara bağlandı. [Kural testleri](../../../../observability/prometheus/rules.test.yml) tazelik, süre, kapalı kurulum, eksik ölçüm ve iki hata bütçesi penceresini ayırır. [Operasyon rehberi](../../../runbooks/observability.md#ticari-erişim-ve-gecikme) bağımsız kanıtı tanımlar.

| Kabul | Yerel doğrulama ve sınırı |
| --- | --- |
| T05 | [İptal yarışında](../../../../test/commercial.test.ts) kalıcı bayrak ve belirsiz sonuç korunur. |
| T09 | [Kapsam ve roller](../../../../test/private.test.ts) ile [panel](../../../../scripts/portal-check.mjs) ayrı denetlenir. |
| T11 | Ticari rezervasyon sürerken kimlik iletisine yer kalır. |
| T16 | Basınç altında seçim süresi ölçülür. Hedef yük ve süreç kaybı kanıtı sahada gerekir. |
| T19 | [SES kapasitesi](../../../../test/provider.test.ts) ve eksik ticari kanıt erişimi keser. |
| T20 | GET ve tekrarlı POST ürün benzetimidir. Gerçek tercih kanıtı ürün sahibindedir. |
| T72 | [Kesin ret](../../../../test/ses-mailbox.test.ts), belirsizlik ve geç sonuç ayrı sonuçlanır. |
| T79 | Ticari kuralın uyarı ve uygulama kipleri makbuz erişimini korur. |
| T94 | Kaybolan yanıt özgün anahtarla sorgulanır. Geç teslimat yeniden gönderilmez. |
| T95 | [Sentetik taşıma](../../../../test/commercial.test.ts) iki başlığı sınar. Gerçek ortak DKIM kanıtı açık. |
| T97 | Ticari kural ve ortak sağlayıcı payı ayrı sınanır. |
| T111 | İmzalı denetim ve etkin nesiller, sertifika iptali ve güncel haklar doğrulanır. |
| T112 | Duraklatmada tek aktarım, makbuz, borç ve diğer denemenin iadesi ayrı doğrulanır. |
| T113 | İşçi seçimi, kapsam bazlı sayımlar ve [alarmlar](../../../../checks/observability.py) sentetiktir. |

**Yerel doğrulama.** `pnpm verify` ile 370 servis ve 10 araç testi, 7 entegrasyon testi, üç genişlikte API konsolu, altı rolle TR/EN paneli, sentetik SES, Prometheus kuralları, gözlem kesintisi ve şifreli geri yükleme provaları geçti. [Personel komutu](../../../../src/staff/applications.ts) gerçek panel rolü ve veritabanı saatiyle `check`, `active` ve duraklatılmış durumda hem kayıt hem yayın için `423 publication` döndürdü. Süresi bitmiş bağın denetimi birim düzeyindedir.

**Yayın ve dönüş.** Tek PostgreSQL örneğini paylaşan testler en fazla altı dosyayı paralel çalıştırır. 90 saniyelik sınır korunur. macOS arm64, Node 22 ve yalıtılmış PostgreSQL 16 kullanılır. [İki sözleşmeyi](../../../integrations/compatibility.md) seçilen revizyonla yeniden sabitleyin. Şema değişmez. Ürün CI, saha yükü, gerçek DKIM, tercih, sağlayıcı ve bağımsız yayın onayı açık. Ticari akış oluştuysa [uyumlu ileri düzeltme](../../../engineering/delivery.md#m7--rest-v2-220-and-staff-160) gerekir. Tanığı veya geçmişi geri yazmayın.

### SonarCloud takibi

30 Aralık 2026 · M7-01…03 · Codex. [`8892dae`](https://github.com/HodeTech/HodeConnect/commit/8892dae8653b32d349fc1b05318fed39bb6c140f) kalite kapısını geçti. SonarCloud dört işlev için S3776 bildirdi. [SES yanıt politikası ve rota kanıtı](../../../../src/access/provider.ts), [işi alan işçinin kaydı](../../../../src/storage/store.ts) ve [panelde hata alanına dönüş](../../../../staff/applications.js) ayrı işlevlere taşındı. [Geri yükleme provası](../../../../scripts/restore.mjs) duraklatma, beklenen ticari erişim ve hazır olmama değerlerini ayrı ayrı doğrular. `pnpm verify` ile 370 servis ve 10 araç testi, [TR/EN paneli](../../../../scripts/portal-check.mjs), sentetik SES ve şifreli geri yükleme provası yeniden geçti. Ortam, sözleşmeler, saha gereksinimleri ve dönüş sınırları [ikinci incelemeyle](#pr-10-ikinci-inceleme) aynıdır.

Geçmiş yerel kanıt yalnız `8892dae` için geçerlidir. Arşiv SHA-256 `2508fdf7bfa28285a5f5fe7d651cf9c10c39095ddb0eb68717825a0e693d3f3e`, paket `a060c7315f876a642650e22fdba1def9c898baa758d85853b86e43816d6f85f8`, Linux amd64 imajı `67f99cf53fa90c205ecef49565c71bb0c4ad73c192a72d4f4a96d29fe7bfcb63`. SQL, [önceki kaydın](#pr-10-ikinci-inceleme) özetiyle eşleşti. Temiz kaynakta 52 olumsuz senaryo reddedildi.

### Birincil değişimi ve ilk 503

30 Aralık 2026 · M7-02, M7-03 · Codex. `fc1e13a` üzerindeki iki inceleme yorumu [yerel testlerde](../../../../test/commercial.test.ts) yeniden üretildi. Önce 370 testten yalnız ikisi başarısız oldu. T112 için iki bağlantıdan biri kontrol geçmişini okurken diğerinde farklı birincil kimliği benzetildi. [Sonuç işlemi](../../../../src/storage/transaction.ts) bu duruşu artık erişim beklemesine çeviremez. Taşıma yeniden denenmez. Birincil değişiminde [bağımsız uzlaştırma](../../../runbooks/private.md#m4d-12--birincil-sunucu-değişikliği) gerekir. T113 için [sayaçlar](../../../../src/observability/metrics.ts) ticari kapsamda işlem başına sıfırdan başlar. İlk tarama sonrasında doğrulama ve gönderim isteklerinden gelen birer 503 ayrı ölçülür. Sözleşmeler ve [önceki saha ve geri dönüş koşulları](#pr-10-ikinci-inceleme) korunur. Düzeltmeden sonra `pnpm verify` ile 370 servis ve 10 araç testi, `pnpm observe:rules` ile alarm denetimleri geçti. Gerçek veritabanı devri yapılmadı.

30 Aralık 2026 · M7-02 · Codex. `2ab749d` için SonarCloud, işlem yöneticisinde S3776 bildirdi. Sonuç kaydının [son birincil kontrolü](../../../../src/storage/transaction.ts) ile `COMMIT` çağrısı aynı küçük işleve alındı. T112 ve yukarıdaki doğrulama, saha ve dönüş sınırları geçerlidir.

## Birleşmiş sürüm

30 Aralık 2026 · Codex · M7-01…03 · T111–113 · [PR #10 ve CI sonuçları](../../acceptance.md#pr-10-merge)

[`5d57c667176f34ecc66a6bca0a05b4d7bc445f70`](https://github.com/HodeTech/HodeConnect/commit/5d57c667176f34ecc66a6bca0a05b4d7bc445f70) ile son PR commit’i `bcdac96` aynı dosya ağacına sahip. Tam Git arşivi commit kimliğini de içerdiği için özeti değişti. Önceki denemelerin tabloları tarihsel kanıttır. Aşağıdaki değerler yalnız bu birleşme revizyonunu tanımlar.

| Girdi veya çıktı | SHA-256 |
| --- | --- |
| [Ürün REST v2 · 2.2.0](https://github.com/HodeTech/HodeConnect/blob/5d57c667176f34ecc66a6bca0a05b4d7bc445f70/contracts/v2.openapi.json) | `528aba2c816d1f8cc69c2824cf0f762e6697afaec1f63dee4e574f11db2e95b8` |
| Tam kaynak · `git archive --format=tar 5d57c66` | `93910470bbb474967a15423485e1723c6fe77894d11d2d95777ff9a9f1db4d71` |
| [Personel API’si · 1.6.0](https://github.com/HodeTech/HodeConnect/blob/5d57c667176f34ecc66a6bca0a05b4d7bc445f70/contracts/staff.openapi.json) | `61deb333ab996c4e17984e61c5eb065e7a64b8e6d9c886ab44c05c0ec196f8ee` |
| [İmzalı bildirim örneği](https://github.com/HodeTech/HodeConnect/blob/5d57c667176f34ecc66a6bca0a05b4d7bc445f70/contracts/notification-vector.json) | `5d0b2013022a8942ebd1bbeab787c67e5a24e157eff0a17a22ff1505f4921618` |
| Yerel uygulama paketi | `bc5efb5aa6b477d743b086adc248ed84594a532c941fbe8d2f1e9d0a7325ef15` |
| SQL paketi | `ca5f0b7aa45e49614b5284ccd7766e3520218c6c74eba4ca22d8b5efcc7d472a` |
| Yerel Linux amd64 imaj kimliği | `2ae057c31cfa1d7630be24d3af3d8f9b989cc96b58e94614e5840ec77e4089cb` |
| Yerel Linux arm64 imaj kimliği | `07995d83c16cc6ba839e90f9582a1df2f63ede0bad65357cce376be4bbfbb693` |

**Ortam ve sonuç.** Temiz birleşme revizyonunda macOS arm64, Git 2.54.0, Node 22.23.1, pnpm 12.18.0 ve Docker ile iki mimaride `pnpm release:image` çalıştırıldı. İki imaj ve `pnpm release:check` aynı uygulama paketini üretti. 52 olumsuz senaryo reddedildi. [Ayrı doğrulama](../../../../scripts/release.mjs) geçici prova imzalarını ve 92 bağımlılık kaydını doğruladı. İmaj kimlikleri yerel derlemelere özgüdür. Üretim yayını yapılmadı.

**Tüketiciler.** [Geçici ürün kopyaları](../04f-fleet/step6.md#pr-10-uyumluluğu) bu revizyonda sınandı. [Uyumluluk adımlarını](../../../integrations/compatibility.md) seçilen dağıtım adayıyla kalıcı olarak uygulayın. `marketing` sınıfı, gerçek izin kaynağı, imzalı başlıklar, gönderici itibarı ve hedef yük için [saha koşulları](README.md) açık.

**Geçiş ve geri dönüş.** SQL paketi [PR #9](../06-service-mail/implementation.md#birleşmiş-sürüm) ile aynı. Hizmet 015, personel 004 ve ileti biçimi 13 korunur. [Uyumlu API, işçi ve paneli](../../../engineering/delivery.md#m7--rest-v2-220-and-staff-160) birlikte kurun. Ticari erişim kapalı başlar. **Boş bir ticari akış bile oluşturulduysa eski sürüme dönmeyin.** Kapsamı duraklatın, [bekleyen sağlayıcı sonuçlarını ve erişim kaydını uzlaştırın](../../../runbooks/commercial.md#tanığı-uzlaştırma), uyumlu bir ileri düzeltme kullanın.
