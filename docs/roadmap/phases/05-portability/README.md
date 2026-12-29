# M5 · İkinci e-posta sağlayıcısı ve rota geçişi

**28 Aralık 2026 · [PR #8](https://github.com/HodeTech/HodeConnect/pull/8) birleşti.** [`c628fbf`](https://github.com/HodeTech/HodeConnect/commit/c628fbf8f6398e2333836811a6086f427d29affa) ile üç görevin geliştirmesi ve [yerel doğrulaması](implementation.md#birleşmiş-sürüm) tamamlandı. [Kabul kaydı](../../acceptance.md#pr-8-merge) bu sürümün testlerini gösterir. Canlı geçiş için [saha kabulü](#saha-kabulü) açık.

**Kapsam.** [Karar 0021](../../../decisions/0021-transport-boundary.md) uyarınca bir ürünün e-posta sağlayıcısını değiştirmek, ürünün iş kodunu veya [REST v2](../../../integrations/v2.md) isteklerini değiştirmemeli. İkinci aday Zoho CPaaS. Sağlayıcıyı ve teknik yetenekleri HodeConnect doğrular. Uygulama, alıcının uygunluğunu ve ileti içeriğini yönetmeye devam eder.

**Dayanak.** [M4d’nin sentetik rota geçişini](../04d-application-access/providers.md) ve [M4f’nin imzalı yetki yenilemesini](../04f-fleet/renewal.md) temel alın. M2 sonrasında çevrimdışı adaptör ve karşılaştırma çalışması yapılabilir. Gerçek geçiş için M4 kabulü, ilgili M4f ağ ve kimlik kanıtları, yeni veri işleyene ilişkin karar, gönderici sahipliği, fiyat ve harcama onayı gerekir. Mevcut SES yetkisi ikinci sağlayıcıya geçmez.

| Görev | Durum | Teslimat ve kanıt | Senaryolar | Dayanak |
| --- | --- | --- | --- | --- |
| M5-01 | local | Zoho CPaaS adaptörü, bölge ve gönderen denetimi, yetenekler ve tahmini maliyet. Uygun olmayan zarf sağlayıcıya iletilmez. | T06, T07, T19, T84, T102 | [Adaptör ve bölge](implementation.md) |
| M5-02 | local | İmzalı olay girişi, deneme ve alıcı eşleştirmesi, tekrar ve çelişki yönetimi, kalıcı sonuç ve karantina. | T08, T10, T15, T103 | [İmzalı olaylar ve kalıcı kayıt](implementation.md) |
| M5-03 | local | Yönetim paneli ve arama, uygulama, profil ve adres bazında rota seçimi, bağlantı ve teslimat testi, maliyet takibi ve yeni işler için geri dönüş. | T06, T18, T19, T28, T92, T104 | [Panel ve rota provası](implementation.md) |

[Yönetici adımları](../../../runbooks/staff.md#profil-rotasını-karşılaştırma) · [İşletim ve kurtarma](../../../runbooks/zoho.md)

## Tasarım ve inceleme sonucu

1. **Yetenek eşitliği.** Sağlayıcı [Send Email](https://www.zoho.com/cpaas/help/api/email-sending.html) çağrısını adaptör yapar. Uygulama isteğine sağlayıcı, hesap, API anahtarı veya sağlayıcı şablon kimliği eklenmez. Gönderici, yanıt adresi, metin/HTML, görünür alıcılar, gizli kopyalar, ekler ve abonelik başlıklarını ayrı sınayın. Bir denemede tek zarf alıcısını ve görünürlüğü birlikte sağlayamayan rotada ilgili seçeneği kapatın. Desteklenmeyen içeriği atmayın. İzinleri iş anahtarından çıkarmayın.
2. **Üç farklı kimlik.** Deneme, sağlayıcı makbuzu ve [webhook isteği](https://www.zoho.com/cpaas/help/webhooks.html) ayrı izlenir. Sağlayıcının tanımladığı imzalı gösterimi, zaman sınırını ve ilgili Agent bağını doğrulayın. Kalıcı kayıttan sonra alındı bildirin. Taşıma tekrarında aynı olay ikinci maliyet veya engel üretmez. Eşleşmeyen kayıt karantinaya alınır. Sağlayıcı bildirimi için gerekirse ayrı, sınırlı giriş tasarlayın. Ürün API’si ve panel özel ağda kalır.
3. **Geçiş birimi.** Mevcut [rota bağı](../../../../src/messaging/submission.ts) uygulama ayarlarına bağlıdır. Profil bazında bağımsız geçişten önce değişmeyen profillerin kuyruktaki işlerini koruduğunuzu kanıtlayın. Gerekirse kapsamı boşaltıp uzlaştırın. Eski işler kabul edildikleri rotada tamamlanır veya durur. Belirsiz iş yeni sağlayıcıya taşınmaz. DNS hazırlığını rota seçiminden ayırın. Alan adı ve posta kutusu MX kayıtlarını otomatik değiştirmeyin.

**İşletim görünümü.** Yöneticiye seçili kapsamı, etkin ve önerilen rotayı, etkilenen profilleri, eksik yetenekleri, maliyet farkını ve eski rotadaki bekleyen işleri birlikte gösterin. Eksik veya uyuşmazlık içeren kayıtları mutabakat bekliyor olarak gösterin. Kayıt ayarları eskimişse yeni kararı engelleyin. Başarılı işlemin ardından görüntü yenilenemezse önce kayıtlı sürümü kontrol edin. [Sağlayıcılar](../../../runbooks/staff.md#profil-rotasını-karşılaştırma) uygulama varsayılanını, profil ve adres istisnalarını birlikte kaydeder. Önce izinli bağlantıyı kurun. Ürün trafiğini değiştirmeden ayrı test kimliğiyle diğer sağlayıcıyı deneyin. Yeni rota ve geri dönüş ayrı onay gerektirir. [Yerel kanıt](implementation.md#m5-0103--yönetici-bağlantıları) gerçek sağlayıcı yetkisinden ayrıdır.

**28 Aralık 2026 · M5-01…03.** [PR 8 ikinci doğrulaması](implementation.md#pr-8) kapasite denetimi, personel arama sınırı ve denetim kaydında veri minimizasyonunu kapsar. Gönderici araması aynı adrese bağlı 129 profille de sınandı.

## Saha kabulü

Önce [M4](../04-rollout/README.md) ve [M4f](../04f-fleet/README.md#üretime-geçmeden-önce) çıkış kanıtlarını aynı kurulum için doğrulayın. Ürün ekibi aynı REST v2 istemcisini kullanır.

- [ ] **M5-01 · T102 · Platform ve operasyon.** Hesap ve veri işleyen onayını, bölgeyi, güncel DNS kayıtlarını, göndericiyi, içeriğin saklanma ve izleme ayarlarını, tarifeyi ve harcama kararını belgeleyin. Gerçek hesapla izinli özellikleri sınayın.
- [ ] **M5-02 · T103 · Operasyon.** Dış HTTPS girişinde gerçek imzalı olayları denemeyle eşleştirin. Anahtar yenileme, gecikme, kesinti, alarm teslimi ve operatörün durdurma adımlarını kaydedin.
- [ ] **M5-03 · T104 · Platform, operasyon ve finans.** Ayrı onaylı kontrollü gönderimde uygulama ve adres ayrımını, eski işlerin takibini, teslimatı, faturayı ve geri dönüşü doğrulayın. Kanıtsız devirleri yeniden göndermeyin.

**Çıkış.** [İki kapsamlı yerel provayı](../../../../test/portability.test.ts) gerçek kanıtlarla her iki yönde tekrarlayın. Bir kapsam eski rotada kalırken diğerinde yeni niyetleri taşıyın. Gönderim sayısı, belirsiz sonuç, geç olay, engel, gecikme ve ücreti uzlaştırın. Bildirim kaybında alarm ve durdurmayı kanıtlayın. Sentetik sonuçla canlı uygunluk vermeyin.

**Durdurma ve dönüş.** Adayın yeni kabulünü durdurun. Yalnız yeni niyetlerde son uygun rotaya yeni sürümle dönün. Eski olay okuyucusunu ve maliyet geçmişini koruyun. İki rotanın da uygunluğu belirsizse gönderimi bekletin. Yetki ve geri dönüşü [yayın kaydına](../../../runbooks/product-release.md) ekleyin.

[Yol haritası](../../README.md) · [Kabul](../../acceptance.md#ortak-taşıma-kabulü) · [Değişiklik kaydı](../../../engineering/change-template.md)

29 Aralık 2026 · M5-03 ve M4f-04 · [PR #8 sözleşmeleri](implementation.md#birleşmiş-sürüm) birleşme anındaki revizyona bağlandı. Sonraki aday için [M4f saha doğrulaması](../04f-fleet/README.md) tekrarlanır.
