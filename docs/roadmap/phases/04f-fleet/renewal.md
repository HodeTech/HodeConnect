# M4f-06, M4f-07 ve M4f-13 · Etkin bağlantı yenilemesi

27 Aralık 2026 · T91, T92, T98 ve T100 · [İlk kimlik denetimi](step2.md) · [İzleme](step4.md) · [Faz](README.md) · [Adım 5](step5.md) · [Karar](../../../decisions/0020-product-fleet.md)

Son incelemede saptanan işletim sorunu. Sağlayıcı kanıtı en çok 300 saniye geçerli ve DNS süresi daha kısa olabilir. API ile işçi yalnız başlarken imzalı kayıt okuyordu. Sertifika yenilemesi veya AWS oturum devri bu kaydı yenilemez. Her süre bitiminde iki süreci yeniden başlatma gereği kuyrukları ve istekleri aksatabilir.

## Kapsam ve kabul

Yetki üreten kurul, gözlem, imzalar, bağımsız sabitler ve veritabanı yayın işlemi korunur. Mevcut sürecin aynı kayıt, kimlik, teklif, güven kökü, sertifika ve haklarla yenilenmiş imzalı etkin kayda geçmesini sağla. Veritabanındaki başla birebir doğrulanmadan yeni kayıt etkin olamaz. Yeni plan, onay veya kimlik değişimini bu yoldan çalıştırma. Süreyi uzatan yerel varsayım kullanma. İki yenileme, kullanılmayan uygulama, eski kayıt, imza hatası, yanlış hedef ve yarım devir sınanmalıdır. Geri dönüşte eski yetkiyi canlandırma. Onaylı güncel kayıtla kontrollü yeniden başlat. Hedefte imzalayan süreç ve gerçek DNS gözlemi ayrı kanıt gerektirir.

## Adım 7 · Yerel kanıt

[API ve işçi](../../../../src/runtime.ts), [imzalı bağ](../../../../src/access/binding.ts), [denetim kararları](../../../../src/access/control.ts) ve [birincil kontrolü](../../../../src/storage/transaction.ts) aynı yetki zincirini kullanır. [Yerel PostgreSQL testi](../../../../test/private.test.ts) yeni bağlantılarda iki ayrı tüketiciyi ve ardışık iki devri, erken dosyayı, geciken dosyayı, imza hatasını, nesil atlamayı ve onay değişimini sınar. 286 test geçti. [İşletim ve geri dönüş](../../../runbooks/product-release.md#etkin-kaydı-yenileme) ile [entegrasyon](../../../integrations/network.md) birlikte güncellendi. Mesaj biçimi, yetki verme ve ilk etkinleştirme değişmedi. Dış gözlemci, gerçek kimlikler, süre ve alarm kanıtı hedefte doğrulanmalı.

İlk inceleme · Kayıt zamanı artık geçişin önceki geçerlilik içinde gerçekleştiğini doğrular. Yenileme ile beraber denetim kararı değişirse yeni havuz bağlantısı kalıcı olarak uzlaştırma ister. [Süreç ölçümleri](../../../../src/observability/metrics.ts) ayrı ayrı yüklenen nesli ve sona erme zamanını bildirir. [Alarm ve iyileşme deneyi](../../../../observability/prometheus/rules.test.yml) yalnız API geciktiğinde de uyarı alınmasını sınar. [İşletim prosedürü](../../../runbooks/observability.md#bindingexpiring) bağımsız dış kaydı ve iki süreci birlikte doğrular.

Yerel PostgreSQL ile 286 test, süreç hazırlık kaybı ve toparlanma, kurulum ve yalıtılmış dönüş provası, 24 alarm için Prometheus kural testleri geçti.

İkinci inceleme · Süreç hazır olma koşulu imzalı başlangıç dahil ve bitiş hariç olarak yerel saatle de sınanır. Sağlıklı kopyanın geciken diğer kopyayı gizlemediği alarm kuralıyla doğrulanır. Havuzdan tekrar kullanılan işçi bağlantısı ile yenilenen API bağlantısı aynı doğrulamaya tabidir. Aynı gözlemin yeni imzayla tekrarlanması süreyi uzatmaz. İstek arşivi, dizin eşitlemesi, bağımsız gönderim izni ve geri bildirim sağlığı [yayın adımlarında](../../../runbooks/product-release.md#etkin-kaydı-yenileme) ayrıştırıldı.

Son doğrulama · Node 22, PostgreSQL 16, Docker ve Chromium ile 286 servis testi, 10 ek kontrol, 7 entegrasyon, TR/EN personel ekranları ve 320, 390, 1440 piksel konsol geçti. Prometheus kural deneyi başarılı. Yalıtılmış laboratuvar iki işçi, veritabanı, ölçüm ve uyarı kesintilerinden sonra toparlandı. Canlı erişim veya gönderim açılmadı.
