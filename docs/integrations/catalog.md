# Uygulamanın yayımlanmış şablonlarını keşfetme

[Şablonun oluşturulması ve yayımlanması](template-library.md) ayrı bir yönetim işlemidir. İçeriği doğrudan hazırlayan uygulamalar [yetenekleri doğruladıktan](network.md) sonra şablon listesini okumadan [`content` gönderebilir](v2.md#şablonsuz-gönderim-ve-takip).

1. Yazıcı anahtarıyla `GET /v2/capabilities` çağırın. Kapsamı, `messages.write` hakkını, yönetilen içerik desteğini ve göndereni doğrulayın.
2. Etkin bağda `GET /v2/templates` çağırın. `scope` eşleşmelidir. `templates` dizisini okuyun. Aile öneki için `?q=report` kullanın. `more` doğruysa aynı filtreyle `after` parametresine URL kodlu `nextCursor` ekleyin. Sayfa en fazla 50 kayıttır. Büyük tanımlarda daha erken bitebilir. Yalnız `more` ve `nextCursor` ile ilerleyin. `q`, anahtarla aynı biçimdedir (`[a-z][a-z0-9_-]{0,63}`).
3. Belirli sözleşme için `GET /v2/templates/report/1` kullanın. Buradaki `1` sözleşme sürümüdür. Dili, gönderen sınıfını, parametre adlarını ve tiplerini ürün verisiyle karşılaştırın. Tekil sorguda `404` etkin yayın bulunmadığını gösterebilir. `403` için işlem hakkını, bağlantı kipini ve yönetilen şablonların açık olduğunu doğrulayın. [Taslağı ve yetkileri](template-library.md) inceleyin.
4. Gönderimde `template` içinde `key`, `contractVersion` ve `variables` alanlarını kullanın. Parametre yoksa `variables: {}` verin. `locale` atlanırsa varsayılan dil seçilir. Metin değişikliğini de yönetmek istiyorsanız `template.contentVersion` ile etkin yayını sabitleyin. [Örnek istek](v2.md#şablonsuz-gönderim-ve-takip) ile gerçek sözleşmenin parametrelerini karıştırmayın.
5. Önbelleği kapsam, sözleşme ve yazıcı kimliğine göre ayırın. Aynı kapsamda farklı profil izinleri olan anahtarların keşif sonuçlarını paylaşmayın. Anahtarı veya belirteci önbellek adına yazmayın. İzin veya yayın değişiminde, anahtar yenilemede veya ret halinde keşfi yenileyin. Kayıtlı niyetin içeriğini otomatik değiştirmeyin. Yetkili kişi yeni iş kararı vermeden başka dil, adres veya doğrudan içerikle devam etmeyin.

`revision` düzenleme çakışmalarını denetler. `contractVersion` parametre sözleşmesini, `contentVersion` içerik yayınını belirtir. İlk kabul makbuzundaki `selection` değerlerini iş kaydında saklayın.

Profil listesi tanımlı gönderim kimliğiyle keşifte yalnız bu kimliğin kullanabileceği sınıf ve profiller döner. `class` şablonun gönderici sınıfıdır. `profiles` belirtilmemişse gönderici sınıfını yine de eşleştirin. Şablon için `classification` eklemeyin. Bu alan yalnız [doğrudan içerikte](email.md#şablonsuz-bildirimi-raporlama) kullanılır.
