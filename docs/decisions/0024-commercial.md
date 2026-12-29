# 0024 · Ticari e-postayı ayrı kapsamda taşıma

29 Aralık 2026 · Platform, operasyon ve ürün sahibi · [M7-01, M7-02, M7-03](../roadmap/phases/07-campaigns/README.md). [Ürün sorumluluğu](0021-transport-boundary.md), [iş yükü ayrımı](0020-product-fleet.md), [rota sabitleme](0022-provider-portability.md) ve [tekil niyet](0023-service-mail.md) korunur. Yerel geliştirme kararıdır.

## Sorun ve karar

Bugün bir işlemsel profil isteğe bağlı ayrılma başlıkları taşıyabilir. O başlıklardan izin çıkarmak, eski yazıcılara kendiliğinden yeni yetki verirdi. Bir kapsamın duraklatma, olay okuma ve iptal hakları bütün profillerine uygulanır. Aynı kapsamda yeni bir etiket bu nedenle yeterli değildir.

~~~mermaid
flowchart LR
  P[Ürün] --> S[Mevcut işlemsel kapsam]
  S --> W[İşlemsel işçi ve gönderen]
  P --> C[İzin ve kalıcı niyet]
  C --> M[Ticari kapsam ve açık profil hakkı]
  M --> Q[Ayrı kuyruk ve işçi]
  Q --> R[Onaylı rota ve ayrı gönderici alanı]
  R --> F[Doğrulanmış olaylar]
  F --> C
  U[Alıcı] -->|HTTPS POST| C
  C -->|Özgün anahtarla iptal| M
  W --> B[Ortak teknik engeller ve kapasite defteri]
  Q --> B
~~~

