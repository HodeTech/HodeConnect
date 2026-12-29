# M6-04 · Özel olay bildirim işçisi

[Taşıma kararı](../decisions/0023-service-mail.md) · [Alıcı sözleşmesi](../integrations/notifications.md) · [Yerel prova](../../test/notifications.test.ts)

**Varsayılan kapalı.** Her hedef için ayrı hizmet hesabı, ayrı süreç, ayrı yazılabilir durum dizini ve ayrı `events.read` kimliği kullanın. Ürünün mevcut olay okuyucusunu kapatmayın. Bildirim işçisi PostgreSQL, sağlayıcı, personel veya ürün veritabanına bağlanmaz. E-posta işçisine yeni bir ağ izni gerekmez. Üretim için [imzalı kurulum](product-release.md), iş yükü kimliği, yetki iptali ve hedefte bağımsız kabul gerekir.

## Plan ve dosyalar

1. Hedef sahibi ürün yöneticisiyle kapsamı ve dinleyiciyi doğrulayın. Hizmet sahibinden TLS sunucu açık anahtarını ayrı onaylı kanaldan alın. Aynı kapsam ve nesille alıcıdan onay alın. Mevcut ağ geçidi kapsam başına tek kaynak eşini ve SNI adını kabul eder. İşçiyi bu eş üzerinden çıkan, üründen ayrı bir hizmet hesabında çalıştırın. Yeni bir kaynak IP kendiliğinden yetki kazanmaz. Ağ geçidinde sadece işçinin özel adresinden hedefin özel IP ve portuna, ayrıca atanmış API’ye çıkış verin. Ürüne yalnız bu kaynaktan gerekli portu açın. Genel DNS, internet çıkışı ve yönlendirme gerekmez.
2. Salt okunur korumalı dizine aşağıdaki biçimde `plan.json` yerleştirin. Örnek değerleri kullanmayın. Hedef sunucu adı `.internal` ile bitmeli. Kaynak API adı, [imzalı ağ planındaki](../integrations/network.md) tam SNI adı olmalıdır. Örneğin `api.service.example.org` desteklenir. IP, RFC 1918 IPv4 olmalı. Yalnız development için 127.0.0.1 kabul edilir. İşçi IP’ye bağlanır, isim için SNI ve sertifika denetimi yapar. Yenilemede bir veya iki onaylı SPKI SHA-256 değeri kullanılabilir. `validUntil` tam saniyeli UTC tarih metnidir (`YYYY-MM-DDTHH:MM:SSZ`). Bilinmeyen alanlar ve aynı IP ile portu paylaşan kaynak ve hedef reddedilir. IPv6 desteklenmez. İki uçta da sunucu adı sertifikanın DNS SAN alanında bulunmalı. İşçi ve alıcı saatlerinin NTP eşitlemesini kontrol edin ve fark 300 saniyeye yaklaşmadan alarm verin.
3. Aynı dizine `source-ca.pem`, `source-cert.pem`, `source-key.pem` ve `token` ile ürün tarafı için bağımsız `destination-ca.pem`, `destination-cert.pem`, `destination-key.pem` koyun. `signer.pem` yalnız bu aboneliğin Ed25519 imza anahtarıdır. Özel dosyaları kasadan bağlayın. Dizin 0700, özel dosyalar 0600 ve yalnız hizmet kullanıcısına okunur olmalı. TLS kimliği, imza anahtarı ve API kimliği ayrı yenilenir. Anahtarları komut argümanı, depo veya log içine koymayın.

