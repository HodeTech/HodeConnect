# Yeni bir HodeTech ürününü bağlama

Önce [ürün deposunda yapılacak işleri](product.md) ve [özel bağlantı adımlarını](network.md) inceleyin. Kararları [teslim formunda](template.md) kaydedin.

**İlk ürün bağlantısı** [M4d kabulünü](../roadmap/phases/04d-application-access/qualification.md) bekler. [Uygulama ve Erişim Yönetimi](../roadmap/phases/04d-application-access/portal.md) yerelde sınandı. [Üretim yayını](../roadmap/phases/04d-application-access/production.md#imzalı-yönetim-yayını) yönetim ve kapalı taslakları kapsar. Yeni kapsam kapalı başlar. [İmzalı bağ kurulumu](../runbooks/private.md) tamamlandıktan sonra panelden denetim açın ve ürün sunucusunda [`pnpm mail:check --probe`](email.md) çalıştırın. Bu denetim gönderim yetkisi vermez.

[E-posta entegrasyonundaki](email.md) `pnpm mail:check` ile ilk gönderimden önce kapsam ve yayın seçimini doğrulayın. Test ve canlı anahtarları ayrı tutun.

**Kapsam.** Bu rehber yerel geliştirmeden kontrollü açılışa kadar ekiplerin devir noktalarını tanımlar. Bugün yalnızca geliştirme ortamı ve `sink` ile başlayın. [Uygulanan API](../integration.md) altı işlem sunuyor. Marka ve temel ürün kaydı operatöre aittir. Geliştirme ortamındaki `sink` için ayrı `templates.manage` yetkisiyle [şablon yönetimi](template-library.md) kullanılabilir.

**Özel bağlantı.** [Kurulum](../runbooks/private.md) sırasında uygulama sertifikasının parmak izi ile sunucu anahtarı aynı kapsama bağlanır. Ortam, marka ve gönderici bilgisini HTTP başlıklarıyla değiştirmeyin. 429 yanıtında `Retry-After` süresini bekleyin. [İşleme göre tekrar kurallarını](../application-api.md) uygulayın. Rota durduğunda 202 alan iş kuyrukta bekleyebilir. Gönderim ayrıldıktan sonra yeni bir engel veya çelişkili kanıt gelirse iş inceleme için belirsiz kalabilir. Durumu ve olayları izleyin. Belgelenen süreyi aşan bir iş için yeni bir anahtar üretmeyin.

## 1. Ürün sahibinin teslim edeceği bilgiler

Her amaç için [M0 karar kaydına](../roadmap/phases/00-scope/README.md) aşağıdaki bilgileri ekleyin. Örnekleri sentetik tutun. Gerçek hedef adresi, kullanıcı kaydı, parola ve sağlayıcı anahtarı koymayın.

| Alan | Örnek karar |
| --- | --- |
| Sahip, işlem ve geri dönüş | Nöbetçi ekibi, izleme durumu değiştiğinde tek uyarı, e-posta kesilince bağımsız kanal |
| Kapsam ve erişim | `hodetech / uptimefinch / notifier / development`. Yazıcı ve olay okuyucu ayrı. Faturalama veya kimlik gönderme izni yok. |
| Uygunluk | Ürün olayın değiştiğini, alıcının yetkisini, aboneliğini ve dilini belirler. Her alıcı ve durum geçişi ayrı niyet. |
| İçerik ve gizlilik | `alerts / monitor-change / 1`, `tr-TR` veya `en-US`. Görünen denetim adı, durum ve opak olay kodu. Müşteri listesi, erişim URL’si veya tanılama çıktısı eklenmez. |
| Trafik ve süre | Beklenen pik, aylık hacim, alıcı sınırı, son geçerlilik, kritik sınıf, bütçe sahibi ve olay gecikmesi. Canlı limit için M0 onayı gerekir. |
| Marka | Onaylı görünen ad, alan adı sahipliği, gönderici ve yanıt hedefi, güvenli bağlantılar, iki dilde metin, alternatif metin ve geri çekme sorumlusu |

## 2. Gerekli geliştirmeyi seçin

- **Var olan içerik ve aynı anlam.** Platform ayrı servis kaydı, rota, yetki ve ortam anahtarı oluşturur. Mevcut örneği ve sözleşmeyi kullanın. Başka ürünün yetkisini veya kullanıcılarını kopyalamayın.
- **Yalnızca marka farklı.** [Katalog denemesindeki](catalog.md) gibi uygulamaya ait ad, renk, metin işareti, alan adı ve izinleri tanımlayın. Statik logo ve ilk ürünün içerik onayı [M2c](../roadmap/phases/02c-catalog/README.md) kapsamındadır. İstemciye HTML veya marka adresi parametresi eklemeyin.
- **Yeni anlam, değişken veya dil.** Ürün ve içerik sahibi örnekleri hazırlar. Platform sürümlü şema, keşif, olumlu ve olumsuz istekler, iki çıktı, süre, uyumluluk ve geri çekme testi ekler. Örneğin ücret gerektiren hatırlatmada v2’ye tutar eklenemez.
- **Yeni altyapı özelliği.** Ek, pazarlama, müşteri yanıtı, webhook veya farklı bölge gereksinimini ayrı güven ve veri incelemesine taşıyın. [Senaryolar](../scenarios.md) hangi fazın sahibi olduğunu gösterir.

## 3. Sunucu ve istemci adımları

1. [Pilot kayıt örneğini](../pilot.md) yalnızca gereken gönderici ve izinlerle oluşturun. Proje, servis ve ortam kimliklerini kalıcı tutun. Anahtarın doğrulayıcısını sunucuda, anahtarı ürünün gizli değer yönetiminde saklayın. Ürün tarayıcısına ve uygulama loglarına taşımayın.
2. `GET /v1/capabilities` üzerinden kuruluş, proje, servis, ortam, izin, anahtar bitişi, doğru gönderen, anahtar, sürüm ve dili doğrulayın. Uyumsuzlukta yeni gönderimi durdurun. Her çağrıda beklenen kapsamı `X-HodeConnect-Expected-Scope` ile doğrulayın. `GET /v1/templates` ile sahipliği, değişkenleri ve kopya izinlerini kontrol edin.
3. Ürün verisi ve gönderim niyetini aynı işlemde kaydedin. Gövdeyi ve anahtarı ilk denemede sabitleyin. [Çalışan istemci](../../scripts/example.mjs) ile `pnpm demo:catalog uptimefinch` açıkken ikinci terminalde önce bu sürecin yazdığı `export HC_EXPECTED_SCOPE=… HC_TOKEN_FILE=…` satırını, sonra `node scripts/example.mjs incident` komutunu çalıştırın. Dosyanın içeriğini kopyalamayın. Oturum sonunda `unset HC_TOKEN_FILE HC_EXPECTED_SCOPE` çalıştırın. Örnek yalnızca yerel demo kaydını sınar. Kısa beklemelerde en çok iki kez yeniden dener. Beş saniyeden uzun bekleme önerisinde erken tekrar yapmadan durur.
4. Aynı bağlantıda da `429` ve `503` yanıtlarının JSON hata kodunu ve varsa `Retry-After` değerini okuyun. `202` sonrasında mesaj kimliği ve sürümünü saklayın. Bağlantı koptuğunda aynı anahtar ve aynı içerikle sorgulayın. `409` durumunda sebebi kontrol edin. `429` ve `503` için `Retry-After` ve son tarihi gözetin. `unknown` için operasyon incelemesi başlatın. Alıcıya doğrudan ikinci gönderim yapmayın.
5. [Olay tüketicisini](events.md) ayrı anahtarla kurun. Yerel etki ile imleci aynı işlemde saklayın. `410` sonrasında açık işleri aynı kapsamda `messages.read` yetkili bir durum okuyucusuyla uzlaştırın. Yalnız `events.read` yetkisiyle durum sorgusu `403` alır. Teslimattan kimlik doğrulama veya ödeme sonucu çıkarmayın.
6. Destek kaydına ortam, zaman aralığı, HTTP sonucu ve HodeConnect’in ürettiği `X-Request-Id` bilgisini kısıtlı erişimle ekleyin. [Operasyon](../runbooks/observability.md) izi bu kayıtla arar. Ürün anahtarı ölçüm okuma yetkisi sağlamaz.

## 4. Kabul ve geri dönüş

| Denetim | Beklenen kanıt |
| --- | --- |
| Pozitif ve ters yetki | Bir uygulama yalnız yetkili profilini keşfeder. Komşunun adresini, kapsamını, şablonunu, mesajını veya imlecini kullanamaz. Aynı markanın iki ortamı farklı anahtarlarla çalışır. |
| İçerik | İki dilde konu, HTML ve düz metin onaylı. Metin taşması, resimsiz görünüm, erişilebilirlik, hedef doğrulaması ve kaçış sınanmış. Eksik sürüm gönderimi engeller. |
| Tekrarlama ve kesinti | Eşzamanlı istek tek kimlik verir. İptal, son tarih, işçi kaybı, geç kanıt ve imleç toparlanması ürün kaydıyla karşılaştırılır. |
| Operasyon | Özel uyarı kanalı, ana ve yedek sorumlu, izin değişikliği, kota, alarm ve ilgili tek servisi durdurma tatbikatı kayıtlı. |
| Geçiş | Önceki gönderim sahibini kapatın. Tek onaylı sınıfı düşük hacimle başlatın. Hata artarsa üreticiyi ve ilgili kapsamı durdurun, bekleyenleri uzlaştırın. Eski yolu yalnızca yeni ve sahipliği doğrulanmış niyetler için açın. |

Kontrol sonuçlarını ilgili faz kaydında sürüm, tarih, test ortamı, sahibi ve kalan risklerle saklayın. [M2c](../roadmap/phases/02c-catalog/README.md), [M3](../roadmap/phases/03-ses/README.md) ve [M4](../roadmap/phases/04-rollout/README.md) kapanmadan yerel test canlı bağlantı izni vermez.
