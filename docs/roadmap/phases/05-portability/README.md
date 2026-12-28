# M5 · İkinci e-posta sağlayıcısı ve rota geçişi

**27 Aralık 2026 · PR #7 sonrası plan incelemesi · Platform ve operasyon.** [Karar 0021](../../../decisions/0021-transport-boundary.md) uyarınca bir ürünün e-posta sağlayıcısını değiştirmek, ürünün iş kodunu veya [REST v2](../../../integrations/v2.md) isteklerini değiştirmemeli. İkinci aday Zoho CPaaS. Sağlayıcıyı ve teknik yetenekleri HodeConnect doğrular. Uygulama, alıcının uygunluğunu ve ileti içeriğini yönetmeye devam eder.

**Başlangıç.** [M4d’nin sentetik rota geçişini](../04d-application-access/providers.md) ve [M4f’nin imzalı yetki yenilemesini](../04f-fleet/renewal.md) temel alın. M2 sonrasında çevrimdışı adaptör ve karşılaştırma çalışması yapılabilir. Gerçek geçiş için M4 kabulü, ilgili M4f ağ ve kimlik kanıtları, yeni veri işleyene ilişkin karar, gönderici sahipliği, fiyat ve harcama onayı gerekir. Mevcut SES yetkisi ikinci sağlayıcıya geçmez.

| Görev | Durum | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M5-01 | blocked | Zoho CPaaS adaptörünü ortak taşıma arayüzüne bağla. Her rota sürümü için kimlik, bölge, gönderen, saklama, izleme, kapasite, maliyet ve yetenekleri kaydet. Aynı doğrudan ve yönetilen içeriklerle karşılaştır. | T06, T07, T19, T84, T102 | [Adaptör ve bölge doğrulaması](implementation.md) |
| M5-02 | blocked | Sağlayıcıdan gelen olayları doğrula, alıcı ve denemeyle eşleştir. Yinelenen, erken, gecikmiş ve karışık toplu olayları ayır. Eksik kanıtı, kuyruk yaşını, anahtar devrini ve geri bildirim kesintisini sına. | T08, T10, T15, T103 | [İmzalı olaylar](implementation.md) |
| M5-03 | blocked | [Genel görünüm ve görev ekranlarında](implementation.md#yönetim-paneli) yetkili uygulamaları, gönderici ve alıcı aramasını ve dönem raporlarını doğrula. Panelde sağlayıcı ekleme, bağlantı ve teslimat denemesi, uygulama varsayılanı, profil ve adres istisnaları, maliyet ve teslim oranlarını yönet. Yeni niyetlerin kontrollü geçişini, eski rota kanıtlarını, maliyet uzlaştırmasını ve ters yönde geçişi doğrula. | T06, T18, T19, T28, T92, T104 | [Rota, geçiş ve PR 8](implementation.md) |

**Yerel kapsam tamamlandı.** Üç görev için dış kabul bekleniyor. [Uygulama ve kanıtlar](implementation.md) · [Yönetici adımları](../../../runbooks/staff.md#profil-rotasını-karşılaştırma) · [İşletim](../../../runbooks/zoho.md)

## Tasarım ve inceleme sonucu

1. **Yetenek eşitliği.** Sağlayıcı [Send Email](https://www.zoho.com/cpaas/help/api/email-sending.html) çağrısını adaptör yapar. Uygulama isteğine sağlayıcı, hesap, API anahtarı veya sağlayıcı şablon kimliği eklenmez. Gönderici, yanıt adresi, metin/HTML, görünür alıcılar, gizli kopyalar, ekler ve abonelik başlıklarını ayrı sınayın. Bir denemede tek zarf alıcısını ve görünürlüğü birlikte sağlayamayan rotada ilgili seçeneği kapatın. Desteklenmeyen içeriği atmayın. İzinleri iş anahtarından çıkarmayın.
2. **Üç farklı kimlik.** Deneme, sağlayıcı makbuzu ve [webhook isteği](https://www.zoho.com/cpaas/help/webhooks.html) ayrı izlenir. Sağlayıcının tanımladığı imzalı gösterimi, zaman sınırını ve ilgili Agent bağını doğrulayın. Kalıcı kayıttan sonra alındı bildirin. Taşıma tekrarında aynı olay ikinci maliyet veya engel üretmez. Eşleşmeyen kayıt karantinaya alınır. Sağlayıcı bildirimi için gerekirse ayrı, sınırlı giriş tasarlayın. Ürün API’si ve panel özel ağda kalır.
3. **Geçiş birimi.** Mevcut [rota bağı](../../../../src/messaging/submission.ts) uygulama ayarlarına bağlıdır. Profil bazında bağımsız geçişten önce değişmeyen profillerin kuyruktaki işlerini koruduğunuzu kanıtlayın. Gerekirse kapsamı boşaltıp uzlaştırın. Eski işler kabul edildikleri rotada tamamlanır veya durur. Belirsiz iş yeni sağlayıcıya taşınmaz. DNS hazırlığını rota seçiminden ayırın. Alan adı ve posta kutusu MX kayıtlarını otomatik değiştirmeyin.

**İşletim görünümü.** Yöneticiye seçili kapsamı, etkin ve önerilen rotayı, etkilenen profilleri, eksik yetenekleri, maliyet farkını ve eski rotadaki bekleyen işleri birlikte gösterin. Eksik veya uyuşmazlık içeren kayıtları mutabakat bekliyor olarak gösterin. Kayıt ayarları eskimişse yeni kararı engelleyin. Başarılı işlemin ardından görüntü yenilenemezse önce kayıtlı sürümü kontrol edin. [Sağlayıcılar](../../../runbooks/staff.md#profil-rotasını-karşılaştırma) uygulama varsayılanını, profil ve adres istisnalarını birlikte kaydeder. Önce izinli bağlantıyı kurun. Ürün trafiğini değiştirmeden ayrı test kimliğiyle diğer sağlayıcıyı deneyin. Yeni rota ve geri dönüş ayrı onay gerektirir. [Yerel kanıt](implementation.md#m5-0103--yönetici-bağlantıları) gerçek sağlayıcı yetkisinden ayrıdır.

**28 Aralık 2026 · M5-01…03.** [PR 8 ikinci doğrulaması](implementation.md#pr-8) kapasite denetimi, personel arama sınırı ve denetim kaydında veri minimizasyonunu kapsar. Gönderici araması aynı adrese bağlı 129 profille de sınandı.

**Çıkış.** [İki kapsamlı yerel provayı](../../../../test/portability.test.ts) gerçek kanıtlarla her iki yönde tekrarlayın. Bir kapsam eski rotada kalırken diğerinde yeni niyetleri taşıyın. Gönderim sayısı, belirsiz sonuç, geç olay, engel, gecikme ve ücreti uzlaştırın. Bildirim kaybında alarm ve durdurmayı kanıtlayın. Sentetik sonuçla canlı uygunluk vermeyin.

**Durdurma ve dönüş.** Adayın yeni kabulünü durdurun. Yalnız yeni niyetlerde son uygun rotaya yeni sürümle dönün. Eski olay okuyucusunu ve maliyet geçmişini koruyun. İki rotanın da uygunluğu belirsizse gönderimi bekletin. Yetki ve geri dönüşü [yayın kaydına](../../../runbooks/product-release.md) ekleyin.

[Yol haritası](../../README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Değişiklik kaydı](../../../engineering/change-template.md)