~~~json
{
  "scope": "example/mail/backend/production",
  "subscription": "delivery",
  "generation": "bfe3d700-c049-4efe-b80e-a09c110d2507",
  "api": {"name":"api.example.internal","address":"10.10.1.2","port":443,"serverKeys":["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]},
  "target": {"name":"events.example.internal","address":"10.10.2.2","port":443,"serverKeys":["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"]},
  "signers": ["cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"],
  "validUntil": "2030-02-03T10:00:00Z"
}
~~~

SPKI özetini doğrulanmış açık sertifikadan `openssl x509 -in server.pem -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256` ile okuyun. İmza açık anahtarı için ilk işlem yerine `openssl pkey -pubin -in signer-public.pem -outform DER | openssl dgst -sha256` kullanın. Komut zincirindeki her çıkışın başarılı olduğunu doğrulayın. JSON alanlarına yalnızca 64 küçük harfli onaltılık karakteri yazın. Komutun çıktı etiketini almayın. İmza anahtarını veya beklenen TLS kimliğini ürün isteğinden almayın.

## Başlatma

Test edilmiş imajdaki Node 22.23.1 ile çalıştırın. Aşağıdaki dizinler örnektir. Durum alanı yalıtılmış, şifreli kalıcı yerel diskte 0700 olmalı. İşçi kimliği sahibi olmalıdır. SQLite tek satırda geçerli imleci, önceki 64 konumu, bekleyen olay kimliğini ve olayla sonraki konumun özetini, deneme ve durdurma bilgisini saklar. Mesaj içeriğini yazmaz.

~~~sh
WORKER=dist/src/notifications/main.js
CONFIG=/run/notifications
STATE=/var/lib/notifications
node "$WORKER" digest "$CONFIG"
~~~

Çıktıyı ikinci bir gözle plan, kapsam ve hedef sahibiyle karşılaştırın. Okuyucunun `credentials[]` kaydındaki `notifications` değeri bu özettir. İmzalı kurulumda kayıt özetini ve API eşlemesini birlikte yenileyin. API adresi ile güven kökü bağımsız onaylı kurulumdan gelmeli. Bağ denetim modundayken `GET /v2/extensions` içinde `notifications` değeri `null` kalır. Olağan bağlantı denemesini `GET /v2/capabilities` ile tamamlayın. Etkin bağa geçtiğinizde işçiyi çalıştırmadan önce ayrı anahtarla tam olarak `scope`, `batch: null` ve `notifications` alanlarını bekleyin. Kapsam ile plan özeti yerel değerlerle eşleşmelidir. [İmzalı bağda](../../src/access/binding.ts) güncel ve geçişteki her küme için toplam altı, bunların içinde en çok beş ürün çifti desteklenir. Beş ürün ve bir işçi veya dört ürün ve iki işçi kullanılabilir. Her işçi ayrı hedef, abonelik, nesil, anahtar ve durum dizini gerektirir. Yer yoksa mevcut okuma hakkını kaldırmayın, yeni hedefi açmayın. Ürünün bağımsız olay okuyucusunu koruyun. İşçinin okuması panelde ürünün son API veya olay okuma zamanını yenilemez. Her çifti etkinleştirmeden önce kendi kimliğiyle bağlantı denemesinden geçirin. Kaynak bağı en fazla 24 saat geçerli olabilir. Yenilenen dosyalar süreç başında okunur. Bağ, belirteç, plan veya sertifikalardan ilk süresi dolandan önce yenilemeyi ve aynı durumla yeniden başlatmayı tamamlayın. Tek işçi çalıştırın. Yeni nesil için `init` yalnız bir kez ve servis kapalıyken çalışır. Sonraki başlangıçlarda yalnız `run` kullanın.

~~~sh
node "$WORKER" preflight "$CONFIG"
node "$WORKER" init "$CONFIG" "$STATE"
node "$WORKER" status "$CONFIG" "$STATE"
node "$WORKER" run "$CONFIG" "$STATE"
~~~

`preflight` anahtar ve sertifika dosyalarını okur. Kaynakta bir sayfayı, güncel yetkiyi ve hedef TLS kimliğini doğrular. POST göndermez, imleci değiştirmez. Alıcının istemciye izin verdiğini ve kalıcı yazdığını ayrı bir sentetik teslimatla sınayın. `init` mevcut dosyayı veya sembolik bağı izlemez. API veya hedefin adı, IP’si ya da portu değişirse önce uzlaştırın. Yeni nesil, onay ve yeni durum dizini kullanın. Uç bilgisi kaydetmeyen önceki deneme sürümünün durum dosyası da taşınamaz.

Örnek systemd hizmetinde benzersiz bir hizmet kullanıcısı, incelenmiş salt okunur kurulum, şifreli durum diski ve erişimi sınırlı yapılandırma dizini kullanın. Yalnız onaylı iki uç için çıkış izni verin. Otomatik başlatmadan önce tek işçi çalıştığını ve alarmın e-posta hattından bağımsız ulaştığını kontrol edin.

~~~ini
[Unit]
After=network-online.target
StartLimitIntervalSec=300
StartLimitBurst=3

[Service]
User=hc-notify-delivery
WorkingDirectory=/opt/hodeconnect
StateDirectory=notifications
StateDirectoryMode=0700
UMask=0077
ExecStart=/usr/bin/node dist/src/notifications/main.js run /run/notifications /var/lib/notifications
NoNewPrivileges=true
ProtectSystem=strict
Restart=on-failure
RestartPreventExitStatus=1 2
RestartSec=10
TimeoutStopSec=15
~~~

## Alarm ve müdahale

- İşçi yaklaşık 30 saniyede bir UTC zamanı, kapsam, abonelik, nesil, süreç başından beri onay sayısı, bekleyen iş ve deneme sayısı ile son başarılı sayfa okuma zamanını (`lastReadAt`, Unix milisaniye veya null) yazar. Son okuma alıcı onayını kanıtlamaz. Çıktıyı yalnız yetkili işletim ekibine açın. 90 saniye sinyal gelmemesini, sürekli `source_error`, `contended`, çıkış kodu 1 veya 2 ve sertifika süresini bağımsız izlemede alarma bağlayın. Alarmı aynı e-posta hattına bağımlı bırakmayın. 1 kurulum veya yerel hata, 2 kalıcı durma anlamına gelir. Kod 2 için otomatik tekrar döngüsü kurmayın.
- Her HTTPS çağrısı dört saniyeyle sınırlıdır. Boş sayfada da yetki denetlenir. Durdurma sinyali alınca yeni teslimat başlamaz. Yerel yazım hatasında önce ürün kayıtlarıyla uzlaştırın. Son ağ isteğinin sonucu kaydedilememiş olabilir. Ürün 204 vermeden imleç ilerlemez. Deneme ağ çağrısından önce kalıcı yazılır. Süreç o sırada kesilirse yeniden başladığında on saniyelik bekleme dolduktan sonra aynı olayı deneyebilir. Kaynakta geçici bağlantı hatası, 408, 429 ve 5xx için `source_error` görülür. Bekleme rastgele sapma ve sayısal Retry-After ile en çok 60 saniyeye çıkar. Kaynak kimliği, TLS veya plan uyuşmazlığı, bozuk sayfa ve geçersiz zamanlama `disabled` durumunda inceleme gerektirir.
- Hedefte yalnız 204 kalıcı alındıdır. 408, 429 ve 5xx, ağ hatası, zaman aşımı, TLS adı veya SPKI uyuşmazlığı ve imzalama hatası deneme hakkı tüketir. HTTP yanıtı gelmese bile ilk deneme ve 1, 5, 30 saniye aralıklı üç tekrar sonunda `exhausted` oluşur. Diğer HTTP yanıtları (403 ve yönlendirme dahil) `refused` ile hemen durdurur. Son kayıttaki `reason` alanında hedef TLS, zaman aşımı, ağ, imza veya HTTP durumu ayrımını inceleyin. Süreç kesildiyse neden kaydedilememiş olabilir.
- `resume-verified` öncesinde hedefin onaylı SPKI özetlerini `plan.target.serverKeys` ile karşılaştırın. SAN, zincir, imza anahtarı, süreler, saat eşitlemesi ve kaynak özetini doğrulayın. İşçiyi durdurun. Ürün çekme kaydını ve etkilerini uzlaştırın, engeli giderin ve onay kaydedin. `node "$WORKER" resume-verified "$CONFIG" "$STATE"` yalnız `disabled`, `refused` ve `exhausted` durumlarında yerel durdurmayı kaldırır. Bekleyen olay varsa aynı nesilde onun sayacını sıfırlar. Bekleyen olay olmadan da kaynak yetkisi kesilebilir. `status` ve bu komut yalnız plan ile yerel durumu okur. Yeniden `preflight` yapın. Sonra `run` kullanın.
- `gap`, reddedilen veya süresi geçen imleç (400 veya 410), değişen bekleyen olay veya tutarsız konumdur. İşçi son 64 konuma dönüşü ve aynı denemenin farklı bir sonraki konum vermesini algılar. Daha uzun döngülere karşı alıcıda yinelenen olayları ve gerçek çekme ilerlemesini izleyin. Aynı nesilde devam etmeyin. Kayıp durum dizininde de boş bir imleçle otomatik başlamayın. [Kurtarma](recovery.md) sonrasında bütün aboneleri uzlaştırın. Yeni nesil ve planı karşılıklı onaylayıp ayrı durum dizini hazırlayın. Eski neslin bildirimlerini reddedin.
- Anahtar değişiminde yeni açık anahtarı önce alıcıya verin. Eski ve yeni özetleri aynı planda onaylayın. İşçi kapalıyken özel dosyaları değiştirip mevcut durumla başlatın. Yeni imzayla teslimatı doğruladıktan sonra eski anahtarı alıcıdan ve onaylı plandan kaldırın. Geçiş sırasında eski anahtara ait kanıtı saklayın. **Her iki aşamada da** `signers`, `serverKeys` veya `validUntil` değiştiğinde `digest` çıktısını yeniden hesaplayın. Yalnız ilgili okuyucunun `credentials[].notifications` değerini güncelleyin. Kayıt ve [imzalı bağ](product-release.md) için yeni onay, her kimlikle denetim ve etkinleştirme adımlarını tekrarlayın. `/v2/extensions` özeti ve `preflight` doğru olmadan yeniden başlatmayın. Çıkış engelini koruyarak geçişi prova edin.
- Durdurmak için işçiyi kapatın, çıkışı kesin ve ilgili kimliği iptal edin. Başlamış bir isteğin geri alınacağını varsaymayın. Yalnız işçiyi kapatmak için sürüm düşürmek gerekmez.

## Eski sürüme dönüş

Önce çıkışı durdurup işçi kimliğini iptal edin. Bekleyen bildirimleri ayrı ürün okuyucusuyla uzlaştırın. İşçiye ait anahtarı kayıttan, sertifika eşlemesini güncel ve geçişteki imzalı çiftlerden çıkarın. Paylaşılan ürün sertifikasını yanlışlıkla iptal etmeyin. Önceki yazılımın desteklediği en çok beş ürün çiftini ve eski kayıt biçimini kullanın. Gerekirse toplu kabul iznini de kaldırın. [Önceki bir eşleme kümesinin tekrar kullanımını](../../db/012.sql) denetleyin. Geçmişte kalan bir kümeyi aynen yayımlamak reddedilir. Yeni ürün kimliklerini önceden hazırlayıp kayıt, izin ve eşleme özetlerini yeniden imzalayın. [Kapalı kurulumda](product-release.md) yeni denetim neslini yükleyin. Her kimlikle bağlantı denemesini tekrarlayıp yalnız doğrulanmış yeni etkin nesle geçin. Ürünün kendi imlecini, makbuzları ve gönderen ayarlarını koruyun.

[Node.js HTTPS](https://nodejs.org/docs/latest-v22.x/api/https.html) ve [imza API’si](https://nodejs.org/docs/latest-v22.x/api/crypto.html) kullanılır. TLS ve imza denetimlerini atlamayın.
