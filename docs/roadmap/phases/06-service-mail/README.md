# M6 · İşlemsel iletim ve entegrasyon yetenekleri

**27 Aralık 2026 · PR #7 sonrası plan incelemesi · Platform ve tüketici ekipleri.** Yeni bir bildirim türü, içerik, para birimi veya dil eklemek için M6 beklenmez. [REST v2](../../../integrations/v2.md) ile uygulama kendi metnini veya HTML’ini gönderir ya da [kendi şablonlarını](../../../integrations/template-library.md) yayımlar. M6 mevcut davranışları farklı uygulamalarla sınar ve eksik ortak yetenekleri geliştirir.

**Kapsam değişikliği.** Giriş, kurtarma, cihaz, davet, ödeme, sipariş, rapor ve iletişim formu kuralları ürün depolarında kalır. S01…10 [kullanım örnekleridir](../../../scenarios.md). M6-01, 02 ve 06 için eski ürün metinleri, sabit hedefler, para birimi ve takvim koşullarının yerini aşağıdaki ortak testler alır. M6-05 ve M6-07 daha önce [M2c’ye](../02c-catalog/README.md) taşındı. Görev numaraları korunur.

**28 Aralık 2026 · Geliştirme kararı.** [Karar 0023](../../../decisions/0023-service-mail.md) kapsamındaki çalışmalar sentetik ortamda yapılır. SMS, kullanıcı kararıyla bu sürümün kapsamı dışında kalır. M6-08 yalnız ileride ihtiyaç doğarsa ele alınır.

