# Bir servisi durdurma ve anahtar iptali

**Kapsam** M2-01 ve M2-05, şema 014. Komutlar ayrı bir PostgreSQL hesabıyla çalışır. İşletim işlemlerini müşteri API’sine açmaz. Önce yetkili bir test ortamında dene. Komutun kullandığı uygulama kaydı, hizmetin etkin kaydıyla aynı olmalı.

## Hazırlık

1. [Kurulum](../pilot.md) adımlarını izle. [014.sql](../../db/014.sql) dahil tüm geçişler ve [özel mod rolleri](private.md) uygulanmış, tüm API ve işçi süreçleri güncellenmiş, ilgili servis en az bir kez başlatılmış olmalı. Eski sürümler kısıtlamayı uygulamaz.
2. Veritabanı sahibi, ayrı bir operatör hesabına bağlantı ve `public` şemasını kullanma izni verir. Hesap `NOINHERIT` olmalı. Başka bir role üye olmamalı ve tablo sahibi olmamalı. Yönetici, rol değiştirme, RLS atlama, şema oluşturma ve mesaj okuma yetkisi verme. Aşağıda örnek rol adı `hm_operator`. Kalıcı ortamda her operatör için ayrı oturum kimliği kullan.

[Operatör izinlerini](../../db/operator.sql) geçiş sahibi olarak yeniden uygula. Salt durum okumasıyla kapsamı doğrula. `pause` yalnız gönderimi duraklatır. `certificate` sertifikaya bağlı tüm oturumların sonraki isteklerini keser. `stop` bütün uygulama erişimini kalıcı kapatır. Teyit alınamazsa hemen bağımsız operatör yolundan kontrol et ve gerekirse ürün VPN erişimini ve sağlayıcı gönderim iznini kes. Kanıt alımı açık kalsın. [İşlem ve kurtarma](private.md) adımlarını izle.

3. Güvenilir bir operatör oturumuna sır yöneticisinden `HC_CONTROL_DB` ve korumalı kayıt dosyasının yolu `HC_REGISTRY` sağla. Uzak bağlantıda `sslmode=verify-full` ve güvenilir sunucu sertifikası kullan. Operatörün `HC_MASTER`, uygulama anahtarı veya AWS erişimine ihtiyacı yoktur. Operatör bağlantısını API ve işçi süreçlerine verme. `pnpm build` ardından proje kökünde çalış. Demo operatör bağlantısını dışarı açmaz. `pnpm test` ayrı rollerle işlemleri otomatik doğrular.

## Müdahale sırası

Aşağıdaki örnek yeni kurulmuş bir test servisi ve sırasıyla 0, 1, 2 revizyonlarını varsayar. **Örnekteki kapsamı yetkili test kaydınla değiştir. Her değişiklikten önce güncel revizyonu tekrar oku.** Olay numarası gerçek süreçte onaylı bir kayda işaret etmelidir. Araç kaydın içeriğini doğrulamaz.

```sh
scope='hodetech/sample/backend/development'
pnpm control status "$scope"
pnpm control pause "$scope" 0 INC-104
pnpm control status "$scope"
```

- `scope` ve `enabledInRegistry` değerlerini doğrula. `paused=true` ve beklenen revizyonu gör. Yeni iş 503 ve `Retry-After: 30` alır. Önceden kabul edilmiş aynı işi okuma, durum, olay takibi ve iptal çalışır. Süreler işlemeye devam eder. Önceden alınmış gönderim kararı hâlâ sağlayıcıya ulaşabilir.
- Sızıntıda önce servisi durdur. Etkilenen anahtarı güvenilir envanterle eşleştir. `keys[].id` ile iptal et. Token ya da depolanan doğrulayıcıyı argüman olarak kullanma. Emin değilsen servis duraklatılmış kalsın. Yalnız anahtar iptali, daha önce kabul edilmiş işleri iptal etmez.
- Aşağıdaki `KEY_ID` sadece durum çıktısındaki 64 karakterlik kimliktir. Yeni bir anahtar tanımlamak için kayıt dosyasını yetkili şekilde güncelle ve ilgili süreçleri yenile. **İptal kalıcıdır.** Aynı anahtarı başka kapsamda kullanma.

