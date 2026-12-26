# Durum değişikliği bildirimi · S03

**v2 bağlantısı.** Her alıcının iznini ve aboneliğini uygulamada doğrulayın. [Hazır içerik](v2.md#şablonsuz-gönderim-ve-takip) veya [yönetilen şablon](template-library.md#v2-şablon-yönetimi) kullanılabilir. Kişiselleştirme ve bağımsız iptal için abone başına ayrı niyet oluşturun. Tek istekte birden çok alıcı için `copies: true` gerekir. Aynı işte çoklu alıcı varsa `visibility: "individual"` ile adresleri ayırın. `cc` veya `bcc` gerektiğinde `shared` kullanılır. Tüm alıcıların To ve CC listesini görmeye izinli olması gerekir.

[Standart](README.md) · [Şablon hazırlama](template-library.md) · [Hata yönetimi](operations.md)

## REST v1 örneği

**Ne zaman kullanılır?** Abonenin izlemeye yetkili olduğu bir kaynağın durumu değiştiğinde. Abonelik doğrulaması, bakım duyurusu, pazarlama ve kritik çağrı zinciri ayrı gereksinimlerdir. Kesinti alarmları için e-postadan bağımsız kanal bulundur.

| Alan | Kural |
| --- | --- |
| Sözleşme | `alerts / monitor-change / 1`. Yetkili keşfin sunduğu dili ve içerik sürümünü seç |
| `monitor` | 1–80 karakterlik güvenli görünen ad. Ham URL, tanılama metni veya müşteri bilgisi kullanma |
| `state` | `down`, `degraded` veya `recovered` |
| `incidentId` | 1–96 karakter, [şemaya](../../contracts/openapi.yaml) uyan opak olay kimliği |
| Süre ve kopyalar | `sendAt` yok. `expiresAt` kabulden en çok 15 dakika sonra. `replyTo` yok. `labels.feature` kullanılıyorsa `monitoring` |

## Sıralama ve iptal

1. Uygulama her abone için izin, durum değişikliği ve iş sırasını doğrular. Aynı durum tekrar okunursa yeni iş açma. Aynı olayda farklı geçişleri ve aboneleri ayrı tekilleştir. Mesajın `revision` alanı farklı bildirimlerin iş sırasını belirlemez.
2. Durum düzeldiyse önceki bildirim henüz denenmemişse ürün kuyruğunda kapat. Kabul edildiyse uygun mesaj kimliklerini `messages.cancel` ile iptal et. Kabul belirsizse [uzlaştırma](operations.md) tamamlanana kadar ilgili sırayı tut. Geç kalınmış iptalde eski e-posta yine ulaşabilir. Güncel durumu üründe göster.
3. Varsayılan olarak her abone için ayrı mesaj oluştur. Yalnız tüm alıcılar birbirlerini görmeye yetkiliyse ve `maxCopiesPerList` izin veriyorsa görünür CC kullan. BCC alıcıları da birincil adresi ve CC’yi görür. [Kopyalı örnekteki](../../contracts/examples/alert-copies.json) her kimliğin sonucu ve iptali bağımsızdır.
4. İzin geri çekilince yeni gönderimi durdur. Çift bildirim, hatalı içerik veya kapsam uyuşmazlığında ilgili akışı durdur ve bekleyen işleri karşılaştır. Olay tüketicisinin aynı dış eylemi iki kez uygulamamasını sağla.

**Kabul testi** · [Yerel denemede](email.md) `node scripts/example.mjs incident` sonunda `incident verified delivered` beklenir. Uygulamada ayrıca aynı olayın tekrarı, hızlı düzelme, geç gelen eski olay, geri çekilen izin, kopya izninin yokluğu, kısmi alıcı sonucu ve kesintiden dönüşü doğrula. [Olay tüketimini](events.md) ve [gösterge panelini](observability.md) kontrol et.
