# Abonelik yenileme · S02

**v2 bağlantısı.** Tutar ve para birimi dahil iş verisini uygulama doğrular. [Hazır metin veya HTML](v2.md#şablonsuz-gönderim-ve-takip) kullanabilir veya [kendi şablonunuzu](template-library.md#v2-şablon-yönetimi) oluşturabilirsiniz. Ödeme bilgisini doğrulanmış ücret kaydından alın. Sınıfı, göndereni, yanıt profilini ve zamanlamayı keşiften kontrol edin. İş tutarını platformun gönderim maliyetiyle karıştırmayın. Plan değiştiğinde işlem anahtarıyla iptal sonucunu her alıcı için kontrol edin.

## REST v1 örneği

**Ne zaman kullanılır?** Bir abonelik yenilenmeden önce planı ve takvim tarihini hatırlatmak için. REST v1 içindeki şablon sürümü 2 tutar, makbuz, ek veya fatura alanı içermez. Tutar zorunluysa [yeni sözleşme iste](onboarding.md). Ödeme sisteminin aynı bildirimi göndermediğini teyit et.

- `billing` profili için gönderim işçisine `messages.write` ve planlayıcıya `messages.cancel` tanımla. Sonuçları `events.read` yetkili [ayrı tüketici](events.md) okusun. `410` sonrası uzlaştırma için aynı kapsamda `messages.read` yetkili durum okuyucusunu kullan.
- [renewal-reminder, şablon sürümü 2](../../contracts/examples/renewal.json) için `plan` güvenilir katalog etiketi, `renewalDate` kullanıcının doğru yerel takvim tarihi, `accountPage` sabit `billing` değeridir. HTTPS kaynağını yönetici belirler. Keşifte `replyProfiles` içinde `support` varsa `replyTo=support` kullanılabilir. Kart bilgisi, ödeme bağlantısı ve fatura içeriği ekleme.
- Ürünün değişmez yenileme olayı başına tek anahtar üret. `sendAt` ve `expiresAt` alanlarını UTC olarak sakla. `sendAt` isteğe bağlıdır. Kullanırsan en çok 7 gün ileriye planla. `expiresAt` gönderime hazır olma anından sonra ve bu andan en çok 24 saat ileride olmalı. Daha uzun vadeli işleri ürün takviminde tut. `labels.feature` varsa `subscription` kullan. `202` sonrasında kimliği abonelik olayıyla ilişkilendir. Gönderim anında uygunluğun yeniden doğrulanması gerekiyorsa zamanlamayı ürün içinde yap.
- Plan değişirse eski mesaja gövdesiz `POST /v1/messages/{messageId}/cancel` uygula. 200 tekrarlanabilir. 409 alınırsa ileti daha önce aktarılmış olabilir. Son durumu incele, yanlışlıkla ikinci bir hatırlatma üretme. Kullanıcı hesabına girişte güncel abonelik bilgilerini göster.

**Doğrulama.** [Sentetik katalogda](email.md) `node scripts/example.mjs renewal` güncel zamanla bir dakika ileriye planlar ve ardından iptal eder. Örnekte beklenen son olay `cancelled`. İşçi testleri ayrıca planlanan anda doğru kökten `/billing` üretildiğini doğrular. Canlı geçiş öncesi saat dilimi değişimi, yinelenen ödeme olayı, destek adresi, erken iptal ve geç iptal doğrulanır.

**Geri dönüş.** Yeni planları durdur. Bekleyen kimlikleri iptal et veya uzlaştır. Yalnızca gereksinimleri karşılayan onaylı bir HodeConnect sürümüyle devam et. Kabulü belirsiz işlemleri [hata yönetimi](operations.md) kurallarına göre uzlaştır. Tutar zorunluysa onu kaldırarak bu şablonun 2. sürümüne dönme.

[Standart](README.md) · [İki dilde içerik ve türetilen ödeme bağlantısı](template-library.md)
