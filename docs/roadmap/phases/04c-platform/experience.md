# M4c-01, M4c-06, M4c-07 · Personel deneyimi

24 Aralık 2026 · Ürün, UX, frontend ve operasyon · T03, T09, T13, T37, T39, T41–T45. [Görevler](README.md) · [Yetki matrisi](access.md) · [Çevrimdışı panel taslağı](preview.html)

**Tasarım incelemesi.** `preview.html` dosyasını yerelde tarayıcıda aç. Üye ara, bir erişimi incele, davet talebinin özetini kontrol et, bir oturumu kapat ve geçmişe bak. Dar ekranda aynı işlemleri dene. Kurgu veriler sekme belleğinde kalır. Yenileme örnekleri sıfırlar. Taslak yalnız bu akışları tartışmak içindir. Gerçek kurumsal giriş, servis bağlantısı, tasarım sistemi ve saha kabulü uygulama adımlarındadır.

## M4c-01 · Önce kullanıcı görevleri

[Bugünkü yerel panel](../../../../staff/index.html) ve [tarayıcı testi](../../../../scripts/staff-check.mjs) başlangıç noktasıdır. İlk turda bir destek çalışanı, operasyon sorumlusu, editör, finans kullanıcısı ve erişim sorumlusunun işi nasıl tamamladığını gözle. Yardım istenen adımı, hata nedenini ve süreyi kaydet. Bağımsız onaylayanın hangi bilgiyle karar verdiğini ayrıca gözle. Rol ve veri sahipleriyle aşağıdaki ekran düzenini sınamadan menüleri sabitleme.

| Başlangıç | İlk görülen bilgi ve birincil iş | Sonuç |
| --- | --- | --- |
| Üyeler | Kişi, etkin rol, kapsam, süre, durum. Yalnız izinli kapsamda arama ve durum filtresi. | Erişim detayına dönünce liste konumu, filtre ve odak korunur. |
| Onaylar | Önce ve sonra, eklenen/kaldırılan izinler, gerekçe, son tarih ve isteyen. | İnceleyen kabul veya gerekçeli ret verir. Kendi talebinde karar düğmesi yoktur. |
| Hesabım | Mevcut oturum, son etkinlik, diğer oturumlar ve güvenlik ayarlarına kurumsal bağlantı. | Tek oturumu veya tümünü kapat. Profil talebi ve oturum kapatma ayrı işlemlerdir. |
| Mesaj takibi | Yalnız tam mesaj kimliği. Son durum, olay zamanı ve alınma zamanı, anlaşılır sonraki adım. | Sonuç belirsizse yeniden gönderme önerilmez. Kopyalama yalnız güvenli kayıt kimliği içindir. |
| Operasyon | Önce müdahale gereken olaylar, sonra kuyruk ve geri bildirim sağlığı, veri zamanı ve son sürüm. | Yetkili kişi tek kapsamı duraklatır. Yeniden açma bağımsız operatör adımıdır. |
| Maliyet | Dönem, para birimi, kesinleşen, ayrılan ve fatura farkı. | Fatura yok, sonuç gecikmiş ve gerçek sıfır ayırt edilir. Para birimleri ayrı kalır. |
| Şablonlar | Geliştirmede durum/dil filtresi, sürümler ve kaydedilmemiş değişiklik göstergesi. | TR/EN farkı, metin ve yalıtılmış HTML önizleme. Çakışmada sunucuyla karşılaştır, yerel değişikliği koru. |

### Düzen ve görsel dil

- Her rol doğrudan en sık yaptığı işe girer. Yetki olmayan menüleri gösterme. Üst alanda kurum, proje, uygulama ve ortam, içerikte bir başlık ve birincil eylem bulunur. Üretim etiketini metin ve simgeyle ayır. Kapsam başlığını uzun adlarda erişilebilir tut.
- Masaüstünde dar yan menü ve çalışma alanı. Ayrıntılar sağda açılır. Küçük ekranda liste satırı başlıklı karta, ayrıntı tam ekran akışına dönüşür. Önce kimlik ve durum, sonra rol ve süre. Yatay kaydırma gerektiren kritik düğme bırakma. Tarayıcı geri davranışını test et.
- [Mevcut renk ve marka](../../../../staff/style.css) üzerinden ortak renk, boşluk, tipografi, durum ve odak bileşenleri üret. Görev başına tek belirgin eylem, düşük öncelikli işlemler için ikincil eylem, yıkıcı işlemler için etki özeti. İkonun yanında okunur ad bulunur. Hareketi azaltma tercihini koru.

## M4c-06 · Tamamlanacak akışlar

