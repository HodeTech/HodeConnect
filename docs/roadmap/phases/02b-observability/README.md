# M2b · Observability

**Başlangıç.** M1 sentetik teslimat akışı çalışıyor. M2 ile paralel ilerler. [Sinyal tanımları](../../../engineering/observability.md), [işletim rehberi](../../../runbooks/observability.md) ve [tasarım kararı](../../../decisions/0003-observability.md) bu faza bağlıdır. M3 için yerel deneyin ötesinde bağımsız bildirim ve işletim kanıtı gerekir.

| ID | State | Deliverable and proof | Cases | Record or dependency |
| --- | --- | --- | --- | --- |
| M2b-01 | local | API, veritabanı, işlem sonrası durumlar, kuyruk, sağlayıcı, geri bildirim ve temizleme ölçümleri | T22, T23 | [Uygulama kaydı](implementation.md) |
| M2b-02 | local | Hassas veriden arındırılmış yapılandırılmış günlükler ve süreçler arası iz ilişkisi | T23, T24, T26 | [Uygulama kaydı](implementation.md) |
| M2b-03 | local | Başlangıç, canlılık, hazır olma, görev kalp atışı, güncel kuyruk ve kapanış | T25 | [Uygulama kaydı](implementation.md) |
| M2b-04 | local | Tekrarlanabilir yerel toplama, geçici saklama ve Grafana paneli | T26, T28 | [Uygulama kaydı](implementation.md) |
| M2b-05 | local | DNS keşfinde tüm işçilerin kaybı dahil alarm kuralları için kesinti örnekleri, bağımsız test alıcısı, sıra numarası doğrulaması, sabit hedefli kesinti ve toparlanma tatbikatı | T27 | [Uygulama kaydı](implementation.md) |
| M2b-06 | local | Özel dinleyicide mTLS, tarama sırrı ve tek ortam. Bağımsız erişim ve silme denetimi açık. | T09, T12, T23, T28 | [Uygulama kaydı](implementation.md) |
| M2b-07 | local | Sınıfa göre bekleme ve iki pencerede hata bütçesi deneyi. M0 hizmet hedefleri ve dış istemci ölçümü açık. | T11, T16, T22, T25 | [Uygulama kaydı](implementation.md) |
| M2b-08 | local | İzleme kesintisi ve yerel bağımsız bildirim kaydı. Gerçek çağrı, yedek görevli ve susturma onayı açık. | T15, T17, T26, T27 | [Uygulama kaydı](implementation.md) |
| M2b-09 | local | Altı işlem için seri bütçesi, eksik kapsam ve süreç rolü, Prometheus ile iki ayrı işçi ve tek işçiye dönüş, toplama öncesi sayaç sıfırlama ve geçici depolama sınamaları. Bağımsız altyapı ve 24 saat yük açık. | T12, T16, T26, T28 | [Uygulama kaydı](implementation.md) |
| M2b-10 | local | Profil bazlı kota ve tarife denetimi, açılış bakiyeli aylık kullanım, defter bakiyesi, kısıtlar, inceleme, uygunluk ve uygulama sınırları. Sağlayıcı faturası ve ortak havuz görünümü açık. | T06, T10, T11, T13 | [Uygulama kaydı](implementation.md) |

## Çıkış ölçütleri

[PR #1](../../acceptance.md#pr-1-merge) ile on görevin yerel doğrulaması tamamlandı (`local`). [PR #2](../../acceptance.md#pr-2-merge) ile M2b-05 ve M2b-09 kapsamındaki [alarm ve hedef keşfi kontrolleri](implementation.md) de `main` dalına alındı. Fazın kapanması için M1 ve M2-07’nin kabulü ile aşağıdaki ölçütlerin sağlanması gerekiyor.

- **Hizmet sahipliği.** Her uyarının sahibi, bağımsız bildirim adresi, yedek görevli, eylem süresi ve kurtarma deneyi kaydedilir. Test alıcısı gerçek nöbet onayı vermez. Operasyon, Prometheus veya Alertmanager tamamen durmuşken de uyarıyı almalıdır.
- **Doğruluk.** Aynı gönderim kimliği kullanıcı verisi taşımadan takip edilir. Sayaçlar ile kalıcı olaylar arasındaki fark yeniden başlatmalarda ölçülür. Taze sıfır, eksik seri ve eski örnek ayrı gösterilir. Bir uygulama başka birinin verisine erişemez.
- **Dayanıklılık.** M2-07 yük ve 24 saat testinde izleme açık ve kapalı koşullar karşılaştırılır. Trafik kesilmesi, veritabanı kesintisi, hedef kaybı ve toplayıcı taşması ayrı sınanır. Yük ve maliyet tavanlarını M0 sahipleri onaylar.
- **Kapsam.** M3 öncesi yalnızca yerel ve sentetik kanıt kullanılır. Gerçek bölge, kimlik, kuyruk, sağlayıcı zamanı ve geri bildirim akışı M3 içinde doğrulanır. M4b müşteri raporları ayrı erişim ve finans mutabakatı gerektirir.
- **Durdurma.** Hassas içerik gözlenirse dışa aktarımı kapat, erişimi sınırla, güvenlik olayını başlat. Gönderim güvenliği doğrulanamıyorsa etkilenen kapsamı durdur. [Kurtarma](../../../runbooks/recovery.md) ve [yetki prosedürü](../../../runbooks/access.md) geçerlidir.

[Fazlar](../../README.md) · [Kabul senaryoları](../../acceptance.md)
