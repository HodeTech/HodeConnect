# M7 · İzinli ticari e-postanın taşınması

**27 Aralık 2026 · PR #7 sonrası plan incelemesi · Platform, operasyon ve ürün sahibi.** [Karar 0021](../../../decisions/0021-transport-boundary.md) gereği ürün veya onun seçtiği kampanya sistemi hedef kitleyi, izni ve içeriği yönetir. HodeConnect yalnız yetkilendirilmiş ticari trafiği taşır, teknik durdurma kararını uygular ve alıcı bazında sonuç verir.

**PR #9 birleştiğinde.** [Tek tıkla abonelikten çıkış başlıkları](../../../integrations/subscriptions.md) belirli koşullarda taşınabilir. Başlık desteği ticari gönderim izni sağlamaz. [Gönderen sınıfları](../../../../src/messaging/settings.ts) ve [sağlayıcı özellikleri](../../../../src/delivery/features.ts) o sürümde ticari taşımayı açmaz. İşlemsel gönderim profili bunun yerine kullanılamaz.

**Saha başlangıcı.** M4 kabulü, [M4f-10 başlık kanıtı](../04f-fleet/step3.md), [M6-06 iptal ve uzlaştırma kanıtı](../06-service-mail/README.md), uygun sağlayıcı ve yetkili ürün sahibinin veri, alıcı izni ve kullanım amacı kararı gerekir. Kapsamda toplu öğe veya olay bildirimi kullanılıyorsa ilgili M6 yeteneği de doğrulanır. İptal ve uzlaştırma her vazgeçmede gerektiği için M6-06 zorunludur. Tekil gönderim ve çekilen olaylarla çalışabilen bir ürün toplu işlem, olay bildirimi veya SMS değerlendirmesini beklemez.

**29 Aralık · [Karar 0024](../../../decisions/0024-commercial.md).** Yetki, iptal ve bağımsız duraklatma tek teslim adımıdır. [İlk](implementation.md#birinci-inceleme) ve [ikinci](implementation.md#son-inceleme) inceleme turları sonrasında imzalı yenileme, tekil aktarım ve [planlı bakım](../../../runbooks/commercial.md#planlı-bakım) sentetik olarak sınandı. Aynı sürümle saha kanıtı aranır.

| Görev | Durum | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M7-01 | local | Varsayılan kapalı ticari taşıma yetkisini uygulama, ortam, profil ve uygun rota bazında tanımla. Erişim değişikliğini denetle. Kullanılabilirliği keşifte, yetki ve eksikleri panelde göster. | T09, T19, T20, T111 | [Uygulama kaydı](implementation.md) |
| M7-02 | local | [M4f-10](../04f-fleet/step3.md) başlıklarını ticari rotada doğrula. İzin geri çekildiğinde ürünün gönderdiği iptali, kayıp yanıtı ve geç sağlayıcı sonucunu uzlaştır. | T05, T20, T94, T95, T112 | [Uygulama kaydı](implementation.md) |
| M7-03 | local | Trafik, kuyruk, gönderen itibarı, maliyet ve durdurma etki alanını ayır. Ticari trafik yoğunken kısa ömürlü işlemsel iletileri ve bağımsız durdurmayı ölç. | T11, T16, T72, T79, T97, T113 | [Uygulama kaydı](implementation.md) |

[PR #10 inceleme sonucu ve senaryo eşlemesi](implementation.md#pr-10-incelemesi) · [SonarCloud ve paket doğrulaması](implementation.md#aday-doğrulaması). Ticari trafik saha kabulüne kadar kapalı kalır. [Duraklatma sırasında sonuç kaydı](implementation.md#duraklatma-sırasında-sonuç-kaydı) yeni aktarım yetkisinden ayrı sınanır.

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