1. **Davet ve ilk giriş.** Yönetici dizinden kişiyi seçer → kapsam, rol ve süreyi belirler → eklenen hakları ve yasakları görür → doğrudan atar veya davet eder. “Kabul bekliyor” çalışanın giriş yapıp daveti yanıtlaması gerektiğini belirtir. “Onay bekliyor” çalışan rol talebi içindir. Başarılı girişte tek yetkili kapsam otomatik seçilir. Birden çok kapsamda açık seçim gerekir. Üyeliği olmayan kişi başka kurumların adını görmez.
2. **Rol değişimi ve ayrılma.** Kişi detayında “Neye erişebilir?” ve “Hangi oturumlar kapanacak?” yanıtlarını birlikte göster. Yalnız bu uygulamadan çıkarma ile hesabın tümünü askıya alma ayrı ekranlardır. Son yönetici durumunda çözüm yolunu işlemden önce belirt. Onay sırasında revizyon değişirse güncel farkla yeniden karar iste.
3. **Ortam geçişi.** Hedef kapsamı ve açık işleri göster. Kaydedilmemiş değişiklik varsa vazgeç, kaydet veya değişikliği bırak seçeneklerini ver. Hedef ortama kendi doğrulanmış adresiyle geç, yeniden yetkilendir, eski istek ve önbelleği temizle. Kaynak oturumu veya taslağı diğer ortama aktarma. Geç gelen yanıt etkin görünümü değiştiremez.
4. **Oturum ve kurtarma.** İki dakika kala tek erişilebilir uyarı göster. Kullanıcı süreyi uzatır veya çıkar. Mutlak sınırda yeni giriş gerekir. Riskli işlemde yeniden doğrulama sonrası eski formun onayı otomatik gerçekleşmez. İptal veya süre sonunda korumalı veriyi temizle. Kaydedilmiş taslağa yalnız aynı kişi ve kapsam yeniden yetkilendirildikten sonra dön.

## M4c-07 · Her ekranda ortak davranış

| Durum | Uygulama davranışı |
| --- | --- |
| Yükleniyor, hiç kayıt yok, filtre sonucu yok | Yerleşimi sabit tut. İlk kullanımda izinli başlangıç adımını göster. Boş aramada filtreleri temizle. |
| Eski veri veya ağ kesintisi | Son başarılı okuma zamanını ve eksik bölümü göster. Yetki doğrulanamıyorsa içeriği kapat. Yalnız güvenli okumayı tekrar dene. |
| `401` / `403` | Süre bittiğinde girişe dön. Yetki yoksa başka kaydın varlığını açıklamadan yardım yolunu göster. |
| `409` / `412` | “Bu kayıt siz incelerken değişti.” Eski ve güncel değerleri yan yana göster. Yeni karar olmadan yazma. |
| `429` / `503` | Bekleme süresini belirt. Yanıtı belirsiz yazmada “Sonuç doğrulanıyor” ve işlem numarası göster. Sonuç kaydı gelene dek tekrar düğmesi sunma. |
| Kritik işlem | Risk ve hedefi fiille adlandır. Güvenli seçenek ilk odakta. Duraklatma ve anahtar iptalinde mevcut tam kapsam teyidi ve iş kaydı korunur. Sonuç kalıcı geçmişte görünür. |

### Taslak kontrolü

24 Aralık 2026 · macOS arm64, Playwright ve Brave · M4c-01, M4c-06. Taslak çevrimdışı olarak 320, 390, 768, 1024 ve 1440 pikselde açıldı. Arama, boş filtreyi temizleme, Enter ile ayrıntıya girip Escape ile aynı satıra dönme, rol seçimini geri adımda koruma, talebi beklemeye alma, ikinci oturumu kapatma, geçmiş ve yenilemede sıfırlama denendi. Yatay taşma, dış ağ isteği ve betik hatası gözlenmedi. Gerçek erişim iptali, TR/EN ürün arayüzü ve kullanıcı kabulü henüz sınanmadı.

### Ölçüm ve kabul

Aşağıdakiler **önerilen hedeflerdir**. Yerel ölçümler aşağıdadır. Saha ölçümü ve erişilebilirlik kabulü açıktır.

