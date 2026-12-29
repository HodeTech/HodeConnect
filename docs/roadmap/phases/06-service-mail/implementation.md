# M6-01, M6-02, M6-03, M6-04 ve M6-06 · Uygulama kaydı

28 Aralık 2026 · Platform ve entegrasyon · [Kapsam](README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Değişiklikler](../../../../CHANGELOG.md)

## İnceleme ve plan

[Karar 0021](../../../decisions/0021-transport-boundary.md), [API](../../../integrations/v2.md), [şablon](../../../integrations/template-library.md), [süre](../../../integrations/identity.md), [olay](../../../integrations/events.md), [kurtarma](../../../integrations/operations.md) ve [ağ](../../../integrations/network.md) rehberleriyle T105–109 karşılaştırıldı. “Toplu” sözcüğü kimi eski örneklerde tek makbuzun tüm alıcılarını anlatıyor. Yeni işlemde ayrı makbuzlar var. Bildirim, mevcut çekme zorunluluğunu kaldırmıyor. [Karar 0023](../../../decisions/0023-service-mail.md) incelemesinde mevcut katı istemcilerin yanıt biçimi, bağımsız imleç, hedef sahipliği, kesinti ve geri dönüş esas alındı. Tek atomik işlem ve e-posta işçisinden eşzamanlı bildirim elendi.

1. **M6-01, 02, 03, 06 · T105, 106, 107, 109.** Aynı kabul işlemini paylaşan tekil ve toplu yolu birlikte sına. Ürün kuralı ekleme. Kimlik, maliyet, sıra, iptal, süre, dosya ve alıcı ayrımını doğrula. Yeni işlem için bağımsız keşif, örnek, istemci ve ölçüm sağla.
2. **M6-04 · T108.** İsteğe bağlı bildirim sürecini ayrı çalıştır. Hedef, imza, yeniden başlatma, süre aşımı, iptal, tekrar, durdurma ve çekerek kurtarmayı yalıtılmış ortamda dene. Her adımda iki bağımsız Codex incelemesi ve yeniden sınama yap.

**Ortak sınır.** [M4 saha kabulü](../04-rollout/README.md) açık. Bu kayıt yalnız çevrimdışı doğrulamayı kapsar. Üretim erişimi, yeni sağlayıcı işlemi ve SMS kapsam dışındadır.

## Adım 1 · M6-01, M6-02, M6-03, M6-06

[Toplu giriş](../../../../src/api/batch.ts), [HTTP](../../../../src/api/http.ts), [yetki](../../../../src/access/registry.ts), [sayaçlar](../../../../src/observability/metrics.ts), [OpenAPI](../../../../contracts/v2.openapi.json), [istemci](../../../../scripts/integration/email.ts) ve [uygulama rehberi](../../../integrations/batch.md) birlikte değişti. Önceki tekil makbuz ve keşif biçimleri korunur. Yeni yetki varsayılan olarak kapalıdır. SQL geçişi veya yeni sağlayıcı yetkisi yok. Ürün, alan değerlerini kontrol eder. Hizmet yeni iş kurallarını bilmez.

**Yerel doğrulama.** 28 Aralık 2026 · macOS arm64, Node 22.23.1, Docker PostgreSQL, sentetik taşıyıcı. [Mesaj testleri](../../../../test/messaging.test.ts) kısa sürede kuyruk ve tekrar sonlandırma, profilden öncelik, doğrudan ve Japonca şablonlu içerik, tür ve sahiplik hataları, iki ayrı kapsamda iptal ve belirsiz aktarımı doğruladı. İlk öncelik sorgusunda kapsam ayarlanmadığı için boş sonuç alındı. Kapsamı işlemde seçen test düzeltildi. 330 test geçti. [Dosya deneyleri](../../../../test/v2asset.test.ts) sentetik taşıyıcıyla sınırlıdır. [Konsol](../../../../scripts/console-check.mjs) 1440, 390 ve 320 pikselde kısmi sonuç gösterdi.