```sh
pnpm control revoke "$scope" 1 INC-104 "$KEY_ID"
pnpm control status "$scope"
```

Eski anahtarın geçerli biçimli isteklerde 401 aldığını ve yenisinin beklenen yetkileri gösterdiğini kontrol et. Bekleyen işleri gözden geçir, gereksizleri iptal et. Şüpheli girişimleri eski gönderim kimliğinden uzlaştır. Son on işlemde `actor`, `ticket`, `action`, `recorded` ve `revision` beklenen değerleri taşımalı. Operatör oturumu kapanmadan önce gizlilik kurallarına uygun olay kaydını güncelle.

## Yeniden açma

Olay sorumlusu kök nedeni, sağlayıcı durumunu, bütçeyi ve engel kayıtlarını doğrular. Ciddi olayda ikinci bir kişi yeniden açmayı onaylar. Yerel komut bu ikinci incelemeyi otomatik uygulamaz. Son revizyonu kontrol ederek yalnızca hedef servisi aç.

```sh
pnpm control resume "$scope" 2 OPS-105
pnpm control status "$scope"
```

`paused=false` durumu gönderim engelini kaldırır. `enabled=false` veya iptal edilmiş anahtarı değiştirmez. Süresi dolmamış eski işler devam edebilir. Etkilenen ve bağımsız bir serviste sentetik birer örnek ve olay akışını izle.

**Komut başarısızsa** önce `status` ile gerçek durumu belirle. Eski revizyon, yanlış rol, farklı kayıt dosyası, eksik geçiş veya kilit zaman aşımı olasıdır. Sonucu görmeden revizyon artırma. Kontrol veritabanına erişilemiyorsa [kurtarma talimatına](recovery.md) göre gönderim çıkışını altyapıdan kapat. Başarısız bir komutu durdurma kanıtı sayma.

## Bekleyen kanıt ve mutabakat

Veritabanı sahibi izole bir denetim oturumu için `NOINHERIT` özellikli, grup üyeliği ve yazma izni olmayan ayrı bir `hm_audit` hesabı hazırlayabilir. Kapsam ayarı bağlantı sahibi tarafından değiştirilebilir. Bu hesabı yalnızca yedekteki tüm kapsamlar için yetkili denetçiye, süreli ve kayıtlı olarak ver. Uygulamalara ve komut satırı operatörüne verme.

```sql
GRANT SELECT ON public.hm_review, public.hm_ledger TO hm_audit;
GRANT SELECT(scope,id,state,changed) ON public.hm_message TO hm_audit;
```

Denetçi onaylı `approved_scope` değişkenini `psql` oturumunda ayarlar. Çıktıyı korumalı olay kaydında tutar.

```sql
BEGIN READ ONLY;
SELECT set_config('hodeconnect.scope', :'approved_scope', true);
SELECT attempt, message_id, created, micros FROM public.hm_ledger
WHERE outcome IS NULL ORDER BY created, attempt LIMIT 100;
SELECT id, state, changed FROM public.hm_message
WHERE state IN ('unknown','submitted','delayed') ORDER BY changed, id LIMIT 100;
SELECT attempt, reason, recorded FROM public.hm_review ORDER BY recorded DESC LIMIT 100;
COMMIT;
```

Eksik kanıtta ilk girişimi, rotayı ve doğrulanmış geri bildirimi eşleştir. Çelişkiyi ve en eski açık kaydı nöbetçiye ilet. Mevcut adaptörler deneme kimliğiyle sağlayıcı sorgusunu desteklemiyor. Süre dolduğu için mali kaydı serbest bırakma, mesajı silme veya tekrar gönderme. Sağlayıcı kanıtı olmadan üst saklama sınırı ve istisna süreci için veri sahibinin M0 kararı gerekiyor. İnceleme bitince geçici erişimi kaldır.

A revoked credential can share a certificate with other live credentials. Inspect the separate certificate status and check each bound key before rotating the leaf.
