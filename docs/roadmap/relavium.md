# Relavium Portal e-posta entegrasyonu

**22 Aralık 2026 · M0-01 · Çevrimdışı gereksinim incelemesi.** İnceleme tabanı HodeConnect 0.2.0, REST `/v1`. 0.3.0 çalışma kopyasında gönderim alanları da kontrol edildi. Portal’ın gerçek bağlantısı, onaylanmış göndericisi ve canlı trafiği yok. [Karar](../decisions/0002-product-templates.md) · [İnceleme kaydı](../roadmap/phases/00-scope/relavium.md) · [Kabul senaryoları](../roadmap/acceptance.md)

**26 Aralık 2026 · Uygulama notu.** Bu envanter tarihsel gereksinimleri içerir. Güncel bağlantı için [ürün bağımsız standardı](../integrations/README.md) ve [şablon oluşturma adımlarını](../integrations/template-library.md) kullan. Önerilen şemalar etkin gönderim izni vermez.

## Sorumluluklar

Portal iş olayını, üyeliği, ödeme sahibini, alıcıyı, dili, izni ve son geçerlilik anını belirler. HodeConnect onaylı şablonu oluşturur, gönderici yetkisini, kısıtları, kuyruğu, aktarımı ve teslimat kanıtını yönetir. Hesap, ödeme, destek ve kampanya kararları Portal’da kalır. HodeConnect’in teknik kuruluş kaydı müşteri çalışma alanına erişim vermez.

| Portal ihtiyacı | HodeConnect’in sağlayacağı yetenek ve mevcut sınır | Portal’ın doğrulayacağı sonuç |
| --- | --- | --- |
| P02-01/02 · Giriş | [S01](../integrations/identity.md) v1 alanları uyumlu. Metinde süre ve CLI ayrımı eksik. [M4-05](../roadmap/phases/04-rollout/README.md) giriş yükü ve kesinti koşullarını, [M6-01](../roadmap/phases/06-service-mail/README.md) yeni metni kapsar. | Kod üretimden itibaren beş dakika geçerli. Yenisi eskisini geçersiz kılar. Giriş kodu cihaz onaylamaz. |
| P02-01 · Kurtarma | M6-01 ayrı kod ve sonuç açıklaması sunar. Giriş şablonu kullanılmaz. | Doğrulama sonrası diğer oturumlar kapanır ve bağlı giriş yöntemleri kaldırılır. Teslimat tek başına kurtarma başlatmaz. |
| P02-03/04 · Cihazlar | M6-01 bağlantı ve bağlantı kesme için ayrı bildirimler ve sabit cihaz listesi hedefi sunar. | Her olay bir kez kaydedilir. Portal üyeliği yeniden denetler. Gecikmiş iletide bile güncel durum cihaz listesinde görülür. |
| P06-06/07, P07, P08 · İşlemsel iletiler | M6-02 makbuz, fatura, başarısız yenileme, iade, otomatik yükleme ve fiyat değişikliğini ayrı amaçlar olarak inceler. | Ödeme kuruluşunun zorunlu iletileriyle çakışmayı önler. Yetkili kullanıcı girişten sonra yalnızca ilgili belgeyi açar. Kart verisi, sözleşme, ek veya açık dosya adresi gönderilmez. |
| P07-03 · Yenileme | [S02](../integrations/billing.md) v2 tutar kabul etmiyor. M6-06 yeni sürüm ve yönetim hedefini doğrular. | Portal beklenen USD tutarını hesaplar. Plan, müşteri takvimindeki tarih ve abonelik yönetimi bağlantısı birlikte gösterilir. |
| P08-04/05 · Destek | [M8-01/02](../roadmap/phases/08-conversations/README.md) onaylı giden yanıtı ve doğrulanmış gelen iletiyi ayrı işler. `replyTo` yalnızca yanıt adresidir. | Portal müşteri ve Admin ekranlarında aynı talebi yönetir. Tekrarlanan olay yeni kayıt açmaz. Gönderen adresi kimlik kanıtı sayılmaz. İç notlar dışarı çıkmaz. |
| P09-02 · Kampanya | [M7-01/02/03](../roadmap/phases/07-campaigns/README.md) marka ve konuya özel izin, abonelikten çıkma, engelleme ve ayrı kapasite gerektirir. | Yalnızca e-posta dağıtımına açık kampanyalar geçerli izinle gönderilir. Portal içi ve listelenmeyen kampanyalar hariç tutulur. Dalga sırasında geri çekilen izin son aktarım öncesi yeniden denetlenir. |
| P11 ve P12 · Team ve Enterprise | M6-01 davet, yetki değişimi ve üyelik bitişini ayrı şablonlarla ele alır. Ödeme ve destek için ayrı yetkiler gerekir. | Davet ilk kuruluş ve alıcıyla sınırlıdır. İptal, süre aşımı veya rol değişiminde yeniden doğrulama yapılır. Yönetici, ödeme sorumlusu ve teknik kişi ayrı denetlenir. |
| P10 · Durum bildirimleri | [S03](../integrations/monitoring.md) UptimeFinch’in kendi `notifier` uygulamasına aittir. | Portal yayın yetkisini, aboneleri ve anahtarları devralmaz. Genel durum iletileri ayrıca doğrulanır. Kesinti bildirimi için bağımsız bir kanal korunur. |

