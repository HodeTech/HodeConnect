# Entegrasyonu izleme ve alarm standardı

[Bağımsız platform alarmını](../runbooks/observability.md#m4g) HodeConnect işletir. Ürün bu alıcıya bağlanmaz, kimlik bilgisi almaz ve dış ağ izinlerini değiştirmez. Ürün kendi kuyruk yaşını, hata oranlarını ve son başarılı olay okumasını ayrıca izlemelidir. Platformdan alarm gelmemesi teslimat kanıtı sağlamaz.

[Ticari gönderimde](subscriptions.md) iki kapsamın kuyruk yaşını, kabulden işçi alımına gecikmesini, bekleyen maliyeti, iptal ve şikâyet sonuçlarını ayrı izleyin. Üründe tercih kaynağı kesintisini, geçersiz POST ve uzlaştırılamayan iptal sayılarını izleyin. Adres, belirteç ve bağlantı kaydetmeyin.

[İsteğe bağlı imzalı bildirimler](notifications.md) yalnız ayrı izinle açılır. Düzenli olay okumasını sürdürün.

**[v2](v2.md) ölçümleri.** Kabul sayısını alıcı sayısından ayırın. Kayıp yanıtta makbuz sorgusunu, bekleyen iptali ve her alıcının son durumunu izleyin. Ek izinler `extensions`, toplu istekler `batch` olarak kaydedilir. HTTP koduna ek olarak her öğenin sonucunu izleyin. Sunucu tarafında doğrulama `validate`, dosya `asset`, makbuz ve teslimat kanıtı sorguları `status` ve niyet iptali `cancel` olarak gruplanır. Ham URL, içerik, alıcı, anahtar ve şablon değişkenlerini etiketlemeyin.

[Başlangıç](README.md) · [Hata ve kesinti yönetimi](operations.md) · [Olay tüketimi](events.md) · [Platformun gözlemlenebilirlik sözleşmesi](../engineering/observability.md)

Her entegrasyon iki soruya yanıt vermelidir. **Uygulama ne göndermeyi amaçladı ve HodeConnect neyi kabul etti?** **Kabul edilen her alıcı için en son doğrulanmış sonuç ne?** Uygulama kendi iş kuyruğunu, HTTP istemcisini ve olay tüketicisini ölçer. HodeConnect operasyonu kendi işçilerini ve sağlayıcı geri bildirimini izler. Uygulama anahtarı platformun tanılama uçlarına erişim sağlamaz.

## 1. Kayıtları ilişkilendir

| Değer | Nerede kullanılır? | Kural |
| --- | --- | --- |
| Ürünün iş kimliği | Ürün veritabanında iş, niyet ve alıcı eşlemesi | Kullanıcıya ve destek personeline yalnız yetkili oldukları kaydı göster |
| `Idempotency-Key` | Kalıcı gönderim kaydı ve özgün isteğin tekrarı | Gizli tut. Günlükte, URL’de, izde veya alarmda kullanma |
| `X-Request-Id` | HodeConnect HTTP işleyicisinin ürettiği yanıtta. Hata JSON’unda ayrıca `requestId` | Deneme bazında korumalı tanı kaydına al. Her tekrarda değişebilir. Zaman aşımında bulunmayabilir |
| v2 makbuzundaki `id`, `selection` ve `recipients` | Korumalı iş kaydında API sürümü, seçilen profil, varsa şablon ve içerik sürümü ile alıcı eşlemesi | Tek niyeti say. İptal ve son durumları her alıcının `messageId` değeriyle ayrıca izle. Sınırsız sayıda şablon adı veya sürümünü metrik etiketlerine taşıma |
| `message.id` ve `revision` | Durum, iptal, olay ve kalıcı ürün görünümü | Her alıcı ayrı izlenir. Kısıtlı operasyon kaydında eşleştir. Boyutu sınırsız bir metrik etiketi oluşturma |
| `eventId`, `nextCursor` ve akış nesli | Olay okuyucusunun kalıcı konumu ve tekrar kontrolü | Ham imleci günlük veya destek kaydına ekleme. Son başarılı kayıt zamanını ölç |
| `receipt` | Panelden başlatılan bağlantı denetimi | Yalnız denetim sonucuyla karşılaştır. Mesaj veya HTTP isteği kimliği olarak kullanma |

Zamanları UTC kaydet. Geçen süre için yerel monoton saat kullan. Sunucunun `acceptedAt`, `updatedAt` ve olayın `recordedAt` zamanlarını ürünün kendi saatinden ayır. Saatler uyuşmuyorsa çapraz sistem gecikmelerini kesin ölçüm olarak sunma.

### Günlükler ve izler

İzin verilen alanları açıkça seç. Aşağıdaki örnek [geçici ret yanıtını](operations.md#3-http-karar-tablosu) kaydeder. HTTP yanıtı gelmediyse `status` ve `requestId` alanlarını atla. İstemcide güvenilir sınıflandırma yoksa sabit bir `unconfirmed` sonucu kullan.

```json
{
  "time": "2027-02-01T10:00:02Z",
  "operation": "submit",
  "environment": "development",
  "status": 429,
  "code": "throttled",
  "requestId": "req_0123456789abcdefghijklmn",
  "attempt": 2,
  "durationMs": 135,
  "retryAfterSeconds": 30,
  "decision": "retry_scheduled"
}
```

- [Referans Node.js istemcisi](../../scripts/integration/email.ts) başarılı istekte yalnız doğrulanan gövdeyi döndürür. Başarılı çağrıda da istek kimliği gerekiyorsa kendi taşıma katmanında yalnız `X-Request-Id` başlığını seç. Tüm başlıkları kaydetme.
- Üründe her HTTP denemesi için kısa bir istemci span’i oluştur. Kuyruk beklemesini ayrıca ölç. Ürün işlemi, arka plan işçisi ve olay tüketimi arasındaki ilişkiyi yerel izleme aracında koru. HodeConnect kendi sunucu izini başlatır. Gelen `traceparent` veya `baggage` ile birleşik iz varsayma. Sistemler arasında gerektiğinde `requestId` ile ara.
- E-posta, ad, konu, şablon gövdesi, değişken, kod, `reference`, ham istek, yanıt, hata nesnesi, URL, özel anahtar, sertifika ve belirteç kaydetme. HTTP ara katmanı, iş kuyruğu, hata raporlayıcısı ve APM otomatik yakalama ayarlarını da kontrol et.
- Erişim ve saklama süresini veri sınıfına göre belirle. Alarm hedeflerine yalnız sabit hata sınıfı, etkilenen ortam, zaman, büyüklük ve müdahale bağlantısı gönder. Ayrıntılar erişimi sınırlı işletim ekranında kalır.

## 2. Uygulamanın asgari ölçümleri

Adlar örnektir. Mevcut ölçüm aracına eşdeğerlerini ekle. Bunları HodeConnect tarafından sunulan hazır metrikler olarak sorgulama. Etiketlerde yalnız tanımlı ortam, işlem, iş sınıfı ve sınırlı sonuç kümesi kullan. Ham hata, URL, müşteri, mesaj, olay, iş, kopya adresi veya istek kimliğini etiket yapma.

| Örnek ölçüm | Tür ve hesap | Yakalanan sorun |
| --- | --- | --- |
| `mail_client_requests_total` | Sayaç. Her HTTP denemesi için işlem ve sonuç sınıfına göre bir kez | Hız kısıtı, yetki, doğrulama, zaman aşımı ve geçici hizmet hataları |
| `mail_client_duration_seconds` | Histogram. Çağrının başından doğrulanmış sonuca veya hataya kadar | İşleme göre p50, p95, p99 ve zaman aşımı payı |
| `mail_outbox_pending`, `mail_outbox_oldest_seconds` | Anlık değer. Gönderim zamanı gelmiş bekleyen niyetlerin sayısı ve en yaşlısının gecikmesi | İşçi durmuş veya kapasite yetersiz. Geleceğe planlanan işleri dışarıda tut |
| `mail_intents_total` | Sayaç. Ürün niyeti ilk kez kabul edildiğinde veya kabul öncesi kesin sonuca ulaştığında bir kez | HTTP tekrarlarını gerçek gönderim hacminden ayırır |
| `mail_unresolved`, `mail_unresolved_oldest_seconds` | Anlık değer. Kayıp kabul, sağlayıcı belirsizliği, açık iptal ve inceleme için ayrı | Uzlaştırılmadan bekleyen veya yinelenme riski olan işler |
| `mail_messages_current` | Anlık değer. Her mesaj kimliğinin son kalıcı durumuna göre adet | Teslimat, gecikme, şikâyet, geri dönme ve engelleme. Kopyalar ayrı sayılır |
| `mail_feed_last_commit_timestamp_seconds` | Anlık değer. Boş olsa bile son başarıyla kaydedilen sayfanın zamanı | Trafiği olmayan sağlıklı okuyucu ile durmuş okuyucuyu ayırır |
| `mail_feed_lag_seconds`, `mail_effects_pending` | Son dolu sayfada olayın kayda geçmesiyle tüketilmesi arasındaki gecikme ve bekleyen ürün eylemleri | Okuma veya sonraki işlemler geride kalmış. Eski gecikmeyi boş sayfada güncel trafik diye gösterme |
| `mail_identity_expiry_timestamp_seconds` | Sertifika, erişim bağı ve API anahtarı için bilinen en erken bitiş zamanı | Yenileme penceresine girildi veya kimlik eskidi |

Bir deneme tekrarlandığında HTTP sayacı artar. Aynı `202` ikinci kez geldiğinde kabul edilen niyet sayısı artmaz. Birincil alıcı ve iki kopya için tek niyet ve üç mesaj vardır. `delivered` ardından `complained` gelirse son durum tablosunda yalnız şikâyet sayılır. Olay geçmişi ayrıca korunur. Kesin adetleri kalıcı kayıtlardan uzlaştır. Ölçümler kaybolabilir.

## 3. Alarm koşulları ve ilk müdahale

Boş akışta imleç sabit kalabilir. Her başarılı sayfa işleminde son kayıt zamanını da güncelle. Alarmı bu zamanın yaşına bağla. Okuma gecikmesini, sayfa işleme hatalarını ve bekleyen ürün eylemlerini ayrı izle.

Devreye almadan önce her iş sınıfı için geçerlilik süresi, kabul hedefi, okuma sıklığı, izin verilen gecikme, deneme bütçesi, kimlik yenileme payı ve alarm sahibini [teslim formuna](template.md) yaz. Aşağıdaki göreli koşulları bu değerlerle yapılandır. Verilen örnek eşikler hizmet garantisi oluşturmaz.

| Koşul | Öncelik ve sahibi | İlk işlem ve kapanış kanıtı |
| --- | --- | --- |
| Beklenmeyen kapsam veya gönderen, TLS güven hatası, doğrulanmış yetki kaybı | Derhal · ürün ve platform | İlgili kimlikle gönderimi kes. Eşleşmeyi ve yetkili keşfi doğrula |
| Kabul belirsizliği veya `unknown` | Her olayda inceleme · ürün operasyonu | Etkilenen niyeti tut. Kimlik ve geri bildirimle sonucu çöz. İnceleme süresi aşılırsa nöbetçiye yükselt |
| En eski bekleme kabul hedefini geçti veya son tarihe kalan süre bir denemeyi karşılamıyor | Acil · ürün işçisi sahibi | Kuyruğu, yeniden denemeleri ve kapasiteyi incele. Süresi geçenleri ayır. Kuyruk yaşı hedefe dönmeli |
| Tekrarlanan `429` veya `503` ve büyüyen kuyruk | Yükselen · çağıran ekip, gerekirse platform | Eşzamanlılığı düşür, `Retry-After` uygula. Kapasite ve duraklatma kararını doğrula |
| Okuyucu hiç başlamadı, örneğin üç okuma aralığı boyunca başarılı sayfa kaydı yok veya `410` alındı | Acil · olay tüketicisi sahibi | Konumu koru, [kurtarmayı](events.md) çalıştır. Yeni kayıt, kapanan boşluklar ve tekil eylemler kanıtlanmalı |
| Geri dönüş, şikâyet veya engel sayısı olağan seviyeyi geçti | Ürün ve teslimat sorumlusu | Etkilenen akışı sınırla. Alıcı kaynağını ve izni kontrol et. Engeli aşma |
| Bitiş zamanına kalan süre, yenileme ve geri dönüş için ayrılan süreden az | Platform ve ürün altyapısı | [Kimlik yenileme](network.md) başlat. Yeni bağlantı doğrulanmalı ve eski erişim kapanmalı |
| Ölçüm kaynağı kayboldu veya işçi beklenirken hiç veri yok | İzleme sorumlusu | Son ölçüm zamanını ve işçi yaşam sinyalini kontrol et. Eksik seriyi sıfır hata olarak yorumlama |

**Düşük trafik** için oranla birlikte mutlak sayıyı ve pencereyi göster. Sıfır çağrıda başarı oranı tanımsızdır. Tek bir ciddi kapsam hatasını yüzde eşiğine bağlama. **Yüksek trafikte** kapsam başına bekleme süresini, işçi doygunluğunu ve alıcı sayısını birlikte izle. Prometheus kullanıyorsan sayaç sıfırlamasını her seri için toplama öncesinde işle. Örneğin `sum by (operation) (increase(mail_client_requests_total[5m]))`.

**Şablon ve rapor tanısı.** [HodeConnectTemplateFailure](../runbooks/observability.md#templatefailure) platformda bir kapsamdaki yönetilen v2 iletilerinin yakın geçmişteki başarısızlığına işaret eder. Uygulama ekibi erişimi olan operatörle **Kullanım → Kabul edilen grup → Şablonlu** görünümünde aile, sözleşme sürümü, içerik sürümü ve dili karşılaştırır. Zamanlanmış işleri yakalamak için kabul aralığını geriye genişlet. Bildirimi doğrudan şablon hatası sayma. Göndereni, erişimi ve rotayı kontrol et. Şablonsuz gönderimleri ayrı ölç. Raporun ölçüm zamanını ve kısmi veri uyarısını izle. İşçi ölçümü eskimişse alarmın susması toparlanma kanıtı sağlamaz.

**Bağımsız bildirim** kullan. HodeConnect kesintisinin tek alarmını aynı e-posta yolundan gönderme. Tekrarlanan alarmları aynı olayda grupla. Düzelme bildirimi için alarmın susmasına ek olarak işçi, veri kaynağı ve kuyruk toparlanmasını doğrula.

## 4. Kabul provası

1. Sentetik ortamda aynı niyeti iki kez ilet. İki denemeyi, tek kabulü ve doğru sayıda mesajı say.
2. Zaman aşımı, geçici ret ve yetki kaybı için yerel test yanıtları kullan. Karar kayıtları ve bekleme süreleri [hata tablosuyla](operations.md) eşleşmeli.
3. Olay işçisini durdur, boş sayfalı sağlıklı akıştan farklı alarm ürettiğini gör. Çalıştırınca kayıtlı konumdan sürdür ve tekil eylemi doğrula.
4. İzleme kaynağını yalıtılmış testte durdur. Bağımsız alarm ve düzelme bildirimini doğrula. Sentetik verilerin günlük, iz, etiket ve alarm metnine taşınmadığını denetle.
5. Test tarihi, ortam, sürüm, ekran ve müdahale bağlantıları, sorumlu ve kalan eksikleri kaydet. [Platform izleme provası](../runbooks/observability.md) ürünün kendi ölçümlerinin yerini tutmaz.

### V2 tanı sinyalleri

`HodeConnectTemplateFailure` yönetilen şablonla kabul edilmiş, `HodeConnectDeliveryFailure` diğer iletileri kapsar. İkinci gruba doğrudan içerik ve içerik modu kaydedilmemiş geçmiş zarflar da girer. [Ölçüm](../../src/observability/diagnostics.ts) son 15 dakikada güncellenmiş `failed` kayıtlarının varlığını gösterir. Önizleme hatalarını ve kabulden önceki `422` yanıtlarını ürün tarafında ayrı izle. `HodeConnectAssetQuarantine` süresi dolmamış en eski karantina kaydının yaşı beş dakikayı aşınca devreye girer. [Üç alarm](../../observability/prometheus/rules.yml) için de koşulun güncel işçi ölçümüyle 30 saniye sürmesi gerekir. [İşletim adımları](../runbooks/observability.md#templatefailure) ile önce ölçümün güncelliğine bakın. Tarayıcı geri gelmeden karantinayı elle geçmeyin. Alarm bir yeniden gönderim talimatı değildir.

## Kapsam sağlığı ve sınıflandırma

Panelde Kullanım bölümünde yönetici ve operasyon, son 24 saatte kabul edilen alıcıları ve bütün tarihlerdeki açık işleri birlikte görür. Dönem, zaman temeli ve içerik filtreleri alttaki inceleme raporunu değiştirir. Başarılı olay okuması API erişim zamanını da güncelleyebilir. [Örnekleme](../../src/storage/transaction.ts) yoğunlukta atlanabilir. Yakın zamandaki API erişimi yeni mesaj kabulünü, olay okuması da tüketicinin sayfayı kaydettiğini kanıtlamaz. Ürün kendi kalıcı imlecini, uygulanmamış yan etkileri ve son başarılı işlem zamanını ayrı izlemelidir. Platform son teslimat zamanlarını sağlayıcı kanıtından alır. Çalışma anındaki kimlik ve rota süreleri Uygulamalar ekranındadır. Sağlık verisi yoksa bağlantıyı doğrulanmış sayma.

Tür ve sürüm yalnız kayıtlı doğrudan iletilerde kullanılabilir. Raporu dönem, uygulama, profil, tür ve gerekirse sürüme daralt. CSV yalnız güncel, tam rapordan alınır. Tür, sürüm, alıcı veya ileti kimliğini Prometheus etiketi yapma. Ölçüm varsayılan olarak açıktır. Yönetici kural tanımlamadıkça işletme kotası uygulanmaz. Uyarı eşiği gönderimi durdurmaz. Zorunlu kural için önce simülasyon yap, eksik geçmişi ve uygulamaya etkisini incele. Tür kotası etiketsiz iletileri saymaz. Uygulama genelinde sınır isteniyorsa ayrıca tanımla.

## Uygulama sağlığı ile raporu karşılaştırma

[Panel özetinde](../../src/staff/usage.ts) geleceğe planlı işler ayrı sayılır. Bekleyenler, kuyruğu, yeniden deneme bekleyenleri, aktarım hâlindekileri ve vadesi gelmiş planlı işleri kapsar. İptal bekleyen kayıtlar aktarımda veya belirsiz olabilir. Bu sayıları kuyruk toplamına tekrar eklemeyin.

Gönderim ve teslimat gecikmesi ilk planlanan andan itibaren ölçülür. Gönderimde ücretlendirilen ilk denemenin başlangıcı, teslimatta ilk geçerli teslimat kanıtının zamanı kullanılır. Teslim, ret ve şikâyet oranlarının paydası aynı 24 saatlik kabul grubunda gönderilen alıcı sayısıdır. Gönderim yoksa bu oranlar tanımsızdır. Aynı alıcının teslimi ve sonradan gelen şikâyeti iki orana da yansıyabilir. [Teslimat ayrıntısını](operations.md#aktarım-sırasında-iptal-ve-teslimat-kanıtı) ayrı okuyun.

Dönem raporunda kapsamı, zamanı, profili, doğrudan içerik için tür ve sürümü veya yönetilen içerik için şablonu seçin. Aynı filtreyle CSV'yi karşılaştırın. Maliyeti gönderim denemeleri ve ilgili ücret dönemi üzerinden sağlayıcıyla uzlaştırın. Bekleyen iptalin yaşını, eşlenmemiş olay sayısını ve imleci ilerlemeyen, en az bir kayıt içeren sayfaları ayrıca izleyin.

## Etkin üretim bağlantısının süresi

Platform ekibi [bağ yenileme alarmını](../runbooks/observability.md#bindingexpiring) API ve işçi için ayrı izler. Ürün tarafı kesinti sırasında yeni işi bekletir, durumunu bilmediği başvuruları aynı kimlikle [uzlaştırır](operations.md). Bağ süresinin dolması, kabul edilmiş bir e-postanın iptal edildiğini göstermez.

### Toplu gönderim ve isteğe bağlı bildirim

HTTP durumunu ve [öğe sonuçlarını](batch.md) ayrı sayın. 200 içinde kota reddi olabilir. İstek düzeyinde 429 hiçbir öğe üretmeyebilir. Kayıp yanıtta uzlaştırılmamış anahtarların sayısını izleyin. [Bildirim](notifications.md) alan üründe son kalıcı kayıt, yinelenen olay ve imza retlerini izleyin. Ürünün son başarılı çekmesini ayrıca ölçün. Alıcı, anahtar, imza, olay kimliği veya gövdeyi metrik etiketi yapmayın.
