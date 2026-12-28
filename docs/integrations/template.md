# Uygulama entegrasyonu teslim formu

[REST v2](v2.md) kullanan her iş akışına içerik kaynağını, kullanıcı girdilerinin nasıl doğrulandığını ve niyet anahtarıyla sorgu veya iptal sonucunu ekleyin. Doğrudan içerikte şablon ve çeviri satırlarına “uygulanmaz” yazın. Açık bir işletme kotası yoksa “kapalı” kaydedin.

## Uygulama deposuna kopyalanacak form

[Başlangıç rehberi](product.md) · [E-posta şablonu oluşturma](template-library.md) · [Ağ ve kimlik](network.md) · [İşletim kararı](onboarding.md)

Bu bölümü ve sonundaki kabul listesini üründeki entegrasyon belgesine kopyala. Göreli bağlantıları denenen HodeConnect revizyonuna yönlendir. Her ortam için ayrı doldur. Eksik bilgileri **bekliyor** olarak bırak ve sorumluyu yaz. Bir testin yanına yalnız gerçekten çalıştırılmış komutu, sonucu ve tarihini koy. Özel ağ değerleri ve canlı kimlikler için erişimi kısıtlı kaydın referansını kullan. IP, kişisel adres, anahtar, parola, üretim isteği veya ham tanı çıktısı ekleme.

### Kimlik ve sorumluluk

| Alan | Ürünün yanıtı |
| --- | --- |
| Ürün, depo, iş kaydı, ürün sorumlusu ve operasyon kanalı | … |
| Beklenen kapsam, ortam ve dağıtım birimi | … |
| Ürün kodu, HodeConnect ve OpenAPI sürümleri, doğrulama tarihi | … |
| REST v2 doğrulaması, keşifte beklenen ve alınan haklar, mesajlaşma politikası ve kota revizyonları | … |
| API kökeni ayarı, özel DNS ve ağ teslim kaydının referansı | … |
| Ürün eşinin sahibi, tünel ve izinli rota teyidi | … |
| Güven paketi sürümü, kimlik dosyası ayar isimleri, yenileme ve iptal sorumlusu | … |
| Her işlem kimliğinin tek hakkı, kullanım amacı ve denetim tamamlanma zamanı | … |
| Beklenen iş ve alıcı hacmi, tepe hızı, bütçe sorumlusu, alarm eşikleri | … |

### Her iş akışı için çoğalt

