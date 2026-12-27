# Giriş kodu

Ürün doğrulanmış bir kullanıcı isteği için tek kullanımlık kod üretir. Geçerlilik ve kullanım sayısı ürünün kimlik sistemine aittir.

## Doğrudan gönderim

Aşağıdaki sentetik örnek varsayılan gönderen ve `validitySeconds` tanımlı bir bağlantı içindir. Gerçek akışta [göndereni ve son geçerliliği](v2.md) seçerken kodun bitişini aşmayan mutlak `expiresAt` değerini ilk isteğe ekleyin. Bu zaman gönderim için son sınırdır. Alıcıya varış zamanı garanti edilmez. Kodu kullanan ürün geçerliliği ayrıca kontrol etmelidir. `POST /v2/messages/validate` ile denetleyin. Gönderimde `POST /v2/messages` ve [kalıcı iş anahtarı](product.md) kullanın.

~~~json
{
  "to": [
    {
      "address": "reader@example.org"
    }
  ],
  "content": {
    "subject": "Giriş kodunuz",
    "text": "Örnek kod 012345. İşlemi siz başlatmadıysanız kodu paylaşmayın."
  }
}
~~~

## Ürün kuralları

Kodun başındaki sıfırı korumak için metin kullanın. Tek alıcı seçin. Gönderimin son geçerliliğini kodun ömrüyle sınırlandırın. Yenilemede önceki kodu üründe geçersiz kılın ve bekleyen niyeti iptal edin. Teslimat giriş onayı sayılmaz. Kodu izlere, etiketlere veya referansa yazmayın.

İçeriği ortak yönetmek isterseniz [şablon oluşturun](template-library.md), yayını keşfedin ve `content` yerine `template` kullanın. Kabul yanıtı kaybolursa [niyet sorgusu](operations.md) yapın. Alıcı sonucunu [olaylardan](events.md) izleyin.

## Yeni kod istendiğinde

Yeni kod üretimi ile eski kodun geçersiz kılınmasını ürünün aynı kalıcı işleminde kaydedin. Önceki işin yerel tekrarını kapatın ve kabul belirsiz olsa bile eski niyet anahtarıyla [iptal isteyin](operations.md). Yeni kod ayrı bir niyet, yeni bir anahtar ve kendi son kullanma zamanını gerektirir. Eski e-posta daha sonra teslim edilirse eski kod çalışmamalıdır. İptal yanıtı kaybolunca aynı iptali tekrarlayın. Geç gelen teslimatla kodun süresini uzatmayın.
