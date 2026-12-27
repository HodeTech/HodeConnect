# Adım 5 · Ürün kurulumu ve dönüş

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-04 · T89

Birleşmiş sürüm için bağımsız ürün kararı. Paket, imaj, plan, şema, yedek ve sıra doğrulaması. Yanlış kapsam, eski karar ve yönetim imzası reddedilir. Kapalı kurulum ve geri alma sınanır.

## M4f-05 · T90

Ürün VPN eşleri, özel DNS, güvenlik duvarı ve TCP yönlendirme planı. Yalnız eş ve doğru SNI erişir. Yönetim ağları ayrı kalır, geri alma yolu korunur.

## M4f-07 · T92

Stockholm gönderici, DNS, hesap kapasitesi, geçici roller, geri bildirim ve maliyet. Her ürünün kendi hattı ve geri bildirim kanıtı gerekir. Eski kuyruklar korunur.

## M4f-14 · T99

Saklama, el ile yedek, geri yükleme, kasa ve olay nesli geçişi. İptal, mükerrerlik, şikâyet ve engel korunur. Hedef kayıp süresi ve kurtarma süresi sınanır.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

## Yerel kanıt

[Ürün kurulumu ve geri alma](../../../runbooks/product-release.md), [imza testi](../../../../scripts/manual.test.mjs), [gözetmen](../../../../scripts/pull.mjs), [sağlayıcı testi](../../../../test/provider.test.ts), [geri yükleme](../../../../scripts/restore.mjs) ve [hesap kurtarma](../../../../scripts/reinstate.mjs). Node 22, tek kullanımlık PostgreSQL, sahte kayıt ve yerel imzalarla paket, ağ, kapalı kapsam makbuzu, yetki ve DNS denetimleri sınandı. Şifreli prova kayıp pencereyi saptadı. İptal engeli, bildirim sınıfı ve makbuz geri döndü. Gönderim kapalı kaldı.

Gerçek birleştirme, ayrı imza, sunucu bağlantı bilgileri, ana makineye özgü servis ve makbuzlar, kapalı kurulum, saha geri dönüşü, sağlayıcı ve kurtarma kabulü bekleniyor. Hedefe erişim ve gerçek gönderim kararı olmadan yerel çıktılar canlı kanıt sayılmaz.

İlk inceleme · Ürün komutunun modül döngüsü ve gözlem sonundaki eksik denetim düzeltildi. [PostgreSQL kurulum provasında](../../../../scripts/deploy-check.mjs) yönetimden aynı imajda kapalı ürüne geçiş, eksik ürünle dönüşün reddi ve tam kapsamlı salt okunur hesap kurtarması doğrulandı. [Ortak çıkış IP testi](../../../../scripts/product-network.test.mjs) iki ayrı eşi sınar. DNS hatası panel kapasitesini de kapatır. Güncel kılavuzlar grant öncesinde 013 ister. 284 test, dokuz hedefli kontrol, 16 SES provası, PITR ve temiz paket doğrulaması geçti.

İkinci inceleme · Üç ürünlü çıktı HAProxy 3.0.33 ayrıştırıcısının reddettiği eksik satır sonu düzeltilerek doğrulandı. [İmza ve kurulum](../../../../scripts/deploy.mjs) ile geri yüklemede birleşik ve tekil dosya sınırları eşitlendi. İki kapsamın bağımsız rezervasyonları ve iletim sırasında iptal isteği olan kaydın kanıt üretmeden geri dönmesi sınandı. PostgreSQL platform ve şifreli geri yükleme provası tekrar geçti. [PR 7](https://github.com/HodeTech/HodeConnect/pull/7) 27 Aralık kontrolünde 7937775 üzerinde açık.

27 Aralık 2026 · M4f-07 · İki aday alan adı için salt okunur DNS sorgusunda ana MX `0 .`, DMARC `p=reject`, bounce MX Stockholm SES ve bounce SPF `include:amazonses.com ~all` döndü. Yanıt alması gereken gönderen için geçerli destek ve yanıt yolu gerekir. Yanıtsız bildirim için ayrı onay gerekir. Hesapla eşleştirilmiş kullanılabilir AWS CLI profili bulunmadığından DKIM seçicileri, hesap, roller ve gerçek geri bildirim hattı için güncel kabul verilmedi. Bu anlık gözlem imzalı sağlayıcı kanıtı olarak kullanılamaz.