- **Görev testi.** İki tur, her turda altı rolü kapsayan en az altı katılımcı. Her kritik akış için en az beş bağımsız deneme. Örneklem, yardım, hata ve medyan süreyi görev bazında raporla. İkinci turda her görevde en az %90 yardımsız tamamlama, sıfır yanlış kişi/ortam işlemi ve sıfır açıklanamayan erişim. Başarısız görevi düzeltip yeni katılımcıyla tekrarla.
- **Süre.** Doğru rolün giriş sayfasından başlayıp doğrulanmış sonuç ekranında bitir. Destek durumunu bulma ≤30 sn, davet talebini hazırlama ≤90 sn, tek oturumu kapatma ≤45 sn. İnsan onayı bekleme süresini ayrıca raporla. Duraklatma hızını artırmak için teyidi kaldırma.
- **Erişilebilirlik.** [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) hedefi. TR/EN, uzun adlar, 320/390/768/1440 piksel, %200 yakınlaştırma ve 320 CSS pikselde yeniden akış. Görünür ve örtülmeyen odak, mantıklı Tab sırası, diyalogdan odağın geri dönmesi, ekran okuyucu anonsları, metin kontrastı en az 4,5:1, ana dokunma hedefleri en az 44×44. Yapıştırma ve parola yöneticilerine izin ver. Chromium, Firefox ve WebKit otomasyonu yanında VoiceOver/Safari ve NVDA/Firefox ile elle dene.
- **Performans.** Soğuk ve sıcak başlangıcı ayır. 4× CPU yavaşlatma, 10 Mbit/s, 100 ms gecikme, her dil ve cihaz sınıfında en az 30 tekrar. [Web Vitals](https://web.dev/articles/vitals) için p75 hedefleri LCP ≤2,5 sn, INP ≤200 ms ve CLS ≤0,1. Gerçek kullanım ile laboratuvar sonuçlarını ayrı tut. 10.000 sentetik üyede 20 eşzamanlı kullanıcı ve en az 1.000 okuma ile listeleme p95 ≤400 ms. Sorgu planını ve M2-07 yükü altındaki gönderim etkisini karşılaştır. İmleçli sayfalama, istek iptali ve ölçülü yenileme kullan. Telemetriye kişi, içerik, arama veya oturum kimliği ekleme.

[Tarayıcı testleri](../../../../scripts/staff-check.mjs) ve [sunucu testleri](../../../../test/staff.test.ts) gerileme tabanıdır. Kritik akış çalışmıyorsa ilgili yazmayı kapat, özel operatör yolunu koru ve [M4c-10](delivery.md) kararını beklet.

## Uygulama kaydı · M4c-01

24 Aralık 2026 · UX ve platform · T09, T39, T44. [Karar ve kimlik profili](../../../decisions/0015-staff-platform.md) ile [altı rolün izinleri](../../../../src/platform/plan.ts) ilk adımın temelidir. [Rol testi](../../../../test/platform.test.ts) görev haritasını ve yasak işlemleri karşılaştırır. Taslakta rol değişimi ve oturum kapatma tek sayfadaydı. İlk deneyde isteyen, bağımsız onaylayan ve kabul eden ayrı ekranlar kullandı. Güncel akışta yalnız çalışan talepleri karar bekler. İlk otomasyon gözlemleri yukarıdadır. Bağımsız çalışan gözlemleri ve erişilebilirlik kabulü açıktır. Gerekirse barındırılan girişi kapat, özel komutları koru.

**24 December 2026 · M4c-06, M4c-07** · Bilingual staff workspace, review and session flows with a disposable HTTPS browser rehearsal.

## Yerel panel · M4c-06 ve M4c-07

24 Aralık 2026 · UX, platform · T39, T41–45. [Barındırılan panel](../../../../staff/portal.js) [özel personel komutlarını](../../../../contracts/staff.openapi.json) kullanır. Oturum ve bekleyen işler aynı kökende tutulur. [Ortak görevler](../../../../staff/tasks.js) ve [editör](../../../../staff/editor.js) önceki yerel sunucuda da çalışır. [Dar ekran ve odak stilleri](../../../../staff/portal.css) tabloları kartlara dönüştürür. Gerçek ürünlerin API’si değişmedi.

[Tarayıcı provası](../../../../scripts/portal-check.mjs) için `pnpm test:portal` ve mevcut demo için `pnpm test:staff` kullan. macOS arm64, Brave, Playwright, PostgreSQL 16, Node 22. İlk görsel kontrolde arama eylemlerinin daraldığı görüldü. Sabit eylem genişliği ve otomatik kontrol eklendi. İki sunucu işleyicisi aynı PostgreSQL oturumlarını okur. Giriş ekranı ve imzalı yanıt sentetiktir. Çevrimdışı deneyde hiçbir gerçek sağlayıcıya bağlanılmaz.

`pnpm bench:portal` ilk ölçümünde 10.000 sentetik kişi, 20 eşzamanlı yönetici oturumu, 1.000 adet 50 satırlık ilk sayfa okuması, p95 14,27 ms. Sonraki tam envanterden 9.992 kişiyi çıkarmak 88,06 ms sürdü. Tek örneklem ve yerel veritabanı. TLS, tarayıcı, ağ ve M2-07 eşzamanlı yükü hariç. İki gerçek kullanıcı turu, ekran okuyucular, yönetilen ortam ve p75 saha ölçümleri açık. Hatalı kapsam veya yetki durumunda ilgili yazmaları kapat ve operatör yolunu koru.

**24 December 2026 · M4c-06** · First review of 58d5080 preserved pending outcomes, time limits and filter state and improved focus, read-only mode and access history.

**24 December 2026 · M4c-06** · Second review of 142397f kept locale through sign-in, preserved recovery references, rejected unchanged grants and added an offline retry path.

**25 December 2026 · M4c-07** · Measure both languages under throttling and prevent the initial workspace shift while loading the signed-in profile.

25 Aralık 2026 · M4c-06, M4c-07, M4c-10 · T44, T45. [Tarayıcı ölçümü](../../../../scripts/portal-perf.mjs) için `pnpm bench:browser` kullan. Yerel Brave, Playwright, macOS arm64. Sentetik yönetici oturumu hazırken her dilde üç genişlik paralel çalışır. İşlemci 4× yavaş, ağ 10 Mbit/sn ve 100 ms gecikmeli. Her dil ve genişlik için önbellek kapalı 30 açılış ve 30 tekrar, değişiklik öncesi ve sonrasında ayrı ayrı 360 gezinme. Sunucu yanıtları `no-store` kullanır. Çalışan tarayıcıda yeni belge açılışı ölçülür. Giriş süresi dahil değildir.

| Dil ve genişlik | LCP p75 ms, ilk / tekrar | Girdi dışı kayma p75, önce → sonra | Dil düğmesi olay süresi p75 ms, ilk / tekrar |
| --- | --- | --- | --- |
| TR 390 | 680 / 676 | 0,1071 → 0,0018 | 24 / 16 |
| TR 768 | 684 / 672 | 0,1189 → 0,0009 | 24 / 16 |
| TR 1440 | 676 / 676 | 0,1033 → 0,0003 | 16 / 16 |
| EN 390 | 668 / 676 | 0,1631 → 0,0028 | 24 / 16 |
| EN 768 | 668 / 676 | 0,1190 → 0,0013 | 24 / 16 |
| EN 1440 | 668 / 664 | 0,1034 → 0,0004 | 16 / 16 |

İlk açılışta başlık ve menü gelince boş ana alan kayıyordu. [Stil değişikliği](../../../../staff/portal.css) alanı ilk içerik belli olunca gösterir. [Sayfa](../../../../staff/index.html) güncel sürümde menü, editör, görevler ve uygulamalar için dört modülü önceden yükler. Girdiyle ilişkili olmayan kaymaların toplamı ve tek dil değişikliğinin en uzun olay süresi laboratuvar göstergesidir. Saha CLS ve INP sonucu olarak kullanma. Aynı makinede başka yerel testler de çalıştı. Son listeleme tekrarı 13,40 ms p95, tam eşitlemede toplu çıkarma 74,48 ms. Ölçümleri hedef altyapıda farklı kullanıcılar ve erişilebilirlik araçlarıyla yenile.

## Ortak e-posta ekranları

25 Aralık 2026 · M4c-06, M4c-07 · T03, T09, T13, T37, T44, T45. [Karar 0015](../../../decisions/0015-staff-platform.md) uyarınca [yerel giriş](../../../../scripts/staff/app.js) ve [kurumsal giriş](../../../../staff/portal.js) aynı [menüyü](../../../../staff/shell.js), [görevleri](../../../../staff/tasks.js) ve [editörü](../../../../staff/editor.js) kullanır. [Rapor](../../../../src/staff/report.ts) başarısız ve iptal edilen işleri aynı sorguda sayar. [Uygulama durumu](../../../../src/staff/work.ts) yapılandırmadaki etkinliği, duraklatmayı ve anahtarları ayırır. Tam kimlikle arama, geçmiş, sonraki işlem, mikro birimden kayıpsız para gösterimi, filtre ve boş sonuçlar TR/EN olarak sunulur. Adres arama veya yeniden gönderim eklenmedi.

macOS arm64, Node 22.23.1, PostgreSQL 16, Brave ve Playwright ile [yerel görevler](../../../../scripts/staff-check.mjs), [konsol ve OIDC](../../../../scripts/portal-check.mjs), [rapor](../../../../test/staff.test.ts) ve [Amazon denemesi](../../../../scripts/amazon/check.mjs) sentetik olarak sınandı. 320, 390 ve 1440 pikselde menü, klavye, yanlış kimlik, gecikmiş yanıt, iptal, duraklatma ve şablon işlemlerinin ilgili akışlarını kontrol et. `pnpm test:portal` konsolda gönderilen mesajı aynı kapsamdaki destek oturumunda bulur. Yeni ekranların gerçek kullanıcı ve saha performansı ölçümleri açık. Geri dönüşte uyumlu uygulama ve tüm arayüz dosyalarını birlikte geri al. Veritabanı geçişi yok.

25 Aralık · Ortak arayüz sonrası `pnpm bench:portal` sentetik 10.000 kişilik dizinde 1.000 liste isteği için 15,41 ms p95, eşitlemede toplu çıkarma için 84,17 ms ölçtü. Tarayıcı ve ağ süreleri hariçtir.

**25 December 2026 · M4c-07** · Keep an existing demo running when a local port is occupied and use the actual loopback callback.

[Tarayıcı provası](../../../../scripts/portal-check.mjs) kimlik sağlayıcısının kullandığı portu özellikle seçerek ikinci denemenin farklı bir yerel portta giriş, onay ve teslimat takibini tamamladığını denetler. 3143 doluyken ilk başlatma durdu. Yeni akış çalışan sunucuyu korur ve gerçek adresleri bildirir. [Ayrı tarayıcı profili](../../../runbooks/staff.md#yalıtılmış-panel-denemesi) kullanın. Özel portalın sabit HTTPS adresi ve AWS ortamı etkilenmez. Geri dönüşte önceki başlatıcı için iki varsayılan portun da boş olması gerekir.

## Ürün ve görev ekranları · 25 Aralık 2026

M4c-06, M4c-07 · T03, T09, T13, T37, T41–45. [Portal](../../../../staff/portal.js) girişte kapsam seçer, [menü](../../../../staff/shell.js) yöneticinin görevlerini tek yerde gösterir. [Stiller](../../../../staff/portal.css) dar ekranda açık menü düğmesi ve dikey kütüphane kullanır. [Şablon ekranı](../../../../staff/editor.js) ürün, gönderen, sürüm, etkin dil izni ve katalog markasını eşler. [Yetkili bağdaştırıcı](../../../../src/staff/work.ts) tam sahipliği döndürür. [Görevler](../../../../staff/tasks.js) bekleyen işlerin durum ve yaşını, olay zamanlarını ve para birimi bazlı mutabakatı gösterir. [Rapor](../../../../src/staff/report.ts) finans için ileti sorgularını çalıştırmaz.

[Tarayıcı provası](../../../../scripts/portal-check.mjs) yönetici daveti ve ataması, rol talebi, kesilen işlem, uygulama geçişi ve farklı ürünlerin önizlemelerini sınar. [Ortak ekran provası](../../../../scripts/staff-check.mjs) yerel profil, klavye, şablon sürümleri ve CSV tutarlarını doğrular. `pnpm test:portal` ve `pnpm test:staff` için macOS arm64, Brave, Playwright ve geçici PostgreSQL 16 kullanıldı. Sentetik hesaplar ve çevrimdışı teslimat. Bağımsız kullanılabilirlik, yardımcı cihaz ve saha ölçümü açık. Geri dönüşte yazmayı durdur, [002 uyumluluğunu](../../../engineering/delivery.md#staff-schema-002) koruyan sunucu ve arayüz paketini birlikte kullan.

**25 Aralık 2026 · M4c-06, M4c-07 · T44–45.** Yeni yönetici görünümünde `pnpm bench:portal` ile 10.000 kişi ve 20 eşzamanlı oturumda 1.000 okumanın p95 süresi 14,45 ms, toplu ayrılma 78,63 ms. `pnpm bench:browser` ile tek kapsamlı yönetici başlangıcı ve dil değiştirme, Türkçe ve İngilizce, soğuk ve tekrar yükleme, 390/768/1440 piksel, her grupta 30 örnek. 360 yüklemede grup p75 LCP aralığı 684–696 ms, en yüksek p75 düzen kayması 0,00284 altında ve etkileşim süresi 16 ms. Bu yalnız tarayıcı laboratuvarı ölçümüdür. Ürün seçimi, gerçek kimlik sağlayıcısı ve gerçek kullanıcı etkileşimleri bu sürelerin dışındadır.

**M4c-06, M4c-07 · PR 4.** [Güncel tarayıcı ölçümü](../04d-application-access/pr4-review.md) mobil bölüm değiştirmeyi ve ayar sihirbazını da içerir.
