# Entegrasyon teslim formu ve rehber şablonu

## Ürün deposuna kopyalanacak teslim formu

[Başlangıç rehberi](product.md) · [Ağ ve kimlik](network.md) · [İşletim kararı](onboarding.md)

Bu bölümü üründeki entegrasyon belgesine kopyala. Her ortam için ayrı doldur. Eksik bilgileri **bekliyor** olarak bırak ve sorumluyu yaz. Bir testin yanına yalnız gerçekten çalıştırılmış komutu, sonucu ve tarihini koy. Özel ağ değerleri ve canlı kimlikler için erişimi kısıtlı kaydın referansını kullan. IP, kişisel adres, anahtar, parola, üretim isteği veya ham tanı çıktısı ekleme.

### Kimlik ve sorumluluk

| Alan | Ürünün yanıtı |
| --- | --- |
| Ürün, depo, iş kaydı, ürün sorumlusu ve operasyon kanalı | … |
| Beklenen kapsam, ortam ve dağıtım birimi | … |
| Ürün kodu, HodeConnect ve OpenAPI sürümleri, doğrulama tarihi | … |
| API kökeni ayarı, özel DNS ve ağ teslim kaydının referansı | … |
| Ürün eşinin sahibi, tünel ve izinli rota teyidi | … |
| Güven paketi sürümü, kimlik dosyası ayar isimleri, yenileme ve iptal sorumlusu | … |
| İşçi başına tek hak ve kullanım amacı, denetim tarihi | … |
| Beklenen iş ve alıcı hacmi, tepe hızı, bütçe sorumlusu, alarm eşikleri | … |

### Her iş akışı için çoğalt

| Karar | Ürünün yanıtı |
| --- | --- |
| Tetikleyici ve tekilleştirilen iş, mevcut gönderim yolu, yeni yolun bayrağı | … |
| Alıcının kaynağı, yetki ve tercih kontrolü, vazgeçme veya iptal kuralı | … |
| Gönderen profili, izinli adresi seçen kural, yanıt profili ve kopya izni | … |
| Şablon anahtarı, sözleşme sürümü, içerik kimliği ve sürümü, diller | … |
| Değişken → ürün kaynağı, tipi, sınırı ve veri sınıfı. Sentetik örneğe bağlantı | … |
| Son zamanın hesabı, varsa zamanlama, opak referans ve etiketler | … |
| Ürün işlemi ve kalıcı kayıt yeri, aynı anahtarın korunması, saklama ve silme | … |
| Zaman aşımı, deneme sınırı, belirsiz sonuç, iptal ve süre sonrası sorgu | … |
| Olay tüketicisi, imleç ve nesil kaydı, tekil eylem anahtarı, kurtarma sahibi | … |
| Takip göstergeleri, durdurma koşulu, mevcut mesajları uzlaştırma ve geri alma | … |

### Kanıt ve açılış kararı

| Aşama | Durum, tarih, sorumlu ve kanıt |
| --- | --- |
| Ürün deposunda gerçek adaptörle sentetik gönderim ve tekrar | Bekliyor |
| Yanlış ortam ve kimlik, şablon, son tarih, iptal ve kesinti testleri | Bekliyor |
| Olay tekrarı, eşzamanlı okuma, `410` ve yeni nesle dönüş | Bekliyor |
| Ürünün çalışma ağından DNS, mTLS, keşif ve hak başına panel denetimi | Bekliyor |
| Kimlik yenileme, iptal, durdurma ve geri dönüş provası | Bekliyor |
| Platformun sağlayıcı, izin, teslimat geri bildirimi ve kurtarma kabulü | Bekliyor |
| Kontrollü ilk akış, karar veren, açılış zamanı, izleme süresi ve geri alma sorumlusu | Kapalı |

**Teslim özeti** · Değişen dosyalar ve komutlar, doğrulanmış akışlar, kalan dış girdiler ve sorumluları, sonraki adım. Üretim kararı kaydedilene kadar gerçek gönderimi kapalı tut.

## Integration guide template

Create a sibling document named for the service, use case or provider. Remove these instructions in the completed guide.

1. **Ownership and state.** Give the phase and task ID, product owner role, environment, supported versions, data class, current evidence level and missing decisions.
2. **Provisioning.** Describe exact scope, origins, profile, verified sender, rights, secret distribution, allowlists and rotation. Include the least-privilege consumer separately.
3. **Wire mapping.** Map business trigger to template key, immutable version, variable types, locale, reference, time zone, maximum deadline and recipient restrictions. Link to a sanitized fixture and executable example. Document success, partial results and error envelopes.
4. **State and failure.** Document transaction ownership, stable key creation, timeout and retry policy, pause, cancellation, unknown handoff, recipient restrictions, cursor retention and replay. Specify who owns each side effect.
5. **Acceptance and rollout.** Give setup commands, synthetic verification, negative and isolation checks, capacity, operator metrics, known limits and expected output. Identify canary, independent rollback, compatibility window and release owner.
6. **Traceability.** Link implementation record, responsible phase, acceptance cases, contract, tests, operational procedure and subsequent change history. Update the [index](README.md).
