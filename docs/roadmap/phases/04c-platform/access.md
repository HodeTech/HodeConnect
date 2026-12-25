# M4c-03…05 · Kimlik, erişim ve denetim

24 Aralık 2026 · Backend, kimlik ve güvenlik · [Yerel karar 0015](../../../decisions/0015-staff-platform.md) · T05, T09, T12, T41–T43. Aşağıdaki süreler başlangıç hedefidir. [Yerel panel](../../../runbooks/staff.md) davranışı değişmez.

## M4c-03 · Çalışanın yaşam döngüsü

**Veri modeli.** Her ortamda ayrı PostgreSQL şeması ve kısıtlı erişim rolü kullan. Sıralı yeni geçişler, ters yetki testleri ve indeks planını uygulama kaydına ekle. [Mevcut şemayı](../../../../db/010.sql) ve teslimat rollerini yerinde değiştirme. Kimlik sağlayıcıdan gelen veriyi yetki kararından ayır.

| Kayıt | Kalıcı kural |
| --- | --- |
| Kişi ve kimlik bağı | Değişmez iç kimlik. Sağlayıcı ve özne çifti (`iss`, `sub`) benzersizdir. Görünen ad veya değişen e-posta eski yetkiyi bağlamaz. İkinci sağlayıcıya geçiş ayrı onaylı eşleştirme gerektirir. |
| Üyelik | Kişi başına tam kurum/proje/uygulama/ortam kapsamı, rol, başlangıç, isteğe bağlı bitiş, durum, revizyon ve yetki sürümü. Aynı kapsamda tek etkin rol. Üyelik yoksa erişim yok. |
| Davet ve onay | Kapsam, adayın doğrulanacak kurum kimliği, rol, gerekçe, isteyen, onaylayan, son tarih ve durum. Aynı açık talep tekilleşir. İzin veya kapsam değişirse önceki onay geçersizdir. |
| Oturum ve eylem | Oturumun yalnız özeti, kişi ve kapsam, yetki sürümü, doğrulama ve bitiş zamanları, iptal nedeni. Eylemde işlem kimliği, hedef ve beklenen sürüm için benzersizlik sağla. |

1. **İlk kurulum.** Kapsamı ve süresi kısıtlı tek kullanımlık kurulum işlemiyle iki ayrı yönetici ve isteğe bağlı bir onaycı eşlenir. Bu kimlikler önceden doğrulanmış ve birbirinden farklı olmalıdır. Bağımsız MFA ve yedek yönetici doğrulandıktan sonra kurulumu mühürle. Tekrar başlatma yeni yönetici üretmez. Demo hesaplarını, oturumlarını ve TOTP tohumlarını taşıma.
2. **Davet.** Dizin yöneticisi kurum dizininden bir kişi seçer. Bir iş kaydı, kapsam, rol ve süre belirler. Yönetici doğrudan erişim verebilir veya davet oluşturabilir. Davet adayın bir sonraki kurumsal girişinde görünür. Kişi kapsamı görüp kabul eder veya reddeder. HodeConnect’in e-posta teslimine bağımlılık yoktur. Dizin eşlemesi kanıtlanamıyorsa dışarıdan yazılan e-posta adresine hak verme. Davet 24 saatte sona erer. İptal, yeniden düzenleme ve eşzamanlı kabul işlemlerinde en çok bir geçerli üyelik oluşur.
3. **Değişiklik.** Yetki genişlemesi için önceki ve yeni hakları göster. Daraltma ve askıya alma hemen uygulanır. Yönetici atamalarında tek işlemde rolü değiştir ve eski oturumları sonlandır. Çalışan kendi rolünü değiştirmeyi isterse eski rolü karara kadar koru. Yönetici veya onaycı kararı süreyi uzatamaz. Son etkin yöneticinin kaldırılmasını işlem içinde önle. Acil işten ayrılmada kimliği hemen engelle, ilgili kapsamı yönetim değişikliklerine kapat ve bağımsız kurtarmayı çağır.
4. **Ayrılma.** Dizin yöneticisi yalnız kendi kapsamındaki üyeliği sonlandırır. Hesap genelinde askıya alma kurumsal kimlik sorumlusuna aittir. Aynı olayın her ortamda işlendiğine dair ayrı onay al. İlgili davetler, bekleyen onaylar ve oturumlar da iptal edilir. Yeniden katılımda önceki hakları canlandırma. Silme talebinde kişisel alanları [M0-03](../00-scope/README.md) saklama kararına göre kaldır, denetim zincirini takma kimlikle koru.

## M4c-04 · Oturum

