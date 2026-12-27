# M2c-09 · Sürümlü şablon yönetimi

23 Aralık 2026 · 0.6.0 · `development` üzerinde `a59a17e` sonrası yerel doğrulama. Platform ve içerik ekipleri. [Karar 0011](../../../decisions/0011-template-library.md) ile [M4b-04](../04b-console/README.md) ayrımı korunur.

## Etki

- [008](../../../../db/008.sql) ve [roller](../../../../db/roles.sql) kapsamlı, eklemeli içerik ve işlem geçmişini, kuyruk bağlarını ve bekleyen iş indeksini getirir. [Başlangıç](../../../../src/storage/library.ts) ürünleri değişmez ilk sürüm olarak yükler. Katalog kullanmayan pilot aynı şekilde çalışır.
- [Yönetim sözleşmesi](../../../../contracts/templates.openapi.yaml), [HTTP](../../../../test/retired/library.ts) ve [işlem kuralları](../../../../src/storage/editor.ts) ayrı geliştirme yetkisiyle çalışır. [Kaynak kontrolü](../../../../src/messages/library.ts) iki dili ve [gönderim şemasını](../../../../contracts/openapi.yaml) bağlar. Yeni sürüm her iki metni aynı satırda tutar. [İstemci etkisi ve örnek](../../../integrations/template-library.md) seçim ve çakışma adımlarını gösterir.
- [Kabul](../../../../src/storage/admission.ts) tekilleştirmeden sonra etkin sürümü bir sorguyla bulur. [İşçi](../../../../src/storage/dispatch.ts) sabit sürümü birincil anahtarla yükler. Kapatma, iptal ve son teslimat kontrolü aynı kapsam kilidini kullanır. Arayüzdeki şablon kartı seçili yayını isteğe ekler. [Saklama](../../../engineering/data.md) ve [kurtarma](../../../runbooks/recovery.md) sürüm ve kapatma kayıtlarını da kapsar.

## Kanıt ve sınırlar

Darwin arm64, Node 22.23.1, pnpm 12.18, geçici PostgreSQL 16, yerel HTTP ve sentetik hedef. [Testler](../../../../test/library.test.ts) T03, T05, T09, T32, T33, T34 ve T37 için eşzamanlı kayıt, iki dil, üç parametre sözleşmesi, kapsam, rol, yeniden başlatma, eski kuyruk, yayın, geri dönüş, kapatma ve silmeyi kapsar. `pnpm verify` ile 149 test. [İlk konsol denemesi](../../../../test/explorer.test.ts) örnekteki eksik seçimi yakaladı. Sözleşme örneği düzeltildi. Ayrı geçici demoda yönetim rehberinin taslağı ve Türkçe önizlemesi ile üç gönderim örneği çalıştı.

`pnpm catalog:archive` güncellenmiş uygulama sözleşmesiyle çalıştı. Motor, ürün özetleri ve örnek çıktılar aynı kaldı. `pnpm drill:restore` sırasında ilk T17 kontrolü iki yeni tablonun sayımını yakaladı. [Prova](../../../../scripts/restore.mjs) 14 tablonun yalıtımını, metin ve işlem kimliğine erişim engelini ve yedekten sonra eksik kalan iki şablon kararını doğruladı. Son yerel tekrarda güvenli okuma 444 ms sürdü. Gönderim kapalı kaldı. Bu ölçüm üretim kurtarma hedefini doğrulamaz.

`pnpm observe:check` ile iki işçi, izleme ve veritabanı kesintileri, yeniden başlatma ve toparlanma doğrulandı. `pnpm bench:load` kısa denemesindeki altı koşuda toplam 168 sentetik kabul işlendi. Yük sürücüsü katalog kullanmayan pilotu ölçer. Bu sonuç sürümlü şablonların kapasite ölçümü değildir.

[Dağıtım](../../../engineering/delivery.md) öncesi `pnpm docs:change --base a59a17e` ve temiz yayın provasını tekrarlayın. [Geri dönüş](../../../runbooks/catalog.md) için gerekirse önce bekleyen işleri durdurun. Uyumlu sürümle önceki metni yeniden yayınlayın. Şema ve geçmişi koruyun. Hedef yükte ölçüm, bağımsız güvenlik ve içerik incelemesi, saklama süresi, gerçek posta istemcisi, sağlayıcı ve üretim onayları açıktır.

## PR 2 · M2c-09 · 23 Aralık 2026

[Şablon tanımı](../../../../src/messages/library.ts) açıklama ile doğrulama kurallarını ayırır. [İşçi](../../../../src/storage/library.ts) uyumsuz kaydı göndermez ve sıradaki işi alabilir. [Editör](../../../../src/storage/editor.ts) geri çekmeyi tek işlemde en fazla 500 satırlık sorgularla uygular. [Testler](../../../../test/library.test.ts) 501 eski iş, aynı revizyona eşzamanlı yazma, kapasite, geçmiş, hatalı kaynak ve bağımsız özel yayınları kapsar. [Kurtarma provası](../../../../scripts/restore.mjs) eski yedeğe sonradan eklenen kapatma ve silme kararlarını yeniden uygular. [Geçiş](../../../runbooks/catalog.md) ve [kalan kanıtlar](../02-hardening/operations.md#pr-2-review). T37 yerel sonuçtur.

## M2c-09 · 23 Aralık 2026 · T37

[Editör](../../../../src/storage/editor.ts) geçmişi okuma, sürüm doğrulama, önizleme ve durum değişimlerini ayrı işlevlerde yürütüyor. Yetki, kapsam kilidi ve revizyon kontrolü aynı işlemde kaldı. [Katalog](../../../../src/messages/catalog.ts) gönderici iznini ve istenen içerik sürümünü ayrı adımlarda doğruluyor. [Yaşam döngüsü testleri](../../../../test/library.test.ts) geçti. [Doğrulama ve geri dönüş](../02-hardening/operations.md#sonarcloud-review-of-439d995).

## Şablon oluşturma rehberi

26 Aralık 2026 · M2c-09 · T03, T09, T32–34. [İstemci rehberi](../../../integrations/template-library.md) personel portalını, geliştirme API’sini, iki dilde kaynak denetimini ve hedef ortam kataloğunu ayırır. [Metin motoru](../../../../src/messages/engine.ts), [sürüm denetimi](../../../../src/messages/library.ts), [editör](../../../../src/storage/editor.ts), [şablon sözleşmesi](../../../../contracts/templates.openapi.yaml) ve [erişim testleri](../../../../test/library.test.ts) temel alındı.

macOS, Node 22.23.1, pnpm 12.18.0, Docker PostgreSQL 16 üzerinde `pnpm test:portal` geçti. `pnpm catalog:preview` ile 12 HTML ve 12 metin çıktısı alındı. Yerel konsol örneğinde taslak, iki dilde önizleme, sürüm 2, yayın ve ayrı yazıcıyla keşif çalıştı. [Örnek testi](../../../../test/integration.test.ts) taslak ve gönderim parametrelerini karşılaştırır. Üretim içeriği ve bağımsız marka kabulü açık. Geri alma yalnız doküman ve örnek testi içindir. Katalog veya veritabanı değişikliği gerekmez.