## Şablonların kapsamı

[Çevrimdışı şema](../../contracts/proposals/relavium.yaml) yalnızca `sender` ve `template` alanlarını kapsar. Aşağıdaki sürümler yayın önerisidir. Bu tarihsel önerileri doğrudan istek olarak kullanmayın. Göndericiyi ve yayımlı şablonları [REST v2](../../contracts/v2.openapi.json) üzerinden keşfedin. Türkçe için `tr-TR`, İngilizce için `en-US` kullanılır. Eksik çeviride gönderim durur.

| Gönderici ve aday sürüm | Girdi ve içerik | Zaman ve hedef |
| --- | --- | --- |
| accounts · `sign-in-code` v2 | `code` baştaki sıfırları koruyan altı rakamlık metin, `validMinutes` 5. Süreyi ve CLI onayı için kullanılamayacağını açıkla. | Hemen. Son an kodun oluşturulduğu andan itibaren hesaplanır. |
| accounts · `recovery-code` v1 | Aynı alanlar, ayrı amaç ve ayrı konu. Kurtarmanın diğer oturumlara ve bağlı giriş yöntemlerine etkisini açıkla. | Hemen. Aynı beş dakikalık sınır. Portal kodu istenen işleme bağlar. Giriş ve kurtarma arasında kod taşınamaz. |
| accounts · `device-connected` ve `device-disconnected` v1 | Onaylı `label`, cihaz kimliğinin ilk 13 karakterinden türetilen büyük harfli `deviceRef` ve `accountPage=devices`. Tam kimlik, cihaz kanıtı, kod ve serbest bağlantı yasak. | Hemen. Oturum gerektiren cihaz listesi. Azami yaş ve yetkili hedef onaylanmadan açılmaz. |
| billing · `renewal-reminder` v3 | Güvenilir `plan`, yerel `renewalDate`, `accountPage=billing` ve zorunlu `expectedUsd`. | Vadesi geldiğinde gönder. Pilotun yedi günlük planlama ve vadeden itibaren 24 saatlik geçerlilik üst sınırlarını aşma. |

**Veri sınırı.** Şema yalnızca biçimi denetler. Cihaz adı ve plan için ürünün onayladığı görünen etiketleri kullan. Serbest kullanıcı metnini, ana makine adını veya adresi doğrudan aktarma. Konu ve önizleme alanlarına kod koyma. Bağlantıları sabit, doğrulanmış hedeflerden üret.

**Tutar önerisi.** `expectedUsd` için iki ondalık haneli metin örneği `"20.00"`. İngilizce gösterim 20.00 USD, Türkçe gösterim 20,00 USD. Sayısal JSON, bilimsel gösterim ve yerelleştirilmiş tutar girişi reddedilir. HodeConnect kur çevrimi, vergi hesabı veya yuvarlama yapmaz. Ölçek ve sınırlar Portal P00-06 ile kesinleşir. Etkinleştirmeden önce iki ekip de tutar biçimini ve kimlik doğrulama sonrası yönetim hedefini doğrular. Pilotun `/billing` yolu tek başına yeterli kanıt sağlamaz.

