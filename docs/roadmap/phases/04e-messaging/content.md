# İçerik, çoklu dil ve şablon yönetimi

> **27 Aralık 2026 · Tasarım ve uygulama geçmişi.** Bağlantı için [güncel REST v2 rehberini](../../../integrations/v2.md) kullanın. Önceki uyumluluk hedefleri ve deneyler etkin ürün yolları değildir.

**M4e-04…07 · Tasarım.** [Faz](README.md) · [Gönderim örnekleri](delivery.md) · [Şablon yönetimi](../../../integrations/template-library.md). Hedef, tasarımcı ve sunucu geliştiricisinin aynı çıktıyı üretebilmesidir.

Bu kayıt tasarım hedeflerini ve alttaki uygulama sonuçlarını birlikte tutar. Kullanım için [güncel sözleşme](../../../integrations/v2.md) ve [yerel kanıtlar](qualification.md#yerel-sonuçlar) esas alınır.

**Şablonsuz başlayabilirsiniz.** [Hazır içerikle gönderim](delivery.md#şablonsuz-gönderim) için aşağıdaki editör, parametre tanımı, dil eşleme ve yayın adımlarını atlayın. Uygulama konu ve gövdeyi kendi iş kurallarına göre hazırlar ve denetler. M4e-04, 05 ve 07 isteğe bağlı şablon hizmetini anlatır.

## M4e-04 · Uygulama kendi şablonunu tanımlar

**E-posta stüdyosu → Yeni şablon** veya [yönetim API’si](../../../integrations/v2.md#isteğe-bağlı-şablonlar) ile başlayın. Dil, konu, metin, HTML ve parametreleri düzenleyin. Bileşenler ve marka için tam tanım alanını kullanın. Başka ortama taşırken yalnız tasarım tanımını aktarın, hedefin ayrı kimliğiyle taslak açıp yeniden önizleyin ve yayımlayın. Erişim izni, bağlantı, gerçek örnekler ve sırlar kaynakta kalır.

Örnek, bir ekibin yalnız Almanca başlattığı bildirimdir. İkinci bir ekip aynı adı farklı değişkenlerle kullanabilir. Aşağıdaki nesneyi taslak isteğinin `definition` alanına koyun.

~~~json
{
  "key": "report-ready",
  "name": "Rapor hazır",
  "class": "transactional",
  "contractVersion": 1,
  "variables": {
    "type": "object",
    "additionalProperties": false,
    "required": ["title", "count"],
    "properties": {
      "title": { "type": "string", "minLength": 1, "maxLength": 160 },
      "count": { "type": "integer", "minimum": 0 },
      "note": { "type": "string", "maxLength": 800 }
    }
  },
  "defaultLocale": "de",
  "fallbacks": { "de-AT": ["de"] },
  "translations": {
    "de": {
      "subject": "Bericht fertig · {{title}}",
      "blocks": [
        { "type": "heading", "text": "{{title}}" },
        { "type": "paragraph", "text": "Anzahl der Einträge · {{count}}" },
        { "type": "paragraph", "whenPresent": "note", "text": "{{note}}" }
      ]
    }
  }
}
~~~

- Şablon ailesi iş adıdır. **Sözleşme sürümü** parametre biçimi ve anlamını belirler. **İçerik sürümü** metin, dil, düzen ve sabit kaynakları bağlar. Kimlik ve anlam değişikliği, zorunlu alan ekleme, alan silme, tip veya sınır daraltma yeni sözleşme sürümü gerektirir. Değişken şeması değiştiğinde mevcut istemcinin sabitlediği sözleşme olduğu gibi kalır. Küçük düzenlemelerde yeni içerik sürümü yeterlidir.
- Parametre editöründe ad, tür, açıklama, zorunluluk, izinli değer, örnek, biçim, hassasiyet, kullanılabileceği bağlamlar ve sınırlar bulunur. Metin, sayı, tamsayı, mantıksal değer, enum, yerel tarih, zaman, para, nesne ve sınırlı liste desteklenir. Para birimini ve küçük birimi ürün belirler. Hesaplama, vergi, kullanıcı izni ve kimlik doğrulama uygulamadadır.
- Şema yayımlanırken desteklenen türler, derinlik, veri boyu, dizi ve çıktı büyümesi ölçülür. Döngüsel veya dış referans, serbest çalıştırılabilir ifade ve tanınmayan kural reddedilir. Bilinmeyen alan atılmaz, tipler sessizce dönüştürülmez. Hata değişkenin yolunu ve beklenen türü gösterir. Gerçek değeri taşımaz.
- Alanlar konu, ön başlık ve içerikte yeniden kullanılabilir. İsteğe bağlı bir alan yoksa tanımlanmış varsayılan veya koşullu blok kullanılır. `0`, `false` ve eksik veri ayrıdır. Kullanılmayan isteğe bağlı parametre uyarıdır. Zorunlu gösterim, örneğin bir son tarih, tüm geçerli dallarda doğrulanır. Özet ekranında uygulamanın hassas olarak işaretlediği alanları gizle. Metni inceleyerek kod veya kişisel veri arama.
- Yeni sözleşme eskisiyle birlikte seçilebilir. Her sözleşme için bir etkin içerik vardır. `contentVersion` gönderildiğinde etkin içerikle eşleşmelidir. Keşif dökümü onaylı örneği ve şema özetini verir. İstemci seçtiği sürüm artık kabul edilmiyorsa kendiliğinden diğerine geçmez.

## M4e-05 · Dil ve yerelleştirme

Dil etiketleri [BCP 47](https://www.rfc-editor.org/rfc/rfc5646.html) biçiminde doğrulanır. Tek bir çeviriyle yayın mümkündür. `de`, `fr-CA`, `ar` ve `zh-Hant` gibi değerler kaynak kodda bir listeye eklenmez. Aynı etiketin eşdeğer yazımları tek anahtara dönüştürülür. Yalnız harf büyüklüğü farklı iki çeviri sessizce birbirinin üzerine yazılamaz. Panel dili posta dilini belirlemez.

| Girdi | Sonuç |
| --- | --- |
| İzinli ve yayımlanmış tam etiket var | Onu seç. İstek, çıktı ve etkin sürümü makbuza bağla |
| `de-AT` istendi, yalnız `de` var | Şablonun onaylı eşlemesi açıksa `de` kullan ve bunu göster. Kesin eşleşme istenmişse `422 locale_unavailable` |
| Dil verilmedi | Şablon, sonra uygulama varsayılanı. Varsayılan yok ve yalnız bir uygun dil varsa onu kullan. Belirsizse seçimi iste |
| `zh-Hant` yok, `zh-Hans` var | Yazı sistemi veya ülke farkını kendiliğinden değiştirme. Açıkça izinli yol yoksa dur |
| İstenen çeviri taslak, geri çekilmiş veya izin dışı | Yetki çekilmesini alternatif dil ile aşma. Mevcut işte dil değiştirme. Yetkisiz içeriğin varlığını açıklama |
| Doğrudan içerik | Dil bilgisi isteğe bağlıdır. İçeriğe dil eşleme, algılama, çeviri ve biçimlendirme uygulanmaz |

Eşlemede [RFC 4647](https://www.rfc-editor.org/rfc/rfc4647.html) terminolojisini kullan. **Tam eşleşme** varsayılandır. Yönetici izinli alternatifleri sıralayabilir. Döngüyü, bulunmayan hedefi ve yetkisiz dil zincirini yayında durdur. Kimlik ve hukuki anlam taşıyan metinlerde alternatif dil kararı ayrıca görünür. Çözüm, kuyruğa girmeden sonlanır. Bir çeviri sonradan eklense de bekleyen işin dili değişmez.

Yönetilen şablonda her yayımlanan dil, konu ve seçilen gövde biçimlerini üretebilmelidir. Eksik taslak diğer dillerin mevcut yayınını durdurmaz. İzinli alternatif bütün iletiye uygulanır. Paragraf bazında sessiz dil karıştırma yoktur. Dil, yazı yönü, çoğul biçimleri, uzun sözcükler, Latin olmayan adlar, karışık sayılar, yerel para ve tarih için örnekler üret. Yerel tarih alanı saat dilimi dönüşümüyle gün değiştirmez. Anlık zaman için ürünün bildirdiği IANA bölgesini kullan. Dil verisi ve biçimleyici sürümünü çıktıyla birlikte sabitle.

## M4e-06 · İçerik seçenekleri

| Ekip ihtiyacı | Desteklenecek yol | Kalıcı bağ |
| --- | --- | --- |
| Tasarım bilgisi olmadan marka uyumlu posta | Başlık, paragraf, liste, tablo, ayırıcı, düğme, görsel, üst ve alt bilgi blokları | Düzen, bileşen, marka ve çeviri sürümleri |
| Var olan tasarımı getirme | HTML kaynağı veya dosya aktarımı, uyumluluk farkı, yan yana görünüm, düz metin düzenleme | Kabul edilmiş kaynak, temiz çıktı ve motor sürümü |
| Uygulama kendi motorunda içerik üretiyor | Hazır konu ve gövde. Tek başına metin, tek başına HTML veya ikisi birlikte. Biçimler arası anlam ve erişilebilirlik uygulamanın sorumluluğunda | Şablon zorunluluğu yok. Kesin çıktı şifreli ve süreli. Raporda “Doğrudan içerik” |
| Marka görseli veya işlem belgesi | Kapsamlı varlık kitaplığı, logo ve satır içi resim. İsteğe bağlı dosya eki veya ürünün yetkili belge sayfası | Sabit dosya sürümü, özet, sahip, görünürlük ve son kullanım |

**Yönetilen şablon motoru.** Ortak öğeleri sürümle. Tekrar ve koşulları sınırlı liste, alan varlığı, enum seçimi ve çoğul kurallarıyla ifade et. Betik, ağ çağrısı, dosya erişimi ve isteğe bağlı kod çalıştırma ekleme. Bağlama göre kaçış, izinli HTML ve CSS alt kümesi, kaynak denetimi ve görünür değişiklik raporu uygula. Önizlemeyi ağ ve etkileşim kapalı yalıtılmış bir belgede üret. Metindeki normal noktalama, e-posta adresi ve satır sonu tümden yasaklanmaz. Başlıkta satır sınırı ve hassas alan kuralı ayrıca uygulanır. [Bağlama uygun çıktı işleme](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) editör ve önizleme için de geçerlidir.

### Önizleme ve gönderim

Uygulama bağlantıların doğruluğunu, güvenliğini ve sürelerini denetler. HodeConnect gönderim sırasında gövdede adres aramaz, bağlantılar için alan adı kaydı istemez ve hedefleri ziyaret etmez. Yönetilen şablonda ürün ekibi kolaylık için adlandırılmış bağlantı tanımlayabilir. Motor tanımlı değişkenleri doğru bağlamda yerleştirir. Gönderici alan adının doğrulanması posta zarfına aittir.

Doğrudan HTML için gönderim yolu editörün içe aktarma ve temizleme kodunu çağırmaz. Personel ekranı, konsol ve test kutusu ham HTML’i kendi sayfasında çalıştırmaz. Varsayılan gösterim kaçışlanmış kaynaktır. Görsel önizleme yalnız ayrı, betik, etkileşim ve dış ağ erişimi kapalı bir kopyada sunulur. Gösterilemeyen bölüm varsa uyarı göster. Önizleme kopyası kuyruk veya yeniden deneme girdisi olamaz. Üretim geçmişinde konu ve ileti gövdesini gösterme.

**Dosyalar.** Gönderim isteğinde yerel yol veya rastgele ağ adresi yerine yetkili yükleme sonrası verilen `assetId` ve sürüm kullanılır. Karantina → gerçek tür, boyut, tarama ve sahiplik → kullanılabilir → süresi dolmuş veya geri çekilmiş. Dosya hizmeti yüklemenin teknik güvenliğini, erişimini ve süresini denetler. Görselin alternatif metnini, belgenin doğruluğunu ve kime paylaşılabileceğini uygulama belirler. Bu denetimler gövdedeki sıradan bağlantılara uygulanmaz. Boyut, tarama kapasitesi ve saklama ortamdan yönetilir. Tam kodlanmış MIME boyu hesaplanır. Kapasite, tarama veya sağlayıcı desteği yoksa dosya ile kabul edilmez. Sessizce eksiz gönderilmez. [SES satır içi ve ek biçimleri](https://docs.aws.amazon.com/ses/latest/dg/header-fields.html) için adaptör ve kopya yolunu ayrı kanıtla. Mevcut [sağlayıcı portu](../../../../contracts/provider.ts) bunu henüz taşımaz.

Gönderilmiş ek geri çağrılamaz. Sonradan erişimi kesilmesi gereken belge için ürünün kimlik doğrulamalı sayfasını kullan. Geri çekilen dosya bekleyen işin devrini engeller. Süresi biten veri ile önizleme, tarama, geçici çıktı, yedek ve arşiv ömürlerini [veri planına](../../../engineering/data.md) ekle.

## M4e-07 · Portal ve otomasyon

1. **Liste** sahip uygulama ve ortamı, adı, amacı, mevcut sözleşmeyi, etkin içeriği, dil kapsamını, son değişikliği ve [kullanımı](usage.md) gösterir. Arama, filtreler, arşiv görünümü, kopyalama ve boş durumdan ilk taslak tek akıştadır.
2. **Düzenle** sol tarafta yapı ve değişkenleri, ortada içeriği, sağda örnekli çıktıyı gösterir. Dar ekranda aynı işlevler sekmelere geçer. Değişken ekleme menüsü, tür ve örnek bilgisi, eksik alan bağlantısı, klavye ile sıralama, geri al, güvenli otomatik taslak kaydı ve son kaydedilme anı bulunur.
3. **Önizle** masaüstü, mobil, sağdan sola, karanlık zemin, kapalı görseller ve düz metin görünüşleri sunar. Sentetik uzun, boş ve sınır değerleriyle konu, ön başlık, gönderen, yanıt, tüm dallar, hedefler ve boyut görünür. Bu görünümler gerçek posta istemcisi kabulünün yerini tutmaz.
4. **Yayımla** hedef ortam, değişiklik farkı, çeviri durumu, etkilenen uygulamalar, eski işleri tüketme, yayını geri alma ve veri sınıfını gösterir. Taslağı kaydetmek yayını değiştirmez. Hedefte izin ve rota yeniden doğrulanır. Sürüm farkında çakışmayı göster, kullanıcının metnini koru ve yeniden birleştirmeye izin ver.
5. **Yönet** taslak, yayın, yeni kabule kapalı, geri çekilmiş ve arşivlenmiş durumlarını ayırır. Geri dönüş yalnız uygun eski içeriği yeni yayın kararıyla seçer. Silme geçmişi veya iptal kaydını yok etmez. Bekleyen mesaj etkisi işlemden önce gösterilir.

Panel ve otomasyon aynı işlemleri kullanır. Planlanan yönetim API’si aile oluşturma, şema ve sürüm okuma, taslak kaydetme, doğrulama, önizleme, içe/dışa aktarma, yayın, devre dışı bırakma, geri alma, arşivleme ve geçmişi kapsar. Yönetim otomasyonuna kapsamlı taslak hakkı ve gerekirse ayrı yayın hakkı verilir. Editörün yetki alanı uygulama ve ortamla sınırlıdır. Admin mevcut yetkisi içinde doğrudan yönetir. Gerçek test gönderimi önizlemeden ayrıdır ve normal kabul, maliyet ve denetimden geçer.

**Kanıt ve geri alma.** [Kütüphane](../../../../test/library.test.ts), [katalog](../../../../test/catalog.test.ts), [editör](../../../../staff/editor.js) ve [personel](../../../../test/staff.test.ts) testlerine T64–69, T74 ve T84 ekle. Aynı girişte önizleme, işçi ve arşivden üretilen içeriği karşılaştır. Uyumsuzlukta etkilenen yayını durdur, uygun sabit işleri tüket veya açıkça geri çek. Eski motoru, ilgili son iş ve geri yükleme dönemi bitmeden kaldırma.

## M4e-04, M4e-05, M4e-06, M4e-07 · Yerel uygulama

26 Aralık 2026 · İçerik ve API. [Motor](../../../../src/messaging/content.ts), [sürümler](../../../../src/messaging/library.ts), [MIME](../../../../src/delivery/ses/copies.ts) ve [istemci akışı](../../../integrations/v2.md). Kapsam kilidi aynı revizyonu iki kez yazmayı önler. Şablon kaydı kişisel veri içermemeli. Kapatma henüz iletilmemiş işleri geri çeker. [Yerel senaryolar](../../../../test/messaging.test.ts) Docker ve Node 22 üzerinde iki kapsam, geçersiz değişkenler, çeviri, sürüm ve üç taşıma biçimini sınar. Panel bağları M4e-13 ile birlikte ele alınır. Posta istemcisi, gerçek sağlayıcı ve tarama kanıtı açık. Hatalı sürümde kabulü durdur ve son bilinen içeriği yeni yayın kararıyla seç.

**26 Aralık 2026 · M4e-06.** İlk turda alan bağları ve çıktı boyutu ile çok sürümlü sayfalama düzeltildi. `6679cea` sonrası [motor testleri](../../../../test/v2engine.test.ts), [taşıma denetimleri](../../../../test/v2mime.test.ts) ve [yalıtılmış tarama](../../../../src/messaging/scan.ts). Dosya testi tarayıcı yerine sentetik karar kullandı. SES dosya yeterliliği açık.

**26 Aralık 2026 · M4e-07.** İkinci turda dosya toplamı, tarama ve dil seçimi düzeltildi. `64eca31` tabanında açılan yeni incelemelerden sonra [dosya testi](../../../../test/v2asset.test.ts) yalıtılmış PostgreSQL ile geçti. Bu test bağımsız Node komutunda geçici veritabanı olmadan çalışmaz. Üretim adayı için şablonsuz aktarım özeti uygulanmış gönderici politikasını kapsar. Kimlik, sağlayıcı ve ortam onayı ayrıca aranır.
