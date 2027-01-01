# 0027 · İki sunucudan bağımsız alarm

2 Ocak 2027 · M4g-06 ve M4g-09 · Uygulama kararı. Canlı kabul T123 ve T126 ile ayrıca ölçülür.

## Gerekçe

[İki makine](0026-independent-operation.md) aynı anda durduğunda yerel izleme kendi kesintisini haber veremez. Üçüncü sunucu bütçesi yok. Paylaşılan bir ağ adresi hizmet kimliği sağlamaz. Ürün e-postasına bağımlılık, gönderim arızasında alarmı da kaybettirir.

## Karar

Mevcut yol

```
A ve B → tek onaylı aktarıcı veya dış HTTPS kapalı
B → yerel Alertmanager
```

Yeni, imzalı ve ürünsüz kurulum seçeneği

```
B Alertmanager → yalnız yerel giriş → B alarm hizmeti ┐
A alarm hizmeti ─────────────────────────────────────┴→ Worker → SQLite Durable Object → doğrulanmış işletmeci
                                                          ↑                 ↑
                                                   iki ayrı imza    bağımsız zamanlayıcı
```

Her makine yalnız kendi alarm anahtarıyla imzalar. Ağ sahibi iki açık anahtarı, tek Worker adını, tekil genel IPv4 adreslerini ve servis kimliklerini plan özetine bağlar. İşletmeci DNS ve adresleri değiştirmeden önce yeniden onaylar. Sadece alarm hesabının bu hedeflere TCP 443 erişimi olur. Uygulama kesin TLS adı, sabit yol ve istek biçimini uygular. Gelen veriler URL, başlık veya ileti içeriği belirleyemez. Kaynak güvenliği işletim sistemi, hizmet hesabının yalıtımı ve imzalı denetleyiciye dayanır. Ağ katmanı paylaşılan IP'deki diğer adları ayıramaz.

Genel amaçlı proxy ve tüm sağlayıcı ağ bloklarına izin reddedildi. Dakikalık tarama tek başına 90 saniyelik eşiği iki dakika içinde bildiremeyebilir. Ayrı zamanlayıcı asıl denetimi yapar. Zamanlanmış tarama çalışmaya başlangıç ve kaçırılan zamanlayıcı için ek kontroldür. Teslim süresi garantisi yoktur. Ücretsiz kota veya sağlayıcı arızası aynı anda depolama, zamanlayıcı ve bildirimi etkileyebilir. Yayın sahibi bu riski ve bağımsız bir ikinci yol ihtiyacını saha deneyiyle değerlendirir.

Ürün erişimi, paket güncellemesi ve sağlayıcı çıkışı bu profile eklenmez. Bu ihtiyaçlar, alan değişimi, ücretli plan ihtiyacı veya iki dakikanın aşılması kararı yeniden açar. Uygulama, doğrulama, kısıtlar ve geri dönüş [işletim kaydında](../roadmap/phases/04g-production/operations.md).
