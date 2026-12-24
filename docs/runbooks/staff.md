# HodeConnect · Yerel personel paneli

**M4c planı.** [Kalıcı personel erişimi](../roadmap/phases/04c-platform/access.md) ve [yeni panel akışları](../roadmap/phases/04c-platform/experience.md) henüz plan aşamasında. Aşağıdaki komutlar yerel oturum açar. Bu hesapları Hetzner’e taşımayın.

**Amazon SES denemesi.** [`pnpm dev` ile başlatılan ortamda](amazon.md) panel 3202 portunu kullanır. Terminaldeki `operations` giriş komutuyla aynı kalıcı test defterini görüntüleyin. `support` ve `finance` da kullanılabilir. Düzenleme ve yayınlama bu profilde kapalıdır. Gönderim API konsolunda ayrıca onaylanır. Aşağıdaki 3102 kurulumu çevrimdışı demo içindir.

## Başlatma

[Kurulumdan](../engineering/delivery.md) sonra `pnpm demo:staff` çalıştırın. Bu komut `demo:ui` yerine aynı API’yi, API konsolunu ve ek olarak [personel panelini](http://127.0.0.1:3102/) başlatır. Üç port da yalnız `127.0.0.1` üzerindedir. Güvenilir, tek kullanıcılı bir makine kullanın. Port yönlendirmesi yapmayın.

Terminaldeki `node scripts/staff-code.mjs … editor` komutunu ikinci terminalde çalıştırın. Kullanıcı, geçici parola ve altı haneli kodu girin. Yeni kod için sonraki 30 saniyelik dönemi bekleyin. Son sözcüğü aşağıdaki rollerden biriyle değiştirebilirsiniz. Parolayı, kodu ve dosya içeriğini paylaşmayın. Sekmeyi yenilemek oturumu tarayıcıdan kaldırır. Sunucuda oturum 15 dakika geçerlidir. Çıkış yapınca veya aynı rolle yeniden girince önceki oturum kapanır.

| Kullanıcı | Deneme |
| --- | --- |
| `operations` | Genel bakışta UTC dönemini seçin. API konsolundan örnek gönderin, mesaj kimliğiyle arayın. Uygulama sekmesinde kapsamı, göndericileri, rota türünü ve sınırları doğrulayın. Duraklatma veya anahtar iptalini en son deneyin. |
| `support` | Yalnız `msg_…` kimliğiyle durum ve olay zamanlarını okuyun. Adres ve içerik aranamaz. Son 50 olay alınma zamanına göre listelenir. Eksik zamanlar en sondadır. Daha eski kayıtlar varsa uyarı çıkar. |
| `finance` | Yalnız deneme ve maliyet toplamlarını inceleyin. Fatura yoksa fark boş kalır. |
| `editor` | İki dilde [şablon geliştirin](../integrations/template-library.md). Yönetim anahtarı sunucuda kalır. |

Değişikliklerde üstte gösterilen kapsamı tam olarak girin. Gerekçeyi temsil eden iş kaydı biçimi `OPS-123`. Yeni kabul ve aktarımı durdurma ya da kimlik bilgisi iptali mevcut [operatör komutlarını](access.md) kullanır. Yeniden açma panelden yapılamaz. Denetim sürümü çakışırsa (409) durumu yenileyin ve işlemin hâlâ gerekli olduğunu doğrulayın. Şablon çakışmasında (412) yerel değişiklikleri güncel sürümle karşılaştırın. Taslak kaydı için verdiğiniz onay yayınlama, kapatma veya silme izni vermez. Yanıt kaybolursa tekrar göndermeyin. Panel yazmalarını durdurun. Geçici dizindeki `staff-audit` içinde başlangıç ve sonucu işlem kimliğiyle eşleştirin. Servis geçmişiyle kapsamı, hedefi, işlemi ve sürümü, `hm_control` kaydıyla ayrıca gerekçe kodunu karşılaştırın. Panel işlem kimliği servis kayıtlarına yazılmaz. Sonuçsuz `pending` kaydını incelemeden devam etmeyin.

## Raporlar

Kabul dönemi UTC takvim günlerine göre bugünü içeren 1, 7 veya 30 gündür. İlk ve son zaman ile veri okuma anını ayırın. Gönderim bütçesinde 24 saatlik hareketli pencere geçerlidir. Her mesajı bir kez sayın. Sonradan gelen şikâyet aynı mesajın teslim kanıtını silemez. Geri bildirim tablosu alınma gününe göre olayları sayar. Eksik olay zamanını tahmin etmeyin. Kuyruk süresi ilk uygun zamandan ilk denemeye, aktarım süresi kabul gören denemenin başlangıcından o denemenin kaydına kadar milisaniye cinsindendir. Yeniden deneme bekleyişi ve sonradan gelen kanıtla kesinleşen ücret aktarım süresine girmez. Doğrudan onay zamanı eksikse örnek sayısı görünür. Teslim kanıtı bekleyen, geciken ve belirsiz mesajları ayrı izleyin. Çelişkili kanıtta oranlar gizlenir. Aynı fatura revizyonundaki çelişkili tutarları dosyada düzeltmeden raporu kullanmayın. Eksik veri, geçersiz payda ve gerçek sıfır farklıdır.

Fatura deneyi için yalnız sentetik kayıtları giriş dosyasının yanındaki `staff-audit.invoices` dosyasına JSON dizisi olarak koyun. Dosya aynı kullanıcıya ait, `0600` izinli, en fazla 64 KiB ve 128 kayıt olmalı. Hatalı dosyada yalnız defter verileri gösterilir. Aşağıdaki örneğin tarihlerini seçilen UTC dönemine uyarlayın. `end` hariçtir. Uygulama, dönem ve para birimi aynıysa en yüksek revizyon kullanılır. Fark, fatura eksi düzeltme eksi kesinleşen tahmindir. Rezervasyon ayrı kalır. Tutarlar tamsayı mikro birimdir.

```json
[{"scope":"hodetech/sample/backend/development","start":"2026-12-23T00:00:00.000Z","end":"2026-12-24T00:00:00.000Z","currency":"USD","revision":1,"total":112,"adjustment":2}]
```

## Sınırlar

Rapor dönemi UTC takvim günlerini kapsar. Bitiş sınırı hariçtir. `asOf` raporun okuma zamanıdır. Zamanı eksik kayıtlar ve henüz kesinleşmeyen teslimatlar sıfır gecikme veya başarı sayılmaz. Geçici retler ile bastırılan iletileri kalıcı retlerden ayrı inceleyin.

[SES staging panelinde](amazon.md) yalnız seçilen anahtar iptal edilir. Yeniden başlatmada oluşturulan yeni anahtar bu iptalden etkilenmez. Kalıcı durdurma için kapsamı duraklatın. Yalnız `pnpm demo:staff` için `Ctrl+C` veya bir saat sonunda geçici veritabanı ve hesap dosyaları silinir. Panel hatasında servis bağımsız çalışabilir. Komut satırı ve API kontrolünü ayrıca doğrulayın. Prova tek makinede parola ve TOTP üretir. İki faktörün bağımsız teslimi, gerçek personel kimliği ve ayrıcalık artışı onayı, korumalı denetim arşivi, kişisel veriler, gerçek faturalar ve erişilebilirlik kullanıcı çalışması [M4b](../roadmap/phases/04b-console/README.md) kabulünde ayrıca doğrulanır. Bu sunucuyu yayınlamayın.