| Karar | Ürünün yanıtı |
| --- | --- |
| Tetikleyici ve tekilleştirilen iş, mevcut gönderim yolu, yeni yolun bayrağı | … |
| Alıcının kaynağı, yetki ve tercih kontrolü, vazgeçme veya iptal kuralı | … |
| Gönderen profili, izinli adresi seçen kural, yanıt profili ve kopya izni | … |
| İçerik kaynağı, doğrulama sahibi ve kullanıcı girdileri için denetim | … |
| Üründe iş kuralı ihlalini önleyen test ile HodeConnect’te kapsam veya zarf hatasını gösteren testin ayrı kanıtları | … |
| Doğrudan içerikte varsa tür ve sürüm çifti | … |
| Her iki içerik yolunda gerekiyorsa abonelikten ayrılma işlemi, tercih kaynağı ve bekleyen niyetlerin iptali | … |
| Şablon kullanılıyorsa anahtar, sözleşme sürümü, içerik sürümü, diller ve alternatif dil seçimi | … |
| Makbuzda seçilen profil ve yönetilen şablonda dil ile sürüm kontrolü | … |
| Değişken → ürün kaynağı, tipi, sınırı ve veri sınıfı. Sentetik örneğe bağlantı | … |
| Son zamanın hesabı, varsa zamanlama, opak referans ve etiketler | … |
| Ürün işlemi ve kalıcı kayıt yeri, şifreli gövdenin silinme zamanı, anahtar ve alıcı eşlemesiyle [geç makbuzun doğrulanması](operations.md#kayıp-makbuzun-doğrulanması) | … |
| Zaman aşımı, deneme sınırı, belirsiz sonuç, iptal ve süre sonrası sorgu | … |
| Özgün niyet anahtarıyla arama, iptal ve her alıcıya ait sonuçların eşlemesi | … |
| Kabul öncesi iptal engeli, kabul sonrası ilk makbuz ile güncel durum ayrımı, geç gelen yanıt testi | … |
| Olay tüketicisi, imleç ve nesil kaydı, tekil eylem anahtarı, kurtarma sahibi | … |
| Takip göstergeleri, durdurma koşulu, mevcut mesajları uzlaştırma ve geri alma | … |

### Her yeni şablon için çoğalt

Doğrudan içerik gönderirken bu bölümü atlayın. Ürün kendi metinlerini ve sürümlerini kendi deposunda izler.

| Karar | Uygulamanın yanıtı |
| --- | --- |
| Mevcut yayın, yeni metin veya yeni sözleşme ihtiyacı ve gerekçesi | … |
| Hedef kapsam, gönderici sınıfı, izinli profiller, şablon anahtarı ve sözleşme sürümü | … |
| Parametre adı, veri tipi, doğrulama, kaynak ve saklama kararı | … |
| Her dilde koşulsuz gövde, zorunlu alanlar, koşullu bloklar, bağlantı ve görsel hedefleri | … |
| Her tanımlı dilde sentetik örnek, önizleme ve içerik sahibi onayı | … |
| Kaydedilen revizyon, yazıcının keşfettiği etkin içerik sürümü, yayını durdurma ve geri dönüş kararı | … |

### İşletim ve gözlemlenebilirlik

| Karar | Uygulamanın yanıtı |
| --- | --- |
| [İzleme](observability.md) ekranı, alarm hedefi, ana ve yedek sorumlular | … |
| İşletme kotası kapalı, yalnız uyarı veya uygulanan sınır. Etkinse kapsam, eşik, dönem ve saat dilimi | … |
| Rapor zaman temeli, saat dilimi, alıcı sayısı, maliyet ve dönem sonu uzlaştırması | … |
| İş sınıfı başına kabul hedefi, kuyruk yaşı, azami deneme ve toplam bekleme | … |
| Olay okuma aralığı, gecikme sınırı, boş sayfa ve veri kaybı alarmı | … |
| Belirsiz sonuçların sahibi, yükseltme süresi ve [müdahale adımları](operations.md) | … |
| Kimlik yenileme payı, durdurma ve yeniden açma ölçütleri | … |
| Günlük ve iz izin listesi, erişim, saklama ve silme doğrulaması | … |

### Kanıt ve açılış kararı

| Aşama | Durum, tarih, sorumlu ve kanıt |
| --- | --- |
| Ürün deposunda gerçek adaptörle sentetik gönderim ve tekrar | Bekliyor |
| Yanlış ortam ve kimlik, şablon, son tarih, iptal ve kesinti testleri | Bekliyor |
| Olay tekrarı, eşzamanlı okuma, `410` ve yeni nesle dönüş | Bekliyor |
| Ürünün çalışma ağından DNS, mTLS, keşif ve her güncel kimlik çifti için panel denetimi | Bekliyor |
| Kimlik yenileme, iptal, durdurma ve geri dönüş provası | Bekliyor |
| SES üretiminde bağ yenileme, API ve işçi nesil değişimi, süre aşımı alarmı ve yeniden doğrulama | Bekliyor |
| Platformun sağlayıcı, izin, teslimat geri bildirimi ve kurtarma kabulü | Bekliyor |
| Kaybolan ölçüm, bağımsız alarm ve bildirim kanalının geri dönüş testi | Bekliyor |
| Kontrollü ilk akış, karar veren, açılış zamanı, izleme süresi ve geri alma sorumlusu | Kapalı |

**Teslim özeti** · Değişen dosyalar ve komutlar, doğrulanmış akışlar, kalan dış girdiler ve sorumluları, sonraki adım. Üretim kararı kaydedilene kadar gerçek gönderimi kapalı tut.

## Sürüm ve geçiş kabulü

- [ ] Ürün ve HodeConnect revizyonları, [uyumluluk](compatibility.md) kanıtı ve geri dönüş sahibi kaydedildi.
- [ ] Birleşik veya ayrı kapsam seçiminin gerekçesi, profil ve adres seçimi, işlem kimlikleri ve olay sahibi doğrulandı.
- [ ] İlgiliyse tür ve sürüm kataloğu, [abonelik bağlantısı](subscriptions.md), geçerli imza, yinelenen tercih isteği ve gerçek gönderim kararı ayrı kaydedildi.
- [ ] Kayıp iptal yanıtı, aktarımda iptal, durum sorgusu kesintisi ve eski nesilden kalan eşlenmemiş iş sınandı.
- [ ] Olay imleci, saklama sınırı ve sonuca bağlı eylemler her abone için uzlaştırıldı. Başka ürünün duraklatılması işleyişi bozmadı.
- [ ] Yeni kimlik ve sertifika doğrulandı. Eski eşleşme kaldırıldı. Rapor, etkin kota ve dış alarm kayıtlarının kanıtı eklendi.
