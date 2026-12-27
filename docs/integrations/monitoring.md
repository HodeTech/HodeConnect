# Durum bildirimi

Yalnız izinli alıcılara anlamlı durum geçişlerini gönderin. Olayın sürümünü, mesaj sırasını ve bildirim tercihlerini uygulama yönetir.

## Doğrudan gönderim

Aşağıdaki sentetik örnek varsayılan gönderen ve `validitySeconds` tanımlı bir bağlantı içindir. Gerekirse [göndereni ve son geçerliliği](v2.md) açıkça ekleyin. `POST /v2/messages/validate` ile denetleyin. Gönderimde `POST /v2/messages` ve [kalıcı iş anahtarı](product.md) kullanın.

~~~json
{
  "to": [
    {
      "address": "reader@example.org"
    }
  ],
  "content": {
    "subject": "Hizmet durumu değişti",
    "text": "Örnek hizmette gecikme gözlendi. Güncel durumu uygulamadan izleyebilirsiniz."
  }
}
~~~

## Ürün kuralları

Aynı olay geçişi ve alıcı için bir niyet oluşturun. Yinelenen algılamaları birleştirin. Sorun giderildiğinde eski uyarı hâlâ bekliyorsa iptal edin. Eski uyarı artık gereksizken kabul yanıtı da kayıpsa [niyeti özgün anahtarla iptal edin](operations.md#mesaj-iptali-ve-saklama) ve alıcı sonuçlarını kontrol edin. Aktarılmışsa düzelme bildirimini ayrı niyet olarak değerlendirin. Alıcıları birbirine göstermeden gönderin.

İçeriği ortak yönetmek isterseniz [şablon oluşturun](template-library.md), yayını keşfedin ve `content` yerine `template` kullanın. Kabul yanıtı kaybolursa [niyet sorgusu](operations.md) yapın. Alıcı sonucunu [olaylardan](events.md) izleyin.

## Durum yeniden değiştiğinde

İşçide olay sırasını, geçerli durumu ve alıcı tercihini tekrar kontrol edin. Bekleyen eski alarm artık anlamsızsa gönderimi durdurup aynı niyeti iptal edin. Aktarılmış veya belirsiz bir alarm için [sonucu izleyin](operations.md). Yeni olayın bildirim kararını ayrı kaydedin. Önceki teslimatın gecikmesi güncel durumu geri çevirmemelidir. İletide olay zamanını açıkça belirtin.
