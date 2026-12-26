# Uygulama kaydı, kabul ve canlı geçiş

**[v2 için](v2.md)** şablon ve çeviri kontrolleri yalnız yönetilen içerik kullanılırsa geçerlidir. Şablonsuz yolu ayrı sınayın. Özel ağ, yetki, teslimat ve geri alma kanıtları iki sürümde de gereklidir.

[Standart](README.md) · [Teknik uygulama](product.md) · [Teslim formu](template.md)

Her uygulama ve ortam ayrı bir kapsamdır. HodeConnect’e birden fazla servis bağlanacaksa her servis için veri sahibi, işlem hakları, kimlik, durdurma yetkisi ve olay sorumlusu belirle. Ortak marka kullanılması kapsamların anahtarlarını veya alıcı verilerini paylaşma izni vermez.

## 1. Uygunluk kararı

Önce dağıtımın desteklediği sürümü ve kullanım yolunu kaydedin. Aynı işin tüm denemelerinde kapsamı, API sürümünü, anahtarı ve özgün gövdeyi koruyun. Bir sürümde reddedilen isteği başka bir sürümle veya içerik kaynağıyla yeniden göndermeyin.

### REST v2

| İhtiyaç | Uygulanacak yol |
| --- | --- |
| Uygulama zaten konu ve metin veya HTML üretiyor | [Şablonsuz içerik](v2.md#şablonsuz-gönderim-ve-takip). `messages.write` kimliğinin keşfinde `content` listesinde `direct` olmalı. Ürün metni, bağlantıları, dili, alıcı iznini ve kişiselleştirmeyi doğrular |
| Metni ve çevirileri HodeConnect’te yönetmek | [Stüdyo veya şablon API’si](template-library.md#v2-şablon-yönetimi). Yazıcının keşfinde `template` gerekir. Yönetim işlemlerini ayrı `templates.manage` kimliğiyle yapın. Tek dil yeterlidir |
| Yeni iş tipi veya değişken | Hazır gövdede ürün kendi modelini yönetir. Yönetilen içerikte yeni bir anahtar veya sözleşme sürümü tanımlayın. Gönderen sınıfı ve profil izinleriyle eşleştirin |
| Zamanlama, kopya, yanıt adresi veya dosya | `GET /v2/capabilities` ile `schedule`, `copies`, seçili göndericinin `replyProfiles` ve `assets` alanlarını denetleyin. Dosya yolu yalnız yetkili yerel deneme ortamındadır. SES’te ek veya satır içi dosya kullanmayın |

v2'de gönderici adresleri önceden doğrulanır. Aynı profilde birden çok adres varsa seçim kuralını uygulamada belirleyin. İşletme kotası isteğe bağlıdır. Kapalıysa da teknik kapasite, sağlayıcı sınırları ve maliyet izleme devam eder.

### REST v1

| Durum | Gerekli işlem |
| --- | --- |
| Aynı amaç, mevcut sözleşme ve onaylı metin | İlgili ortamda profil, gönderici adresleri, dil ve yayın izinlerini tanımla. Ürün arka ucundan keşfi doğrula |
| Mevcut amaç ve alanlar, farklı metin | [İki dilde taslak oluştur](template-library.md). İncelenen metni hedef ortamın katalog sürecinden geçir |
| Farklı marka veya gönderen | [Katalog](catalog.md) sahibi adı, rengi, işareti veya izinli logoyu, alan adı sahipliğini, doğrulanmış gönderenleri ve yanıt yolunu onaylar |
| Yeni amaç, yeni alan veya desteklenmeyen dil | Aşağıdaki sözleşme talebini aç. Uygun sözleşme yayımlanana kadar bu akışı kapalı tut |
| Serbest HTML, ek, gelen posta, toplu kampanya, uygulamaya webhook veya başka kanal | Bu REST v1 standardının kapsamı dışındadır. İhtiyacı ayrı iş, veri ve yetki değerlendirmesine taşı |

**v1 sözleşme talebi** iş olayını, kime ve hangi izinle bildirim yapılacağını, gönderen profilini, iki dilde örnek konu ve gövdeyi, her parametrenin tipini, sınırını, kaynağını ve hassasiyetini içermelidir. Güvenilir bağlantı hedeflerini, türetilen alanları, zamanlamayı, iptal ve tekrar koşullarını ekle. Sentetik örnek istek ve reddedilecek örnek ver. Platform şema, doğrulama, motor, keşif, sürüm uyumluluğu ve geri alma testlerini tamamladıktan sonra uygulama yeni sürümü açıkça seçer. Hazır sözleşmenin anlamını yerinde değiştirme.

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

1. **Yerel geliştirme** · v1 için [sentetik katalog ve istemciyle](email.md), v2 için [yalıtılmış iki istemci provasıyla](v2.md#tekrarlanabilir-yerel-prova) başla. Ardından uygulamanın gerçek iş katmanını test et. İki işçi, kesinti, süresi dolan iş, izinsiz kapsam, kapalı şablon, hatalı alan, hız sınırı, iptal ve olay tekrarı için sonuçları kaydet. Bu adımda dışarıya posta gitmez.
2. **Özel bağlantı** · İş yükünün gerçek çalışma ortamından doğru ad, sertifika ve beklenen kapsamla bağlan. `check` kipinde keşfi ve her gerekli kimlik için [panel denetimini](network.md) tamamla. Rolü sırf test için genişletme. Keşif ve denetim sonucu mesaj kabulü sağlamaz.
3. **Hedef ortam** · Platform gönderici, yanıt politikası, varsa şablon izni, sağlayıcı kapasitesi, etkin kota kuralları, geri bildirim, durdurma, arşiv, geri yükleme ve izleme kanıtlarını doğrular. Şablonsuz mesajın içeriğini uygulama sahibi değerlendirir. Yayın sorumlusu `active` erişim kararını ayrıca verir. Bu aşamada uygulamanın yeni gönderim bayrağı henüz kapalıdır.
4. **Kontrollü ilk akış** · İş sahibi izinli alıcı grubunu, başlangıç ve bitiş koşullarını, durdurma eşiğini ve gözlem süresini kaydeder. Önceki akışı yeni işler için kapat. Sınırdaki bekleyen işleri gönderen sistemleriyle eşleştir. Onaylanan akışı bir kez aç.
5. **Kapsam artırma** · Niyet, tüm alıcı kimlikleri, durum, olaylar, ikincil işlemler ve maliyet kayıtlarını karşılaştır. v2 için [kullanım ekranında](v2.md#panelde-kullanım-takibi-ve-kota) uygulama, dönem ve içerik türünü ayrı kontrol et. Kimlik veya şablon uyuşmazlığı, çift gönderim, çözülemeyen sonuç, izin kaybı veya geri bildirim kesintisinde kapsamı genişletme.

## 4. Geri alma ve değişiklik yönetimi

Yeni işleri durdur. İzin varsa durum, iptal ve olay okumalarını sürdür. Yetki olayı söz konusuysa platformdan erişimin durdurulmasını iste. Önceki göndericiye yalnız yeni ve sahipliği kesin niyetler aktarılabilir. Kabulü belirsiz veya teslim edilmiş mesajı yeniden oluşturma. [Kesinti prosedürünü](operations.md) uygula.

Kapsam, şablon, kimlik, gönderen, ağ veya veri işleme değiştiğinde ilgili testleri tekrarla. Ortam başına sürüm, tarih, sorumlu, onay, eksik kanıt ve geri alma kararını [teslim formuna](template.md) işle. Açılış onayını başka ortama veya yeni iş amacına taşıma.
