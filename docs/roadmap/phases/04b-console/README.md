# M4b · Operator experience and reporting

**25 December 2026 · M4b-03, M4b-04.** [Shared task screens](../04c-platform/experience.md) now run in both launchers and the private portal. [Implementation links](implementation.md) reflect the move. Local authentication stays out of the private package.

**Handoff to [M4c](../04c-platform/README.md).** The next phase owns persistent staff identities, hosted sessions, usability studies and deployment. M4b retains the original product, report and operator acceptance criteria.

**24 December 2026 · [PR #3 merged](../../acceptance.md#pr-3-merge).** M4b-01…04 · All four local implementations and their regression tests are complete on `main`. The table tracks field acceptance under [decision 0013](../../../decisions/0013-controlled-release.md).

**24 December 2026.** M4b-01, M4b-02 · [Credential scope and reporting](implementation.md#credential-scope-and-reporting) clarify restart and late acknowledgement behavior.

**24 December 2026.** M4b-01…04 · [Staff review](implementation.md#pr-3-staff-review) covers incomplete rates, pending writes, session expiry and editor navigation. External evidence remains open.

**23 December 2026 · M4b-01, M4b-02.** [Amazon test reporting](implementation.md#amazon-test-reporting) adds scoped access to the local mailbox ledger. Production access remains blocked.

**Entry.** M4 provides a real ledger, authorization boundaries and reporting requirements. Retain headless operating controls.

| ID | Field acceptance | Deliverable and proof | Cases | Development |
| --- | --- | --- | --- | --- |
| M4b-01 | blocked | Design redacted project, sender, application, provider and message views with scoped staff login, MFA, least privilege and reasoned actions. Verify role denials and rotation. | T09 | [✓ Complete](implementation.md) |
| M4b-02 | blocked | Analytics derives idempotent cohorts from the ledger. Distinguish UTC event time, receipt time, missing data, zero denominators and corrections. Reconcile costs by currency to provider invoices. | T13 | [✓ Complete](implementation.md) |
| M4b-03 | blocked | UX and operations test keyboard flow, localizations, mobile layout, empty, stale and denied states, explicit app confirmation and independent console failure. | T09, T13 | [✓ Complete](implementation.md) |
| M4b-04 | blocked | Şablon kütüphanesi, iki dilde ekleme, düzenleme, taslak kaydetme, karşılaştırma, HTML ve metin önizlemeleri, yayınlama, geri alma, kapatma ve silme | T03, T09, T37 | [✓ Complete](implementation.md) |

**Local reviews.** [First review](implementation.md#first-review--23-december-2026) covers control conflicts, invoice corrections, retry timing and draft protection. [Second review](implementation.md#second-review--23-december-2026) covers contradictory events, provider acknowledgement, independent API operation and error recovery.

**Exit.** A scoped operator explains delayed delivery and cost without revealing content. Totals match ledger fixtures including later complaints. Audit records identify each change.

## M4b-04 · Şablon düzenleyicisi

Uygulama ve ortamı görünür tut. Listeyi durum, dil ve göndericiye göre filtrele. İzinli kaynak şablondan yeni kayıt oluştur. Sunucudaki parametre tiplerini, zorunlu belirteçleri ve doğrulama hatalarını ilgili alanda göster. Kaydedilmemiş değişiklikleri sentetik verilerle dar ve geniş ekranda, ağ erişimi ve betikler kapalı yalıtılmış önizlemede göster. Metin karşılığını ve klavye ile kullanımını doğrula.

Kaydetme yeni bir taslak sürümü üretir. Çakışmada yerel metni koru ve yeniden karşılaştır. Yayındaki ve taslak sürümleri, iki dildeki farkları ve işlem geçmişini ayır. Yayın ve önceki sürüme dönüş için açık onay al. Kapatma öncesinde kuyruk etkisini, silmede kalıcı kimlik engelini açıkla. Yetkisiz kullanıcıya içerik gösterme. M4b-01 personel yetkilendirmesi ile M4b-03 erişilebilirlik kontrollerini uygula.

**Stop and recovery.** Disable writes and roll back the read model. Keep the API, subscriber cursors and private operational controls independent.

[Phase tracker](../../README.md) · [Acceptance cases](../../acceptance.md) · [Change record template](../../../engineering/change-template.md)
