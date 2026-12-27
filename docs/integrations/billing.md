# Ödeme hatırlatma

İşlem gerçekleşmeden önce hatırlatma iznini, para birimini, tarihi ve hesabın saat dilimini ürün belirler.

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
    "subject": "Yenileme hatırlatması",
    "text": "Örnek planınız 15 Nisan tarihinde yenilenecek. Ayrıntıları hesap sayfanızdan inceleyebilirsiniz."
  }
}
~~~

## Ürün kuralları

İş anahtarını hesap, dönem ve bildirim türüyle ilişkilendirin. Tutarı kuruş gibi en küçük birimde hesaplayın. Zamanlama açıksa `sendAt` ve `expiresAt` için UTC saniyelerini kullanın. `expiresAt` gönderim anından sonra olmalı ve hatırlatmanın anlamlı kaldığı son zamanı aşmamalıdır. Plan değişirse önceki niyeti iptal edip sonucunu uzlaştırın. Ödeme durumunu e-posta teslimatından türetmeyin.

İçeriği ortak yönetmek isterseniz [şablon oluşturun](template-library.md), yayını keşfedin ve `content` yerine `template` kullanın. Kabul yanıtı kaybolursa [niyet sorgusu](operations.md) yapın. Alıcı sonucunu [olaylardan](events.md) izleyin.

## Ödeme veya plan değiştiğinde

HodeConnect’e göndermeden önce fatura sürümünü, kalan tutarı, para birimini, ödeme ve izin durumunu doğrulayın. Önceden planlanan bir iletide platform fatura kaydını tekrar okuyamaz. Karar son ana kadar değişebiliyorsa zamanı ürün kuyruğunda yönetin veya değişiklik geldiğinde planlanmış niyeti iptal edin. Ödenmiş, iptal edilmiş veya yerini başka sürüme bırakmış hatırlatmaları yerel kuyrukta durdurun. Eski anahtarla [iptali uzlaştırın](operations.md). Tutarı değiştirip aynı anahtarla göndermeyin. Yeni iş gerçekten gerekiyorsa ayrı bir karar kaydedin. Gecikmiş iletideki bağlantı güncel hesap durumunu göstermelidir.