- Sunucu tarafında bakımı süren bir [OpenID Connect](https://openid.net/specs/openid-connect-core-1_0.html) istemcisiyle yetkilendirme kodu ve [PKCE S256](https://www.rfc-editor.org/rfc/rfc9700.html) kullan. Kayıtlı dönüş adresi ve sağlayıcı sabittir. İmza, yayıncı, hedef, zaman, `state` ve `nonce` doğrulanmadan oturum başlatma. İstek hedefi yalnız izinli panel sayfasına döner.
- Kurumsal MFA’da öncelik kullanıcı doğrulamalı geçiş anahtarı veya güvenlik anahtarıdır. Sağlayıcının doğrulama düzeyini ve zamanını hangi kanıtla ilettiğini [NIST kimlik rehberi](https://pages.nist.gov/800-63-4/sp800-63b.html) doğrultusunda test et. Güvenlik ayarı, onay, hak değişimi ve kritik komut için son beş dakikada güçlü doğrulama iste. Kaybolan faktörü sağlayıcının bağımsız süreciyle kurtar. Önceki oturumları kapat. Panelden MFA atlatma veya geçici parola üretme yolu yoktur.
- Tarayıcıya yalnız rastgele, sunucudan iptal edilebilir `__Host-` oturum çerezi ver. `Secure`, `HttpOnly`, `Path=/`, `SameSite=Lax`, değişikliklerde aynı köken ve CSRF doğrulaması, kişisel yanıtlarda `no-store` uygula. Sağlayıcı belirteçlerini, posta adresini ve işlem sırlarını URL, tarayıcı deposu veya telemetriye koyma. Giriş, kapsam ve yetki değişiminde oturum kimliğini yenile. [Oturum rehberi](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Hareketsizlik sınırı 15 dakika, mutlak sınır 8 saat ve her zaman üyeliğin kalan süresiyle sınırlı. Arka plandaki yenilemeler süreyi uzatmaz. Kullanıcı kendi oturumlarını görür, tekini veya tümünü kapatır. Ortak depoya yapılan iptalden sonraki ilk istek, hangi sunucuya giderse gitsin reddedilir.
- Kurumsal hesap kapatma için sağlayıcının doğrulanmış yaşam döngüsü sinyalini ve periyodik mutabakatı test et. [Sunucudan çıkış bildirimi](https://openid.net/specs/openid-connect-backchannel-1_0.html) tek başına personelin işten ayrıldığını kanıtlamaz. Dizin tazeliği 60 saniyeyi aşarsa yeni erişimi ve korumalı işlemleri durdur. Giriş denemelerini sunucular arasında sınırla. Hatalar hesap varlığını açıklamaz.

## M4c-05 · İzinler ve kesin sonuç

[Mevcut rol ayrımını](../../../../scripts/staff/backend.ts) genişlet. Her istekte ve etkili yazmadan hemen önce sunucuda kişiyi, süreyi, rolü, tam kapsamı ve revizyonu doğrula. Yetki denetimi ve yazma aynı veritabanındaysa güncel üyelik sürümünü işlem bitene kadar kilitle. Ayrı servise giden işlemi yetki sürümü ve hedefle bağla. İptalden önce kabul edilen işlemlerin sonucunu ayrıca uzlaştır. İstemcide görünmeyen bir menü yetki kontrolü sayılmaz.

| Rol | Yetki | Sınır |
| --- | --- | --- |
| Destek | Tam mesaj kimliğiyle maskeli olay çizelgesi | Adres, içerik, alıcı araması ve toplu dışa aktarma kapalı |
| Finans | Toplu maliyet, dönem ve para birimi karşılaştırması | Mesaj ve personel ayrıntısı kapalı |
| Operasyon | Rapor, maskeli durum, kapsamı duraklatma ve adlandırılmış uygulama anahtarını iptal | Yeniden açma, yeni anahtar verme ve gönderim kapalı |
| Editör | Geliştirme ortamında sentetik önizleme ve sürüm işlemleri | [Geliştirme ve sink koşulu](../../../../src/access/registry.ts) korunur. Test veya üretim şablonlarına yazamaz. |
| Yönetici | Üyeler, davetler, doğrudan atama, iptal, talepler, geçmiş, operasyon, destek, finans ve izinli editör görevleri | Kendine yetki, teslimat içeriği ve altyapı yönetimi kapalı |
| Bağımsız onaylayan | Kendi kapsamındaki başka kişinin talebini inceleme ve karar | Talebi başlatan veya hedef kişi onaylayamaz. Karar verene hedef rol verilmez. |

**İşlem sözleşmesi.** Personel için ayrı ve sürümlü özel OpenAPI tanımı oluştur. Kendi profilim, oturumlar, kapsamlar, üyeler, davetler, onaylar, geçmiş ve işlem sonucu sorgularını örneklendir. Salt okuma için kapsamlı imleç, yazma için işlem anahtarı ve beklenen sürüm kullan. Aynı anahtarla farklı içerik reddedilir. Eşzamanlı kararlar tek kazananla sonuçlanır. Bekleyen onayda isteyenin ve onaylayanın güncel haklarını yeniden denetle. Sonuçlar arasında `401`, `403`, `409`, `412`, `429` ve geçici kullanılamama için ayrı örnekler ver.

**Denetim.** Kimlik değişikliği ve denetim olayı aynı veritabanı işleminde kaydedilir. Dış servisteki işlemden önce kalıcı niyet, sonra doğrulanmış sonuç yazılır. Her olayda kişi, etkili rol, kapsam, hedefin güvenli kimliği, önceki/yeni revizyon, gerekçe kodu, işlem kimliği ve UTC zamanı bulunur. Bağımsız, yalnız eklenebilir arşiv ve birikme alarmı kur. Niyet kaydı başarısızsa işlem başlamaz. Sonuç belirsizse ilgili yazmaları durdur, aynı işlem kimliğiyle araştır ve onaylı kayda göre uzlaştır. Otomatik tekrar yoktur. Acil erişim iptali denetim kesintisi yüzünden gecikirse bağımsız operatör yoluyla panel erişimini kapat ve işlemi ayrı olay kaydına bağla.

**Kurtarma.** [Özel komutlar](../../../runbooks/access.md) erişilebilir kalır. Kimlik servisi veya panel kesintisinde hızlı durdurma yeteneğini bağımsız dene. Yetki deposu geri yüklendiğinde tüm eski oturumları ve açık davetleri geçersiz kıl. Güncel iptalleri bağımsız kaynaktan karşılaştırmadan erişimi açma. [Kabul deneyleri](../../acceptance.md#m4c-plan).

## Yerel uygulama · M4c-03, M4c-04, M4c-05

24 Aralık 2026 · Backend ve platform · T05, T09, T12, T41…43. [Şema](../../../../db/staff/001.sql), [roller](../../../../db/staff/roles.sql), [eşitleyici](../../../../src/staff/sync.ts), [oturum](../../../../src/staff/session.ts), [OIDC](../../../../src/staff/oidc.ts), [üyelik](../../../../src/staff/directory.ts), [yetki ve işlem](../../../../src/staff/service.ts), [HTTPS](../../../../src/staff/http.ts) ve [denetim aktarımı](../../../../src/staff/archive.ts) ayrı personel süreçleridir. Eski demo ve Amazon başlatıcısı ortak [raporları](../../../../src/staff/report.ts) ve [işlemleri](../../../../src/staff/work.ts) kullanır. Ürün API’si ve mevcut veritabanı geçişleri değişmez.

[İşletim rehberi](../../../runbooks/staff.md) ve [özel sözleşme](../../../../contracts/staff.openapi.json) geçerlidir. [PostgreSQL deneyi](../../../../test/identity.test.ts) iki ayrı havuz ve sunucu nesnesiyle ilk kurulum, imzalı yanıt, PKCE, düşük doğrulama düzeyi, yinelenen dönüş, rol ve davet yarışı, kapatma ve yeniden katılma, gecikmiş eşitleme, kesilen işlem, uzlaştırma ve arşiv kesintisini sınar. macOS arm64, Node 22, PostgreSQL 16, `pnpm build && node scripts/local.mjs platform`. OIDC taşıması testte sentetiktir. Gerçek WebAuthn, kurumsal tam yansıtma, korunan arşiv, ağ ve veri sahibi onayı açık. Geri dönüşte paneli kapat, [kurtarma kilidini](../../../../db/staff/recover.sql) koru, kuyruk ve denetim geçmişini silme.

**24 December 2026 · M4c-05** · First review of 1828464 covered recovery sync, bulk revocation, canonical operation details, pre-dispatch denial, editor readiness, invoice fallback and canary feedback.

**24 December 2026 · M4c-05** · Second review of 3c81f22 bound archival to the installation, restricted sync grants, invalidated obsolete selection sessions and aligned private OpenAPI examples.

M4c-05 · An interrupted read releases database locks before the remote call. A second authorization on completion rejects its stale result. Tested concurrent suspension with a deferred lookup. The editor checks the exact certificate used by its transport.

## Yönetici ve onaycı · 25 Aralık 2026

M4c-03, M4c-05 · T05, T09, T41–43. [Yetki matrisi](../../../../src/platform/plan.ts) ve [dizin işlemleri](../../../../src/staff/directory.ts) tek etkin üyeliğe dayanır. [Personel sunucusu](../../../../src/staff/service.ts) atamayı hemen uygular. Çalışanın `requestRole` talebinde yalnız görev rolleri arasındaki geçiş mümkündür. Karar eski rol, süre ve revizyonla bağlıdır. Askıya alma, dizinden kayıp ve ayrılma ilişkili isteklerle oturumları kapatır. [Kullanıcı adımları](../../../runbooks/staff.md#kullanıcı-ve-davet-yönetimi) ve [sözleşme](../../../../contracts/staff.openapi.json) güncellendi.

[Kimlik deneyi](../../../../test/identity.test.ts) doğrudan atama, daveti reddetme ve iptal, talebi geri çekme, bağımsız ret, yönetici onayı, sabit bitiş ve eski oturum kaybını doğrular. [Rol testleri](../../../../test/platform.test.ts) kapsam ve ortamı sınar. macOS arm64, PostgreSQL 16, Node 22, `pnpm verify`. Bağımsız kurum rol incelemesi ve gerçek dizin kanıtı açık. Geri dönüşte paneli kilitle ve [002 prosedürünü](../../../engineering/delivery.md#staff-schema-002) izle.
