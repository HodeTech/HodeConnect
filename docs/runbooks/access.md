# Bir servisi durdurma ve anahtar iptali

**Kapsam** M2-01, sürüm 0.2.0. Komutlar ayrı bir PostgreSQL hesabıyla çalışır. İşletim işlemlerini müşteri API’sine açmaz. Önce yetkili bir test ortamında dene. Komutun kullandığı uygulama kaydı, hizmetin etkin kaydıyla aynı olmalı.

## Hazırlık

1. [Kurulum](../pilot.md) adımlarını izle. [002.sql](../../db/002.sql) geçişi uygulanmış, tüm API ve işçi süreçleri güncellenmiş, ilgili servis en az bir kez başlatılmış olmalı. Eski sürümler kısıtlamayı uygulamaz.
2. Veritabanı sahibi, ayrı bir operatör hesabına bağlantı ve `public` şemasını kullanma izni verir. Hesap tablo sahibi olamaz. Yönetici, rol değiştirme, RLS atlama, şema oluşturma ve mesaj okuma yetkisi verme. Aşağıda örnek rol adı `hm_operator`. Kalıcı ortamda her operatör için ayrı oturum kimliği kullan.

```sql
GRANT SELECT (scope) ON public.hm_stream TO hm_operator;
GRANT SELECT, INSERT (scope, revision, action, ticket, credential_id)
  ON public.hm_control TO hm_operator;
```

3. Güvenilir bir operatör oturumuna sır yöneticisinden `HM_CONTROL_DB` ve korumalı kayıt dosyasının yolu `HM_REGISTRY` sağla. Operatörün `HM_MASTER`, uygulama anahtarı veya AWS erişimine ihtiyacı yoktur. Operatör bağlantısını API ve işçi süreçlerine verme. `pnpm build` ardından proje kökünde çalış. Demo operatör bağlantısını dışarı açmaz. `pnpm test` ayrı rollerle işlemleri otomatik doğrular.

## Müdahale sırası

Aşağıdaki örnek yeni kurulmuş bir test servisi ve sırasıyla 0, 1, 2 revizyonlarını varsayar. **Her değişiklikten önce güncel revizyonu tekrar oku.** Olay numarası gerçek süreçte onaylı bir kayda işaret etmelidir. Araç kaydın içeriğini doğrulamaz.

```sh
scope='hodetech/relavium/identity/development'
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