**Ölçüm.** T107 için sekiz turda 31.187 baytlık sekiz öğeyi ardışık işlemlerle kabul ettik. İki çalışmada tekil HTTP tamamlanma süresi 5–7 ms, eşzamanlı tekil 8–12 ms, iki yanıtın da tamamlanması 32–51 ms. Tur sonları arasındaki en yüksek süreç RSS artışı 4.538.368 bayt. Bu örnek anlık bellek tepesini veya üretim gecikmesini ölçmez. 32 KiB sınırını artırmadan sekiz öğeyi teknik başlangıç sınırı seçtik. Daha yüksek sınırdan önce hedef yükte kuyruk ve işçi gecikmesini ölçün. Yeniden çalıştırmak için `pnpm test` çıktısında `M6 sample` satırını kullanın.

**Dönüş.** Yük veya öğe hata oranı artarsa [imzalı kurulum](../../../runbooks/product-release.md) üzerinden toplu yetkiyi kaldırın. Kayıp sonuçlarda her öğeyi özgün anahtarıyla sorgulayın. [Tekil gönderim ve iptal](../../../integrations/operations.md) çalışmaya devam eder. Ürünlerin yeni sözleşme özetini sabitlemesi, bağımsız CI ve üretim kabulü açık.

### Adım 1 inceleme

İki bağımsız inceleme sonrası istemci kök alan hatasında başarılı sonuçları korur ve öğeler arası yinelenen mesaj kimliğini reddeder. Konsol kayıp yanıtta anahtarları korumayı önerir ve bütün öğelere dönüş sağlar. İzin değişikliğinde imzalı eşleme yenilenir. İkinci yazımdan hemen sonra kesilen üç öğeli istekte ilk iki anahtar bulundu, üçüncüsü yoktu. Aynı anahtarlarla tekrar sonrası [kullanım](../../../../test/messaging.test.ts) üç ayrı niyet, üç deneme ve üç gönderim gösterdi. T109 artık belirsiz sonucu teslimatla uzlaştırdıktan sonra ayrı içerik açar. Dosyalı işin iptali ve dosyanın geçerlilik penceresi ayrıca sınandı.

Tek bir 31.995 baytlık 8 × 128 alıcı denemesinde eşzamanlı tekil kabul 76 ms, ardından hedefli sentetik işçi çağrısı 215 ms, tüm deney 534 ms, RSS farkı 4.669.440 bayt. Hedefli çağrı kuyrukta sıradan tarama süresini ölçmez. 334 test ve [kota alarmı](../../../../observability/prometheus/rules.test.yml) geçti.

### Adım 1 ikinci inceleme

İki yeni inceleyici `4d14daa` üzerinde betikle anahtar değişimini, eksik yanıtta yanlış başarı riskini, ayrıştırıcı hatasına girdi sızmasını ve ilk 429 dalgasını doğruladı. [Konsol](../../../../scripts/explorer/forms.js) her toplu taslak için anahtarları korur. [Tarayıcı deneyi](../../../../scripts/console-check.mjs) betik tekrarında JSON alan sırasından bağımsız aynı sonucu ve eksik yanıtta eylemlerin kapanmasını üç genişlikte doğruladı. [İstemci](../../../../scripts/integration/email.ts) beklenmedik zarf alanlarını reddeder. [İzleme](../../../../test/observability.test.ts) başlangıçtan itibaren kota ile hız reddini ayırır. İki öğe arasındaki yetki kaybı ayrıca sınanır.

İkinci tur sonunda 337/337 hizmet testi, üç tarayıcı genişliği, Prometheus kuralları ve gözlem laboratuvarı geçti. Bir koşuda eski mTLS düzeneği yabancı kapsamda beklenen 403 yerine 401 verdi. Her ikisi de isteği reddetti. Değişiklik yapmadan tam tekrarda beklenen 403 döndü. Geçici farkın nedeni doğrulanamadı.

## Adım 2 · M6-04

