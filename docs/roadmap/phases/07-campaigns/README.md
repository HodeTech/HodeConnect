# M7 · İzinli ticari e-postanın taşınması

**27 Aralık 2026 · PR #7 sonrası plan incelemesi · Platform, operasyon ve ürün sahibi.** [Karar 0021](../../../decisions/0021-transport-boundary.md) gereği ürün veya onun seçtiği kampanya sistemi hedef kitleyi, izni ve içeriği yönetir. HodeConnect yalnız yetkilendirilmiş ticari trafiği taşır, teknik durdurma kararını uygular ve alıcı bazında sonuç verir.

**30 Aralık 2026 · [PR #10 birleşti](../../acceptance.md#pr-10-merge).** Üç görevin geliştirmesi ve sentetik doğrulaması tamamlandı. [Birleşmiş sürüm](implementation.md#birleşmiş-sürüm) `5d57c66` için durum `local` kalır. Saha kabulü ve canlı gönderim kararı açıktır.

- [x] **M7-01 · T111** Ticari kapsam, gönderici sınıfı, profil keşfi ve panelde kurulum ile etkin erişimin ayrımı.
- [x] **M7-02 · T112** Alıcı başına tek niyet, tek tıkla ayrılma başlıkları, kayıp yanıttan kurtarma, iptal ve devam eden aktarımın sonucunu kaydetme.
- [x] **M7-03 · T113** Ticari akışın bağımsız duraklatılması, kapasite ve maliyet takibi, işlemsel trafiğin korunması ve ayrı alarmlar.
- [ ] **Saha kabulü** Aynı sürüm ve ortamda aşağıdaki başlangıç ve çıkış kanıtlarını tamamlayın. [Ürün provaları](../04f-fleet/step6.md#pr-10-uyumluluğu) işlemsel akışları kapsar.

**Saha başlangıcı.** M4 kabulü, [M4f-10 başlık kanıtı](../04f-fleet/step3.md), [M6-06 iptal ve uzlaştırma kanıtı](../06-service-mail/README.md), uygun sağlayıcı ve yetkili ürün sahibinin veri, alıcı izni ve kullanım amacı kararı gerekir. Kapsamda toplu öğe veya olay bildirimi kullanılıyorsa ilgili M6 yeteneği de doğrulanır. İptal ve uzlaştırma her vazgeçmede gerektiği için M6-06 zorunludur. Tekil gönderim ve çekilen olaylarla çalışabilen bir ürün toplu işlem, olay bildirimi veya SMS değerlendirmesini beklemez.

**29 Aralık · [Karar 0024](../../../decisions/0024-commercial.md).** Yetki, iptal ve bağımsız duraklatma tek teslim adımıdır. [İlk](implementation.md#birinci-inceleme) ve [ikinci](implementation.md#son-inceleme) inceleme turları sonrasında imzalı yenileme, tekil aktarım ve [planlı bakım](../../../runbooks/commercial.md#planlı-bakım) sentetik olarak sınandı. Aynı sürümle saha kanıtı aranır.

| Görev | Kabul durumu | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M7-01 | local | Varsayılan kapalı ticari taşıma yetkisi uygulama, ortam, profil ve rotaya bağlandı. Keşif kullanılabilir göndericileri, panel yetkileri ve eksikleri gösteriyor. | T09, T19, T20, T111 | [Uygulama kaydı](implementation.md) |
| M7-02 | local | [M4f-10](../04f-fleet/step3.md) başlıkları ticari rotada denetleniyor. Ürünün ilettiği iptal, kayıp yanıt ve geç sağlayıcı sonucu uzlaştırıldı. | T05, T20, T94, T95, T112 | [Uygulama kaydı](implementation.md) |
| M7-03 | local | Kuyruk, maliyet, sağlayıcı kanıtı ve durdurma kapsamı ayrıldı. Ticari yük altında kısa ömürlü işlemsel iletilerin seçimi ve bağımsız durdurma ölçüldü. | T11, T16, T72, T79, T97, T113 | [Uygulama kaydı](implementation.md) |

[PR #10 inceleme sonucu ve senaryo eşlemesi](implementation.md#pr-10-incelemesi) · [Birleşme sonrası doğrulama](implementation.md#birleşmiş-sürüm). Ticari trafik saha kabulüne kadar kapalı kalır. [Duraklatma sırasında sonuç kaydı](implementation.md#duraklatma-sırasında-sonuç-kaydı) yeni aktarım yetkisinden ayrı sınanır.

## Kim hangi anda karar verir?

| An | Ürün veya kampanya sistemi | HodeConnect |
| --- | --- | --- |
| Hazırlık | İzin kanıtını ve geçmişini, marka ve konu seçimini, kitleyi, dalgaları, sıklığı, dili, deney gruplarını ve görünür çıkış bağlantısını yönetir. | Ticari gönderim yetkisini ayrı tanımlar. Sağlayıcı desteği, alan adı, başlıklar, doğrulanmış gönderen ve durdurma mekanizmasını sınar. |
| Gönderim | Her alıcının güncel iznini teslim isteğinden hemen önce yeniden denetler. Tercih kaynağına ulaşılamıyorsa yeni işi bekletir. | İçerikten amaç çıkarmaz. Kimlik, izinli taşıma sınıfı, tek alıcı, başlık, süre, teslimat engeli, kapasite ve varsa yönetici kotasını denetler. |
| Vazgeçme | HTTPS uç noktasında tercihi ve bekleyen iptalleri kalıcı kaydeder. Yeni niyetleri durdurur. Önceden iletilen, kabulü belirsiz olanlar dahil ilgili niyetleri iptal eder. | İptalin kazanabildiği işleri durdurur. Devam eden denemede iptal isteğini korur. Geç kanıtı bildirir. Kişinin diğer aboneliklerini veya hesap haklarını değiştirmez. |
| Kurtarma | Güncel tercih ve tamamlanmış eylem kayıtlarıyla uzlaştırır. Eski alıcı listesinden doğrudan devam etmez. | Kontrol değişikliklerinde [tanık ve bağlantılar uzlaştırıldıktan](../../../runbooks/commercial.md) sonra iptalin çalıştığını doğrular. İptal kayıtlarını, doğrulanmış şikâyetleri, kalıcı adres hatalarını ve sağlayıcı engellerini korur. Teknik engeller ürün izniyle kaldırılamaz. |

**Yarış koşulu.** Uzun vadeli dalgalar ürün kuyruğunda tutulur. Tercih kaydının değişmesi ile sağlayıcıya aktarım arasında ortak bir işlem yoktur. İptal sağlayıcıya aktarılan iletiyi geri çekemez. Uygulama son aktarım anına kadar kesin durdurma gerektiriyorsa bu güvence ayrı bir protokolle kanıtlanana kadar ilgili akışı açmayın.

**Çıkış.** Ürün tarafında yinelenen POST tek değişiklik yapmalı, GET tercih değiştirmemeli. [İki başlığın aynı geçerli DKIM imzasında yer almasını](https://www.rfc-editor.org/rfc/rfc8058.html#section-4) kontrollü çıktı üzerinde doğrulayın. Yetkisiz profil ve uygunsuz sağlayıcı devre dışı kalmalı. Gecikme, ret, şikâyet, iptal ve maliyet sonuçlarını kapsam bazında karşılaştırın. İşletme kotası isteğe bağlıdır. Teknik kapasite ve sağlayıcı sınırları geçerlidir.

**Durdurma ve dönüş.** Ürün yeni dalgaları durdurur, HodeConnect ticari akışı duraklatır. Bağımsız durdurma için ayrı ticari uygulama kapsamını kullanın. Açık niyetler ve geri bildirim uzlaştırılmadan tekrar başlamayın. Vazgeçmeyi genel adres engeline dönüştürmeyin. Mevcut teknik engellerin kapsamını daraltmayın.

[Yol haritası](../../README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Değişiklik kaydı](../../../engineering/change-template.md)

30 Aralık 2026 · M7-01…03 · [İkinci PR incelemesi ve 14 senaryonun izleri](implementation.md#pr-10-ikinci-inceleme). Erişim, deneme sahipliği, panel, ölçüm ve kurtarma yerelde incelendi. Ürün ve saha onayları açık.

30 Aralık 2026 · M7-01…03 · [SonarCloud takibi](implementation.md#sonarcloud-takibi). Dört bakım bulgusu için doğrulama adımları ayrıldı. Sözleşme özetleri korunuyor.

30 Aralık 2026 · M7-02, M7-03 · [Eşzamanlı birincil değişimi ve ilk 503](implementation.md#birincil-değişimi-ve-ilk-503) senaryoları eklendi. Sonuç kaydı kalıcı hale gelmeden hemen önce birincil değişimi tekrar denetlenir.
