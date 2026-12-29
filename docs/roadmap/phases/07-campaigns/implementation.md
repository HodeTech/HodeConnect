# M7-01, M7-02, M7-03 · Ticari e-posta taşıma kaydı

29 Aralık 2026 · Platform, ürün ve operasyon · [Faz ve senaryolar](README.md) · [Karar 0024](../../../decisions/0024-commercial.md) · [Kabul](../../acceptance.md#m7-yerel-doğrulama) · [Sürüm notları](../../../../CHANGELOG.md)

`development` üzerinde `5129754` kararını izleyen tek teslim adımı. Teklif, taşıma ve durdurma birlikte devreye girer. Üretime yayın veya sağlayıcı onayı verilmedi.

| Görev | Uygulama ve kullanıcı etkisi | Doğrulama |
| --- | --- | --- |
| M7-01 · T09, T19, T20, T111 | [Kayıt](../../../../src/access/commercial.ts), [filo](../../../../src/platform/fleet.ts), [teklif](../../../../src/access/proposal.ts), [imzalı bağ](../../../../src/access/binding.ts) ve [sağlayıcı kanıtı](../../../../src/access/provider.ts). [Panelde](../../../../staff/applications.js) tek sınıf, açık gönderici, eksik hak ve kökenler. [Stüdyoda](../../../../staff/studio.js) ticari şablon. | [Testler](../../../../test/commercial.test.ts) karışık profil, yetkisiz yazıcı, alan çakışması, eksik imzalı kanıt ve [keşif](../../../../src/messaging/policy.ts) ayrımını sınar. [Tarayıcı](../../../../scripts/portal-check.mjs) teklif, mobil görünüm ve sınıfı sınar. |
| M7-02 · T05, T20, T94, T95, T112 | [Kabul ve kayıtlı zarf](../../../../src/messaging/submission.ts), [erişim](../../../../src/messaging/commercial.ts), [işçi](../../../../src/delivery/worker.ts) ve [SES](../../../../src/delivery/ses/send.ts) aynı niyeti taşır. [Ürün](../../../integrations/subscriptions.md) alıcı tercihlerini saklar. Yeni alıcı listesi veya tercih tablosu yok. | Doğrudan içerik, şablon, toplu 422/202, özgün anahtar, yanıtsız kabul, iptal, belirsiz sonuç, geç teslimat ve tekrarlı kanıt. Ürün GET ve POST davranışı örnek bellekte sınanır. Bağlantı ve belirteç loglanmaz. |
| M7-03 · T11, T16, T72, T79, T97, T113 | [Kapasite](../../../../src/access/domains.ts), [kuyruk](../../../../src/storage/dispatch.ts), [son aktarım denetimi](../../../../src/storage/store.ts) ve [rapor](../../../../src/staff/usage.ts). İşlemsel alan ve ticari kapsam ayrıdır. Aynı proje ve ortamda teknik şikâyet engeli korunur. | Aynı veritabanında ticari kuyruk sürerken kısa ömürlü kimlik iletileri ve bağımsız duraklatma. Kapsam bazında maliyet, iptal, geç geri bildirim ve teslimat sayımları. |

## Ölçüm ve sınırlar

Codex · macOS, Node 22, Docker PostgreSQL ve ağsız alıcı. İlk tam `pnpm build` ve `node scripts/local.mjs test` koşusunda 362 test geçti. `pnpm test:integration` 7 test, `pnpm test:portal` TR/EN ve dar ekranda göndericiler, `pnpm test:console` 320, 390 ve 1440 piksel geçti. İmzalı üretim biçimi geçici test anahtarı ve sentetik kanıt kullandı. Normal SES teslimatı yapılmadı.

T113’te 30 saniye geçerli kimlik iletileri üç grupta 12’şer örnek. Kabul döndükten sonra işçinin işi alma süresi p95 sırasıyla 27,51 ms, ticari yükte 37,62 ms ve duraklatınca 24,99 ms. Küçük örneklemde p95 en yüksek gözlemdir. Ticari 48 kabulden 25 teslim, 1 iptal ve 22 bekleyen iş kaldı. Kimlik iletilerinin 36’sı teslim edildi. Tahmini tutarlar sırasıyla 2.550 ve 3.672 mikro ABD doları. Bekleyen rezervasyon sıfır. Ortak CPU, kilit ve sağlayıcı etkisi nedeniyle bu sayılar üretim kapasitesi veya gecikme taahhüdü sağlamaz.

## Yayın ve dönüş

[REST v2 2.2.0](../../../../contracts/v2.openapi.json) ve [personel 1.6.0](../../../../contracts/staff.openapi.json) birlikte doğrulanır. [Dağıtım](../../../engineering/delivery.md) ve [işletim sırası](../../../runbooks/commercial.md) aynı şema, kapalı kurulum, yetki kaydı, ayrı saha kontrolü, açık yayın kararı ve sonrasında kontrollü trafik gerektirir. Yeni sınıfı tanımayan istemcileri önceden güncelleyin. Hata halinde kapsamı duraklatın. Niyetleri, faturayı, iptal ve geri bildirimi uzlaştırın. Canlı kayıt varsa geçmişi koruyarak ileri düzeltme yapın.

M4, M4f-10 ve M6-06 saha kanıtları, gerçek üründe kalıcı tercih ve kesinti deneyi, iki başlığın tek geçerli DKIM imzasıyla doğrulanması, hesap ve IP ayrımı, performans hedefi, bağımsız işletme ve kullanıcı yayın kararı açıktır.

## İlk inceleme · 29 Aralık

Üç ayrı Codex incelemesi `e57473f` üzerindeki erişim, teslimat ve kullanıcı akışlarını değerlendirdi. Tekrarlanan bulgular birleştirildi. [Kapsam sabitleme](../../../../src/storage/transaction.ts), sertifika süresi, ortak sağlayıcı tavanı, bekleme sonrasında yetki süresi, işçi rezervasyon sırası, taslak sınıfı, etkin yetki gösterimi, iptal uyarıları, personel sözleşmesi örneği ve [işletim sırası](../../../runbooks/commercial.md) düzeltildi. [Ayrı rollü veritabanında](../../../../test/commercial.test.ts) başlangıç, arşiv, dört bağlantı kontrolü, etkinleştirme ve duraklatma denendi. Eski tanıkla yeniden bağlantı reddedildi. Dış kararın beklenen özetiyle yeniden başlatıldığında durum, iptal ve olay okuma çalıştı. Dolmuş ortak havuzda ikinci ticari iş beklerken kimlik işi alındı. Bu prova gerçek sağlayıcı veya insan onayı sağlamaz.

## Son inceleme

29 Aralık 2026 · İkinci tur. İlk tur düzeltmesi `b5e3676` sonrasında üç yeni Codex incelemesi yetki, teslimat ve panel akışlarını baştan değerlendirdi. Ticari ve işlemsel kapsamın aynı projedeki teknik engelleri, istemci sertifikalarının sırası ve geçişi, sağlayıcı kullanımını iki kez düşme riski, arşivli kaydın korunması ve kota okuması sırasındaki yetki kaybı için düzeltmeler yapıldı. Panel geçersiz ve yedek kimlikleri etkin saymıyor. Desteklenmeyen ikinci rota ve deneme kimliği önerileri kaldırıldı. İki dilde ticari sağlayıcı ekranı, kurulum rotası ve kapalı kayıt tarayıcıda sınandı.

[Ayrı rollü prova](../../../../test/commercial.test.ts) aynı niyeti iki kez kabul etmeyi denedi. İmzalı işçiden sentetik SES adaptörüne tek çağrı, deftere tek borç kaydı geldi. İki sertifikanın ters sırada gelmesi yenilemeyi durdurmadı. Duraklatmada yeni çiftlerle denetim ve etkinleştirme tekrarlandı. Eski sertifika reddedildi ve durum okuması sürdü. Sanal saatli kota beklemesinde süre dolunca kabul veya rezervasyon yapılmadı. Harici sağlayıcı gözlemi, gerçek alıcı ve zamanında yenileme denetleyicisi saha kapsamındadır.