**28 Aralık 2026 · T08–10, T73, T108.** [İşçi](../../../../src/notifications/main.ts), [kalıcı ilerleme](../../../../src/notifications/relay.ts), [iki ayrı mTLS bağlantısı](../../../../src/notifications/transport.ts), [olay imzası](../../../../src/notifications/protocol.ts) ve [OpenAPI](../../../../contracts/v2.openapi.json) birlikte sürümlenir. [Kurulum ve alarmlar](../../../runbooks/notifications.md) özel ağ ve hizmet hesabı gerektirir. Yetki ayrı olay okuyucusunda kapalı başlar. İşçi HTTPS ile bir olay okur, plan özetini çevrimiçi denetler, yalnız onaylı hedefe sınırlı alanları iletir. Hizmet şemasında değişiklik yok. SQLite durumu yalnız ilgili işçiye aittir. İşlem sırasında kesinti tekrar üretebilir, [alıcı](../../../integrations/notifications.md) onaydan önce kalıcı tekilleştirme yapar.

**Yerel kanıt.** macOS arm64, Node 22.23.1, geçici PostgreSQL ve yerel TLS. [Testler](../../../../test/notifications.test.ts) imza, kapsam ve nesil, anahtar değişimi, düşen yanıt, hedef kimliği, yönlendirme reddi, iptal, 410, tekrar sınırı, süreç açılışı ve yavaş hedef yalıtımını sınadı. `pnpm test` ile 341 test geçti. Birden fazla hedef aynı süreçten hizmet almaz. Dört saniyelik ağ süresi, her olay için iki API ve bir hedef çağrısı operasyon maliyetidir. Hedefte sürdürülebilir olay hızını ve kesinti sonrası birikmeyi ölçün. Gerçek ürün, bağımsız uyarı ve üretim kanıtı açık. Sorunda önce çıkışı ve süreci durdurup [çekmeyle uzlaştırın](../../../integrations/events.md).

### Adım 2 inceleme

**28 Aralık 2026 · İlk tur · M6-04, T108.** İki inceleme ile [bağlama](../../../../src/access/binding.ts), [ürün etkinliği](../../../../src/storage/transaction.ts), hata sınıfları ve işletim sınandı. Beş ürün hakkı korunarak ayrıca bildirim okuyucusu kullanılabilir. İşçi ürünün bağlantı zamanını güncellemez. API adı imzalı SNI ile eşleşir. Yetki boş sayfada da denetlenir. Geçersiz imleç, değişmiş bekleyen olay, kapanış, büyük ret gövdesi ve yerel kayıt hatası ayrı ele alındı. [İmzalı altı çift](../../../../test/private.test.ts), [katı keşif](../../../../test/v2contract.test.ts) ve [bildirim](../../../../test/notifications.test.ts) dahil 343 test geçti. Deneyde dört saniye yanıt vermeyen hedef varken ayrı ürün okuyucusu ilerledi. Alıcı veritabanı yeniden açıldı. İki ileti iki nesilde dört ayrı bildirim kaydı ve yalnız iki işlem üretti.

**Uyumluluk kararı.** İlk inceleme sırasında ana dalda (`c628fbf`) 2.0.0 sözleşmesi ve tekil keşif vardı. Yeni genişletme uç noktası ara geliştirme commit’lerinde değişti. Dağıtılmamış iki alanlı taslağı yayımlanmış sözleşme saymadık. 2.1.0 üç sabit alan kullanır. [Güncel örnek](../../../integrations/batch.md) ve istemci birlikte alınmalı. Eski tekil yanıtlar korunur.

### Adım 2 ikinci inceleme

