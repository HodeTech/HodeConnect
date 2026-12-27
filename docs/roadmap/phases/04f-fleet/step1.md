# Adım 1 · Kapsam ve kapasite

27 Aralık 2026 · Platform · [Takip](README.md) · [Entegrasyon](../../../integrations/README.md) · [Yayın](../../../engineering/delivery.md) · [Geri dönüş](../../../runbooks/recovery.md)

## M4f-01 · T86

Ürün, ortam ve iş yükü sınırı. Aynı arka uçta birden çok profil, anahtara bağlı yazma izni ve ortak olay sahibi. İzinsiz açık ve varsayılan profil reddedilir, ayrı API kimlikleri olan uygulamalar aynı Idempotency-Key değerini bağımsız kullanır.

## M4f-02 · T87

2, 5, 10 kapsam için ayrı süreç, havuz bütçesi, boşta ve karma yük ölçümü. Bellek, CPU, disk, bağlantı ve kimlik gecikmesi ölçülür. Komşu eklenirken mevcut işler sürer.

Yerel kanıt, iki inceleme ve açık ortam koşulları aşağıda güncellenir. Üretim yayını için yetki vermez.

## Ön inceleme

7937775 üzerinde 15 rehber, ilgili kararlar, kurulum, panel ve teslimat akışı incelendi. Özgün makbuz, şablon dilleri, kapasite, denetim aralığı ve kurtarma belgeleri düzeltildi. ADR incelemesinde tek işletmeci, farklı kimlikler, ayrı kurulum onayı, tek alıcı, kanıt zamanları ve T100–101 ayrıldı. Uygulama geçişi tüketici tarafında tekil gönderici varsayımı ile olay sahipliğinin güncellenmesini gerektirir. Canlı kanıt açık.
