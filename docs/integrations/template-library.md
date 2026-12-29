# Bir uygulama için e-posta şablonu oluşturma

[Ticari gönderim](subscriptions.md) için ayrı ticari kapsamda şablon tanımına `"class":"marketing"` yazın. Göndericiyle aynı sınıfı kullanın. Görünen bağlantıyı içerikte siz üretin. Her gönderimde kişiye özel `unsubscribe` alanını ayrıca verin. Şablonun yayımlanması ileti göndermez.

[Entegrasyon standardı](README.md) · [v2 OpenAPI](../../contracts/v2.openapi.json)

Kapsamı doğrulayın. Her ileti için tek içerik kaynağı seçin. Şablonun HodeConnect’te saklanması iş kurallarını taşımaz. Örneğin bir tarih alanının tanımlanan biçime uyması, o tarihin kullanıcının doğru yenileme günü olduğunu göstermez. İş değerini ürününüzde doğrulayın. Yeni bildirim türü için merkezi bir şablon tanımı veya HodeConnect dağıtımı gerekmez.

| Kullanım | İlk adım |
| --- | --- |
| Uygulama konuyu ve gövdeyi hazırlıyor | [Şablonsuz gönderim](v2.md#şablonsuz-gönderim-ve-takip). `content.subject` ile `text`, `html` veya her ikisini gönderin. Bu sayfadaki kayıt ve yayın aşamalarını atlayın |
| Ortak editör ve değişkenler | [v2 şablon yönetimi](#v2-şablon-yönetimi). Her kapsam kendi şemasını, dillerini ve sürümlerini yönetir |

## v2 şablon yönetimi

Göndericinin `GET /v2/capabilities` yanıtında `content` listesinde `template` arayın. İzinli bir `senders` kaydının `class` değerini alın. Şablonun sınıfı ve varsa `profiles` listesi seçilen göndericiyle uyuşmalı. Yönetim için aynı kapsamda ayrı bir `templates.manage` kimliği gerekir. Bir uygulamanın sahipliği kimliğin dört bileşenli kapsamından gelir. Gövdede sahip, başka ortam veya sağlayıcı seçilmez.

### Panelden oluşturma

1. Yerel deneme için `pnpm demo:portal` çalıştırıp [sentetik girişle](../runbooks/staff.md#yalıtılmış-panel-denemesi) **sample / backend** kapsamını açın. **E-posta stüdyosu → Yeni şablon** yolunu izleyin. Bu menü kurulumun yönetim kimliğine ve personel yetkisine bağlıdır. Yerel denemede **admin** hesabı kullanılabilir.
2. Adı, anahtarı, sözleşme sürümünü ve sınıfı seçin. Anahtar küçük bir ASCII harfiyle başlar, küçük harf, rakam, tire ve alt çizgiden oluşur. En çok 64 karakterdir. Yeni ailenin ilk sözleşmesi için `1` uygundur. Revizyon ve sözleşme numaraları pozitif tamsayıdır. İlk taslağın girdi revizyonu `0` olur.
3. **Parametre, çeviri, marka ve bileşenler → Tam tanım · JSON** alanında [ilk taslak örneğinin](v2.md#isteğe-bağlı-şablonlar) yalnız `definition` nesnesini kullanabilirsiniz. Örnekte zorunlu `title` değişkeni `string` tipindedir. Gövde bunu `{{title}}` ile kullanır. Başka bir değişken eklerken `variables.properties` içinde tipini, zorunluysa `variables.required` listesinde adını ve çevirilerde gösterimini tanımlayın.
4. Tek dil yeterlidir. İkinci dil için **Çeviri ekle** seçili metni kopyalar. Konu ve gövdeyi çevirin, gerekirse yazı yönünü değiştirin. **Varsayılan yap** istekte dil verilmediğinde seçilen çeviriyi belirler. Otomatik çeviri yapılmaz.
5. **Örnek değerler · JSON** alanına örneğin `{"title":"Ocak"}` yazın. Her dilde **Önizle** ile konu ve gövdeleri kontrol edin. Gerçek müşteri verisi kullanmayın. **Taslağı kaydet** sonrasında kapsamı ve işlem gerekçesini doğrulayın. Taslak mevcut yayını değiştirmez.
6. **Şablonlarım** altında anahtarla arayın. **Yayımla** ile seçilen içeriği açın. **Geçmiş → Bu sürümü yayımla** ile önceki bir metni tekrar seçebilirsiniz. Yönetim listesi son işlemi gösterir. Gönderimde hangi içeriğin geçerli olduğunu yazıcı kimliğiyle ayrıca doğrulayın.

### API ile aynı işlemler

[Bağlantı başlıklarını](v2.md) ve `Content-Type: application/json` kullanın. Yönetim isteklerinin tamamı `POST /v2/template-library` yoluna gider. Yönetimde `Idempotency-Key` ve `If-Match` kullanılmaz. Aşağıdaki örnekte adım sırası ve numaralar yeni bir `report` ailesi içindir. Gerçekte her işlemden dönen `revision` ve `contentVersion` değerlerini kullanın.

| Aşama | İstek ve kontrol |
| --- | --- |
| Önizleme | [İlk taslağın](v2.md#isteğe-bağlı-şablonlar) `definition` nesnesini koruyun. `revision` alanını kaldırın. `action` değerini `preview` yapın. Üst düzeyde `"variables":{"title":"Ocak"}`, `"locale":"tr"` ve `"exactLocale":true` ekleyin. Kayıt veya gönderim gerçekleşmez |
| İlk kayıt | İlk taslak örneğini `action=draft`, `revision=0` ile gönderin. Dönen işlem sırası ve içerik sürümü `1` olur |
| Yayın | `{"action":"publish","key":"report","contractVersion":1,"revision":1,"contentVersion":1}`. İşlem sırası `2` olur, etkin içerik sürümü `1` kalır |
| Düzenleme | `{"action":"version","key":"report","contractVersion":1,"contentVersion":1}` ile tam tanımı alın. Metni değiştirip önizleyin. Tam tanımı yeni bir `draft` işleminde `revision=2` ile kaydedin. Yeni içerik `3` olur. Yayın için `revision=3` ve `contentVersion=3` kullanın |
| Kapatma | Bu yayından sonra `{"action":"disable","key":"report","contractVersion":1,"revision":4}` yeni kabulleri kapatır. Eski metne dönmek için güncel `revision` ve önceki `contentVersion` ile `publish` yapın |
| Kalıcı arşiv | Yeniden açılmaması gereken aile ve sözleşme için `disable` yerine `archive` ve güncel `revision` kullanın. Aynı anahtar ve sözleşme yeniden düzenlenemez. Geçmiş ve kaynak tanımları saklanır |

İşlem sırası ile içerik numarası farklı amaçlara hizmet eder. `{"action":"list","q":"report"}` başlıkları getirir. Sonraki sayfa için aynı `q` ve yanıttaki `nextCursor` değerini `after` alanında kullanın. `{"action":"history","key":"report","contractVersion":1}` en yeni 50 işlemi döndürür. Daha eskileri okumak için son satırın `revision` değerini `before` alanına verin. Geçmiş satırındaki `content` sayısı, `version` ve `publish` isteklerinin `contentVersion` alanına karşılık gelir. Kaynaklar ve durum değişimleri [hm_design](../../db/012.sql) tablosunda tutulur. Uygulamalar veritabanına doğrudan bağlanmaz.

**Taslak ile yayını ayırt edin.** Yukarıdaki örnekte ikinci taslağı kaydettiğinizde yönetim kimliğinin `list` sonucunda `action: "draft"`, `revision: 3` ve `contentVersion: 3` ve `publishedVersion: 1` görünür. Etkin yayın yoksa `publishedVersion` değeri `null` olur. Yazıcı aynı anda `GET /v2/templates/report/1` üzerinden hâlâ `action: "publish"`, `revision: 2` ve `contentVersion: 1` görür. Yeni yayına kadar gönderim sürümünü yönetim listesinden seçmeyin. Henüz yayınlanmamış, kapatılmış, arşivlenmiş veya uygun göndericisi kalmamış sözleşme yazıcı listesinde yer almaz. Bu durumda tek sözleşme sorgusu `404 missing` döndürür.

### Seçim, hata ve geri dönüş

- Yazıcı kimliğiyle `GET /v2/templates/report/1` çağırın. `scope` ve `templates` dizisindeki kaydı doğrulayın. `1` sözleşme numarasıdır. [Şablonlu gönderim örneğinde](v2.md#şablonsuz-gönderim-ve-takip) görüldüğü gibi yalnız `template` kullanın. `variables` tanımsız alan içermemeli. Parametre yoksa `{}` gönderin. `contentVersion` verilirse etkin yayınla eşleşmelidir. Belirtmezseniz kabul anındaki yayın seçilir. `POST /v2/messages/validate` ile sınayın. Gerçek kabulde seçilen sürüm ve dil makbuzun `selection` alanındadır.
- Yeni bir dil veya metin için mevcut sözleşmeyle yeni taslak kaydedin. Değişken şeması veya sınıf değişirse kullanılmamış bir `contractVersion` ile ayrı bir sözleşme açın ve `revision=0` ile başlayın. Eski istemcileri yeni sözleşmeye ayrı geçirin.
- Taslakta isteğe bağlı alanları ve alt alanlarını varlık koşuluyla kullanın. Bağlantıda sabit HTTPS adresi veya tek başına tam URL değişkeni kullanın. Konu ve görünen adlarda satır sonu, yön değiştirme denetimleri ve görünmez ayraç kullanmayın.
- `409` veya yanıt kaybında yerel taslağı koruyun. Son işlem ve geçmişi okuyup amaçlanan değişikliği kaydedilen sürümle karşılaştırın. `422` için tanımı, parametreleri, etkin sürümü ve izinli dil seçimini kontrol edin. Önizleme başarısı gönderici veya teslimat yetkisini garanti etmez.
- Kapatma ve arşiv, sözleşmenin bekleyen iletilerini geri çeker. Yeniden yayın bunları canlandırmaz. Son gönderim kontrolünden geçmiş bir ileti yine ulaşabilir. Aktarılmış veya belirsiz bir işi tekrar üretmeyin.
- Ortam değiştirirken yalnız incelenmiş `definition` nesnesini hedef kapsamın kendi kimliğiyle taslak olarak kaydedin. Gönderici, profil, dil, örnek veri ve önizlemeyi hedefte doğrulayıp ayrıca yayımlayın. Kaynak ortamın erişim kararları, işlem sırası ve içerik numarası taşınmaz.

### V2 sürüm takibi ve geri çekme

`templates.manage` ayrı bir hizmet kimliğidir. Gönderici listesini bu anahtarla alamazsınız. İzinli sınıfı yazma kimliğinin keşfinden veya uygulama yöneticisinden öğrenin. Tasarım kaynağı ve önceki sürümler veritabanında açık metindir. Kişisel bilgiyi, parolayı veya gerçek örnek veriyi kaynakta, varsayılanlarda ya da koşul sabitlerinde tutmayın. Her dilde koşulsuz içerik bırakın. Önizleme değişkenleri ve metni sınar. Seçilen başlıklar, dosyalar ve tüm alıcılarla ayrıca gönderim doğrulaması yapın.

`draft`, `publish`, `disable` ve `archive` işlemlerinde `operation` olarak yeni bir UUID verebilirsiniz. Ağ kesilirse aynı kimlik, işlem numarası ve gövdeyle tekrar edin. Aynı `operation` değeri farklı gövdeyle veya değişmiş yönetim belirteciyle kullanılırsa `409 conflict` alınır. Belirteç yenilendiyse önce `list`, `history` ve gerekirse `version` ile kayıtlı değişikliği doğrulayın. Sonuç belirsizken yeni işlem başlatmayın. Yazma yanıtı `key`, `contractVersion`, `contentVersion`, `revision` ve `action` alanlarını içerir. `list` ile son taslak ve `publishedVersion` ayrımını izleyin. `history` için `key` ve `contractVersion` gönderin. Yanıtta `history` ve `more` vardır. Sonraki sayfa için son `revision` değerini `before` olarak verin. Aktör hizmet kimliğidir. Panelde insan aktörünü işlem kaydıyla eşleştirin.

`disable` ve `archive` bekleyen sürümleri geri çeker. Yayın geri çekildiği için devri engellenen bekleyen iletiler `failed` olabilir. Sonucu mesaj kimliğiyle doğrulayın. Yeniden yayın, geri çekilmiş işleri canlandırmaz. Sağlayıcıya devredilmiş ileti geri çağrılamaz. Arşiv sonrasında aynı sözleşme sürümünü yeniden kullanmayın.

**Yayımdan önce her çeviriyi denetleyin**

- Örnek veriyle önizleme geçse bile [yayın denetimi](../../src/messaging/content.ts) tüm dillerde çalışır. Konuda, düz metinde ve yönetilen HTML içinde kullanılan her alanı, iç içe nesnelerde üst alanlarıyla birlikte `required` listelerine ekleyin. `repeat` içindeki `item.name` gibi alanlar da liste öğesinin şemasında zorunlu olmalıdır.
- İsteğe bağlı `note` alanı için `{"type":"paragraph","whenPresent":"note","text":"{{note}}"}` kullanabilirsiniz. Koşul yalnız ilgili yolu ve üstlerini kapsar. Aynı nesnedeki başka bir isteğe bağlı alanı zorunlu kılmaz. Her dil için hem eksik hem dolu değerle önizleyin.
- Yalnız bloklarla tasarlanan her çeviride `when`, `whenPresent` ve `repeat` alanlarının hiçbirini kullanmayan en az bir blok bulunsun. Örneğin sabit bir başlığın altında isteğe bağlı açıklama gösterin. Her çevirinin tek başına gönderilebilir olduğundan emin olun.

### Çok dilli örnek

Bu örnekte yazıcı keşfinde `notification` sınıfında `service` profili, yönetilen içerik ve varsayılan geçerlilik süresi var. Kendi kapsamınızda izinli profili kullanın. Varsayılan süre yoksa aşağıdaki gönderime `expiresAt` ekleyin. Aynı profilde birden çok adres varsa `sender.address` ile tam göndereni belirtin. Önce düzenleyici kimliğiyle `POST /v2/template-library` için şu taslağı hazırlayın.

~~~json
{
  "action": "draft",
  "revision": 0,
  "definition": {
    "key": "summary",
    "name": "Özet",
    "contractVersion": 1,
    "class": "notification",
    "profiles": ["service"],
    "defaultLocale": "tr",
    "fallbacks": {"en-GB": ["en"]},
    "variables": {
      "type": "object",
      "additionalProperties": false,
      "required": ["title", "amount", "lines"],
      "properties": {
        "title": {"type": "string", "minLength": 1},
        "amount": {"type": "integer", "currency": "TRY", "scale": 2},
        "note": {"type": "string", "minLength": 1},
        "lines": {
          "type": "array", "maxItems": 5,
          "items": {
            "type": "object", "additionalProperties": false,
            "required": ["name"], "properties": {"name": {"type": "string"}}
          }
        }
      }
    },
    "translations": {
      "tr": {"subject": "Özetiniz", "blocks": [
        {"type": "heading", "text": "{{title}}"},
        {"type": "list", "repeat": "lines", "text": "{{item.name}}"},
        {"type": "paragraph", "text": "Toplam {{amount}}"},
        {"type": "paragraph", "whenPresent": "note", "text": "{{note}}"}
      ]},
      "en": {"subject": "Your summary", "blocks": [
        {"type": "heading", "text": "{{title}}"},
        {"type": "list", "repeat": "lines", "text": "{{item.name}}"},
        {"type": "paragraph", "text": "Total {{amount}}"},
        {"type": "paragraph", "whenPresent": "note", "text": "{{note}}"}
      ]}
    }
  }
}
~~~

1. Önizleme için `action` değerini `preview` yapın ve `revision` alanını kaldırın. `definition` nesnesini koruyun. Aşağıdaki gönderim örneğinden `template.variables` ve `template.locale` değerlerini alıp üst düzeyde `variables` ve `locale` olarak ekleyin. Her iki dilde başlığı, listeyi ve tutarı kontrol edin. İlk önizlemede `note` alanını atlayın. Ardından `variables` içine `"note":"Ek bilgi"` ekleyin. Yalnız ikinci önizlemede son paragraf görünmelidir. `scale: 2` ile `1234` kuruş, `tr` için `₺12,34` ve `en` için `TRY 12.34` olarak biçimlenir.
2. Taslağı kaydedin. İlk yanıtta iki sürüm de 1 ise aynı yönetim yoluna şu yayın isteğini gönderin.

~~~json
{"action":"publish","key":"summary","contractVersion":1,"revision":1,"contentVersion":1}
~~~

3. Yazıcıyla `GET /v2/templates/summary/1` sonucunda etkin sürümü kontrol edin. Şu gövdeyi önce `POST /v2/messages/validate` ile sınayın. Ardından [kabul adımlarını](v2.md#işlem-ve-yetki) izleyin.

~~~json
{
  "sender": {"profile": "service"},
  "to": [{"address": "reader@example.org"}],
  "template": {
    "key": "summary", "contractVersion": 1, "contentVersion": 1, "locale": "en-GB",
    "variables": {"title": "Q1", "amount": 1234, "lines": [{"name": "A & B"}]}
  }
}
~~~

Dil belirtilmezse `tr` seçilir. `en-GB` için açık geçiş kuralı `en` çevirisini seçer. `template.exactLocale: true` bu geçişi kapatır ve örnekte `422 locale_unavailable` döner. Diğer diller için de geçişleri ayrı tanımlayın.

**Yeni alan ve görsel ekleme**

- Nesneleri `additionalProperties: false` ile tanımlayın. Kök nesne sıfırıncı düzeydir. İç içe nesne alanları ve liste öğeleri en fazla beş düzey derine inebilir. Alan adları `[A-Za-z][A-Za-z0-9_]{0,63}` biçimindedir. `Object.prototype` üzerindeki adlar ayrılmıştır. Yer tutucuda boşluk bırakmayın. Listelerde `maxItems` için 1–1000 arasında bir değer verin. `repeat` içindeki `item.name` her satırın kendi alanıdır. İsteğe bağlı bir alanı gösteren bloğa `whenPresent` ile alan yolunu verin. `sensitive: true` olarak tanımlanmış alanı konu satırında veya `when` koşulunda kullanmayın. Bu işaret, uygulama günlüklerini maskelemez.
- Bloklarda `text` zorunludur. Düğme ve görsel için ayrıca `url` verin. Örneğin `{"type":"image","text":"Logo","url":"https://example.org/logo.png"}`. Marka genelinde `brand` için `name`, `color` (`#336699` gibi) ve isteğe bağlı `logo` tanımlayabilirsiniz. Dış bağlantı ve görsellerin güveni, mahremiyeti ve erişilebilirliği uygulamanın sorumluluğundadır. Yerleşik görseller için [dosya koşullarını](v2.md#ekler-ve-satır-içi-dosyalar) kontrol edin.
- Değişkenler yönetilen HTML çıktısında kaçışlanır. Yönetilen `html` alanında özniteliksiz `p`, `br`, `strong`, `em`, `h1`–`h6`, `ul`, `ol`, `li`, `table`, `tr`, `td`, `th`, `div`, `span`, `b` ve `i` kullanılabilir. `blocks` ile `html` birlikte verilirse bloklar önce gelir. Açık `text` değeri otomatik düz metnin yerini alır. Kendi HTML tasarımını doğrudan göndermek isteyen uygulama, keşifte izinliyse `content.html` kullanabilir.
