# M4g-01…12 · Uygulama ve inceleme kaydı

31 Aralık 2026 · Başlangıç `3abbd7f` · Platform ve operasyon · [Faz](README.md) · [Kabul](../../acceptance.md#m4g) · [Değişiklikler](../../../../CHANGELOG.md)

## İnceleme ve sıra

[0025](../../../decisions/0025-two-cx23.md), [0026](../../../decisions/0026-independent-operation.md), [iki makine](../04d-application-access/two-host.md), [ürün yayın prosedürü](../../../runbooks/product-release.md), [yayın kuralları](../../../engineering/delivery.md), [M0](../00-scope/README.md) ve T117–129 birlikte değerlendirildi. Kurulumdaki tek makine seçeneği yalnız uygulama yerleşimidir. Eski yönetim imzası servisleri açamaz. Mevcut kayıt ve ürün denetimlerinin alt sınırı korunur. Eski işçi alarmı gerçekten boş envanter ile telemetri kaybını ayıramaz. Mevcut makineler için yeni VM siparişi varsayımı kaldırıldı.

1. M4g-01…04 · İmzalı boşluk ve kapsam geçişleri, rol gözetimi, uygulama yöneticisi görünümü. İmzayı, değişim sırasını, yeniden çalıştırmayı ve kapsam farkını sına.
2. M4g-05…07 · Ayrı kurulum, erişim ve çift yönlü arşiv. Bir değişiklik planını uygulamadan önce silme, kapsam dışı kaynak ve erişim kaybını engelle.
3. M4g-08…10 · Yenileme, izleme ve tek kullanımlık yayın. Eksik gözlem, süre ve yetki kaybı ayrı hata olmalı.
4. M4g-11…12 · Yük ve geri dönüş kanıtı, sağlayıcı denemesinin tek hakkı ve kapanış. Yerel araçları gerçek saha kanıtından ayır.

Her adım ayrı commit ve iki yeni otomatik inceleme grubuyla doğrulanır. Hedefte henüz doğrulanmayan işler açık kalır.
