# M8 · Gelen e-posta ve yanıt yönlendirme

**27 Aralık 2026 · PR #7 sonrası plan incelemesi · Platform ve operasyon.** [Karar 0021](../../../decisions/0021-transport-boundary.md) uyarınca HodeConnect gelen e-postayı yetkili uygulamaya aktarır. Görüşme, destek talebi, CRM, iç notlar, kullanıcı kimliği, temsilci ataması ve yanıt kararları alıcı ürüne aittir.

**Bugün.** [REST v2](../../../integrations/v2.md) giden iletide tanımlı bir yanıt adresi seçebilir. Mevcut posta kutusu yanıtı alır. [Teslimat olayları](../../../integrations/events.md) gelen e-postaları içermez. Yanıt adresi anahtarı olan `replyTo` yalnızca göndericiye tanımlı bir eşlemeyi seçer. Mevcut posta kutusuyla devam eden bir ürünün M8’i beklemesi gerekmez.

**Başlangıç.** M4 kabulü, gelen ileti için somut ihtiyaç, yetkili alıcı uygulama, veri sorumlusu, içerik erişim ve saklama kararı gerekir. Önce mevcut posta kutusuyla çözümü değerlendirin. Gerekiyorsa bağımsız bir alım alt alanı veya yalıtılmış sağlayıcı bağlantısı hazırlayın. Mevcut çalışan posta kutularının MX kayıtlarını değiştirmeyin.

| Görev | Durum | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M8-01 | planned | Onaylı yanıt adresi, alan adı ve opak takma adresi uygulama, ortam ve geçerlilik süresine bağla. Yabancı, iptal edilmiş ve süresi bitmiş eşlemeleri, mevcut posta kutusuyla birlikte çalışmayı sına. | T09, T21, T114 | [Gönderici ve DNS](../04d-application-access/providers.md) |
| M8-02 | planned | Ayrı ve yetkili gelen ileti sözleşmesi tasarla. Sağlayıcı kaynağını doğrula, güvenilmeyen MIME ve ekleri yalıt, tekrar ve döngüleri sınırla. Saklama, yeniden okuma, alındı kaydı ve silmeyi doğrula. | T08, T10, T12, T21, T115 | [Veri sınırları](../../../engineering/data.md) |
| M8-03 | planned | Yalnız SMTP kullanabilen eski istemci için ayrı uyumluluk kararı al. Kimlik, zarf, yetki, tekrar, maliyet ve durdurma koşullarını kanıtlayamıyorsan kapalı tut. | T02, T03, T09, T38, T116 | [Mevcut ürün sözleşmesi](../../../application-api.md) |

## Önerilen devir

1. **Adres ve kapsam.** Ürün bir yanıt ilişkisi için kişisel veri taşımayan bir referans tutar. Platform yönlendirme kaydını yetkili kapsama bağlar. Takma adres bir kullanıcı oturumu veya talep erişim izni sağlamaz. Eski adres farklı bir müşteriye atanmaz. Eşleme yoksa rastgele bir uygulamaya yönlendirme yapılmaz.
2. **Alım.** Sağlayıcının doğrulanması yalnız aktarım kaynağını kanıtlar. Gönderen, konu, alıntı, bağlantı ve ekler güvenilmeyen verilerdir. Boyut, parça sayısı, MIME derinliği, tarama, zararlı içerik, döngü ve karantinayı teknik sınırda yönetin. Otomatik yanıtı, sağlayıcı teslimat kanıtını ve insan iletisini birbirine dönüştürmeyin.
3. **Aktarım.** Kapsam, alım kaynağı ve sağlayıcı teslim kimliğiyle tekrarı ayırın. Yalnız kullanıcı tarafından yazılabilen `Message-ID` alanına güvenmeyin. Kalıcı kayıttan önce başarı bildirmeyin. Olayda asgari üst veri ve opak kimlik tutun. İçerik ve temiz ekler ayrı, süreli ve kapsama bağlı okuma yetkisi gerektirir. Personel rolü veya giden ileti okuma izni kendiliğinden içerik erişimi vermez.
4. **Ürün işlemi.** Alıcı uygulama olay kimliğini kendi işlemiyle birlikte kaydeder. Konuşmayı eşler, kullanıcı yetkisini denetler, gerekirse kayıt açar ve yanıt verir. Aynı olay yeniden gelirse ikinci iş oluşturmaz. Giden yanıt yeni, bağımsız bir v2 niyetidir. Platform otomatik destek yanıtı üretmez.
5. **Ayrı SMTP kararı.** Gelen ileti teslimi, eski araçlara giden SMTP geçidi sağlamaz. REST v2 zaten CC ve BCC destekler. Geçit ihtiyacı varsa önce ürüne ait dönüştürücüyü değerlendirin. Serbest aktarma, zorunlu ürün şablonu eşlemesi veya yeni bir genel gönderim yolu açmayın. Uygulama için ayrıca karar ve kabul gerekir.

**Çıkış.** İki tüketicide aynı gönderici, benzer konu ve aynı dış kimlikle kapsam ayrımını sınayın. Tekrarlı aktarım, erişim iptali, tarama kesintisi, dolu kuyruk, geç alındı ve silme sonrasında kayıp veya ikinci iş oluşmadığını doğrulayın. Kuyruk yaşı, karantina sayısı, yinelenen olay ve işlem gecikmesini içerik kaydetmeden izleyin.

**Durdurma ve dönüş.** Yeni yönlendirmeyi durdurun. Mevcut posta kutusuna kontrollü dönün. Alınmış ama onaylanmamış olayları ürünle uzlaştırın. Karantina ve saklama sürelerini koruyun. Giden ileti, sağlayıcı geri bildirimi ve diğer ürünler etkilenmemeli.

[Yol haritası](../../README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Değişiklik kaydı](../../../engineering/change-template.md)
