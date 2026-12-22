# Abonelik yenileme · S02

**Aday** Ürünün faturalama servisi. **Durum** Yerel örnek. Genel örnek M4 için değerlendirilebilir. [Relavium Portal](relavium.md) beklenen USD tutarını zorunlu tutar. Mevcut v2 bunu kabul etmez. M6-06 için hazırlanan v3 taslağı kullanıma açılmadı. Ödeme sağlayıcısının aynı bildirimi göndermediği kanıtlanmadan etkinleştirme.

- Ayrı `billing` kaydına `messages.write` ve planlayıcıya `messages.cancel` tanımla. Sonuçları `events.read` yetkili [ayrı tüketici](events.md) okusun. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili durum okuyucusunu kullan.
- [renewal-reminder v2](../../contracts/examples/renewal.json) için `plan` güvenilir katalog etiketi, `renewalDate` kullanıcının doğru yerel takvim tarihi, `accountPage` sabit `billing` değeridir. HTTPS kaynağını yönetici belirler. Destek adresi kayıtlıysa `replyTo=support` kullanılabilir. Kart bilgisi, ödeme bağlantısı ve fatura içeriği ekleme.
- Ürünün değişmez yenileme olayı başına tek anahtar üret. `sendAt` ve `expiresAt` alanlarını UTC olarak sakla. 202 sonrasında kimliği abonelik olayıyla ilişkilendir. Gönderim anında uygunluğun yeniden doğrulanması gerekiyorsa zamanlamayı ürün içinde yap.
- Plan değişirse eski mesaja gövdesiz `POST /v1/messages/{messageId}/cancel` uygula. 200 tekrarlanabilir. 409 alınırsa ileti daha önce aktarılmış olabilir. Son durumu incele, yanlışlıkla ikinci bir hatırlatma üretme. Kullanıcı hesabına girişte güncel abonelik bilgilerini göster.

**Doğrulama.** `node scripts/example.mjs renewal` güncel zamanla bir dakika ileriye planlar ve ardından iptal eder. Örnekte beklenen son olay `cancelled`. İşçi testleri ayrıca planlanan anda doğru kökten `/billing` üretildiğini doğrular. Canlı geçiş öncesi saat dilimi değişimi, yinelenen ödeme olayı, destek adresi, erken iptal ve geç iptal doğrulanır.

**Geri dönüş.** Yeni planları durdur. Bekleyen kimlikleri iptal et veya uzlaştır. Yalnızca gereksinimleri karşılayan onaylı bir HodeConnect sürümüyle devam et. Relavium için tutarı kaldırarak v2’ye dönme.

[Entegrasyonlar](README.md)
