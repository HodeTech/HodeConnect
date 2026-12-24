# M1-05 · HodeConnect ve gönderim kanalı

23 Aralık 2026 · 0.7.0 · `development` dalında `9013287` sonrasındaki yerel doğrulama. Uygulama, platform ve test ekipleri.

## Değişiklik

- GitHub deposunun adı ve yerel dizin HodeConnect oldu. [Paket](../../../../package.json), belgeler, API konsolu, [prototip](../../../../prototype/index.html), izleme kuralları ve kurulum örnekleri güncellendi. Ortam değişkenleri `HC_` ile başlar. Kapsam başlığı `X-HodeConnect-Expected-Scope` oldu. [HTTP](../../../../src/api/http.ts) eski başlıkla da kapsamı denetler. İki başlığın beraber gönderilmesi reddedilir.
- [Karar 0012](../../../decisions/0012-message-channels.md) uyarınca [OpenAPI](../../../../contracts/openapi.yaml) ve [doğrulayıcı](../../../../src/api/openapi.ts) isteğe bağlı `channel: email` kabul eder. [Örnek](../../../../contracts/examples/alert-copies.json) tam kapsam ve alıcıları gösterir. Uygulama anahtarı sahipliği belirler. Gönderim profili, marka ve içerik izni ayrıca kontrol edilir. İletinin durumu ve olayları aynı kalır.
- [009](../../../../db/009.sql) kalıcı veriyi değiştirmeden yetki denetimlerini `hodeconnect.scope` ayarına geçirir. [Protokol kimliği](../../../../src/shared/protocol.ts) önceki veri, alıcı etiketleri, erişim iptalleri, maliyet ve tekilleştirme bağlarını korur. Kalıcı tablo ve rol kimlikleri ile SES’in mevcut deneme etiketi yerinde kalır.

## Doğrulama

Darwin arm64, Node 22.23.1, pnpm 12.18, Python 3.12 ve geçici PostgreSQL 16.15. [T01–03, T09, T12, T17, T36, T38](../../acceptance.md) için [HTTP ve önceki sürüm verileri](../../../../test/scoped-submission.test.ts), [geçiş kontrolü](../../../../scripts/upgrade-check.mjs), `pnpm verify` ve `pnpm docs:change --base 9013287`. 151 test geçti. İlk geçiş testinde açılış tutarını sürücü metin olarak döndürdü. Sabit deneme tutarını test sorgusunda tamsayıya dönüştürüp doğruladık.

Ayrı yerel oturumda Brave 1440 ve 390 piksel genişliklerde kapsamlı gönderim, şablon seçimi, CC/BCC ve durum okuma doğrulandı. Üç uygulama örneği ve taslak önizlemesi çalıştı. `pnpm drill:restore`, `pnpm catalog:archive`, `pnpm observe:rules` ve `pnpm observe:check` ile yalıtılmış kurtarma, katalog, alarmlar ve kesinti deneyleri yapıldı. Üretim, gerçek sağlayıcı ve SMS onayı yoktur.

## Geçiş ve geri dönüş

[Geçiş rehberini](../../../engineering/delivery.md#hodeconnect-07) izleyin. Yazarları ve gönderimi durdurun. Mevcut 008 verisini koruyun. Şema, istemci ayarları ve gözlem araçlarını birlikte güncelleyin. Sorunda gönderimi kapalı tutarak 009 ile uyumlu ileri düzeltme uygulayın. Erişim iptallerini ve şablon geçmişini koruyun. [M6-08](../06-service-mail/README.md) yalnız gelecekteki SMS değerlendirmesidir.

## PR 2 · M1-01, M1-02, M1-05 · 23 Aralık 2026

[T36 ve T38](../../acceptance.md) için [kanal hatası](../../../../contracts/openapi.yaml), [eski kapsam başlığı, alıcı ve tekrar anahtarı](../../../../test/scoped-submission.test.ts), [çökme ve tekrar](../../../../test/crash.test.ts) kontrolleri eklendi. v1 alıcı etiketinde alan adı küçük harfe çevrilir, yerel bölüm korunur. Tek istekte yalnız harf büyüklüğüyle ayrılan adresler birlikte kabul edilmez. Eski müşteri kayıtlarını, kısıtları veya yinelenen istekleri farklı kimliklere bağlayacak bir dönüşüm yapılmadı. Eski ortam ayarları açık hata üretir. [Geçiş ve geri dönüş kaydı](../02-hardening/operations.md#pr-2-review).

## 24 Aralık 2026 · M1-05 · PR #3

[Uygulama API’sindeki](../../../application-api.md) üretim kapsamı başlığı [HTTP testleriyle](../../../../test/rollout.test.ts) doğrulandı. [Konsol](../../../../scripts/explorer/server.ts) yerel hata biçimini ayrı tanımlar ve Amazon kipinde zamanlama ile yanıt yönlendirmesini reddeder. [Konsol testi](../../../../test/explorer.test.ts) ve [yerel doğrulama](../../acceptance.md#pr-3-local-review). Geri dönüşte özel konsolu kapatıp API ve sözleşmesini birlikte geri al. Üretimde eski başlığa dönme.
