# Giriş kodu · S01

**v2 bağlantısı.** Uygulama [kendi metnini](v2.md#şablonsuz-gönderim-ve-takip) veya [yönetilen şablonu](template-library.md#v2-şablon-yönetimi) seçebilir. Kimlik iletileri için `identity` sınıfına izinli profili seçin. Yalnız hedefe gönderin. Kopya eklemeyin. `expiresAt` değerini ürünün doğrulama süresini aşmayacak kesin UTC zamanı olarak belirtin. Kodun üretimi, doğrulanması, süresi ve iptali uygulamaya aittir. Kodu etiketlere, referansa, günlük kayıtlarına veya izlere eklemeyin.

## REST v1 örneği

**Ne zaman kullanılır?** Kullanıcının başlattığı giriş için tek kullanımlık kod göndermek gerektiğinde. Parola sıfırlama, hesap kurtarma, cihaz eşleştirme ve davet farklı amaçlardır. [Yeni sözleşme iste](onboarding.md).

| İşlev | Bağlantı |
| --- | --- |
| Üretici | Kimlik servisinin kendi kapsamı, `messages.write`. Sadece `accounts` profili. |
| Şablon | [sign-in-code v1](../../contracts/examples/sign-in.json), `tr-TR` veya `en-US`. `code` altı rakamdan oluşan metin, `validMinutes` 1–10. |
| Okuyucu | Ayrı `events.read` yetkisi. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili ayrı durum okuyucusu. |

1. Ürün kimlik isteğini yetkilendirir, kötüye kullanım sınırlarını uygular ve tek kullanımlık bir doğrulama kaydı açar. Gerçek kodun üretimi ve doğrulaması ürüne aittir. HodeConnect hiçbir kullanıcıya oturum açma yetkisi vermez.
2. Aynı işlemde korumalı bir çıkış kaydı ve rastgele tekrar anahtarı sakla. `expiresAt` ürünün ilk oluşturma anına bağlıdır. Tekrar denemede süreyi uzatma. `reference` yalnız opak bir korelasyon kimliği taşır. Zamanlama, `labels`, kopya, yanıt profili ve özel konu gönderme. `expiresAt` kodun ürün tarafındaki bitişini veya kabulden itibaren `validMinutes` süresini aşamaz. Kayıp yanıtta [sonuç arama kurallarını](operations.md) uygula.
3. Başarılı 202 sonucunu kimlik kaydıyla ilişkilendir. Ürünün herkese açık yanıtı hesap varlığını ve engelleri açıklamamalı. Teslim edilmiş veya okunmuş bir e-posta kodun doğrulandığı anlamına gelmez.
4. Süre bitmeden güvenli bir tekrar için yeterli zaman kalmadıysa işlemi sonlandır. `unknown` halinde aynı işi ikinci bir sağlayıcıya verme. Kullanıcı yeni bir kod istediğinde eski kodu üründe geçersiz kıl ve yeni iş kimliği üret.

**Doğrulama.** [Sentetik katalogda](email.md) `node scripts/example.mjs sign-in` ile aynı kimliği ve `delivered` olayını doğrula. Ek olarak geçersiz süre, eksik yetki, sayısal kod, eski anahtar, kesinti ve yoğunluk testleri gerekir. Üretimden dönüşte önce eski doğrulama kayıtlarını güvenli şekilde kapat. Uyumlu HodeConnect sürümü yoksa yeni talepleri beklet ve bağımsız kanaldan operasyon ekibine bildir. Süresi geçmiş kodu tekrar gönderme.

[Şablon gövdesi](template-library.md) yalnız `{{code}}` belirtecini kullanır. Başında sıfır olan kodla her iki dili doğrula. Kodun süre sınırı ve tek kullanımlık olması ürünün sorumluluğundadır. Kodları önizlemeye, günlüklere, etiketlere veya destek ekranına taşıma. Ürün kabulünde eski kodun reddini, geç teslimi, bağımsız alarmı ve hedef yükü ayrıca sına.

[Bağlantı adımları](README.md) · [Olaylar](events.md)
