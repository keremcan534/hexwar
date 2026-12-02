# HexWar — geliştirme notları

**PC için** hex strateji oyunu — masaüstü tarayıcı, fare ve klavye. Bağımlılık
ve derleme adımı **yok**: saf ES modülleri + Canvas2D. Bu kısıtı koru; kütüphane
eklemeden önce sor.

Hedef kitle PC olduğu için hover ile açılan tooltip meşru bir anlatım aracıdır;
dokunmatik için ayrı yol yazmaya gerek yok.

Mimari ve tasarım kararları için [README.md](README.md).

## Kurallar

- Kod ve yorumlar Türkçe. Yorum sadece "neden"i açıklar, "ne"yi değil.
- Katman sırası tek yönlü: `ui`/`render` → `game` → `world` → `core`.
  `core` ve `world` DOM'a dokunmaz (Node'da test edilebilir kalsınlar).
- Yeni arazi tipi = sadece `src/world/terrain.js`. Renk/maliyet/verim orada.
  İki ayrı geçilebilirlik var: `passable`/`moveCost` kara, `navigable`/`seaCost`
  deniz içindir. Yol bulmaya alanı `Game.canEnterFor/costFor` verir.
- Standart dünya **160×96** (yatay sarmal, hedef %36 kara). Kıtaların biçimi
  `src/world/geography.js` şablonundandır — gürültü kıtayı tanımlamaz, bozar.
  Şablona dokunduysan `npm run audit:geography` ile kanıtla (bkz.
  [docs/cografya.md](docs/cografya.md)).
- Çizimi değiştiren her şey `renderer.invalidateCache()` istemeli, yoksa uzak
  zoomda eski görüntü kalır.
- Sürekli `requestAnimationFrame` döngüsü açma; `game.requestRender()` kullan.
  Tek istisna canlı yüzeylerin ortak tiki (game.js `idleTick`, flagWave `loop`): deniz ve
  bayrak boştayken de oynar, zamanlayıcıyla 30/15 Hz'e kısılınca 33-50 ms arası sekip
  takılma gibi okunuyordu (Kerem 2026-11-25: "hiçbir şey olmasa bile akıcılık az"). Tik
  rAF'ta, vsync'in tam böleninde ~60 Hz çizer; sekme gizli ya da menü açıkken seyrek
  yoklamaya döner. Ölçü: `scripts/ui/idle-smooth.plan.mjs`. Başka katman yeni döngü açmaz.
- Arayüzün malzemesi (panel, düğme, yuva, ölçek, sekme) `src/skin.css`'tedir;
  `index.html` taban stilleri `base`, onu `skin` katmanına alır. Yeni düğme
  sınıfı açma: oradaki aile listesine ekle ve bütün hâllerini (seçili, onay,
  kapalı) yaz. Dokular `assets/ui/skin/` (9 dilim; kaynak sayfa
  `assets/incoming/arayuz-doku-sayfasi.webp`). Kaplamasız karşılaştırma: `?skin=0`.
  Teknoloji resimleri `assets/tech/<id>.webp`; görünmeleri için `src/ui/icons/art.js`
  `TECH_ART` kümesine eklenir (yoksa dalın amblemi), masa zemini `--tech-backdrop`.
  Arayüz sesleri kayıttır (`assets/audio/ui`, Kenney CC0; `src/ui/uiSound.js`
  SAMPLES); sesi düğmenin rolü seçer, SOUNDS tarifleri yalnız yedektir.
- İki tema: koyu (varsayılan) ve "Açık çelik" (Settings → appearance,
  denetim için `?theme=light`). Açık tema ELLE YAZILMAZ: `src/ui/theme.js`
  kuralları tarar, renkleri OKLab'da çevirip `light-*` katmanlarına yazar; yeni
  CSS kendiliğinden çevrilir. Çevirinin yetmediği yerler (dokular, seçili
  levhadaki yazı) `src/light.css`'te, açık doku seti `assets/ui/skin/acik/`.
  Harita ve ana menü çevrilmez; haritanın ya da bir resmin üstüne koyu bir ışık
  katmanı yazarsan seçicisini `theme.js` KEEP_SEL'e ekle. İkon resimlerinin
  doygunluğu %34 kısıktır (styles.css `.art-item img`, `.art-emblem img`; sekme
  madalyonu hud.css `.tab-medal`): sarılık orada ayarlanır. Koyu temada pirinç
  bandındaki YAZI fildişine çekilir (`theme.js darkTextColor`, `BRASS_TEXT_*`;
  `color: var(--gold…)` de çözülür): pirinç yalnız malzemedir (çerçeve, düğme, doku).
  Uyarı kehribarı (doygunluk ≥0.12) bandın dışındadır.
  Temadan bağımsız ikinci eksen VURGU RENGİDİR (Settings → Display → Accent colour,
  denetim `?accent=steel`): Bronze (varsayılan), Steel blue, Silver, Verdigris. Renkli bildirimler
  `theme.js accentColor` ile OKLCH'de döner (yalnız pirinç bandı; tehlike kırmızısı,
  olumlu yeşil, uyarı kehribarı ve harita aynı kalır); dokular
  `scripts/art/accent-skin.py` ile `assets/ui/skin/<vurgu>/` altına üretilir, bağları
  `src/accent.css` (katman accent-fix). Yeni doku eklersen betiği yeniden koş.
