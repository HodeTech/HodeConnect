# M4g-01…12 · Uygulama ve inceleme kaydı

31 Aralık 2026 · Başlangıç `3abbd7f` · Platform ve operasyon · [Faz](README.md) · [Kabul](../../acceptance.md#m4g) · [Değişiklikler](../../../../CHANGELOG.md)

## İnceleme ve sıra

[0025](../../../decisions/0025-two-cx23.md), [0026](../../../decisions/0026-independent-operation.md), [iki makine](../04d-application-access/two-host.md), [ürün yayın prosedürü](../../../runbooks/product-release.md), [yayın kuralları](../../../engineering/delivery.md), [M0](../00-scope/README.md) ve T117–129 birlikte değerlendirildi. Kurulumdaki tek makine seçeneği yalnız uygulama yerleşimidir. Eski yönetim imzası servisleri açamaz. Mevcut kayıt ve ürün denetimlerinin alt sınırı korunur. Eski işçi alarmı gerçekten boş envanter ile telemetri kaybını ayıramaz. Mevcut makineler için yeni VM siparişi varsayımı kaldırıldı.

1. M4g-01…04 · İmzalı boşluk ve kapsam geçişleri, rol gözetimi, uygulama yöneticisi görünümü. İmzayı, değişim sırasını, yeniden çalıştırmayı ve kapsam farkını sına.
2. M4g-05…07 · Ayrı kurulum, erişim ve çift yönlü arşiv. Bir değişiklik planını uygulamadan önce silme, kapsam dışı kaynak ve erişim kaybını engelle.
3. M4g-08…10 · Yenileme, izleme ve tek kullanımlık yayın. Eksik gözlem, süre ve yetki kaybı ayrı hata olmalı.
4. M4g-11…12 · Yük ve geri dönüş kanıtı, sağlayıcı denemesinin tek hakkı ve kapanış. Yerel araçları gerçek saha kanıtından ayır.

Her adım ayrı commit ve iki yeni otomatik inceleme grubuyla doğrulanır. Hedefte henüz doğrulanmayan işler açık kalır.

## Adım 1 · M4g-01, M4g-02, M4g-03, M4g-04

`20c3adc` üzerinden birinci otomatik incelemede üç alan incelendi. [Yönetici özeti](../../../../staff/dashboard.js) eski ölçümleri sağlıklı gösteriyordu. Gösterim süresi, yetkili işlem ve [320 px tarayıcı senaryoları](../../../../scripts/portal-check.mjs) düzeltildi. [Gözetmen](../../../../scripts/platform/supervisor.mjs) aynı adlı eski süreci değiştirmiyordu. [Ayrı başlatma izni](../../../../scripts/platform/supervisor-launch.mjs) ve role göre hizmet eklendi. [Defter provası](../../../../scripts/platform/journal-check.mjs) kesilen beş aşamayı, yeniden başlatmayı, eski kimlik kullanımını ve süreli devam kararını kapsar. İlk toplu çalışmada sonraki örneğin VPN eşini değiştiren test, her paket ayrı kopyalanarak düzeltildi.

[Kurulum denetleyicisi](../../../../scripts/platform/apply.mjs) `/etc/hc/inventory` altında bağımsız kök, imzalı aday, tarihçe ve aşama makbuzlarını okur. `node scripts/platform/apply.mjs apply` kısıtlı `/run/hc-inventory/request.json` çıktısını üretir. Bağımsız gözlemci o aşamadan sonra tüm koşulları sınayıp 30 saniyeden yeni imzalı makbuzu sağlamadan ilerlemez. Kayıp yanıtta aynı adayla çalıştır. Süre dolduktan sonra yalnız aynı işlem ve özete çevrimdışı imzalı `hc.inventory.resume.1` ile `continue` kullan. Önceki nesli, yeni ağ ve paneli, eski yetkilerin kapandığını bağımsız doğrula. [Sağlık derleyicisi](../../../../scripts/platform/health.mjs) rol, makine açılışı, nesil ve süreç sayılarını birleştirir. Gönderim yetkisi bunun dışındadır.

Node 22, yerel PostgreSQL 16 Docker, sentetik TR/EN `pnpm test:portal` ve `node --test scripts/platform/*.test.mjs` kullanılır. Bağımsız hedef hizmetleri, kuruluş sırasında komşu trafik, erişilebilirlik kullanıcı testi ve canlı kabul bekler. Arızada yeni hak verme, denetim kaydını sakla ve etkilenen kapsamı kapalı tut.
