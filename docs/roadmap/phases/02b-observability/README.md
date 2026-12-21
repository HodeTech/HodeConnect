# M2b · Observability

**Başlangıç.** M1 sentetik teslimat akışı çalışıyor. M2 ile paralel ilerler. [Sinyal tanımları](../../../engineering/observability.md), [işletim rehberi](../../../runbooks/observability.md) ve [tasarım kararı](../../../decisions/0003-observability.md) bu faza bağlıdır. M3 için yerel deneyin ötesinde bağımsız bildirim ve işletim kanıtı gerekir.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M2b-01 | local | API, veritabanı, işlem sonrası durumlar, kuyruk, sağlayıcı, geri bildirim ve temizleme ölçümleri | T22, T23 | [Uygulama kaydı](implementation.md) |
| M2b-02 | local | Hassas veriden arındırılmış yapılandırılmış günlükler ve süreçler arası iz ilişkisi | T23, T24, T26 | [Uygulama kaydı](implementation.md) |
| M2b-03 | local | Başlangıç, canlılık, hazır olma, görev kalp atışı, güncel kuyruk ve kapanış | T25 | [Uygulama kaydı](implementation.md) |
| M2b-04 | local | Tekrarlanabilir yerel toplama, geçici saklama ve Grafana paneli | T26, T28 | [Uygulama kaydı](implementation.md) |
| M2b-05 | local | Alarm kuralları, bağımsız test alıcısı, kesinti ve toparlanma tatbikatı | T27 | [Uygulama kaydı](implementation.md) |
| M2b-06 | planned | Platform ve güvenlik. Özel ağ, mTLS, kısa ömürlü kimlik, rol ve ortam ayrımı, denetim, redaksiyon ve silme kanıtı | T09, T12, T23, T28 | [Veri yaşam döngüsü](../../../engineering/data.md) |
| M2b-07 | planned | Backend ve operasyon. M0 hedefleriyle uçtan uca SLI, çok pencereli hata bütçesi, sentetik ölçüm ve trafik sınıfı panelleri | T11, T16, T22, T25 | [Performans](../../../engineering/performance.md) |
| M2b-08 | planned | Operasyon. Harici kalp atışı, bağımsız çağrı kanalı, yedek görevli, uyarı susturma denetimi, tatbikat ve olay raporu | T15, T17, T26, T27 | [Müdahale](../../../runbooks/observability.md) |
| M2b-09 | planned | Platform ve veri sahibi. Çok kopya, durdurulmuş örnekleyici, kısmi servis kaybı, disk dolması, gereksiz seri ve maliyet testi | T12, T16, T26, T28 | [Ölçüm sınırları](../../../engineering/observability.md) |
| M2b-10 | planned | Teslimat ekibi. M2-03 deneme kayıtlarıyla mutabakat, kuyruk yaşı, kısıtlar, kota, e-posta maliyeti ve geri bildirim güvenliği | T06, T10, T11, T13 | [İş akışları](../../../engineering/workflows.md) |

## Çıkış ölçütleri

- **Hizmet sahipliği.** Her uyarının sahibi, bağımsız bildirim adresi, yedek görevli, eylem süresi ve kurtarma deneyi kaydedilir. Test alıcısı gerçek nöbet onayı vermez. Operasyon, Prometheus veya Alertmanager tamamen durmuşken de uyarıyı almalıdır.
- **Doğruluk.** Aynı gönderim kimliği kullanıcı verisi taşımadan takip edilir. Sayaçlar ile kalıcı olaylar arasındaki fark yeniden başlatmalarda ölçülür. Taze sıfır, eksik seri ve eski örnek ayrı gösterilir. Bir uygulama başka birinin verisine erişemez.
- **Dayanıklılık.** M2-07 yük ve 24 saat testinde izleme açık ve kapalı koşullar karşılaştırılır. Trafik kesilmesi, veritabanı kesintisi, hedef kaybı ve toplayıcı taşması ayrı sınanır. Yük ve maliyet tavanlarını M0 sahipleri onaylar.
- **Kapsam.** M3 öncesi yalnızca yerel ve sentetik kanıt kullanılır. Gerçek bölge, kimlik, kuyruk, sağlayıcı zamanı ve geri bildirim akışı M3 içinde doğrulanır. M4b müşteri raporları ayrı erişim ve finans mutabakatı gerektirir.
- **Durdurma.** Hassas içerik gözlenirse dışa aktarımı kapat, erişimi sınırla, güvenlik olayını başlat. Gönderim güvenliği doğrulanamıyorsa etkilenen kapsamı durdur. [Kurtarma](../../../runbooks/recovery.md) ve [yetki prosedürü](../../../runbooks/access.md) geçerlidir.

[Fazlar](../../README.md) · [Kabul senaryoları](../../acceptance.md)
