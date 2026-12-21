# İzleme bildirimi · S03

**Aday** UptimeFinch bildirim servisi. **Durum** Yerel örnek. HodeMail’i izleyen tek alarm kanalı HodeMail üzerinden çalışmamalı.

Abonelik kararları ve durum yayını UptimeFinch’e aittir. [Relavium Portal](relavium.md) ile alıcı listesi, uygulama anahtarı veya olay konumu paylaşma. S03 örneği genel durum sayfası bildirimlerini tek başına doğrulamaz.

1. `notifier` servisine `alerts` profili ve `messages.write` tanımla. Her alıcı için ilgili aboneliği ve tercihleri ürün kontrol eder. Bir durum geçişi ve alıcı için bir iş anahtarı sakla. Aynı olayın farklı geçişlerinde farklı anahtar kullan.
2. [monitor-change v1](../../contracts/examples/incident.json) içinde `monitor` güvenli görünen etikettir. `state` alanına `down`, `degraded` veya `recovered` gönder. `incidentId` opak olmalıdır. Tam URL, yetkilendirme başlığı, yanıt gövdesi veya hata yığını gönderme.
3. Ürün art arda gelen aynı durumları birleştirir ve geçiş sırasını tutar. En fazla 15 dakikalık geçerlilik tanımla. `sendAt` yasaktır. Bir iyileşme halinde önceki bekleyen mesaj gerekiyorsa ayrı iptal yetkisiyle iptal edilebilir. Aktarılmış e-postaların geliş sırası garanti edilmez.
4. [Olay tüketicisi](events.md) mesaj sürümlerini izler. Farklı mesajların sürüm sayıları bir olayın iş sırasını göstermez. Hizmet kesintisi, 429, 503 veya geç kalmış mesajda bağımsız olay kanalını kullan. HodeMail hataları sınırsız e-posta döngüsü başlatmamalı.

**Doğrulama.** `node scripts/example.mjs incident` ile sentetik teslimatı sınayabilirsin. Gerçek entegrasyonda hızlı durum değişimini, tekilleştirmeyi, eski bildirimin süresini ve ikincil alarm kanalını ayrıca doğrula. Geri dönüşte yeni olayların sahipliğini tek kanala taşı.

[Entegrasyonlar](README.md)
