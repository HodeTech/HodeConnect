# Uygulama kaydı, kabul ve canlı geçiş

**Planlanan ilk kurulum.** [M4g](../roadmap/phases/04g-production/README.md) HodeConnect’in sıfır uygulamayla yayına alınmasını hedefler. Ürün ekibi kurulu sürüm ve yetenekleri işletmeciden alır, [kendi CI’ında](compatibility.md) doğrular ve aşağıdaki süreci her ortam için ayrı yürütür. Panelin açılması, platformun sağlayıcı deneyi veya başka bir ürünün onayı sizin için erişim sağlamaz. REST v2 istemci sözleşmesi değişmez.

[Alarm profiliyle ilk kurulumda](../roadmap/phases/04g-production/qualification.md#alarm-profiliyle-ilk-kurulum) ürün ağı ve teslimat kapalıdır. Entegrasyon testine başlamadan önce işletmeciden ürün ağının ve uygulama kapsamının ayrıca etkinleştirildiğini doğrulayın.

Şablon ve çeviri kontrollerini yönetilen içerik kullanıyorsanız uygulayın. Şablonsuz yolu ayrı sınayın. Özel ağ, yetki, teslimat ve geri alma kanıtlarını her bağlantı için doğrulayın.

[Standart](README.md) · [Teknik uygulama](product.md) · [Teslim formu](template.md)

Her uygulama ve ortam ayrı bir kapsamdır. HodeConnect’e birden fazla servis bağlanacaksa her servis için veri sahibi, işlem hakları, kimlik, durdurma yetkisi ve olay sorumlusu belirle. Ortak marka kullanılması kapsamların anahtarlarını veya alıcı verilerini paylaşma izni vermez.

## 1. Uygunluk kararı

`GET /v2/capabilities` yanıtında `apiVersion: 2` ve beklediğiniz tam kapsamı doğrulayın. Aynı işin tüm denemelerinde kapsamı, anahtarı ve özgün gövdeyi koruyun. Reddedilen isteği başka bir içerik kaynağıyla kendiliğinden yeniden göndermeyin.

### REST v2

| İhtiyaç | Uygulanacak yol |
| --- | --- |
| Uygulama zaten konu ve metin veya HTML üretiyor | [Şablonsuz içerik](v2.md#şablonsuz-gönderim-ve-takip). `messages.write` kimliğinin keşfinde `content` listesinde `direct` olmalı. Ürün metni, bağlantıları, dili, alıcı iznini ve kişiselleştirmeyi doğrular |
| Metni ve çevirileri HodeConnect’te yönetmek | [Stüdyo veya şablon API’si](template-library.md#v2-şablon-yönetimi). Yazıcının keşfinde `template` gerekir. Yönetim işlemlerini ayrı `templates.manage` kimliğiyle yapın. Tek dil yeterlidir |
| Yeni iş tipi veya değişken | Hazır gövdede ürün kendi modelini yönetir. Yönetilen içerikte yeni bir anahtar veya sözleşme sürümü tanımlayın. Gönderen sınıfı ve profil izinleriyle eşleştirin |
| Zamanlama, kopya, yanıt adresi veya dosya | `GET /v2/capabilities` ile `schedule`, `copies`, seçili göndericinin `replyProfiles` ve `assets` alanlarını denetleyin. Dosya yolu yalnız yetkili yerel deneme ortamındadır. SES’te ek veya satır içi dosya kullanmayın |

Önce bağlantı türünü doğrulayın. [Yalnız yönetim kurulumu](../runbooks/private.md#m4e-17--product-activation) uygulama taslağı kaydedebilir. Bu kurulumda ürün API’si açılmaz. Ürün dağıtımında sentetik `sink` veya ayrıca onaylanmış `ses-production` yolu kullanılır. İsteğin içinde sağlayıcı seçilmez.

Canlı gönderici adresleri önceden doğrulanır. Aynı profilde birden çok adres varsa seçim kuralını uygulamada belirleyin. İşletme kotası isteğe bağlıdır. Kapalıysa da teknik kapasite, sağlayıcı sınırları ve maliyet izleme devam eder.

## 2. İki ekip arasında teslim

| Kim | Ne hazırlar? | Ne doğrulanır? |
| --- | --- | --- |
| Uygulama sahibi | Kapsam, teknik sorumlu, vardiya, bildirim amacı, veri sınıfı, alıcı kaynağı, tercih ve iptal politikası | Başka sistemin aynı bildirimi üretmediği ve mevcut akışın hangi anda kesileceği |
| İçerik sorumlusu | Uygulamanın desteklediği her dilde metin, hedef, bağlantı, marka ve içerik sürümü | Konu, HTML, düz metin, erişilebilirlik, mobil görünüm ve kişisel veri sınırları |
| Uygulama altyapısı ve platform | [Özel ağ ve mTLS](network.md), işçi başına dosya yolları, kapsam, çevrimiçi iptal ve yenileme | İşçi ağından doğru hizmete ulaşım, başka kapsamın reddi, yenileme ve kimlik iptali kanıtı |
| Platform yöneticisi | Yönetim panelinde kuruluş, proje, uygulama ve ortam için kapalı kayıt. Onaylı rota, izinler ve sağlayıcı kapasitesi | Uygulanan politika, varsa katalog ve kota sürümü. Taslağın kaydedilmesi tek başına erişim sağlamaz |
| Uygulama geliştiricisi | İş kaydı, kuyruk, istemci, alıcı eşlemesi, durum okuyucu, olay tüketimi, özellik anahtarı | Aynı niyetin tekrarı, kesintiden dönüş, iptal ve yeni nesil kurtarması |
| Operasyon ve maliyet sorumlusu | Ortalama ve tepe alıcı sayısı, kapasite, bütçe, bekleme hedefleri, bakım ve geri dönüş yolu | Kopyalar dahil maliyet, [alarmlar](observability.md), sorumlu ve bağımsız bildirim kanalı |

Tam kapsam `organization/project/application/environment` düzenindedir. `messages.write` yazıcıya, `events.read` olay tüketicisine, `messages.read` durum ve kurtarma işçisine, `messages.cancel` yalnız ihtiyaç varsa iptal işçisine verilir. Özel ürün kurulumunda her anahtar tek hak taşır. Şablon yönetim kimliğini gönderim işçisine yüklemeyin. Üretim sırlarını kaynak depoya, form metnine veya sohbetlere ekleme.

## 3. Doğrulama ve açma sırası

1. **Yerel geliştirme** · [Sentetik örnekle](email.md) ve iki istemcili mTLS provasıyla başla. Ardından uygulamanın gerçek iş katmanını test et. İki işçi, kesinti, süresi dolan iş, izinsiz kapsam, kapalı şablon, hatalı alan, hız sınırı, iptal ve olay tekrarı için sonuçları kaydet. Bu adımda dışarıya posta gitmez.
2. **Kapalı kurulum** · Yönetici [panelde](../runbooks/staff.md) kapsamı, ortamı, sorumluyu, her profil için gönderenleri ve gerekli işlemleri kaydeder. Önerilen kapasite, etkin kota ve sağlayıcı tahsisini ayrı inceler. Platform ekibi [imzalı kurulumu](../runbooks/product-release.md) ve ağ atamalarını doğrular. Taslak kaydetmek kimlik üretmez.
3. **Özel bağlantı** · İş yükünün gerçek çalışma ortamından doğru ad, sertifika ve beklenen kapsamla bağlan. `check` kipinde keşfi ve her gerekli kimlik için [panel denetimini](network.md) tamamla. Her işlem kimliğinin dosyalarını ilgili iş yüküne teslim et. Anahtarları panel veya destek mesajından taşıma. Rolü sırf test için genişletme. Keşif ve denetim sonucu mesaj kabulü sağlamaz.
4. **Hedef ortam** · Platform gönderici, yanıt politikası, varsa şablon izni, sağlayıcı kapasitesi, etkin kota kuralları, geri bildirim, durdurma, arşiv, geri yükleme ve izleme kanıtlarını doğrular. Şablonsuz mesajın içeriğini uygulama sahibi değerlendirir. Yayın sorumlusu `active` erişim kararını ayrıca verir. Bu aşamada uygulamanın yeni gönderim bayrağı henüz kapalıdır.
5. **Gönderimsiz doğrulama** · Etkin bağdan sonra her kimlikle keşfi tekrarla. [Bağ yenilemesini](network.md#6-yenileme-iptal-ve-tanı) sına. Duraklatılmış kapsamda `POST /v2/messages/validate` geçerli bir istek için bile `503` döndürür. Bekleyen işleri uzlaştır, kapsamı işletim onayıyla aç ve ürünün gönderim işçisini kapalı tut. Her biçimi sentetik veriyle, `Idempotency-Key` olmadan doğrula. [Uyumluluk denemesini](compatibility.md) kaydet. Gerekliyse [abonelik kanıtını](subscriptions.md) ayrı sağlayıcı kabulünde doğrula.
6. **Kontrollü ilk akış** · İş sahibi izinli alıcı grubunu, başlangıç ve bitiş koşullarını, durdurma eşiğini ve gözlem süresini kaydeder. Önceki akışı yeni işler için kapat. Sınırdaki bekleyen işleri gönderen sistemleriyle eşleştir. Yalnız onaylanan adresler ve sayıyla bir kez aç. Sorunda ürün kuyruğunu durdur, kapsamı duraklat ve geri bildirimi izlemeyi sürdür.
7. **Kapsam artırma** · Niyet, tüm alıcı kimlikleri, durum, olaylar, ikincil işlemler ve maliyet kayıtlarını karşılaştır. [Kullanım ekranında](v2.md#panelde-kullanım-takibi-ve-kota) uygulama, dönem ve içerik türünü ayrı kontrol et. Kimlik veya şablon uyuşmazlığı, çift gönderim, çözülemeyen sonuç, izin kaybı veya geri bildirim kesintisinde kapsamı genişletme.

## 4. Geri alma ve değişiklik yönetimi

Yeni işleri durdur. İzin varsa durum, iptal ve olay okumalarını sürdür. Yetki olayı söz konusuysa platformdan erişimin durdurulmasını iste. Önceki göndericiye yalnız yeni ve sahipliği kesin niyetler aktarılabilir. Kabulü belirsiz veya teslim edilmiş mesajı yeniden oluşturma. [Kesinti prosedürünü](operations.md) uygula.

Kapsam, şablon, kimlik, gönderen, ağ veya veri işleme değiştiğinde ilgili testleri tekrarla. Ortam başına sürüm, tarih, sorumlu, onay, eksik kanıt ve geri alma kararını [teslim formuna](template.md) işle. Açılış onayını başka ortama veya yeni iş amacına taşıma.