**Takvim.** Portal aylık yenilemeden üç gün, yıllık yenilemeden 30 ve yedi gün önce ayrı bildirimler planlar. Örneğin 30 Haziran için aylık bildirim 27 Haziran, yıllık bildirimler 31 Mayıs ve 23 Haziran tarihlerindedir. Takvimi Portal’da tut. İşlem anında üyeliği, tutarı ve çakışan zorunlu bildirimleri denetle. İptal veya iade incelemesinde bekleyen bildirimleri durdur. Eski gönderimi uzlaştırmadan aynı bildirim için yeni talep üretme.

## Bağlantı ve hata yönetimi

1. [Kurulum rehberindeki](../integrations/onboarding.md) `hodetech/relavium/identity/<ortam>` ve aday `hodetech/relavium/billing/<ortam>` uygulamalarını her ortam için ayrı değerlendir. Destek ve kampanya ayrı uygulama onayı bekler. Onaylı marka, gönderen alan adı, yanıt profili ve HTTPS hedeflerini sunucu yapılandırmasından al. Her profilin tanımlı sözleşmesini ve izinli içeriklerini `GET /v2/templates` ile kontrol et. [M2c örneği](../integrations/catalog.md) sentetik metinle çalışır.
2. Yeni anahtarı sunucuda doğrula. `GET /v2/capabilities` üzerinden kapsamı, süreyi, etkin hakları ve planlama iznini denetle. Özel bağlantıda her hak için ayrı kimlik kullan. Göndericiye `messages.write`, gerektiğinde sorgu ve iptal süreçlerine `messages.read` ve `messages.cancel` ver. Ayrı [olay okuyucusu](../integrations/events.md) yalnızca `events.read` kullanır. `410` sonrası uzlaştırmayı aynı kapsamda `messages.read` yetkili durum okuyucusuna bırak. Anahtar değişiminde konumu ve gönderim kimliklerini koru.
3. Portal iş olayıyla aynı işlemde alıcı ve bildirim başına tek çıkış kaydı, rastgele tekrar anahtarı ve özgün son tarih saklar. Ağ çağrısı işlem dışında yapılır. Doğrulanmış ASCII posta adresinin yerel kısmını, nokta ve etiketlerini koru. Portal’ın sentetik adres kuralını gerçek hesaplara uygulama. Kod, adres, cihaz adı, tutar ve özel bağlantıları kayıt, etiket veya olay referansına koyma.
4. `202` kabulü, `delivered` alıcı sunucunun kabulünü gösterir. Erişim veya ödeme durumu değişmez. Yanıt kaybında bilinen kimliği sorgula. Kimlik yoksa yalnızca aynı gövde ve anahtarla özgün süre içinde sınırlı deneme yap. İlk kabul belirsizse süre sonrası [tek durum sorgusu kuralını](../integrations/product.md) uygula. 429 ve 503 için bekleme önerisini uygula. 409, geç iptal ve `unknown` durumunda uzlaştır. Reddedilen şablonu eski bir sürüme indirgeme.
5. Kapsam veya içerik hatasında etkilenen uygulamayı [duraklat](../runbooks/access.md). Süreleri ve engelleri koru. Geri yüklemede gönderim kapalıyken kayıtları uzlaştır. HodeConnect dışında doğrudan gönderim yapma. M8 kapsamında şüpheli ek, yanlış konuşma, sahte yanıt ve otomatik yanıt döngüsü karantinaya alınır.

## Kabul sırası

- [Yerel kontrollerle](../engineering/delivery.md) `pnpm docs:check` çalıştır. Mevcut iki Portal şablonu ve beş aday iki dilde sınanır. Portal deposuna, anahtara veya çalışan sunucuya ihtiyaç yoktur.
- [M0](../roadmap/phases/00-scope/README.md) veri, alıcı sınıfı, kapasite, sahip ve bütçe onaylarını toplar. [M4](../roadmap/phases/04-rollout/README.md) için uygun kritik olmayan bir bildirim seçilir. İlk denemeye giriş kodu ve Relavium yenilemesi alınmaz.
- Gerçek bağlantı için Portal P00-07, ilgili HodeConnect fazı ve ortam yetkisi gerekir. Yeni şablonlar için önce [M2c](../roadmap/phases/02c-catalog/README.md), ardından ilgili aile ve ürün doğrulaması gelir. Giriş için M4-05 ayrıca gerekir. İki deponun sürümlerini, izinleri, şablonları, dil incelemesini, kuyruk gecikmesini, durdurma provasını ve sorumlu onayını birlikte kaydet.
