# 0011 · Veritabanında şablon sürümleri

23 Aralık 2026 · M2c-09 · Platform ve içerik ekipleri. [0005](0005-catalog.md) ve [0010](0010-scoped-submission.md) kararlarının dosyadan yayın bölümünü genişletir.

```mermaid
flowchart LR
    A[Önceki katalog] --> B[Bellekte metin ve kalıcı özet]
    C[Onaylı katalog] --> D[Gönderici, marka, dil ve izin]
    C --> E[İlk veritabanı sürümü]
    F[Yetkili editör] --> G[Yeni taslak sürümleri]
    G --> H[Yayın geçmişi]
    E --> H
    D --> I[Kabul]
    H --> I
    I --> J[Sabit sürüm ve içerik özeti]
    J --> K[İşçi ve son izin kontrolü]
```

Serbest HTML bir düzenleyici, temizleme ve istemci uyumu politikası gerektiriyor. Yalnız dosyadan yayın ise her metin için dağıtım gerektiriyor. Mevcut kısıtlı iki dilli kaynak biçimini, parametre sözleşmesini ve motoru her sürümde sakla. HTML ve düz metni aynı motor üretir. Kişiye ait değerler şablona veya işlem geçmişine yazılmaz.

Katalogdaki ürün revizyonu bağımsız bir varsayılan şablonun kimliğidir. Yeni adlandırılmış şablonlar aynı kaynağın yetkilerini devralır. Bir içerik sürümü hiçbir zaman gönderici, marka, alıcı, değişken sözleşmesi veya kopya izni ekleyemez. Geçerli dil ve marka izni katalogda kalır. Geriye uyum için isimsiz istekler yalnız varsayılanı kullanır. Yeni seçimler uygulama ve sürümü açıkça doğrular.

Kapsam kilidi kayıt, yayın, iptal ve kuyruğa kabulü sıralar. Değişmez içerik sürümü ve işlem sırası ayrıdır. Kaydetmek yayını değiştirmez. Yayın sırasında eski işler özgün sürümüyle devam eder. Kapatma bekleyen işin iznini kalıcı geri çeker. Silme kimliği ve geçmişi koruyarak erişimi sonlandırır. Eski veritabanını geri yüklerken sonradan gelen kapatma ve silmeler de uzlaştırılır.

Yerel yönetim ayrı yetkiyle geliştirme ortamındaki sentetik hedefle sınırlıdır. Sağlayıcıda düzenlenmiş içerik kullanımı, yeni parametre türleri, HTML kaynakları, kalıcı veri imhası veya personel ekranı için ürün, veri ve güvenlik ekipleri bu kararı yeniden inceler. Bağımsız yayın onayı, yedek ve erişim incelemesi canlı kullanım önkoşullarıdır.
