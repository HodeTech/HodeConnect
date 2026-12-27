# 0021 · Ürün kararları ve iletişim hizmeti

**27 Aralık 2026 · M5–M8 plan kararı.** [PR #7](../roadmap/acceptance.md#pr-7-merge) sonrasında [içerik sorumluluğunu](0019-common-messaging.md#sorumluluk-sınırı) ve [uygulama sınırını](0020-product-fleet.md) sonraki fazlara uyguluyoruz. [Senaryolar](../scenarios.md) tüketici örnekleridir. Eski planlarda ürün adı, şablon ailesi veya ticari kuralla tanımlanan görevlerin güncel kapsamını bu karar ve [faz tabloları](../roadmap/README.md#fazlar) belirler. Karar hiçbir canlı özelliği açmaz.

## Karar

Ürün, iş olayını iletiye dönüştürür. HodeConnect yetkili isteği taşır ve kanıtını döndürür. **Yeni bir iş olayı eklemek için ürün kendi kodunu, verisini veya şablonunu değiştirebilir. HodeConnect sürümü, SQL geçişi ya da ürüne özel doğrulayıcı gerekmez.** Yeni sağlayıcı, kanal veya teknik yetenek ortak platform değişikliğidir.

| Konu | Ürünün yetkisi ve testi | HodeConnect’in yetkisi ve testi |
| --- | --- | --- |
| Muhatap ve gerekçe | Hesap sahipliği, üyelik, alıcı seçimi, kopyaların uygunluğu, amaç, izin, tercih, sıklık ve yerel takvim | Bağlantı kimliği, kapsam, işlem ve profil hakkı, gönderen, zarf biçimi, adres görünürlüğü, teslimat engelleri |
| Doğrudan içerik | Konu, metin, HTML, kullanıcı girdisi, bağlantılar, dil, tutar, kod, içerik güvenliği ve doğruluğu | Başlık ve taşıma biçimi, boyut, izinli özellikler ve MIME üretimi. Metinden iş türü, öncelik, rıza veya alıcı türetmez |
| İsteğe bağlı şablon | Tasarım, parametrelerin iş anlamı, dil ve yayın seçimi. Ürün ekibi veya yetkilendirdiği editör yönetir | Kapsamlı depolama, sürüm, yayın hakkı, parametrelerin beyan edilen biçime uyması, kaçış ve önizleme. Ürün kayıtlarını sorgulamaz |
| Tekrar ve iptal | Hangi olayın aynı iş olduğu, hangi anda yeni bir niyet gerektiği, özgün anahtar ve gövde, karar değişince iptal | Kapsam içi tekilleştirme, çakışma, zaman penceresi, kuyruk, iptal sonucu ve belirsiz aktarımı bekletme |
| Sınıf ve maliyet | İzin verilen gönderen profilini ve varsa rapor türünü seçer. İş takvimini ve müşteri fiyatını yönetir | Yetkili profilin taşıma sınıfı, rota, gerçek kapasite, ölçüm, isteğe bağlı idari kota ve sağlayıcı maliyeti. Etiket veya şablon adı yetki vermez |
| Geri bildirim | Tekrarlı kanıtı güvenle işler. Hesap, ödeme, destek ve abonelik kararını kendi kayıtlarıyla verir | Deneme ve makbuzu doğrular, teslimat kanıtı ve teknik engelleri yönetir. Alıcıya ulaşmayı veya işin tamamlandığını varsaymaz |

**Sınır testi.** Aynı yetkili zarfla biçimsel olarak geçerli iki farklı tutarı, metni veya dili ayrı niyetlerde dene. HodeConnect’in kararı ürün kaydının değerine bağlı olamaz. Aynı anahtarla değiştirilmiş gövde, yabancı şablon, hatalı parametre türü veya yetkisiz gönderici ise teknik bir nedenden reddedilir. Bir editörün şablonu saklayabilmesi o şablonla gönderme hakkı sağlamaz.

## Bugünkü akış

```mermaid
flowchart LR
  P[Ürün kararı ve kalıcı çıkış kaydı] --> A[Özel REST v2]
  A --> C{İçerik kaynağı}
  C --> D[Hazır metin veya HTML]
  C --> T[Uygulamanın yayımlanmış şablonu]
  D --> Q[Alıcı bazlı kuyruk ve teslimat kontrolleri]
  T --> Q
  Q --> R[Bağlı taşıyıcı]
  R --> F[Doğrulanmış teslimat kanıtı]
  F --> E[Durum ve çekilen olaylar]
  E --> P
```

[Ürün sözleşmesi](../../contracts/v2.openapi.json) tek etkin API’dir. [Kabul](../../src/messaging/submission.ts) ile [şablon hizmeti](../../src/messaging/library.ts) ayrıdır. Bir teslimat değişikliği ürünün özel veritabanına, tercih servisine veya iş akışına eşzamanlı çağrı gerektirmez. Kullanıcı kararı son ana kadar değişebiliyorsa ürün planlamayı kendi kuyruğunda tutar. İptal önceki aktarımı geri alamaz.

**Geriye dönük kayıtlar.** [Eski katalog şablonları](../../src/messages/templates.ts) ve [ürün önerileri için çevrimdışı kontrol](../../checks/relavium.py) geçmiş sözleşme kanıtlarıdır. [V2 gönderim yolu](../../src/storage/dispatch.ts) hazırlanmış zarfı denetler. Yeni ürün iş akışlarını bu sabit listelere, sağlayıcı adaptörüne veya şablon anahtarına göre dallanan koda eklemeyin. [Ayarlar](../../src/messaging/settings.ts) içindeki mevcut taşıma eşlemeleri, genel gönderici profilinden ayrıdır. Ürün adına yeni bir taşıma türü türetmeyin.

## Hedef akış ve ortak koşullar

```mermaid
flowchart LR
  P[Ürün, tercih sistemi veya destek uygulaması] -->|Tekil niyetler| A[REST v2]
  P -.->|M6 bağımsız toplu öğeler| A
  A --> Q[Ortak teslimat kaydı]
  Q -->|M5 tek bağlı rota| R[Sağlayıcı]
  R -->|Doğrulanmış kanıt| E[Teslimat olayları]
  E -->|Çekme veya M6 bildirim| P
  P -->|M7 vazgeçme sonrası iptal| A
  R -.->|M8 ayrı gelen ileti girişi| I[Kapsamlı gelen ileti olayı]
  I -.-> P
```

- **M5** sağlayıcıdan gelen teslimat kanıtını doğrular. **M6** ürüne olay bildirimi seçeneğini inceler. **M8** bir kişinin gönderdiği e-postayı ayrı girişte işler. Bu üç yönün kimlikleri, veri sözleşmeleri ve tekrar kayıtları ayrıdır.
- **M7** ürünün ayrı onaylı ticari gönderim yetkisini taşıma seviyesinde uygular. Ürün tercihlerini HodeConnect’e kopyalamaz. Alıcıdan gelen abonelikten çıkış isteği ürünün HTTPS adresine gider. Bu özellik tek başına ticari gönderim yetkisi vermez.
- Panelde uygulama, ortam, profil, teknik yetenek, etkin sınır ve kaynağı, son doğrulama, bekletme nedeni ve sorumlu ekip gösterilir. Ürün kararları için varsayım yapılmaz. İzin verilmemiş bir yetenek, kanıtı eksik bir yetenek ve hizmet kesintisi ayrı gösterilir.
- Her yeni taşıma yeteneği varsayılan olarak kapalı başlar. İzinli kapsamda yeni bir ileti metni veya şablon bu tür bir yetenek sayılmaz. Kullanılmadığında mevcut katı istemcinin istekleri, yanıtları ve olayları çalışır. Gerekirse ayrı yetki ve açık seçimle sunulur. Uygulama kodu sağlayıcıya göre dallanmaz. Gövde, alıcı ve serbest etiketler metrik etiketi olarak kullanılmaz.

## Alternatifler ve sonuçlar

Merkezi ürün kuralları aynı kararı iki sistemde tutar, veri aktarımını artırır ve her ürün değişikliğini ortak dağıtıma bağlar. Tüm kontrolleri çağırana bırakmak ise ortak gönderici yetkisi, teslimat engelleri ve mükerrer gönderim konusunda güvence vermez. Seçilen sınırda ürün hatalı bir tutarı veya süresi geçmiş bağlantıyı yazmışsa biçimsel olarak geçerli ileti taşınabilir. Ürün testleri bu riski karşılar. Platform teslimat hatasını ürünün iş hatasından ayırır.

**Sahipler ve yeniden değerlendirme.** Ürün ekibi alan testlerini kendi deposunda, platform ekibi [T102–116](../roadmap/acceptance.md#ortak-taşıma-kabulü) deneylerini en az iki anonim kapsamla yürütür. Operasyon sağlayıcı, veri saklama, kesinti, maliyet ve kurtarma kanıtını ayrı kaydeder. Anlık tercih garantisi, ürün verisine erişim, yeni kanal veya bağımsız müşteri sınırı gerekirse önce veri sahibi ve ilgili ekiplerle kararı yeniden açın. Uyuşmazlıkta yeni yeteneği kapalı tutun, önceki onaylı yolu ve olay geçmişini koruyun.