- Gösterge ikonu (üst çubuk `.tb-socket`, ekran kartı `.k-kpi-ico`) tırtıllı
  pirinç bir sikkedir: malzemesi skin.css'te, ikon ortada ve diski doldurur.
  Saat birimi kanatlı küredir (2026-12-02, Kerem konsept C): sol kanat takvim kartı, ortada
  kriz küresi, sağ kanat altı daktilo tuşu (duraklat + beş hız); parçalar Codex fotoğrafıdır
  (`assets/ui/clock4`, URETIM-LISTESI §33), tıklama alanı kanadın bütün boyudur, JS yalnız
  `.active` ve kökte `.is-paused` yazar (hud.css "KANATLI KÜRE"). Resmi gelmemiş teknoloji satırının
  teknik çizimini gösterir (glyphs.js `sketch`, art.js `FOLDER_SKETCH`).
- YAKINLIK (2026-12-02, Kerem: "bir sayı direkt ismin yanında yazması gerekirken ekranın diğer
  tarafında"): bir adın sayısı adın hemen sağındadır, çubuk sayıdan SONRA gelir, başlığın düğmesi
  ve bedeli başlığın yanındadır; alt alta satırlar sütunu `subgrid` ile paylaşır (`column-gap:
  inherit`, yoksa sütunlar yapışır). Kurallar `src/ui/proximity.css`, ölçü
  `node scripts/ui/hx.mjs --plan scripts/ui/proximity.plan.mjs --gpu --w 1536 --h 864` (72 px üstü
  boşluk 0). Aynı dosyanın sonu alçak pencere sığmasıdır.
- SARILIK (2026-12-02): pirinç dokular `scripts/art/debrass.py` ile soluklaştırıldı, varsayılan
  vurgu Bronze; ölçü `scripts/ui/sarilik.py` (ekran görüntüsünde sarı yükü).
  Düğmeler 3B'dir: gövde Blender (`scripts/art/bake_buttons.py`), yüzünde eski çizik dokusu;
  AUTO şalteri, meclis koltukları, rota levhası `scripts/art/bake_controls.py` →
  `assets/ui/parts3d`. Boya katsayısı değişince `accent-skin.py` yeniden koşar (2 dk+).
- Yaşayan dünya `src/render/living/`: mevsim kara malzemesinin içinde
  (`seasonGLSL.js`, iklim yükseklik dokusunun boş kanallarında, `climate.js`);
  buz, bulut, cephe, gece, maket, duman, gemi ve tren `#map-living` tuvalinde
  (denizin üstü, mürekkebin altı). Yalnız görseldir: dünyaya yazmaz, oyunun
  zarını tüketmez. Her katmanın bayrağı `flags.js` (`LIVING_LAYERS`,
  `?living=0`). Maketler `scripts/art/bake_living.py` ile Blender'da pişer,
  çıktı `assets/living/` + `atlasMeta.js`. Denetim: `game.living.debug.day`.
- Bilgi kartı (tooltip) tek bakış düzenindedir (`tooltip.js render`): başlık + değer,
  metnin İLK CÜMLESİ ana fikir, etkiler işaretinden renklenir, kalan cümleler ve
  dipnot kesik çizginin altında sönük ek bilgi. Sağlayıcı yazarken ilk cümle tek
  başına anlamlı olmalı. Sekme madalyonlarının emaye rengi ekrana özgüdür
  (`scripts/art/emboss-icons.py` TAB_ENAMEL), tuşları `screens.js TAB_KEYS`.
- Seçili düğme her yerde pirinç DEĞİLDİR: konusu olan satır/kart `data-cat` taşır
  (`src/ui/catColors.js`: yasa, danışman, karar, birlik kolu, komutan dalı, politika) ve
  seçili hâli o kategorinin emaye dokusudur (`assets/ui/skin/kat/`, `scripts/art/accent-skin.py`
  CATEGORIES). Yeni seçim grubu eklersen bir kategoriye bağla. Gösterge kartlarının ve üst
  çubuğun madalyonları ultra gerçekçi settir (`assets/icons/kpi-real`, `art.js REAL_KPI`).
- Arayüzün süsleri resimdir, CSS boyası değil (Kerem: "Paint'ten gibi"): çerçeve armaları ve
  köşe süsleri `assets/ui/crest/` (URETIM-LISTESI §24-25; yalnız üstü boş yüzen panele ve
  pencere köşesine, hiçbir denetimin üstüne binmez), komutan kartı düğme 9 dilimidir.
  İktidar partisinin rengi üst çubuğa ve başlık elmaslarına ince bir cam olarak düşer
  (`ui/partyTint.js`, Settings → Display → Party colour). Künyedeki bayrak gönder ve çubuk
  OLMADAN yalnız sol kenarından tutulup rüzgârda dalgalanır (flagWave `fly`, Kerem 2026-11-29:
  "asılma hali kötü, dalgalansın, dokusu blenderden ultra realistik"): `flag-cloth.py --fly`
  Blender simülasyonu + Cycles yün ışığı atlası, dokuma `flag-weave.py` (assets/flag/weave.webp);
  hud.css "KÜNYE BAYRAĞI". Asılı sancak (`hang`) yolu ve dosyaları duruyor, bağlı değil. Savaşta bayrak savaş biçiminde çizilir (flagPainter
  `drawFlag(..., {war})`: hilal ters, simgenin ardında kılıç). Savaş ilanında inen dev sancaklar
  (`ui/warBanners.js`) Kerem'in isteğiyle bağlı DEĞİL. Hepsi yalnız görünüştür.
  Yeni arayüz resmi Codex CLI ile üretilebilir (gpt-6.2-sol, görsel üretimi açık; URETIM-LISTESI
  §26-28): haritada yüzen cam kutuların köşe süslü çerçevesi, pasta halkası, bilgi satırı levhası,
  çıktı çubuğu kanalı ve boş durum gravürleri skin.css §15'tedir. Diplomasi ekranı bir MASADIR:
  ulus defteri, parşömen üstünde diplomatik durum levhası (`ui/dipSituation.js`, yalnız okur),
  üç kısa kart ve seçili ulusun şeridi (dosyanın eylem kutuları, `dossierActions`).
- 2026-11-29 gece paketi (Kerem: "arayüzdeki yapay zekalığı sök, gerekirse Blender'da yap"):
  - Açılış perdesi `ui/boot.js` + `boot.css` (katmansız, ilk karede): intro YOK (Kerem: "kesikli
    efektler"), açılışta perde koyu ve boş, hazır olunca soluklaşır ve menünün giriş sahnesi
    oynar; dünya kurulumu ve oyuna giriş dönem fotoğraflı yükleme ekranının arkasında. Perdede
    kod efekti yok: fotoğrafın tonu pişmiştir (`scripts/art/bake-boot-photos.py` →
    `assets/ui/boot/`), hareket yalnız opaklık. `hx.mjs` normal açılışta `&boot=fast` ekler;
    açılışı sınayan planlar `--no-boot` ile kendi gezinir (`scripts/ui/boot-*.plan.mjs`).
  - Ana menünün arka planı dört ideoloji sahnesidir (Kerem 2026-11-29, CoH2'nin taraf seçicisi):
    sağ üstte dört bayrak (`ui/menuIdeology.js`, `src/menuIdeology.css`) seçimi hatırlar ve
    arka plandaki Blender döngüsünü değiştirir; yeni video eskisinin üstünde erir
    (`ui/menuScene.js`, iki oynatıcı). Sahneler `scripts/art/ideology/` (taht salonu, parlamento,
    kale avlusu, çelikhane; ortak takım `kit.py`, gerçek döngü: kamera ve bez periyodik, duman
    `encode.py` ile erir), bayraklar `flags.py`, hepsi `render_all.sh`; çıktı
    `assets/menu/ideology/`. Kaynak dokular `assets/incoming/ideoloji/` (`prep_textures.py`).
    Bayrak hâlleri render edilmiş resimdir (seçili dalgalanır, diğerleri gölgede kare), CSS süzgeci
    değil. Şimdilik yalnız taht salonu video, öbür
    üçü fotoğraftır (render sonra; bitince `menuIdeology.js` sahnesine `video` satırı eklenir).
    Doğrulama `scripts/ui/menu-ideology.plan.mjs`.
  - İmza/mühür: `ui/signature.js signatureCeremony` (ülke seçiminden sonra, `nationPicker.enter`);
    profil `localStorage hexwar:mark`, kayıt `world.playerMark` (simülasyon okumaz); `pressMark`
    olay kartında ve barış imzasında basar/yazar, ses `uiSound` `stamp`/`playPen`.
  - Savaş odası `ui/warDetail.js` (`.war-room-layer`), skor eğrisi ve muharebe listesi yalnız
    oturum belleği (`ui/warRecord.js`). Barış masası `ui/peaceScreen.js`; skor kalemleri
    `peace.js warScoreParts` (işgal 55, başkent 15, kayıp 18, güç 12); masa savaşın ilk
    MIN_WAR_TURNS haftası kapalı (`talksLockedFor`), LIBERATE başkenti koparmaz.
  - Bilgi kartı terimleri tek sözlük `ui/tipTerms.js` (`[[anahtar]]`), satır içi ikon kart başına ≤2.
  - Blender betikleri: harita ikonları `bake_icons.py`, savaş/olay parçaları `bake_war_ui.py`,
    üst çubuk `bake_hud_parts.py`, mühürler `bake_seals.py`. Kod efekti sayımı
    `scripts/ui/codefx.plan.mjs` (CSS gradyan/gölge/çizgi). Harita kabartması vic3 stilinde
    `gfxTune.ridge/gully/paper` (`scripts/ui/map-relief.plan.mjs`). Birlik üniforması askerî
    boyadır, ulus rengi yalnız künyede (`miniatures.js UNIFORMS`).
  - Development sekmesi yok: fon Economy'deki panelde, öncelik `nation.devPriority`
    (`econ/investment.js DEV_PRIORITIES`, YZ 'balanced'); yeni oyunda yalnız araştırma AUTO.
- Yazı tipleri yereldir: EB Garamond ("HW Display") + Source Sans 3 ("HW UI"),
  `assets/fonts/` (OFL), `src/fonts.css`. Tuvalde aile adı elle yazılmaz,
  `src/render/fonts.js` sabitleri kullanılır; yoksa harita eski fontta kalır.
- Deniz `src/render/ocean/` (ham WebGL2, üç FFT kaskadı + LEAN eğim momentleri,
  kıyıda Saint-Venant çözücüsü `shallow.js`, gemi izi Kelvin deseni). Kendi kare
  döngüsü yok, `lab/entegre.js` oyunun karesine bağlar; yol `lab/dev-kanca.js`te
  seçilir: `?deniz=eski` three.js denizi, `?deniz=0` kapalı. Karo boyları ve desen
  ölçekleri dünya genişliğini tam böler (`wk`), yoksa tarih çizgisinde desen sıçrar.
- Oyuncuya birim başına iş çıkaran her özellik, `orders.js` üzerinden
  devredilebilir olmalı. Mikro yönetim, oyuncunun sahip olduğu nesne sayısıyla
  büyüyen tek maliyettir; kırk fabrikada kırk tık ise o mekanik politikaya
  çevrilmeli (bkz. [TASARIM.md](TASARIM.md) "ev ödevi testi").

## Test

`npm run dev` ile aç, tarayıcı konsolunda `window.game` üzerinden:

```js
game.newWorld('SEED');                 // standart dünya: 160x96
game.renderer.setMapMode('geography'); // siyasetsiz coğrafya önizlemesi
game.world.geo.stats;                  // kara oranı, kütleler, yarımada, boğaz
game.world.nations.map(n => [n.name, n.tiles]);
game.renderer.lastDrawn;   // son karede çizilen hex sayısı
```

Performans hedefi: kare süresi uzak zoomda < 2 ms, yakın zoomda < 5 ms.

Arayüz iki sondayla doğrulanır (konsola yapıştır ya da başsız CDP ile enjekte et):
`scripts/ui/layout-probe.js` → `__layoutProbe()` (ulaşılamayan içerik, taşma,
yan yana sütun simetrisi; 1920/1600/1366/1280'de hepsi boş olmalı) ve
`scripts/ui/jitter-probe.js` → `__jitDump()` (8x akarken kayma/açılıp kapanma).

Kullanılabilirlik (2026-11-19, Kerem: kaydırma, örtü, boşluk, uzun metin):
`node scripts/ui/hx.mjs --plan scripts/ui/usability.plan.mjs --gpu --w 1536 --h 864`
bütün ekranları gezer, `scripts/ui/usability-probe.js` bulguları işaretleyip çeker.
Kurallar: örtülen denetim ve örtüşen yüzer panel 0; ekran pencereye YERLEŞİMLE sığar
(sütun, sıkı kart, tekrarı kaldırma). İç içe kayan küçük kutu YASAK: denendi, Kerem
"daracık alan, sinir bozucu" dedi. Yalnız doğası liste olan büyük alan kayar (state
tablosu, ulus listesi). Hedef boylar 1920×1080, 1536×864 (125% dizüstü, Kerem'in
ekranı) ve 1366×768. Alçak pencere sıkılaştırması `hud.css` §8.

## Mekanik eklemeden önce

Oyunun yönü **Uluslar Çağı**dır: Age of History sadeliği, HOI4'ün savaş ve
üretim omurgası, Victoria 2'nin halkları. Tasarım, formüller, sabitler ve
haftalık sıra [TASARIM.md](TASARIM.md)'dedir; yeni mekanik önermeden önce
okunmalı (ilkeler + üç test: gürültü, ev ödevi, cümle).

Bu depoya mekanik EKLEMEK varsayılan değildir. Bir mekaniğin çalıştığı
varsayılmaz, ÖLÇÜLÜR:

    npm run audit:econ         # ekonomi değişmezleri (defter, ticaret korunumu, NaN) + sağlık
    npm run audit:mechanics    # her yasa/hat kaldıracı: çalışıyor / gürültü altı / ölü
    npm run audit:tech-effect  # her değiştirici anahtarının bir okuyucusu var mı
    npm run audit:military-industry  # yedek, seferberlik, hat kullanımı, zırh/hava, tüketim malı
    npm run audit:diplomacy    # sözler, talepler, vassal özerkliği (--active: oyuncu kaldıraçları, --size=160x96)
    npm run audit:replay       # tekrar kaydı: kare doğruluğu, kayıt boyu, hafta yükü, simülasyon aynı mı
    npm run audit:war-end      # barıştan sonra yabancı toprakta tümen, uzak çıkarma, barış başına toprak
    npm run audit:all          # bütün batarya

Kaos tabanı: `HX_PLACEBO=1` (harness; kural aynı, tur zarından bir sayı
atılır). Bir kolun tohum başına etkisini `none` ile `none + HX_PLACEBO=1`
farkının yanına koy: 6 tohum × 45 yıl audit:borders'ta placebo savaş payını
tohum başına −2.3…+6.2 puan, ulus sayısını −3…+4 oynatıyor.

**Diplomasi (2026-10-22, TASARIM §12).** Eşli sınır ölçüsü (iki koşu aynı
commit'te, paralel): `$env:DIP_ARMS='none'` ve `'all'` ile
`node scripts/audit/border-change-audit.mjs 45 BORDER1,…,BORDER6`; kabul:
savaş + talep payı ±4 puan, ulus toplamı ±8, tohum %33 altı, TEST 1-3.
Son ölçüm %13.26 → %14.30, 254 → 246 ulus, en yüksek %20.2: dördü de tamam.
YZ-YZ paktı ve ilişkinin savaş eşiği ölçülüp silindi (karar döndürmediler).

**Devlet politikaları (2026-11-18, TASARIM §18).** Vassal merdiveni, işgal
yasaları, ceza state'i, kültür kaynaşması: sabitler `policyDefs.js`, haftalık
`policies.js`, kamp ve kaynaşma `culturePolicy.js`, ekran `ui/policyScreen.js`
(döküm `policyView.js`), devir `orders.setPolicyOrder`. Ölçü `npm run
audit:policies`; sınır tabanı `POLICY_ARMS=none`. Haftalık şöhret 0.05'in altında
birikmez, ilişki kaydı 0.5'in altında budanır: küçük bedeli toplu yaz.

**Parti programı (2026-11-28, TASARIM §20).** F1: dört parti tek yetenek ağacının dört
bölümü. Hükûmetteki parti haftada yetki yazar, yetki o partinin bölümünde kademe alır;
reform partisi iktidardayken çalışır (uyur, kaybolmaz), bölüm başına iki yasalaşmış düğüm
kalıcı. Ağaç `programmeDefs.js`, kapı ve YZ `programme.js` (`adoptReform`), ekran
`ui/programmeScreen.js`, AUTO alanı `programme`. Ölçü `npm run audit:programme`
(zorla yönetilen ulus, tam bölüm ↔ boş) ve `-- --world 30` (160×96, kol `PROGRAMME_ARMS`).
YZ dünyasında Sosyalist nadir yönetir (%0.6 ulus-hafta): bölümün işlediği kaldıraçla kanıtlanır.
İktidar yıpranması (`politics.INCUMBENCY`, yılda 3 ham puan, tavan 24) hükûmetleri döndürür:
30 yılda değişim 31/43 → 131/148; ölçü `-- --world 30 --incumbency`, kol `INCUMBENCY=0`.

**Ekonomi = TEK ÇUBUK (2026-10-15, TASARIM §1, §5-§7).** Altın, vergi,
borç, enflasyon, iflas, binalar ve inşaat kuyruğu YOK. State çıktısı
(`econ/output.js`) = el (0.6 × işçi) + sanayi (0.2 × işçi × (kalkınma−1));
`çıktı = faturalar (econ/bills.js: ikmal, okul, sıkıyönetim, tazminat; tavan
%60, aşınca ikmal krizi) + ordu (hatlar, yasa × sanayi) + halk (doyurma kolu ×
ihtiyaç; tek kol) + kalkınma` (kalan → `nation.fund` → `econ/investment.js`
kademeleri). IC_SCALE 4: sanayi birimi eski fabrika IC'sinin 4 katı.
Kalkınma tavanı `3 + 1900 sonrası teknoloji + okuryazarlık × 8` (okul bugün
fatura, yarın tavan). Demir/kereste yatakları kalkınmayla dik büyür ve
sanayi girdisi çağla azalır: ikisi olmadan geç oyunda ulusların %74'ü demir
kıtlığındaydı. Kaynak dengesi 10 yıllık audit:econ'da GÖRÜNMEZ; 160×96 × 45
yıl ölç: `node scripts/audit/resource-balance.mjs TOHUM`. Kalibrasyon sondası: `node scripts/audit/bar-probe.mjs TOHUM YIL [1]`
(1 = 160×96; kollar ortam değişkeniyle: INVEST_COST, MAT_TIMBER…).

**Halklar, irade, çözülme (2026-10-15, TASARIM §9-§11).** Kabul tek tık
çözüm değil MERDİVEN: tebaa → vatandaş → Home Rule → Dominion/Özgür Devlet
(`movements.js` talep izleri ve krizler, `nationBirth.js` bırakma; halklar
politikası Accommodate/Balance/Repress). Barışta ayrılık uçurumda (90) bekler;
savaş YORGUNLUĞU (`politics.exhaustion`) kırılma noktasını düşürür, yenilgi
barış masasında şok verir. Savaş desteği = irade, yasalar barışa dek tutulur;
Call to Arms milis (`mobilization.js LEVEE`); parti propagandası yerine
devletin rotası karesi (`politics.js COURSE`); rıza ekonomisi
(`provinces.js CONSENT`). İmparatorluklar çok halklı doğar (`world/peoples.js`,
kayıt v28). Denetimler: `npm run audit:peoples` (dünya üretimi + kampanya
halk kanalları), `npm run audit:war` (irade/yorgunluk/yasa/levée),
`audit:homeland` (ana yurt kilidi, çeşitlilik, bırakma hep açık).
Şartname ve temel ölçümler: `scripts/audit/_tmp/redesign/` (gitignore).
Etnik mozaik (2026-11-23, TASARIM §10): kültür tohumu alanla çoğalır, yama
kuşağı/diaspora/ada azınlığı `world/mosaic.js` (ulustan önce), kardeş halklar ve
imparatorluk cepleri (ulustan sonra). Sürüm `genOptions.cultureGen` (eski kayıt 1
ile kurulur, kayıt sürümü artmaz); ölçü `npm run audit:diversity` (boy başına
halk, halk başına ulus, azınlık, yama; `--sizes 160,240,earth,240n200`).

Kampanya boyu grafik pano (oyuncu + dünya, 160×96, ~15 dk/koşu, paralel koş):
`node scripts/audit/stats-dashboard.mjs SEED auto|noinvest|diplo`
→ `scripts/audit/_tmp/stats/*.json`; `node scripts/audit/stats-dashboard-html.mjs
[klasör] [çıktı.html] [önceki-klasör]` tek HTML'e (önce/sonra) çizer.
2026-10-14 panodan çıkan düzeltme: sanayi savaş gücüne dönüşmüyordu (ordu
insan gücüyle sınırlı, askerî IC %96-100 boş, zırh/hava alayı yok, tüketim
malı 1.8). Yedek (barışta havuzun yarısı), teçhizat ×10, boşta kalan askerî
IC halka, tüketim malı ihtiyacı 0.7 × çağ 1→2.7, 1935/1939 dünya olayları
(TASARIM §5, §8, §10, §15).

Son tarama (2026-10-08, eşli bağıl etki + 1 altınlık dürtü gürültüsü):
8 kaldıraç · çalışıyor 8 · gürültü altı 0 · **ölü 0**. En ince pay ekonomi
yasasının tüketim malına etkisi (sanayi ülkesinde −%10.8, eşiğin 2.16 katı).
Eğitim yasası bir önceki taramada ölüydü: okuryazarlık sabit adımla
yaklaşıyordu, şimdi oransal (TASARIM.md §8). Bataryada kalan bulgular
yeniden yazımdan ÖNCE de vardı: province boy tavanı (200×160'ta 1 province),
ülke sayısı 101 (scale, ORTA). Sınır kartopu %32-40 (eşik %33; 2026-10-08
altı tohum × 50 yıl: %39.5 → inşaat temposu + HOI4 dağıtımıyla %36.5; 2026-10-09 A/B BORDER1-6: kura + seferberlik bedeli + state odağı öncesi %38.3, sonrası %38.5 — tohum başına ±10 gürültü, etkisiz; 2026-10-11 denge geçişi: **%38.5 → %30.9**, birleşme hariç savaş payı %31.3 → %25.3, 50 yılda savaş 77 → 65 — bağlayan kaldıraç YZ'nin hedefin müttefiklerini yarım ağırlıkla sayması, ai.js ALLY_WEIGHT; audit:borders artık savaş payını da yazar ve eşiği ona uygular; 2026-10-11 kuşatma cezası %28.5 → %31.1, cephe sektörleri %31.1 → **%26.5**): ordu
hex hex yürüdüğünden beri savaşlar kısa (ortanca ~20 hafta); zafer puanı
(kümenin merkez hexi) eklendi, barış masası eşikleri denendi ve ölçümde
etkisiz çıktı. Bağlayan kaldıraç küçük devletin iki-üç barışta tükenmesi.
2026-10-12 1900 geçişi (45 yıllık kampanya): barışçıl birleşme kapısı ve
"barış devlet silmez" (başkent masaya gelmez) sonrası audit:borders 3 tohum ×
45 yıl: savaş payı %14-22, ulus 27→25 / 23→22 / 28→26 (önce 27→14, 23→13).
2026-10-12 donanma (kapalı deniz: düşmanın tuttuğu denize ordu binemez)
sonrası: savaş payı %18.0 / %13.8 / %19.3, ulus 27→29 / 23→24 / 28→27;
YZ çıkarması (`landings.js`) sonrası %18.0 / %17.3 / %29.3, ulus 27→26 /
23→24 / 28→29 (barışta kalan kıyı başı yeni sahiplik teması açar).
2026-10-13 (1900 yarı başlangıç tabanı, 6 tohum BORDER1-6 × 45 yıl): savaş
payı %9.0 / 22.0 / 13.1 / 17.2 / 17.0 / 26.8 (ort. %17.5); eğitim kuyruğu
insanı sipariş anında tutunca %21.2 / 29.9 / 13.1 / 11.0 / 12.8 / 30.1
(ort. %19.7, tohum farkı +12…−6: gürültü), ulus toplamı 163 → 162;
yaralı eve dönünce (`levy.DEATH_SHARE`) %10.6 / 26.8 / 13.9 / 19.4 / 15.1 /
28.6 (ort. %19.1), ulus 164.
2026-10-14 (ticaret para korunumu + kara/hava teçhizatı ×3 + biriken
şikâyet) BORDER1-3 × 50 yıl: savaş payı %7.8 / 23.6 / 13.1, ulus 27→28 /
23→28 / 28→29; ulus artışı şikâyetle tutarlı (ayrı A/B: politikasız çok
kültürlü ulus state'lerinin %46 yerine %36'sını tutuyor). Batarya temiz.
Hex düğümlü hareket grafı: `src/world/provinceGraph.js`; kümeye oyuncu
"state" der.

**Liderler (2026-11-18, TASARIM §12b).** `leaders.js` yaşam döngüsü, `leaderDefs.js`
özellikler (`leverOf`), `ui/leaderPortrait.js` çizim. Lider konuşmaz (Kerem). Yeni
özellik `npm run audit:leaders`ten geçmeden kalmaz; kol `DIP_AI.leaders` kapalıyken
parmak izi liderlerden öncekiyle aynı olmalı. Portre sayfası dilimlenince adı
`leaderPortrait.js` `READY_SHEETS`e yazılır (`assets/leaders/<sayfa>-NN.webp`).

Sistemlerin kod yeri: ekonomi `src/game/economy.js` (sıra ve çubuk) +
`src/game/econ/*` (output, bills, investment, industry, resources, trade),
siyaset `politics.js` (+ `laws.js`, `modifiers.js`, `agenda.js`,
`decisions.js`, `eventCards.js`), kültür `culture.js` + `culturePolicy.js` (sürgün, toplama,
iskân, zorla asimilasyon) + `movements.js` + `unification.js`, diplomasi
`relations.js` (ilişki defteri, elçi, masa kuyruğu; yaprak) + `pacts.js`
(savaş kapısı `aggressionOdds`, garanti, pakt, talep, rakip, YZ, haftalık
`runForeignPolicy`) + `dipDefs.js` (bütün sabitler, `DIP_AI` kolları;
denetim `DIP_ARMS=none|all|kol,kol`) + `alliances.js`/`vassals.js`, ekranı
`ui/diplomacyScreen.js` (P ve ülke dosyası; `screens.js` yalnız devreder),
ordu `recruitment.js`/`reinforcement.js`/`battles.js`,
zafer `hegemony.js`, takvim `calendar.js` (dönem = START_YEAR/END_YEAR;
başka yerde yıl ya da kampanya uzunluğu yazılmaz). Ekranlar sayı üretmez; `economyView`, `governmentView`,
`stateYield`, `agendaView` gibi döküm fonksiyonlarını basar
(`src/ui/stateScreens.js`). Teknoloji/danışman/parti/olay etkileri tek
değiştirici toplamına yazılır (`modifiers.js MODIFIER_KEYS`): yeni anahtarın
okuyucusu yoksa `audit:tech-effect` yakalar.

Dönem gazetesi (yalnız okur, simülasyon `world.press`'i okumaz): yazı işleri
`src/game/press.js` (haftalık fark, ay başı ve olağanüstü sayı), metin
`src/game/pressText.js` (dokuz dil paketi, beş rejim sesi, olay masaları), ekran
`src/ui/newspaper.js` + `newspaperArchive.js`. Kayda metin değil olgu girer. Kanıt:
`npm run audit:press [YIL] [TOHUM]` (gazeteli/gazetesiz parmak izi, manşet tekrarı);
sayılar `scripts/audit/_tmp/press/` altına düz metin yazılır, gözle okunur.

Yeni kampanyada yalnız araştırma AUTO başlar (`delegation.DEFAULT_AUTO_AREAS`, Kerem
2026-11-28); denetim koşucusu oyuncuyu bütün sekmelerle yönetir (`ALL_TAB_AREAS`). Kayıt sürümü 28'dir (halklar doğuşta; eski kayıtlar temiz
reddedilir, menü onları "devam et" diye sunmaz). Kayıtlar yuvalıdır:
metin IndexedDB'de, küçük dizin localStorage'da (`src/game/saveStore.js`;
kayıt 1917'de 3,7M karakter, Chrome'un localStorage tavanı ~5M). `game.save/load`
zaman uyumsuzdur ve `{ok, reason}` döner; ekran `screens.render_saves`. Donanma deniz bölgeleriyle yönetilir (oyuncu FİLO ile: `navy.js` FİLOLAR, emir `orders.js setFleetOrder`, haritada sayaç `seaLayer.fleetAt` + `game.selectFleet`/sağ tık; filosuz ulus = YZ, dağıtım eskisi): `src/world/seaZones.js`
(bölümleme), `src/game/navy.js` (dağıtım, hâkimiyet, muharebe, abluka,
gemi sınıfı), `src/game/seaLanes.js` (ticaret yolları, denizaltı akını),
`src/render/seaLayer.js` (Seas kipi, M), `src/ui/navyDock.js` (panel).

Kampanya tekrarı: `src/game/replay.js` ayda bir province sahipliğini ve savaş,
barış, doğuş, yıkılış farkını sıkıştırılmış metne yazar (yalnız okur, zar
çekmez; `world.replay`, kayıtta isteğe bağlı alan). Oynatıcı
`src/ui/replayPlayer.js` (kapanış sayfası + Chronicle), harita
`src/render/replayMap.js`, WebM `src/ui/webmVideo.js`. Tam kampanya ölçümü:
`node scripts/audit/replay-audit.mjs REPLAY1 full 160 96`.

Dünya krizleri (2026-11-28, TASARIM §19; Kerem: "katılanlar, karşı çıkanlar ve çözümler"): halkın
iç hareketinin (`movements.js`) başka bir devletin davası olması. Model `src/game/crises.js`
(kıvılcım ayda bir, açılış krizin kendi zarıyla `seed-crises-turn`, taraflar, masa, hesaplaşma,
çözümler mevcut kapılardan: `releasePeople`, `grantHomeRule`, `claimAtPeace`, `takePeople`,
`setForcedAssimilation`, `declareWar`), sabitler `crisisDefs.js`, döküm `crisisView.js`, ekran
`ui/crisisScreen.js` + levha `ui/crisisMap.js` + `src/crises.css`; üst çubukta `#btn-crises` küresi
(dört Codex fotoğrafı `assets/ui/crisis/`, `scripts/art/crisis-globe.py`). Kol `CRISIS_ARMS=none`
(ya da `world.crisisArms`) krizleri kapatır, parmak izi krizlerden öncekiyle aynı kalır. Vahşet
soyuttur: toptan yok etme yok, "kimliğin silinmesi" zorla asimilasyondur. Ölçü `npm run audit:crises`
(160×96, 2 tohum × 30 yıl, açık/none eşli) ve `--roundtrip` (krizli dünyada kayıt + determinizm);
oyuncunun eylemleri `npm run audit:crises-player TOHUM`. Uzun ölçümü ağacın KOPYASINDA koş: koşu
sürerken değişen ağaç 2026-12-02'de iki kez yanlış sonuç verdi.

Diplomasi seçenekleri (2026-12-02, TASARIM §21; Kerem: "seçenekler çok az, daha fazla diplomatik
content"): ticaret antlaşması, sübvansiyon, silah yardımı (satış/ödünç), askerî geçiş, arabuluculuk,
muhalefete destek, boyun eğme talebi, tarafsızlık, azınlık antlaşması, nüfus mübadelesi, toprak satın
alma, soydaş propagandası. Okuyucular `relations.js` §21 bölümü; mantık `accords.js`, `intrigue.js`,
`minorityPacts.js`, `sovereignty.js`, haftalık giriş + arabuluculuk `statecraft.js` (YZ çeyrekte bir,
`turn % 13 === 10`). Masa kayıtları `relations.registerDeskHandler` (pacts.js bu modülleri import
ETMEZ). Kollar `DIP_AI.trade … .propaganda`; `DIP_ARMS=base` §21 öncesidir (parmak izi bayt bayt aynı).
Ekran: dosyada "Trade & aid / Intrigue & land" katı, masa şeridinde tek "More actions" kutusu,
taahhüt listesinde tarafsızlık düğmesi. Ölçü `npm run audit:statecraft` (kaldıraçlar + YZ kullanımı),
arayüz `scripts/ui/statecraft.plan.mjs`.
