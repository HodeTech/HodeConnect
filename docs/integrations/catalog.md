# Uygulamanın yayımlanmış şablonlarını keşfetme

[Şablonun oluşturulması ve yayımlanması](template-library.md) ayrı bir yönetim işlemidir. İçeriği doğrudan hazırlayan uygulamalar keşif yapmadan [`content` gönderebilir](v2.md#şablonsuz-gönderim-ve-takip).

1. Yazıcı anahtarıyla `GET /v2/capabilities` çağırın. Kapsamı, `messages.write` hakkını, yönetilen içerik desteğini ve göndereni doğrulayın.
2. Etkin bağda `GET /v2/templates` çağırın. `scope` eşleşmelidir. `templates` dizisini okuyun. Aile öneki için `?q=report` kullanın. `more` doğruysa aynı filtreyle `after` parametresine URL kodlu `nextCursor` ekleyin. İlk sayfada bulunmayan kaydı yok saymayın.
3. Belirli sözleşme için `GET /v2/templates/report/1` kullanın. Buradaki `1` sözleşme sürümüdür. Dili, gönderen sınıfını, parametre adlarını ve tiplerini ürün verisiyle karşılaştırın. Yayın bulunmuyorsa [taslağı ve yetkileri](template-library.md) inceleyin.
4. Gönderimde `template.key`, `contractVersion`, `locale` ve `variables` alanlarını kullanın. Metin değişikliğini de yönetmek istiyorsanız `contentVersion` ile etkin yayını sabitleyin. [Örnek istek](v2.md#isteğe-bağlı-şablonlar) ile gerçek sözleşmenin parametrelerini karıştırmayın.
5. Önbelleği kapsam ve sözleşmeye göre ayırın. Yayın değişimi veya ret halinde keşfi yenileyin. Kayıtlı niyetin içeriğini otomatik değiştirmeyin. Yetkili kişi yeni iş kararı vermeden başka dil, adres veya doğrudan içerikle devam etmeyin.

`revision` düzenleme çakışmalarını denetler. `contractVersion` parametre sözleşmesini, `contentVersion` içerik yayınını belirtir. İlk kabul makbuzundaki `selection` değerlerini iş kaydında saklayın.