**29 Aralık 2026 · [PR #9 birleşti](../../acceptance.md#pr-9-merge).** Kapsamdaki beş e-posta görevi tamamlandı. `local` durumu geliştirme ve sentetik doğrulamayı kaydeder. [PR #9 sürümü](implementation.md#birleşmiş-sürüm) REST v2 2.1.0 ve personel API’si 1.5.0 kullanıyordu. [PR #10](../07-campaigns/implementation.md#birleşmiş-sürüm) ile sürümler 2.2.0 ve 1.6.0 oldu. M6-08 ayrı bir ihtiyaç kararı beklediğinden tüm faz `active` kalır.

- [x] **M6-01, 02, 03, 06 · T105–107, T109** · [Tekil ve toplu kabul, süre, iptal ve uzlaştırma](implementation.md#adım-1--m6-01-m6-02-m6-03-m6-06).
- [x] **M6-04 · T108** · [İmzalı olay bildirimi, tekrar, kesinti ve yetki iptali](implementation.md#t108--yerel-keşif-ve-iptal).
- [ ] **Ürün ve ortam doğrulaması** · [PR #10 uyumluluk provası](../04f-fleet/step6.md#pr-10-uyumluluğu) sonrasında ürün CI’ları ve [hedef ortamda geçiş](../../../engineering/delivery.md#m7--rest-v2-220-and-staff-160) bekleniyor.

**Saha başlangıcı.** M4 saha kabulünü ve açılacak yetenek için ürün ihtiyacını doğrulayın. [M4e](../04e-messaging/README.md) ve [M4f](../04f-fleet/README.md) kanıtlarını dağıtılacak aynı revizyon ve hedef ortamla eşleştirin. Her iki ürünün bu adayı sabitlediğini ve kendi CI’ında sınadığını doğrulayın. Eşleşme veya sonuç eksikse saha geçişini durdurun. Ürüne ait iş senaryosunun doğruluğunu ürün sahibi sınar. Şema uyumunu ve taşıma sonucunu platform sınar.

| Görev | Durum | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M6-01 | local | Farklı içerik ve dillerde öncelik, kuyrukta süre aşımı ve yeniden deneme öncesinde son gönderim zamanı doğrulandı. | T05, T07, T31, T72, T105 | [Uygulama kaydı](implementation.md) |
| M6-02 | local | İki yeni iş olayı platform sürümü gerektirmeden taşındı. Bir uygulama doğrudan içerik kullandı, diğeri kendi değişken şemasıyla şablon yayımladı. | T03, T09, T65, T83, T85, T106 | [Uygulama kaydı](implementation.md) |
| M6-03 | local | Farklı içerikli bağımsız öğeler için toplu kabul, özgün anahtar, kısmi sonuç, tekrar, kota ve maliyet ayrımı doğrulandı. Dosyalı öğeler yalnız sentetik taşıyıcıda sınandı. | T01, T02, T12, T68, T71, T107 | [Uygulama kaydı](implementation.md) |
| M6-04 | local | İmzalı olaylar yerel ürün alıcısına iletildi. [Ayrı kimlik](../../../integrations/network.md), hedef doğrulaması, izinli çıkış, anahtar devri, sınırlı tekrar, kayıp ve kurtarma sınandı. | T08, T09, T10, T73, T108 | [Uygulama kaydı](implementation.md) |
| M6-06 | local | İki farklı iş alanında planlı iletinin iptali, kayıp yanıtın uzlaştırılması ve gerekiyorsa yeni niyet oluşturulması sınandı. | T01, T05, T30, T70, T94, T109 | [Uygulama kaydı](implementation.md) |
| M6-08 | planned | Doğrulanmış ihtiyaç varsa SMS için ayrı kanal kararı hazırla. Teknik adresleme, gönderici, izin sınırı, segment ücreti, teslimat kanıtı, iptal ve hata koşullarını değerlendir. | T09, T11, T38, T110 | [Kanal sınırı](../../../decisions/0012-message-channels.md) |

**29 Aralık 2026 · M6-03, M6-04 ve M6-06.** [PR #9 ikinci incelemesi](implementation.md#pr-9-ikinci-inceleme) SonarCloud takibini, toplu gönderimde kısmi kabulü, bağlantı kaybından sonra özgün anahtarlarla sorgulamayı, hedef sertifikası onayını ve işçi kesintisinden dönüşü kapsar. Ürünler aday sözleşmeyi yeniden sabitlemeli. Bildirim isteyen ürünlerde HEAD kabulünü ayrıca sınayın.

## Uygulama sırası

1. **Ortak davranışlar · 01, 02, 06.** Önce [mevcut testleri](../../../../test/messaging.test.ts) ve [istemci uyumluluğunu](../../../integrations/compatibility.md) kullanın. Aynı anahtar ve gövde tek kabul üretir. Yeni ürün örneğini [sabit pilot listesine](../../../../src/messages/templates.ts) eklemeden sınayın. [Sözleşme testi](../../../../test/v2contract.test.ts) ve şablon deneyi ürün veritabanı olmadan çalışmalıdır. Yeni karar için eski işi sorgulayın, gerekirse iptal edin. Aktarılmış veya belirsiz işi başarısız saymayın. Yeni niyet gerekip gerekmediğini ürün belirler. HodeConnect iş verisini okumaz ve eski işlemi kendiliğinden değiştirmez.
2. **Bağımsız öğeler · 03.** Kişiselleştirilmiş içerik başına ayrı istek veya [bağımsız öğeler](../../../integrations/batch.md) kullanılır. Aynı içerikli çoklu alıcı tek kabul ve alıcı başına sonuç üretir. Toplu işlem bunu değiştirmez. Tüm zarfın hatası ile tek öğenin reddini ayırın. Tekil ve toplu gönderimler aynı kapsamda aynı niyet için yarıştığında tek kayıt oluşturun. Yanıt kaybında her öğe özgün anahtarıyla sorgulanabilir olmalı. [Yük ve kesinti kanıtını](implementation.md#adım-1-inceleme) hedef ortamda tekrarlayın. Ölçülen işlem süresi, bellek, boyut ve tekil çağrıların kuyruk gecikmesine göre teknik üst sınırı belirleyip keşifte bildirin. Ürüne özgü günlük kota eklemeyin. Ekler için [tarama ve yetki](../../../../test/v2asset.test.ts), süre, iptal ve kodlanmış boyutu doğrulayın. Bugünkü dosya desteği geliştirme ortamındaki sentetik taşıyıcıyla sınırlıdır. Gönderilmiş bir eki geri çekme garantisi vermeyin.
3. **Olay bildirimi · 04.** [İşçi kurulumu](../../../runbooks/notifications.md) ve [ürün alıcısı](../../../integrations/notifications.md) ayrı doğrulanır. Ürün isteğinde serbest hedef URL kabul etmeyin. Kapsama kayıtlı hedefte doğrulanmış olay kimliği ve asgari veri kullanın. Yavaş hedef diğer uygulamaları veya e-posta işçisini bekletmemeli. Tekrarlar tükendiğinde uyarı ve çekerek kurtarma sunun. Bildirim teslimi ürünün çekme konumunu ilerletmez. Geri yüklemede nesil değişimini ve tamamlanan ürün eylemlerinin tekrarlanmamasını sınayın.
4. **SMS · 08.** İhtiyaç yoksa gerekçeli erteleme kaydedin. Ürün numaranın kime ait olduğuna, kullanım amacına ve alıcının iznine karar verir. Bu görev SMS gönderimi açmaz. E-postadan sessiz kanal değişimi yapılmaz.

**29 Aralık 2026 · M6-08 · T110.** Ürün sahibi bu fazda yalnız e-posta istedi. SMS için doğrulanmış ihtiyaç bulunmadığından platform sorumlusu görevi planlı tutar. Ürün sahibi ayrı kanal talebi ve maliyet gerekçesi sunduğunda karar yeniden açılır. [PR #9 incelemesi](implementation.md#pr-9) M6-03 ve M6-04 için yerel kanıt sağlar.

**Çıkış.** [T102–116](../../acceptance.md#ortak-taşıma-kabulü) içindeki M6 deneyleri, iki yalıtılmış tüketici, katı istemci uyumu, ölçülen gecikme ve hata yalıtımıyla tamamlanır. Yeni yetenekler için keşif, yetki, örnekler, hata dönüşleri ve gözlem birlikte yayımlanır. Mevcut tekil çağrılar ve çekme akışı değişmeden çalışır.

**Durdurma ve dönüş.** Sorunlu yeteneğe yeni kabulü kapatın. Açık işlemleri özgün anahtarlarıyla uzlaştırmadan tekil yoldan yeniden göndermeyin. Olay bildirimi durduğunda kayıtlı çekme konumundan devam edin. Kullanılmayan özelliklere bağımlılık oluşturmayın.

[Yol haritası](../../README.md) · [Sorumluluk kararı](../../../decisions/0021-transport-boundary.md) · [Değişiklik kaydı](../../../engineering/change-template.md)

29 Aralık 2026 · M6-04 · T108. [İmzalı keşif ve iptal](implementation.md#t108--yerel-keşif-ve-iptal) yerel olarak doğrulandı. Ürün CI’ları ve hedef ortam kabulü açık kalır.