- Aynı ürün için farklı uygulama kimliği, aynı proje ve ortam. Yeni kapsamda yalnız REST v2, ayrı kimlikler, açık profil listeli yazıcı, durum, iptal ve ürün olay okuyucusu gerekir. Tek tek denetlenen göndericilerin sınıfı `marketing`, rotanın `commercial` alanı `true` olmalıdır. Karışık kurulum reddedilir. Sınıfı istemci belirlemez. Ürün izin, sıklık, kitle, görünen çıkış bağlantısı ve içerikten sorumludur.
- Ürün kararı göndermeden hemen önce verilir. Bir niyet bir alıcı ve bir onaylı HTTPS bağlantısı taşır. Zamanlama üründe kalır. Tekil ve bağımsız toplu öğeler aynı denetimden geçer. Kayıp kabulü özgün anahtarla sorgula. Vazgeçmede yeni bir kabul yaratmadan iptal et. Sağlayıcıya devredilen ileti geri çağrılamaz.
- Yerel geliştirmede ağsız alıcı, canlıda yalnız özel olarak onaylanan SES üretim rotası. Yönetici açık gönderici ve yetki listesini teklif eder. Yayın sahibi kurulum ile etkinliği ayrı imzalar. Sağlayıcı kanıtında ticari kullanım kararı, itibar ayrımı ve [iki başlığın aynı geçerli DKIM imzasında olması](https://www.rfc-editor.org/rfc/rfc8058.html#section-4) doğrulanır. [SES liste yönetimi](https://docs.aws.amazon.com/ses/latest/dg/sending-email-subscription-management.html) etkinleştirilmez. Ürünün bağlantısı ve tercih kaynağı korunur. Ayrı alan adı, sağlayıcının hesap veya IP itibarının bağımsızlığını kanıtlamaz.
- Ticari ve işlemsel kapsamların gönderen alan adları ayrıdır. Aynı trafik türündeki kapsamlar bu kuralla birbirinden ayrılmaz. Teknik havuz payları birlikte denetlenir. Bağımsız uygulama maliyeti ve isteğe bağlı kota, ortak güvenlik engelleri ve sağlayıcı tavanı birlikte korunur. Ayrı veritabanları ortak engellerin ve kapasite defterinin eşgüdümünü zorlaştırırdı. Aynı veritabanındaki kilit ve kaynak paylaşımı nedeniyle yük altında öncelikli gecikme ayrıca ölçülür.
- Yeni SQL geçişi yoktur. Sıradan düşük öncelikli iş için mevcut `billing` kuyruk şeridi ve öncelik hakkı olmayan adres başına kapasite anahtarı kullanılır. Yetki, rapor ve şablon uyumu için `v2.class` ve kapsam kullanılır. İç şerit bir iş kategorisi belirtmez.

### Sorumluluklar ve yeniden değerlendirme

Ürün kalıcı izin defterini ve bekleyen iptalleri, platform yetki bağını ve yük ayrımını, operasyon yayın, kanıt ve kurtarmayı yönetir. [M4f-10, M6-06 ve saha onayı](../runbooks/commercial.md) gereklidir. Bir yazıcının iptali yeni kabulleri o anahtar için keser. Önceden kabul edilen işler son durum, iptal ve ürün olay okuyucusu korunduğu sürece geçerlidir. Tüm aktarımları durdurmak için kapsamı duraklatın. Şablon yönetimi ayrı izindir.

Teknik süreyi son veritabanı okumasında sınırlarız. Bir kontrol değiştiğinde havuzdaki açık bağlantı da eski tanıkla devam edemez. Yalnız işi alan işçi aynı birincil ve bağda tek bir duraklatma veya iptal sonrasında önceki tanıkla kendi denemesini kapatabilir. Başlamamış çağrının rezervasyonunu iade eder veya başlamış çağrının sonucunu kaydeder. Bu istisna yeni aktarıma, ikinci değişikliğe veya tanığı yenilemeye izin vermez. [Bakım sırasını](../runbooks/commercial.md#tanığı-uzlaştırma) izleyin. Yeniden denetim duraklatma gerektirir. Her yenilemede sıradaki işleri yeni nesle kilitlemek, kesintisiz imzalı yenilemelerde geçerli niyetleri düşüreceği için uygulanmadı. Tercih ve iptal uzlaştırması ürün sahibiyle yapılır. Sağlayıcı, ortak veritabanı, itibar ayrımı veya ürün iptal garantisi değişirse kararı yeniden açın.

## İnceleme ve dönüş

[T111–113](../roadmap/acceptance.md#ortak-taşıma-kabulü) kapsamında eski ve yetkisiz yazıcı, karışık sınıflar, kanıt eksikliği, erişim kaybı, duraklatılmış kuyruk, geç kanıt, iptal yarışı ve maliyet ayrı sınanır. Ticari kapsamı duraklat, okuyucu ve iptali açık tut. Kuyruğu, geç kanıtı ve alıcı tercihlerini uzlaştırmadan açma. Eski sürüm yeni sınıfı tanımaz. Geçmişi koruyarak uyumlu bir ileri düzeltme yayımla. Paylaşılan kuyruk, başka sağlayıcı, ortak gönderen alanı veya kesin geri çağırma gereksinimi doğarsa kararı yeniden aç.

**Karar incelemesi · 29 Aralık.** Tek kapsamda profil bekletme eski işleri koruyabilir fakat ayrı okuyucu, iptal, kuyruk ve harcama sınırı vermez. Bu yüzden yeni kapsam gerekir. Alan çakışmasını birlikte incelenen envanterde denetle. Ayrı kurulumlarda operasyon diğer envanterleri de kontrol eder. İzin kaynağına erişilememesi ürünün yeni işleri durdurmasını gerektirir. Teknik iptal veya olay okuma hakkı kaybolursa platform ticari gönderimi bekletir. Kapsamı tamamen kapatmak okuma ve iptali de durduracağından ilk müdahale duraklatmadır. Operasyon onay kaydında uygulama, rota, profil, geçerlilik, denetçi ve dış kanıtı birlikte arşivler.

**Birinci inceleme · 29 Aralık.** Ticari kapsamın [değişmez akış doğrulayıcısı](../../src/storage/transaction.ts) `key-check` amacıyla `v1-commercial` değerini kullanır. Önceki tüm kapsamlarda `v1` korunur. Aynı kimlikte trafik türünü değiştirmek, kuyruk boş olsa bile saklanan makbuzları ve geçmişi paylaşırdı. Bu yüzden iki yönde de yeni kapsam zorunludur. Eski doğrulayıcıyı değiştirmeyin. Ayrıca imzalı bağdaki açık istemci sertifikaları bütün geçerlilik aralığını kapsar. Duraklatma kararı bağımsız tanık ve havuz yenilemesi gerektirir. [İşletim rehberi](../runbooks/commercial.md) bu kesintide iptal kuyruğunu korur.

**İkinci inceleme · 29 Aralık.** Güncel ticari sertifikaların sunuluş sırası yetkiyi değiştirmez. Yeni sertifika yeni bağlantı denetimi gerektirir. Ticari nesilde önceki çift taşınmaz. Yeni taslağın arşivlenen yayın kaydını geçersiz kılması nedeniyle etkin bağ sürerken taslak da kilitlenir. Kısa süreli bakım sırasında iptalleri ürün kalıcı olarak biriktirir. Ortak hesabın kullanımı varsayılan olarak dış tüketimdir. Yalnız [bağımsız olarak uzlaştırılan ve aynı havuzda kalacak alıcılar](../runbooks/commercial.md#ortak-hesap-ve-yenileme) ikinci kez düşülmez. Hesap dışı tüketim ve belirsiz kayıtlar için pay ayrılır.
