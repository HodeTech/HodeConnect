# 0018 · Tek yetkilinin imzaladığı yönetim yayını

26 Aralık 2026 · M4d-13, T41, T42, T46, T52 ve T60. İşletmeci bu yolu yalnız ürün bağlantısı olmayan yönetim kurulumu için seçti. [0017](0017-production-onboarding.md) kapsamındaki ürün bağlantısı ve [korumalı yayın](../engineering/delivery.md#release-authority) ayrı kalır.

## Karar ve kapsam

Kullanıcı GitHub ayarlarını değiştirmeden her yayını kendi yayın anahtarıyla onaylamak istiyor. Platform sorumlusu [yerel yayın aracını](../../scripts/manual.mjs) aday koddan ayrı, gözden geçirilmiş bir kurulumdan çalıştırır. Üretim makinesine ait plan özeti, yayın anahtarının açık kısmı, son gözlenen imaj, beklenen karar sırası ve doğrulanmış yedek kimliği bağımsız sağlanır. Boş ürün dizini, tek makine, tek yetkili, tek yönetim kapsamı ve üretim ortamı zorunludur.

**Mevcut yönetim yolu**

```text
development → sahibi tarafından birleştirilen PR → main
       ↓ başarılı CI ve ana dal SonarCloud denetimi
temiz Linux imajı → yerel prova → yayın özeti → sahibin ayrı imzası
       ↓ özel aktarım ve bağımsız sunucu doğrulaması
kurulum defteri → salt okunur panel → personel VPN gözlemi → yönetim açılışı
```

**Ürün için hedef yol**

```text
korumalı inceleme → imaj ve kaynak kanıtı → staging → üretim onayı
    → ayrı kapalı ürün kurulumu → gönderimsiz bağlantı → sağlayıcı ve ürün kabulü
```

Hazırlama, onay ve paket tesliminde PR sahibini ve birleştireni, geliştirme ve ana dal doğrulamalarını, son ana dal revizyonunu, test işini ve SonarCloud sonucunu salt okunur karşılaştır. Kullanıcı onayı, kararın kanonik içeriğini imzalar. İmza birleştirmeden, personel oturumundan ve kurtarma anahtarından bağımsızdır. Süre, sıra, önceki imaj, plan, paket, SQL, yerel imaj denemesi ve yedek bu karara bağlıdır. Yerel deneme makbuzu ayrı bir staging ortamı kanıtı sağlamaz. [Kurulum defteri](../../scripts/deploy.mjs) her kararı bir kez işler. İlk aşamada yazma ve gönderim kapalıdır.

## Seçenekler ve sonuçlar

- GitHub korumalarıyla çalışan yol dal ve ortam kurallarını, kaynak kanıtını ve sunucu denetimini korur. Bu kurulumda dal ve ortam ayarları değiştirilmedi. GitHub üzerinden otomatik yayın açılmadı.
- Doğrudan dal güncellemesiyle otomatik kurulum, sahibin ayrı kararını ve geri dönüş denetimini atlayacağı için elendi.
- Seçilen yolda bağımsız insan incelemesi ve GitHub tarafında zorunlu dal kuralları yoktur. Yerel imza makinesinin ve ayrı doğrulayıcının bütünlüğü kritik kalır. Aynı bölgede tutulan elle alınmış yedeklerden sonra yapılan değişiklikler kaybolabilir. Otomatik yedekleme ve sürekli WAL arşivleme kapalıdır.

## Yeniden değerlendirme

İlk ürün, yeni yetkili, bölge değişikliği, imza cihazı kaybı veya yedekleme politikasındaki değişiklik öncesinde işletmeci kararı yeniler. Kanıt eksikse kapalı kal. Başarısız sırayı ve kayıtları koru. Yeni bir karar olmadan yeniden kurma. Yalnız uyumlu, yeni imzalı ileri düzeltme veya ayrı onaylı geri dönüş uygula. [Uygulama adımları](../engineering/delivery.md#manual-management-publication) ve [saha kaydı](../roadmap/phases/04d-application-access/production.md#imzalı-yönetim-yayını) birlikte izlenir.