**28 Aralık 2026 · M6-04 · T108.** İki yeni inceleyen `0ea480a` sürümünde denetim modundaki izin, eksik keşif yanıtı, yinelenen imleçler, personel envanteri ve eski sürüme dönüşü inceledi. İşçi her sayfadan sonra kapalı biçimli yanıt, etkin plan ve bağımsız olay yetkisi arar. Bekleyen olayda sonraki konum da eşleşmelidir. Önceki 64 konumun belleği süreçler arasında korunur. Uzun döngüleri alıcı ilerlemesiyle izleyin. [Geri dönüş](../../../runbooks/notifications.md#eski-sürüme-dönüş) eski kimlik çiftlerini körlemesine yüklemez.

[Yetki listesi](../../../../src/staff/work.ts), [personel yanıtı](../../../../contracts/staff.openapi.json), [panel](../../../../staff/tasks.js) ve [prova](../../../../scripts/portal-check.mjs) işçi kimliğini ayrı gösterir. [Ürün okuyucusu iptalinde](../../../../test/usage.test.ts) bildirim anahtarı kullanıcıya ürün izni vermez. İlk tarayıcı koşusunda işçi etiketi bulunamadı. Anahtarın seçili test uygulaması yerine başka bir kapsama konduğu doğrulandı. Doğru kapsamdaki tekrarda altı rol ve iki dil geçti. 345 hizmet testi geçti. Gerçek yetki devri ve kullanıcı kabulü hedef ortamda ayrıca sınanır.

## Yerel kapanış

**28 Aralık 2026 · M6-01…04, 06 · T105–109.** İlk adım `014bfe6`, ilk tur `4d14daa`, ikinci tur `6c98889`. İkinci adım `87b6d1d`, ilk tur `0ea480a`, ikinci tur `80f7e10`. Her turda iki ayrı Codex ajanı görev aldı. Bu otomatik değerlendirmeler için insan onayı kaydedilmedi. İnceleme öncesi `pnpm verify` ile 345 hizmet ve 10 araç testi geçti. Kapalı yayın imajı ve altı rolü kapsayan panel provası ayrıca çalıştırıldı. Konsol, yedi entegrasyon testi, Prometheus kuralları ve yerel izleme kesinti deneyleri geçti. Personel yanıtına eklenen isteğe bağlı işaretin sözleşme sürümü 1.5.0 olarak ayrıldı. [`4326350` sözleşmesi](https://github.com/HodeTech/HodeConnect/blob/4326350/contracts/v2.openapi.json) 2.1.0, tarihsel SHA-256 `4a69e1728396be2c467fb9e127c947251062e29b8d755547c2345276518913b5`. Tekil işlem ve olay yanıtları korunur. Yeni SQL geçişi yok.

**Dağıtımdan önce.** [Ürün uyumluluk deneyi](../../../integrations/compatibility.md), [kapalı kurulum](../../../engineering/delivery.md#m6--rest-v2-extensions-and-staff-150), hedef kapasite, sertifika yenileme, hata uyarısı ve bağımsız kurtarmayı ilgili ekiplerle kanıtlayın. Uygulama iş mantığını veya ürünün kendi okuyucusunu taşıma hizmetine aktarmayın. M6-08 kapsam dışında kaldı. Yerel deneyler SMS, canlı yayın, sağlayıcı veya alıcı onayı içermez.

## PR 9

29 Aralık 2026 · M6-03, M6-04, M6-06 · T107–109 · Sorumlu platform ve entegrasyon ekipleri. İnceleyen Codex. [PR #9](https://github.com/HodeTech/HodeConnect/pull/9) için iki rapor ve satır yorumları `4326350` ile karşılaştırıldı.

- [Toplu kabul](../../../../src/api/batch.ts) ve keşif aynı izin koşullarını denetler. Ek [trafik](../../../../src/api/traffic.ts) iki sayaca birlikte işlenir. İletiye özgü retler bağımsız kalır. [Kesinti ve tekil kabul](../../../../test/messaging.test.ts), [imzalı bağ](../../../../test/private.test.ts), [istemci doğrulaması](../../../../test/v2contract.test.ts), [konsol](../../../../scripts/console-check.mjs) ve [panel](../../../../scripts/portal-check.mjs) kapsanır.
- [İşçi](../../../../src/notifications/main.ts), [ilerleme](../../../../src/notifications/relay.ts) ve [taşıma](../../../../src/notifications/transport.ts) için [yerel prova](../../../../test/notifications.test.ts) ayrı TLS kimliklerini, imzayı, onay sırasını, 410, kayıp alındıyı, durdurma ve iptali kapsar. [Sözleşme denetimi](../../../../checks/contract.py), [imaj](../../../../scripts/image-smoke.mjs) ve [paket](../../../../scripts/release.mjs) kontrolleri ayrı çalışır.

### Güvenlik, veri ve maliyet

[Kimlikler ve izinler](../../../engineering/security.md), [yerel ilerleme verisi](../../../engineering/data.md), [anahtar yenileme](../../../runbooks/notifications.md) ve [geri dönüş](../../../engineering/delivery.md#m6--rest-v2-extensions-and-staff-150) birlikte incelendi. Her hedef ayrı bir süreç, iki TLS kimliği, imza anahtarı ve kalıcı disk gerektirir. Boşta yaklaşık iki saniyede iki kaynak isteği, olay başına iki okuma ve bir hedef isteği oluşur. Yetki kontrolünden sonra başlamış bir teslimat ve kayıp alındı tekrar üretebilir. Alıcıda kalıcı tekilleştirme ve bağımsız çekme zorunludur. Eski deneme ilerlemesi hedefe bağlı olmadığı için uzlaştırma sonrası yeni nesil gerekir. Güvenlik incelemesi yerel ve otomatiktir. Hedefte yetki, ağ, saklama, kapasite ve kurtarma onayı açıktır.

### Açık kanıt ve kararlar

- M2-05 ve M6-04 için platform ekibi yabancı kapsamda görülen tek 401 olayını takip eder. [mTLS testi](../../../../test/private.test.ts) 403 bekler, istemci sertifikasının sürelerini ve denetim anını hata halinde kaydeder. 24 saat kuralı korunur. Önceki neden doğrulanamadı. Hedef kabulünde farklı istemci kimliğiyle tekrarlayın ve 401 yinelenirse sertifika süresini, saatleri ve yetki sırasını incelemeden açmayın.
- [Alarm deneyi](../../../../observability/prometheus/rules.test.yml) her iki akışı ve tek taraflı retleri sınar. Salt toplama eksik karşı seride veri kaybeder. Ayrı öğe etiketi ile birleşim seçildi. Önceki kurulumdan kalan kimliklerle birlikte alıcı sınırı öğe düzeyinde `throttled` üretti. Bu kod ve sayaç korundu.
- [İzin modeli](../../../../src/access/binding.ts) en çok altı çift ve bağımsız ürün okuyucusu ile birden çok işçiye izin verir. Beş ürün çiftini zorunlu tutmak gerekmez. `disabled` bekleyen olay olmadan da oluşabilir. Uzlaştırma sonrası mevcut konum korunur. Hedefe erişim, alıcı kabulü, SMS veya üretim onayı çıkarılmadı.

### İnceleme sonrası doğrulama

29 Aralık 2026 · Codex · M6-03, M6-04, M6-06. Bu ara incelemenin ürün sözleşmesi özeti tarihseldir. Sabitleme için [birleşmiş sürümü](#birleşmiş-sürüm) esas alın. macOS arm64, Node 22.23.1, geçici PostgreSQL, SQLite, yerel TLS ve sentetik taşıma. [REST v2 2.1.0](https://github.com/HodeTech/HodeConnect/blob/cde911a652fd311796c0714c5ca2385bdb46879a/contracts/v2.openapi.json) SHA-256 `922b31d5e87eac1a454924892bc75fbcf72a33c8786addb3dfe5d67071cd6844`, [personel 1.5.0](https://github.com/HodeTech/HodeConnect/blob/cde911a652fd311796c0714c5ca2385bdb46879a/contracts/staff.openapi.json) SHA-256 `64b4e6cc628e6e49c3d356705fec4b9bb03afff98023d7919189efd84c7aa968`. Her iki ürün kendi CI’ında dağıtım adayının gerçek dosyalarını yeniden ölçer.

- `pnpm verify` biçim, türler, dokümanlar, hizmet, sözleşme üretimi ve araç testlerini kapsar. Konsol, panel, entegrasyon, Prometheus, imaj ve paket provaları ayrı çalıştırılır.
- `node scripts/console-check.mjs` ile 320, 390 ve 1440 pikselde sekiz uzun anahtar, klavye, eksik yanıt ve tamamlanmış istek sonrası oturum sonu sınandı. `node scripts/local.mjs integration` ile yedi test geçti. `pnpm observe:rules` ve `node scripts/observe.mjs check` ile ret, izleme kesintisi ve toparlanma doğrulandı.
- İmzalı denetim ve etkin bağlar yerel test verisiyle sınandı. Gerçek HTTPS provası geliştirme kapsamında iki ayrı yerel sertifika zinciriyle yapıldı. Üretim alıcısı, hedef ağ ve sağlayıcı onayı ayrı kalır. İmaj deneyi ağa çıkmadan kapalı bir işçinin durumunu okur. Yeni veritabanı geçişi yoktur.

### T108 · Yerel keşif ve iptal

29 Aralık 2026 · Codex · M6-04. [HTTPS senaryosu](../../../../test/notifications.test.ts) ayrı anahtarlarla imzalanan iki nesli aynı yerel PostgreSQL ve mTLS sunucusunda doğruladı. Denetimde `/v2/extensions` onay göstermedi ve olay okuması reddedildi. Etkin nesilde ön kontrol ve gerçek işçi sürecinin sentetik bildirimi geçti. SIGTERM sonrasında okuyucu iptal edilince süreç 2 ile durdu, yeni POST çıkmadı ve ürün kendi okuyucusuyla devam etti. Bu deney imzalı kaydı doğrudan test veritabanında hazırlar. Arşiv ve yayıncı kontrolleri [ayrı sınanır](../../../../test/private.test.ts).

`pnpm verify` ile 350 hizmet ve 10 araç testi, `pnpm test:portal` ile altı rol ve iki dil geçti. Bir ara koşuda mesajlaşma test dosyası 90 saniyelik süreyi aştı. Süre sınırı değişmeden sonraki tam koşular geçti. `cde911a` üzerinde `pnpm release:image` paket değişikliği denetimlerini ve ağsız imaj provasını geçti. Bu sonuçlar yerel kanıttır.

**İnceleme kararları.** İmzalı geçiş kümesi süresi boyunca geçerli kalabildiği için bağımsız ürün okuyucusu o kümede de aranır. İmzasız bildirim keşfi yalnız sentetik geliştirmede kalır. İşçi için ek bir ağ dinleyicisi açılmadı. Hedef ortamda yapılandırılmış günlüklerin toplanması ve 90 saniye sessizlik alarmı ön koşuldur. Geçersiz bir iletiyi istemci zarfında reddetmek geçerli diğer öğeleri engeller. İleti doğrulaması öğe başına yapılır, ortak istemci ise makbuzu özgün alıcılarla eşleştirir.

### PR 9 ikinci inceleme

29 Aralık 2026 · Codex · M6-03, M6-04, M6-06 · T107–109. Karşılaştırma `a1704da`. İki rapor, satır içi bulgular ve SonarCloud’un bu revizyondaki 35 açık kaydı incelendi. Bir eski bulgu zaten kapalıydı. Bu otomatik çalışma bağımsız insan onayı sağlamaz.

- [Trafik](../../../../src/api/traffic.ts) iki sayacı zaten birlikte borçlandırıyordu. Aynı saatle pencere yenilemesi, hem ret hem başarılı tahsilat ve [geçiş kümesi](../../../../test/private.test.ts) denendi. [Kabul testinde](../../../../test/messaging.test.ts) ilk kalıcı kayıttan sonra listeyi bekleten eşzamanlama, tekil kabul ve hedefli gönderim için ilerlemeyi sınar. Bu düzenin süreleri yük hedefi değildir. [Konsol](../../../../scripts/explorer/app.js) bozuk sonuçta sorgu anahtarlarını özgün istekten alır.
- [Taşıma](../../../../src/notifications/transport.ts) istemci kabulünü HEAD ile doğrular. [İlerleme kaydı](../../../../src/notifications/relay.ts) durumu yazamıyorsa işlem durur. [İşçi](../../../../src/notifications/main.ts) tamamlanmış ilk kaydı yayımlar. [Testler](../../../../test/notifications.test.ts) ayrı kaynak ve hedef sertifikalarıyla yanlış istemciyi, eksik kanıtı, boyut sınırını ve eşzamanlı kayıt değişimini kapsar. [İşletim](../../../runbooks/notifications.md) müdahale ve önceki sözleşmeye dönüş adımlarını içerir.
- [Aday 2.1.0](https://github.com/HodeTech/HodeConnect/blob/139c7f8f67833b7d2c2267aeb964a628f25183d3/contracts/v2.openapi.json) SHA-256 `4040b543d157608587c90629b2e41f172c02556fff2f0dbc5aedce9903c6fc48`. Önceki özetler yalnız ait oldukları revizyonlar için geçerlidir. [Sabit örnek](https://github.com/HodeTech/HodeConnect/blob/139c7f8f67833b7d2c2267aeb964a628f25183d3/contracts/notification-vector.json) bağımsız [doğrulanır](../../../../checks/notification-vector.mjs) ve [pakete](../../../../scripts/release.mjs) girer. Personel 1.5.0, hizmet 015 ve personel 004 şemaları korunur.
- macOS arm64, Node 22.23.1, Docker, geçici PostgreSQL, SQLite, yerel TLS ve sentetik taşıma. [Konsol](../../../../scripts/console-check.mjs) 320/390/1440 piksel, [portal](../../../../scripts/portal-check.mjs) altı rol ve iki dil, [dış gözlemci kuralı](../../../../observability/prometheus/notifications.rules.yml) promtool ile sınandı. `pnpm verify` 355 hizmet ve 10 araç, `node scripts/local.mjs integration` 7 entegrasyon testiyle geçti. İstemci üç kaynakla derlenip yüklendi. Saha gözlemcisi ve alarm teslimi, gerçek uçlar, yük, tüketici sabitlemeleri ve bağımsız onay açık. Geçmiş 401 gözleminin nedeni kanıtlanamadı. Sertifika geçerliliği ve TLS durumu için tanılama genişletildi. Kabul koşulları gevşetilmedi.

**29 Aralık 2026 · M6-03/04 · SonarCloud.** `139c7f8` üzerinde PR #9 güvenlik notu A ve kalite kapısı geçti. Beş karmaşıklık bulgusu için [konsoldaki](../../../../scripts/explorer/app.js) hazırlık ve bağlantı hatası, [istemci](../../../../scripts/integration/email.ts) deneme kimliği, [öğe hatası](../../../../src/api/batch.ts) ve [işçi](../../../../src/notifications/main.ts) yaşam sinyali ayrıştırıldı. Aynı yerel kontroller ve PR analizi geçerlidir. Sözleşme özeti değişmez.

**29 Aralık 2026 · M6-03/06 · T107, T109 · Codex.** `5fde571` üzerinde SonarCloud açık bulgu sayısı sıfıra indi. Aynı sürümde [tarayıcı testi](../../../../scripts/console-check.mjs) yanıt gelmeden bağlantıyı kesip ilk öğenin sorgusunu açtı. Listeye dönüşte iki düğme de kayboldu. [Konsol](../../../../scripts/explorer/app.js) sorguları yalnız bellekteki özgün istekten yeniden oluşturur. Test üç genişlikte iki anahtarı, gövdeyi ve geçiş sırasında ek gönderim olmadığını denetler. Aynı yerel ortam ve saha koşulları geçerlidir. Sorun halinde [tekil sorgu](../../../integrations/batch.md) için ürünün kalıcı kaydını kullanın. Konsol değişikliği veri geçişi olmadan geri alınabilir.

**Korunan kararlar**

- API anahtarı ve imzalı eşleme aynı anda sona erebilir. İkisi de bitiş anını dışlar. İmzalı kurulum zaten her çiftte tek hak zorlar. Geliştirmedeki sentetik konsol tek anahtarla çok işlem yapar.
- Okuyucu yenilenirken iki anahtar aynı hedefin onaylı plan özetine bağlanabilir. Tek çalışan kuralı süreç yönetiminde uygulanır. Bağ, nesil ve yetki onayını veritabanı geçişiyle değiştirmedik.
- Kaynakta 401/403 sonrası otomatik deneme yapılmaz. İşçi yetkisi yeniden doğrulanır. Ön kontrol kalıcı teslimat kanıtı değildir. Yüksek hacim için sahada gecikme ve tekilleştirme sınanmalıdır.
- Öğe kökündeki `/` geçerli hata yoludur. Zarfın `/items` yolu öğe hatasında reddedilir. Eski okuma işlemlerinin ilave alanlara toleransı korunur. [İstemci](../../../integrations/email.md) ilgili üç kaynakla birlikte güncellenir.

## Birleşmiş sürüm

29 Aralık 2026 · Codex · M6-01…04, M6-06 · T105–109 · [PR #9 ve CI sonuçları](../../acceptance.md#pr-9-merge)

[PR #9](https://github.com/HodeTech/HodeConnect/pull/9) birleşmesinin [`b8dcfdb9cec8753165650ac9ccea4b0480ff7aee`](https://github.com/HodeTech/HodeConnect/commit/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee) commit’i ve son PR commit’i `9eca0dc` aynı dosya ağacını içerir. Kaynak arşivi commit kimliğini de taşır. Bu tablo yalnız birleşme commit’i için geçerlidir. Ara inceleme özetlerinin yerine aşağıdaki [dosyaları ölçün](../../../integrations/compatibility.md). Güncel dal ucu ilerlediğinde dağıtım için seçilen tam revizyonu kullanın.

| Girdi veya çıktı | SHA-256 |
| --- | --- |
| [Ürün REST v2 · 2.1.0](https://github.com/HodeTech/HodeConnect/blob/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee/contracts/v2.openapi.json) | `4040b543d157608587c90629b2e41f172c02556fff2f0dbc5aedce9903c6fc48` |
| Tam kaynak · `git archive --format=tar b8dcfdb` | `48e40717fcbd315a1bbd30b22c0994caa4faabec9662b1e9193537d7f2d84405` |
| [Personel API’si · 1.5.0](https://github.com/HodeTech/HodeConnect/blob/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee/contracts/staff.openapi.json) | `64b4e6cc628e6e49c3d356705fec4b9bb03afff98023d7919189efd84c7aa968` |
| [İmzalı bildirim örneği](https://github.com/HodeTech/HodeConnect/blob/b8dcfdb9cec8753165650ac9ccea4b0480ff7aee/contracts/notification-vector.json) | `5d0b2013022a8942ebd1bbeab787c67e5a24e157eff0a17a22ff1505f4921618` |
| Yerel uygulama paketi | `037e12dd4416a3ca60bb11a3fb845436be95b8451c6f88077c8621674d9a449b` |
| SQL paketi | `ca5f0b7aa45e49614b5284ccd7766e3520218c6c74eba4ca22d8b5efcc7d472a` |
| Yerel Linux amd64 imaj kimliği | `f3a3c4c748b96e66d1af669302ed3d1641c967a8384e8ff68bcff53d277027e9` |
| Yerel Linux arm64 imaj kimliği | `6e19ef4158aa4e41638688a1c49ed2768af9ed9c9c780b0558587262163d8c9f` |

**Doğrulama.** Temiz birleşme revizyonunda macOS arm64, Git 2.54.0 (Apple Git-157), Node 22.23.1, pnpm 12.18.0 ve Docker ile `pnpm release:image` ve `DOCKER_DEFAULT_PLATFORM=linux/amd64 pnpm release:image` geçti. [Ağsız imaj provası](../../../../scripts/image-smoke.mjs) ve [iki tüketiciyle uyumluluk](../04f-fleet/step6.md#pr-9-uyumluluğu) yerel kanıttır. İmaj kimlikleri bu iki derlemeye özgüdür. Yayın sahibi kurulacak paketi ve imajı yeniden doğrular.

**Geçiş ve geri dönüş.** SQL paketi [PR #8](../05-portability/implementation.md#birleşmiş-sürüm) ile aynı. Hizmet 015, personel 004 ve ileti biçimi 13 korunur. [Geçiş sırasına](../../../engineering/delivery.md#m6--rest-v2-extensions-and-staff-150) göre defteri ve yedeği doğrulayın. Uyumlu panel ve API’yi birlikte kurun. Yeni izinleri ayrı sınayın. Sorunda yeni toplu kabulü ve işçiyi durdurun, özgün öğe anahtarları ve bağımsız ürün okuyucusuyla uzlaştırın. [Geri dönüşte](../../../runbooks/notifications.md#eski-sürüme-dönüş) uyumlu eşlemeleri, izinleri, paneli, API’yi ve tüketici sabitlemelerini birlikte geri alın. Ürün CI’ları, hedef ortam kabulü ve gönderim onayı açık.
