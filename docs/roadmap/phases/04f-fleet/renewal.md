# M4f-06 ve M4f-07 · Etkin bağlantı yenilemesi

27 Aralık 2026 · T91, T92 ve T100 · [Faz](README.md) · [Adım 5](step5.md) · [Karar](../../../decisions/0020-product-fleet.md)

Son incelemede saptanan işletim sorunu. Sağlayıcı kanıtı en çok 300 saniye geçerli ve DNS süresi daha kısa olabilir. API ile işçi yalnız başlarken imzalı kayıt okuyordu. Sertifika yenilemesi veya AWS oturum devri bu kaydı yenilemez. Her süre bitiminde iki süreci yeniden başlatma gereği kuyrukları ve istekleri aksatabilir.

## Kapsam ve kabul

Yetki üreten kurul, gözlem, imzalar, bağımsız sabitler ve veritabanı yayın işlemi korunur. Mevcut sürecin aynı kayıt, kimlik, teklif, güven kökü, sertifika ve haklarla yenilenmiş imzalı etkin kayda geçmesini sağla. Veritabanındaki başla birebir doğrulanmadan yeni kayıt etkin olamaz. Yeni plan, onay veya kimlik değişimini bu yoldan çalıştırma. Süreyi uzatan yerel varsayım kullanma. İki yenileme, kullanılmayan uygulama, eski kayıt, imza hatası, yanlış hedef ve yarım devir sınanmalıdır. Geri dönüşte eski yetkiyi canlandırma. Onaylı güncel kayıtla kontrollü yeniden başlat. Hedefte imzalayan süreç ve gerçek DNS gözlemi ayrı kanıt gerektirir.
