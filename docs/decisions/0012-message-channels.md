# 0012 · HodeConnect mesaj kanalları

**Tarihsel karar.** Ürün API’si ve gönderim yolu için [0019](0019-common-messaging.md) ve [REST v2](../integrations/v2.md) geçerlidir. Eski örnekler arşivdir.

23 Aralık 2026 · M1-05 · Ürün ve platform ekipleri. [Uygulama sözleşmesi](../../contracts/openapi.yaml) ve [şablon kararı](0011-template-library.md) ile birlikte uygulanır.

**26 Aralık 2026.** [0019](0019-common-messaging.md) v2 kimlikleri için tek gönderim yolu kararının yerini alır. Aşağıdaki kurallar mevcut v1 sözleşmesi için geçerlidir.

## Bugünkü karar

Tek gönderim yolu `POST /v1/messages` olarak kalır. `channel` yalnız `email` kabul eder. Alanı atlayan eski istekle aynı içeriği açıkça e-posta olarak belirten istek aynı niyettir. Desteklenmeyen bir kanal, kayıt ve tekilleştirme aramasından önce reddedilir. E-posta seçimi taşıyıcı veya gönderen adresi seçme yetkisi vermez.

```mermaid
flowchart LR
    A[İstek] --> B{Kanal}
    B -->|email veya boş bırakılmış alan| C[Uygulama ve şablon denetimi]
    B -->|Desteklenmeyen değer| X[422]
    C --> D[Alıcı başına kuyruk kaydı]
    D --> E[E-posta motoru]
    E --> F[İzinli taşıyıcı]
    D --> G[Durum ve olaylar]
```

Ayrı bir e-posta URL’si yeni istemci geçişi gerektirirdi. Kanalı serbest bırakmak da yanlış alıcı biçimini ve hatalı ücretlendirmeyi belirsiz hale getirirdi. Açık bir sabit değer, eski istemcileri korur ve tek işlemde farklı kanallara gönderimi önler. `sender` uygulamanın kapsamını doğrular. Şablonun sözleşme sürümü ile aynı sözleşmedeki metin sürümü ayrı kalır. `202` kuyruk kabulüdür. Durum ve iptal her alıcı için kendi kimliğiyle izlenir.

## Olası SMS kanalı

```mermaid
flowchart LR
    A[Mesaj API] --> B{Onaylı kanal}
    B --> C[E-posta şeması ve izinleri]
    B -. M6-08 değerlendirmesi .-> D[SMS şeması ve izinleri]
    C --> E[E-posta işçisi]
    D -.-> F[SMS işçisi]
    E --> G[Durum ve maliyet]
    F -.-> G
```

[M6-08](../roadmap/phases/06-service-mail/README.md) üründen ihtiyaç geldiğinde açılır. SMS için telefon doğrulama, ayrı gönderen ve şablon izinleri, alıcı kısıtları, segment maliyeti, süre ve sağlayıcı kanıtı tanımlanmalıdır. E-posta adresi, CC, BCC, HTML ve yanıt adresi SMS sözleşmesine taşınmaz. Yeni kanal kalıcı kuyruk ve içerik bağına, tekilleştirmeye, ölçümlere ve durum modeline eklenmeden etkinleştirilemez. Başarısız e-postanın SMS ile otomatik tekrarı yoktur. Ürün, güvenlik ve finans bu kararı kanal eklenirken yeniden inceler.
