# M4g-01…04 · Ürün olmadan çalışan servisler ve yönetim paneli

31 Aralık 2026 · Tasarım · [Faz](README.md) · [Karar 0026](../../../decisions/0026-independent-operation.md) · [T118–121](../../acceptance.md#m4g)

## M4g-01 · Güvenilen durum

[Plan](../../../../src/platform/plan.ts), [portföy](../../../../src/platform/portfolio.ts), [eşleme](../../../../src/platform/fleet.ts) ve [kayıt](../../../../src/access/registry.ts) ayrı sınırlar. Bugün boş yönetim kökü desteklenir, ürün portföyü 1–31 uygulama ister. [Çalışan servis](../../../../src/runtime.ts) tekil üretim kaydını, [personel süreci](../../../../src/staff/main.ts) kurulu kapsamları başlangıçta yükler. Tüm doğrulayıcılarda alt sınırı sıfıra çekmek bir ürünün eksik kaydını gizler.

**Üç ayrı kayıt tasarla.** Sürümlü ve katı şemaları, kanonik özetleri, bağımsız doğrulayıcıyı ve bozuk giriş örneklerini birlikte teslim et.

| Kayıt | Bağlanacak alanlar | Kim değiştirebilir? |
| --- | --- | --- |
| Yayın | Karar türü, ortam, A ve B kimliği, kaynak ve imaj, SQL, sözleşme, güven kökü, kabul edilen envanter biçimi ve başlangıç özeti, önceki karar, süre, tek kullanımlık sıra | Çevrimdışı yayın sahibi. Yalnız ilk temiz kurulumda geçmiş boş olabilir. |
| İstenen envanter | Kurulu yayın kimliği, önceki özet ve yeni nesil, kapsam başına plan ve dönem, atamalar, ağ özeti, gizli değer yerine kasa referansları, yürürlük ve değişiklik kimliği | Yönetici önerir. Bağımsız doğrulama ve açık kurulum imzası gerekir. İlk sürüm boş diziyi açıkça imzalar. |
| Gözlenen durum | Makine, açılış ve çağrı kimliği, yüklenen nesil, rol, son başarı, gözlem zamanı, bağımsız ağ ve DB tanığı, hata sınıfı | Sınırlı servisler kendi sonuçlarını bildirir. Denetleyici karşılaştırır. Gönderim izni ayrı tutulur. |

Birincil DB, sunucu dışındaki imzalı son sıra ve yerel kayıt karşılaştırılır. Kabul edilen nesil yeniden başlatmada aynen yüklenebilir. Eski onayla tekrar uygulama, sıra atlama, aynı sırada farklı içerik ve başka ortam reddedilir. Taslak veya geçersiz kayıt çalışan listeyi değiştiremez. Boşluk ancak imza, son nesil ve iş defteri uyuşur, açık gönderim, kuyruk okuma gereksinimi, rezervasyon ve çözümlenmemiş geçiş kalmazsa kabul edilir. Saklanması gereken tarihsel kayıtlar korunur.

## M4g-02 · Üç sürekli servis

A’da ortak koddan üç sınırlı hizmet yöneticisi çalıştır. Her yönetici kendi rolünü ve beklenen kapsamları izler. İmzalı kayıt değişince yalnız o role ait örneği başlatır veya durdurur. Gerçek trafik işlemi ayrı işletim sistemi kimliği, kasa yolu, salt okunur yapılandırma, DB rolü, ağ izinleri, kaynak bütçesi ve kapsam tanığı kullanır. Yetkili işletim aracına yalnız izin listeli birim ve doğrulanmış kimlik iletilir. Panel, uygulama ve imaj doğrudan kabuk, Docker veya servis yöneticisi yetkisi almaz.

| Rol | İmzalı sıfır kapsam | Kapsam geldiğinde | Arıza ve kapanış |
| --- | --- | --- | --- |
| Product REST API | Denetim ve özel sağlık yüzeyi çalışır. Ürün VPN eşi, servis adı, ürün dinleyicisi ve müşteri anahtarı yok. | [REST v2](../../../../src/api/http.ts) sürecini atanmış yerel uçta başlat. SNI, eş, uçtan uca mTLS ve işlem kimliğini doğrula. Kapalı kurulumda yalnız izinli gönderimsiz kontrolü sun. | Önce yeni istekleri durdur. Sürmekte olan işlemi sınırlandırılmış süre içinde tamamla. Kayıp yanıtı özgün anahtar ve gövdeyle uzlaştır. |
| Delivery Worker | Sır ve sağlayıcı oturumu almadan bekler. Kullanım temizliği ve zamanı gelen bakımın tek sahibi gözlenir. | [İş seçimi](../../../../src/storage/dispatch.ts), [son kontrol](../../../../src/storage/store.ts), tek deneme, sonuç ve rezervasyon uzlaştırmasını aynı kapsam ve dönemde yürüt. | Yeni iş alma. Sağlayıcıya gitmemiş girişimi serbest bırak. Kabul edilmiş yanıtı kaydet. Aktarımı belirsiz denemeyi otomatik tekrarlama. |
| Feedback Intake | Bulut oturumu, kuyruk taraması ve dış olay dinleyicisi yok. | [Olay okuyucusunu](../../../../src/delivery/ses/poller.ts) kendi kuyruk ve anahtarıyla başlat. Kaynak, kapsam ve eşleşmeyi denetle. [Kalıcı işlemden](../../../../src/storage/feedback.ts) sonra onayla. | Gönderim dursa da geç kanıtı işle. Tekrar, sıra dışı olay, eşleşmeyen kanıt, karantina ve hata kuyruğunu ayır. Eksik yetkide silme veya başarılı gösterme. |

- **Hazırlık.** Yaşıyor, platform hazır, kapsam çalışıyor ve aktarım yetkili ayrı ölçülür. Üç yöneticinin kalp atışı, doğru nesil, saat, rol ve DB erişimi aranır. Sıfır beklenen ve sıfır çalışan örnek sağlıklı boşta olabilir. Beklenen tek örnek kaybı dahi o kapsamı bozar. Bilinmeyen envanterde yeni yetki ve aktarım durur. [Mevcut işçi hazırlık kontrolü](../../../../src/storage/gate.ts) durdurulmuş bir işçiyi gönderime hazır göstermez.
- **Süreklilik.** Tek etkin yönetici ve kapsam-rol başına tek yetkili dönem. Yeniden başlatma gecikmesi üst sınırlı ve kademeli, tekrarlayan hatada alarm. İki yönetici çakışmasını ve eski sürecin çalışmayı sürdürmesini DB tanığıyla engelle. Yeniden başlatma sonrası gözetimsiz gönderim açma. `HC_MODE=all` yerel deneyle sınırlı kalır.
- **Veri.** [İşlem](../../../../src/storage/transaction.ts), iptal, ücret ve kanıt aynı kapsamı korur. İşçi yokken saklama görevlerini sahipsiz bırakma. Ortak temizliği tek bakım göreviyle çalıştır. Uygulama rolüne yeni küresel erişim verme. Yeni şema gerekiyorsa sıradaki ileri geçiş, kısıtlı izin ve başlangıç denetimi birlikte teslim edilir. Uygulanmış SQL değişmez.

## M4g-03 · Sürüm değiştirmeden ürün ekleme

1. **Taslak.** Ortam, sahiplik, e-posta profilleri, doğrulanmış adresler, şablon yetkileri, opsiyonel kota, gerçek sağlayıcı kapasitesi, ağ eşi, kullanıcı ve servis izinlerini kontrol et. [Ürün standardı](../../../integrations/onboarding.md) uyarınca ürünün ürettiği özel anahtar ürün tarafında kalır. Kasa ve sağlayıcı sırları panele dönmez.
2. **Önizleme.** Kurulu nesle göre imzalanacak tam envanteri ve farkı üret. Yinelenen kapsam, iş yükü, adres ataması, port, ölçüm ucu, kaynak kuyruğu ve izin çakışmalarını ara. Kapasite kontrolünü bağlantı, bellek ve ortak gönderim havuzuyla yap. Yetersizse öneriyi beklet, mevcut ürünleri etkileme.
3. **Yetki.** Yönetici değişikliği ve etkiyi görür. [Kurulum kararını](../../../runbooks/product-release.md) yeni sürüm türüyle aynı imaj, önceki nesil, yeni özet ve ağ farkına bağla. Bir seferde tek değişiklik için süreli kilit ve beklenen nesil kontrolü kullan. Aynı işlem ve gövde kayıp yanıtta aynı durumu döndürür. Değişen gövde veya eski taslak yeniden inceleme ister.
4. **Hazırlama.** Yazmayı ve göndermeyi kapalı tut. Değişiklik günlüğünü kaydet. Kasa ve kimlik bağını, izinleri, DNS, WireGuard, nftables, HAProxy ve süreçleri geçici dizinde doğrula. Sadece etkilenen kapsamı hazırla. Panelin yetki haritası, rapor ve işlem havuzları aynı nesle geçer. Kaldırılan haklar eski oturumda kullanılamaz.
5. **Uygulama.** Yeni rotayı kapalı olarak yerleştir. Her işlem kimliğiyle gönderimsiz sınama, alıcı sağlığı ve kapalı işçi kanıtı al. DB ve dış defterde yeni nesli doğrula, gözlem penceresini tamamla. Ağ, süreç ve veri değişiklikleri tek DB işlemi olamaz. Her adımı önce günlüğe yaz, sonucu okuyarak doğrula. Kopma sonrası son doğrulanmış adımdan devam et. Belirsizlikte ilgili kapsamı durdur ve uzlaştır.
6. **Durdurma.** Yetkili acil durdurma imza beklemez. Yeni kabulü, izin yenilemeyi ve aktarımı kapat. Sürmekte olan aktarımı [sonuçlandır](../../../../src/delivery/worker.ts). Yalnız sınırlı olay okuma ve uzlaştırma görevlerini koru. Kuyruk, gecikmiş kanıt, iptal, rezervasyon ve abone imleçleri kapanmadan kapsamı kaldırma. İptal edilen kimliği yeniden kullanma.
7. **Çıkarma ve dönüş.** Ağ ve kimlikleri kaldır, kısıtlı arşiv ve tekrar engellerini saklama süresi boyunca tut. Son kapsamda ürün VPN girişini de kapat. Başarısız değişiklikte hazırlanmış fakat etkinleşmemiş parçaları temizle. Etkinleşen değişikliği önceki güvenli içerikle daha yüksek nesilde yeniden imzala. Eski izni diriltme.

[Platform](../../../../test/platform.test.ts), [özel çalışma](../../../../test/private.test.ts), [çökme](../../../../test/crash.test.ts) ve [ağ](../../../../scripts/product-network.test.mjs) deneylerini genişlet. Her geçişte kopma ve eşzamanlı düzenleme dene. İkinci ürün eklenirken ilkinde aynı bağlantı ve yetkiyle kabul, durum, iptal, olay ve kullanım sorguları sürmeli. Süreç kimliği, imaj ve nesil farkını ölç. Yanlış kapsamda sıfır okuma, yazma, gönderim ve ücret bekle.

## M4g-04 · Yönetici deneyimi

**Ana sayfa.** Üstte ortam, kurulu sürüm, son doğrulama ve platform durumu. Altında bağlı, duraklatılmış ve taslak sayıları, API, işçi, geri bildirim, sağlayıcı, yedek ve alarm kartları. Her kart son başarılı zamanı, engel nedenini ve bir sonraki yetkili işlemi gösterir. Hiç ürün yoksa “Bağlı uygulama yok” ve “İlk uygulamayı hazırla” sun. Veri alınamadığında son ölçüm ile yaşını göster. Payda yokken başarı oranı görünmez. Deneme verileri müşteri toplamlarından ayrılır.

**Uygulamalar.** Taslak → ağ ve kimlik → gönderen ve sağlayıcı → izinler ve isteğe bağlı bütçe → etki ve imza → kapalı kontrol → ayrı etkinleştirme. Her adımda kaydet ve devam et, sorumlu, eksik alan, düzeltme bağlantısı ve son deneme sonucu olmalı. İşlem kimliğiyle bekleyen işi tekrar bul. Yenileme, geri tuşu, çift tıklama ve bağlantı kopması ikinci kurulum oluşturamaz. Başkasının güncellemesinde alan farkını göster. Açık test alıcısı, harcama, kapsam ve süreyi göstermeden gerçek deneme sunma.

**Hata örnekleri.** “İşçi bekliyor · gönderim izni kapalı”, “İki işçiden biri yanıt vermiyor · ilgili uygulamayı incele”, “Envanter doğrulanamadı · son başarılı kontrolü aç”. Yetki yoksa eylem yerine sorumlu rolü göster. Yönetici ilgili kapsamda durdurabilir, yetkili personel yalnız atanmış işlemleri yapabilir. Sunucu tarafında rol, kapsam ve güncel oturum kontrolü zorunlu. İmza, parola, içerik ve alıcıyı denetim kaydına alma.

**Doğrulama.** [Panel](../../../../staff/dashboard.js), [uygulamalar](../../../../staff/applications.js), [personel API’si](../../../../contracts/staff.openapi.json), [şema üreticisi](../../../../scripts/staff-contract.mjs) ve [tarayıcı deneyi](../../../../scripts/portal-check.mjs) birlikte güncellenir. Her işlem için ayrı yanıt ve hata örneği ekle. TR/EN, 320–1440 px, büyütme, klavye, odak geri dönüşü, ekran okuyucu, renksiz durum, yavaş yanıt ve yetkisiz eylem senaryolarını dene. Yeni yönetici ilk taslağı yardımsız tamamlayabilmeli, hangi aşamanın e-posta yolladığını doğru anlatabilmeli ve kesintiden sonra aynı işi bulabilmeli. Ürün REST v2 sözleşmesi değişmez.

## M4g-01…04 · Yerel uygulama

[İmza ve fark](../../../../scripts/platform/inventory.mjs), [değişim](../../../../scripts/platform/change.mjs), [sınırlı kontrol şeması](../../../../infra/host/inventory.sql) ve [rol gözetimi](../../../../scripts/platform/supervisor.mjs) ayrı kurulum araçlarıdır. Sahada uygulanmadan önce bağımsız tanık, erişim kısıtları ve kapanış ölçümleri gerekir. [Yönetim özeti](../../../../src/platform/status.ts) ve [panel](../../../../staff/dashboard.js) yalnız geçerli rol kanıtını gösterir. [Yerel testler](../../../../scripts/platform/inventory.test.mjs) için `pnpm build` ve `node --test scripts/platform/*.test.mjs` çalıştır. [Kayıt](implementation.md) saha sınırlarını izler. Geri dönüşte yeni kapsam değişikliğini durdur, eski imzayı tekrar oynatma, yönetim ve kanıt okuma erişimini koru.

**Çalışma yolları.** Her `/etc/hc/instances/<id>/<rol>/` altında rolün okuyabildiği 0600 `review.json`, `registry`, `scope.json` ve yalnız worker/intake için `session.json` hazırla. Üst dizin root denetimindedir. `environment` dosyasına sır yazma. Gözetmen hizmetindeki izin dosyası tek başlatmada kullanılır. Sağlık özeti root denetimindeki `/run/hc-health/platform.json` içinde 0640, yalnız panelin erişebileceği grupla sunulur. Panel yeni portföyü yüklediğinde aynı sayıda farklı uygulama bile olsa önceki raporu reddeder.
