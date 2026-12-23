# Giriş kodu · S01

**Aday** Relavium kimlik sunucusu. **Durum** Yerel örnek. [M4-05](../roadmap/phases/04-rollout/README.md) öncesi gerçek giriş trafiği açılmaz.

| İşlev | Bağlantı |
| --- | --- |
| Üretici | `hodetech/relavium/identity/development`, `messages.write`. Sadece `accounts` profili. |
| Şablon | [sign-in-code v1](../../contracts/examples/sign-in.json), `tr-TR` veya `en-US`. `code` altı rakamdan oluşan metin, `validMinutes` 1–10. |
| Okuyucu | Ayrı `events.read` yetkisi. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili ayrı durum okuyucusu. |

1. Ürün kimlik isteğini yetkilendirir, kötüye kullanım sınırlarını uygular ve tek kullanımlık bir doğrulama kaydı açar. Gerçek kodun üretimi ve doğrulaması ürüne aittir. HodeConnect hiçbir kullanıcıya oturum açma yetkisi vermez.
2. Aynı işlemde korumalı bir çıkış kaydı ve rastgele tekrar anahtarı sakla. `expiresAt` ürünün ilk oluşturma anına bağlıdır. Tekrar denemede süreyi uzatma. `reference` yalnız opak bir korelasyon kimliği taşır. Zamanlama ve özel konu gönderme.
3. Başarılı 202 sonucunu kimlik kaydıyla ilişkilendir. Ürünün herkese açık yanıtı hesap varlığını ve engelleri açıklamamalı. Teslim edilmiş veya okunmuş bir e-posta kodun doğrulandığı anlamına gelmez.
4. Süre bitmeden güvenli bir tekrar için yeterli zaman kalmadıysa işlemi sonlandır. `unknown` halinde aynı işi ikinci bir sağlayıcıya verme. Kullanıcı yeni bir kod istediğinde eski kodu üründe geçersiz kıl ve yeni iş kimliği üret.

**Doğrulama.** `node scripts/example.mjs sign-in` ile aynı kimliği ve `delivered` olayını doğrula. Ek olarak geçersiz süre, eksik yetki, sayısal kod, eski anahtar, kesinti ve yoğunluk testleri gerekir. Üretimden dönüşte önce eski doğrulama kayıtlarını güvenli şekilde kapat. Uyumlu HodeConnect sürümü yoksa yeni talepleri beklet ve bağımsız kanaldan operasyon ekibine bildir. Süresi geçmiş kodu tekrar gönderme.

[Relavium gereksinimleri](relavium.md) beş dakikalık süreyi ve CLI uyarısını içeren yeni bir giriş metni, ayrı kurtarma kodu ve iki farklı cihaz bildirimi gerektirir. Mevcut v1 yalnızca giriş alanlarını karşılar.

[Bağlantı adımları](README.md) · [Olaylar](events.md)

[M4-05 provası](../../test/rollout.test.ts) iki dilde sentetik yük ve aynı niyetle tekrarı ölçer. Önceki kodun ürün tarafında gerçekten geçersiz kılındığı, bağımsız alarm ve hedef yük ayrıca kanıtlanmalı. Pilot üretim rotası giriş kodu kabul etmez.
