# Çello Dersi

Yeni başlayanlar için oyunlaştırılmış çello öğrenme uygulaması. Maestro Arşe adlı maskot, parçaları kısım kısım öğretir: önce çalar, sonra mikrofondan seni dinler ve notanın ne kadar pes ya da tiz kaldığını, parmağını kaç milimetre kaydırman gerektiğini söyler.

Uygulama **tamamen tarayıcıda** çalışır: sunucu, kurulum ya da hesap gerekmez. Mikrofon sesi cihazdan hiç çıkmaz.

## Özellikler

- Çello sapı: dört tel, parmak numaraları, otomatik yakınlaştırma
- Gösterme modu: tempo ayarı, metronom, tekrar, nota nota ilerleme
- Mikrofonla çalışma: yapay zekâ ile perde algılama (SwiftF0), ±10–50 sent hata payı, Türkçe ipuçları, akort ekranı
- Adım adım öğrenme: 1, 2, 1+2, 3, 1+2+3 … ya da istediğin kısmı seçerek
- Dosya yükleme: MIDI ve MusicXML doğrudan okunur; tek çello ses kaydından (WAV, MP3) notalar çıkarılır
- Oyun: konser yolu, yıldızlar, lonca unvanları, günlük hedef, seri, kombo, 8 nişan

## GitHub Pages ile yayınlama

1. GitHub'da yeni bir depo aç (örneğin `cello-dersi`). "Public" seç.
2. Depo sayfasında **Add file → Upload files**'a tıkla.
3. Bu klasörün **içindekileri** (index.html, css, js, … klasörleri ve `.nojekyll` dahil) sürükleyip bırak ve **Commit changes**'e bas.
   `.nojekyll` gizli bir dosya olduğu için görünmeyebilir; yüklenmese de site çalışır.
4. **Settings → Pages** bölümünde "Source" olarak **Deploy from a branch**, dal olarak **main** ve klasör olarak **/ (root)** seç, **Save**'e bas.
5. Bir iki dakika sonra site `https://KULLANICI-ADIN.github.io/cello-dersi/` adresinde açılır.

GitHub Pages HTTPS kullandığı için mikrofon telefonda da çalışır.

## Bilgisayarda denemek

Dosyayı çift tıklayıp açmak yetmez (tarayıcı güvenlik nedeniyle modeli yüklemez). Bu klasörde bir terminal açıp şunu çalıştır:

```
python -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresine git.

## Dosyalar

| Klasör | İçerik |
| --- | --- |
| `js/engine/` | Tarayıcıdaki motor: perde modeli, değerlendirme, nota çıkarma, MIDI/MusicXML okuyucu |
| `js/` | Arayüz: sap, oynatıcı, mikrofon, öğrenme, oyun, maskot |
| `model/` | SwiftF0 perde modeli (ONNX, 135 KB) |
| `vendor/ort/` | onnxruntime-web 1.31.1 (modeli tarayıcıda çalıştırır) |
| `samples/` | Gerçek çello kayıtları |
| `fonts/` | EB Garamond ve IM Fell English yazı tipleri |
| `tests/` | Öğrenme adımı testi: `node tests/steps.test.js` |

Tarayıcıdaki motor, uygulamanın önceki Python sürümüyle karşılaştırılarak test edildi. Perde modeli kare kare aynı sonucu veriyor (en büyük fark 0,0004 sent). Geri bildirim, değerlendirme, nota çıkarma ve MIDI/MusicXML okuma da birebir aynı.

## Bilinen sınırlar

- Ses kaydından nota çıkarma yalnız tek başına çalınmış çello kayıtlarında güvenilirdir.
- Puan ve ilerleme her cihazın tarayıcısında ayrı saklanır.
- MusicXML'de yalnız ilk bölüm (part) okunur; tekrar çizgileri ve 1./2. dolanımlar açılır, D.C./D.S. işaretleri açılmaz.

## Lisans

Telif Hakkı (c) 2026 Berfin Erdem. Tüm hakları saklıdır. Kod ve özgün içerik izinsiz kullanılamaz; ayrıntılar `LICENSE` dosyasında.

Üçüncü taraf bileşenler (perde modeli, onnxruntime-web, çello kayıtları, yazı tipleri) kendi lisanslarına tabidir; bkz. `LICENSES.md`.
