# Görsel üretim listesi

Dosyaları bu klasöre (`assets/incoming/`) bırak, dilimleyip oyuna bağlamak bende.
Her istemi ChatGPT'ye olduğu gibi yapıştır. Sayfalar eski setle aynı biçimde
olsun ki hepsi aynı filmden çıkmış gibi dursun.

## Ortak stil (her isteme ekle)

> Photorealistic period photograph, 1900-1945 Europe, shot on a vintage large
> format camera, muted desaturated steel-blue and grey palette, soft overcast
> light, fine film grain, natural skin and fabric texture, no text, no logos, no
> watermark, no modern objects, not illustrated, not painterly.

## 1. Eksik gösterge kartları (Trade ekranı): 1 sayfa (tamamlandı, oyunda)

Dosya adı: `kpi/kartlar-ticaret.webp`

> One image, 1536×1024, a 2 columns × 3 rows contact sheet of six separate wide
> photographs, separated by solid pure magenta (#FF00FF) gutters 20 px wide,
> including an outer magenta border. In every photograph the LEFT 40% is empty
> dark fog or plain wall, and the subject stands in the RIGHT 60%.
> Row 1 left: dock workers loading crates onto a steam freighter (exports).
> Row 1 right: customs officers inspecting foreign cargo on a rainy quay (imports).
> Row 2 left: a clerk at brass merchant scales weighing gold against ledgers (trade balance).
> Row 2 right: a long queue of people at an empty bakery shelf (shortages).
> Row 3 left: grey warships blocking a harbour mouth at dusk (blockade).
> Row 3 right: rows of clerks at telegraph machines in a ministry hall (automation).

## 2. General portreleri: 4 sayfa, 200 yeni yüz (tamamlandı, oyunda)

Oyunda 50 yüz var (32 kara, 18 deniz), kalabalık dünyada tekrar ediyorlar. Her
sayfa 50 yüz getirir. Aynı istemi yalnız kıyafet satırını değiştirerek dört kez
kullan.

Kerem 2026-11-29: dönem havası için portre havuzunda siyah tenli yüz yok, istemde
Afrika geçmez. Üretici yine de kaçırabilir: dilimledikten sonra yüzlere bakılır,
kaçan numara `src/ui/icons/subaylar.js` DISLANAN'a yazılır.

Dosya adları: `subay-kara-1.webp`, `subay-kara-2.webp`, `subay-kara-3.webp`,
`subay-deniz-1.webp`

> One image, 2000×1000, a strict grid of 10 columns × 5 rows of 50 different
> head-and-shoulders military ID portraits, each cell the same size, no gutters
> and no captions. Every man is a clearly different individual: vary age from 35
> to 70, face shape, nose, ears, skin tone, hair, baldness, moustache, beard and
> scars, and include faces from Europe, the Middle East, Central Asia, East Asia,
> South Asia and Latin America. Same neutral grey studio backdrop, same
> soft window light from the left, looking at the camera, serious expression.
>
> Sayfa 1-3 kıyafet: army officers in varied 1900-1945 field uniforms, high
> collars, peaked caps, kepis, kalpaks and turbans, with rank insignia and medals.
>
> Sayfa 4 kıyafet: naval officers in dark and white 1900-1945 uniforms, peaked
> caps with anchors, gold sleeve rank and medals.

## 3. Ana menü videoları (isteğe bağlı): 3 kısa döngü

Video üretici araca (Runway, Kling, Sora) başlangıç karesi olarak sahne
fotoğrafını ver. Çıktı: 1920×1080, 8-10 saniye, sessiz, kamera tamamen sabit.
Dosyaları `assets/incoming/video/` içine koy; döngüyü ve boyutu ben ayarlarım.

| Kaynak fotoğraf | İstem |
|---|---|
| `assets/menu/burning-street.jpg` | Locked-off static camera. The fires in the windows burn and flicker realistically, black smoke rises slowly, embers drift, the soldiers walk slowly forward. Nothing else changes. Seamless loop. |
| `assets/menu/harbour-dawn.jpg` | Locked-off static camera. Gentle water movement, slow drifting fog, thin smoke from ship funnels. Seamless loop. |
| `assets/menu/rainy-capital` sahnesi (`palace-square.jpg`) | Locked-off static camera. Steady rain falls, puddles ripple, street lamps flicker faintly, distant figures walk slowly. Seamless loop. |

## 4. Gazete fotoğrafları: 4 sayfa, 24 haber karesi

Gazete şimdilik gösterge ve menü fotoğraflarını kullanıyor. Şu haberlerin karşılığı
yok: başkentin düşüşü, devrim, teslim, açlık kuyruğu, borsa paniği, salgın, deniz
batışı. Oyun kareyi siyah beyaza ve gazete tramına kendisi çevirir, bu yüzden
renkli üretmen yeterli.

Bu sayfada ortak stilin renk satırı yerine şunu kullan:

> Photorealistic press photograph, 1900-1945, taken on the spot with a hand-held
> plate camera, natural documentary framing, people caught mid-action and not posing,
> soft overcast light, deep focus, fine film grain, natural skin and fabric texture,
> no text, no readable signs, no flags with real national symbols, no logos, no
> watermark, no modern objects, not illustrated, not painterly.

Sayfa biçimi dördünde de aynı:

> One image, 1536×1024, a 2 columns × 3 rows contact sheet of six separate wide
> photographs, separated by solid pure magenta (#FF00FF) gutters 20 px wide,
> including an outer magenta border. Each photograph is a complete composition with
> the subject filling the frame.

### Sayfa 1: `haber-savas.webp`

> Row 1 left: a dense crowd in a city square pressing around a blank proclamation
> pasted on a wall, men in hats reading over each other's shoulders.
> Row 1 right: infantry climbing out of a muddy trench into smoke, seen from behind.
> Row 2 left: a long column of disarmed prisoners walking down a country road between
> mounted guards.
> Row 2 right: refugees with handcarts and bundles leaving a burning town at dusk.
> Row 3 left: foreign soldiers marching in step past the steps of a grand government
> building while civilians watch in silence.
> Row 3 right: stretcher bearers carrying wounded men into a field hospital tent.

### Sayfa 2: `haber-siyaset.webp`

> Row 1 left: a jubilant crowd filling a boulevard at the news of peace, soldiers and
> women embracing, hats thrown in the air.
> Row 1 right: revolutionaries behind a street barricade of carts and paving stones.
> Row 2 left: a crowd pulling down a bronze statue of a monarch with ropes.
> Row 2 right: an election orator speaking from a cart to working men in a market place.
> Row 3 left: a plain new flag being raised over a small town hall while townspeople
> look up.
> Row 3 right: striking mill workers standing at closed factory gates in the rain.

### Sayfa 3: `haber-toplum.webp`

> Row 1 left: panic on the floor of a stock exchange, brokers shouting with papers
> scattered on the ground.
> Row 1 right: a long winter bread queue of thin women and children along a brick wall.
> Row 2 left: a school gymnasium turned into an influenza ward, rows of iron beds and
> masked nurses.
> Row 2 right: emigrant families crowded on the deck of a steamer leaving harbour.
> Row 3 left: farm workers and a steam threshing machine at harvest in a wide field.
> Row 3 right: people gathered outside a telegraph office waiting for the latest news.

### Sayfa 4: `haber-deniz-hava.webp`

> Row 1 left: a grey battleship listing and burning at sea, small boats around it.
> Row 1 right: searchlight beams and bomb flashes over a darkened city at night.
> Row 2 left: tanks rolling through a ruined town street past exhausted infantry.
> Row 2 right: women workers filling artillery shells on a long munitions factory line.
> Row 3 left: a monarch in uniform on a palace balcony above a silent crowd.
> Row 3 right: a general and his staff studying a map on the bonnet of an open car.

Haberlerin karşılığı (sayfa · satır · sütun → gazetedeki olay):

| Kare | Olay | Kare | Olay |
|---|---|---|---|
| 1 · 1 sol | savaş ilanı | 3 · 1 sol | buhran, borsa |
| 1 · 1 sağ | muharebe | 3 · 1 sağ | kıtlık |
| 1 · 2 sol | kuşatma ve teslim | 3 · 2 sol | büyük grip, salgın |
| 1 · 2 sağ | başkent düşüyor | 3 · 2 sağ | göç |
| 1 · 3 sol | başkent işgal altında | 3 · 3 sol | hasat |
| 1 · 3 sağ | cephe raporu | 3 · 3 sağ | dış haber mektubu |
| 2 · 1 sol | barış | 4 · 1 sol | deniz muharebesi |
| 2 · 1 sağ | devrim | 4 · 1 sağ | ikinci büyük savaş |
| 2 · 2 sol | cumhuriyet ilanı | 4 · 2 sol | cephe, geç dönem |
| 2 · 2 sağ | seçim | 4 · 2 sağ | yeniden silahlanma |
| 2 · 3 sol | bağımsızlık | 4 · 3 sol | saray, mutlakiyet |
| 2 · 3 sağ | grev | 4 · 3 sağ | general haberi |

## 5. Lider portreleri: 5 sayfa, 250 yüz

Her ülkenin başında adı, yüzü ve kişiliği olan bir lider var. Portre gelene dek
erkek liderler subay vesikalıklarını taşıyor, kadın liderlerde yalnız baş harfler
görünüyor. Sayfalar general sayfalarıyla aynı biçimde: 10 sütun × 5 satır, hücre
sırası soldan sağa, yukarıdan aşağıya. Oyun fotoğrafa sepya baskıyı kendi uygular,
sen renkli ya da gri üretebilirsin.

Dosya adları: `lider-hukumdar.webp`, `lider-devlet-1.webp`, `lider-devlet-2.webp`,
`lider-asker.webp`, `lider-devrimci.webp`

Portre kuralı general sayfalarıyla aynı (§2): siyah tenli yüz yok, istemde Afrika
geçmez. Sayfa dilimlenince yüzlere bakılır; kaçan kareler `src/ui/leaderPortrait.js`
READY_SHEETS'te sayfanın satırına yazılır (çıkacak yüz yoksa boş liste).

Aynı istemi yalnız kıyafet satırını değiştirerek beş kez kullan:

> One image, 2000×1000, a strict grid of 10 columns × 5 rows of 50 different
> head-and-shoulders formal studio portraits, each cell the same size, no gutters
> and no captions. Every person is an invented individual who does not resemble any
> real historical figure, and each is clearly different from the others: vary face
> shape, nose, ears, skin tone, hair, baldness, moustache, beard and spectacles, and
> include faces from Europe, the Middle East, Central Asia, East Asia, South Asia
> and Latin America. Same neutral grey studio backdrop, same soft window
> light from the left, head centred in the upper half of the cell, shoulders square
> to the camera, composed and dignified expression.
>
> `lider-hukumdar` kıyafet: Rows 1 to 4 are reigning kings, emperors, princes, khans
> and emirs aged 25 to 70, in ceremonial court dress with sashes, orders, epaulettes,
> fur collars and robes of state, some in jewelled turbans or kalpaks. Row 5 is ten
> reigning queens and empresses aged 25 to 70, in high-collared court gowns with
> pearls, tiaras and an order on a sash.
>
> `lider-devlet-1` kıyafet: civilian prime ministers and presidents of 1900-1918,
> men aged 45 to 75, in black frock coats, wing collars and cravats, with watch
> chains, pince-nez, full beards and waxed moustaches, a few in a fez or turban.
>
> `lider-devlet-2` kıyafet: civilian prime ministers and presidents of 1919-1945,
> men aged 45 to 75, in dark double-breasted lounge suits, soft collars and striped
> ties, with round spectacles, clipped moustaches or clean-shaven, hair brushed back.
>
> `lider-asker` kıyafet: marshals and heads of military juntas, men aged 45 to 68, in
> heavy dress uniforms with gold braid, high collars, rows of medals and peaked caps
> or kepis, hard and unsmiling.
>
> `lider-devrimci` kıyafet: Rows 1 to 4 are revolutionary party chairmen aged 30 to
> 58, in plain dark tunics buttoned to the neck, leather coats, worn jackets and
> workers' caps, unshaven, with an intense stare. Row 5 is ten women revolutionary
> leaders aged 30 to 55, in plain dark dresses or tunics with their hair pinned back.

## 6. Harita savaş amblemleri: 1 sayfa, 4 amblem (tamamlandı, oyunda)

Balon, ok ve hedef sancağı şu an vektörle çiziliyor (her zoomda keskin). Bu sayfa gelirse
balonun ortasına ve hedef işaretine resim konur; gelmezse vektör kalır.

Dosya adı: `harita/savas-amblemleri.webp`

> One image, 1024×1024, a 2 × 2 grid of four separate square icons on a solid pure
> magenta (#FF00FF) background with 40 px magenta gutters. Each icon is a small
> engraved brass medallion seen straight on, dark enamel centre, crisp silhouette that
> still reads at 32 px, no text. Top left: two crossed cavalry sabres. Top right: a
> fortified bastion. Bottom left: a brass flagpole with a pale swallow-tailed pennant.
> Bottom right: an artillery shell with a short spark. 1914 military insignia style.

## Harita ikonları: kodla çizilenlerin yerine resim (2026-11-20)

Haritada en çok görünen işaretlerin çoğu hâlâ kodla çizilen düz şekillerdir (Kerem:
"ikonlar Paint'ten yapılmış gibi"). Görünürlüğe göre sıra:

| Sıra | İşaret | Nerede, kaç tane | Şu an |
|---|---|---|---|
| 1 | Muharebe iğnesi | her muharebe | düz renkli damla + amblem |
| 2 | Province işareti | her province, ekranda 20-40 | düz pirinç baklava |
| 3 | Uzak zoom birlik sayacı | her ordu, ekranda onlarca | düz kutu + çarpı |
| 4 | General rozeti | cephe başına bir | düz daire + harf |
| 5 | Başkent ve şehir | ülke başına birkaç | düz yıldız / kutu |
| 6 | Liman, toplanma, kuşatılmış | seyrek | düz çizgi |

Her sayfa macenta zeminlidir (#FF00FF); dilimleme `scripts/slice-icons.ps1 -Key FF00FF`.
Haritada 16-32 piksele inecekleri için istemlerde "küçükte okunan kalın siluet" şartı var.

## 7. Muharebe iğneleri: 1 sayfa, 4 iğne (tamamlandı, oyunda)

Dosya adı: `harita/muharebe-ignesi.webp`

> One image, 1024×1024, a 2 × 2 grid of four separate map pins on a solid pure magenta
> (#FF00FF) background with 60 px magenta gutters, no shadows on the background. Each pin
> lies HORIZONTALLY: a round head on the left and a sharp tapered point on the RIGHT, like
> a teardrop map marker turned on its side, about 420 px long. Thick polished brass rim,
> glossy coloured enamel body with a soft highlight on the upper edge, and a round recessed
> dark well in the centre of the head (empty, about 55% of the head's diameter) where a
> medallion will be placed. Top left: green enamel. Top right: amber enamel. Bottom left:
> red enamel. Bottom right: dark gunmetal enamel. Crisp edges, game UI asset, reads clearly
> at 32 px, no text.

## 8. Harita işaretleri: 1 sayfa, 8 işaret (tamamlandı, oyunda)

Dosya adı: `harita/harita-isaretleri.webp`

> One image, 1024×512, a 4 × 2 grid of eight separate small map markers on a solid pure
> magenta (#FF00FF) background with 40 px magenta gutters. All are cast brass with dark
> enamel, seen straight on, bold simple silhouettes that still read at 18 px, very little
> fine detail, no text. Top row: (1) a small faceted brass diamond stud (province marker);
> (2) a five-point brass star on a round dark plaque (capital); (3) a small round plaque
> with three rooftops and a church spire (city); (4) a brass anchor on a round plaque
> (port). Bottom row: (5) a star-shaped bastion fort seen from above (fortress); (6) a
> thick round brass ring with an empty dark centre (general's badge, the centre stays
> empty for a letter); (7) a small swallow-tailed pennant on a short pole (rally point);
> (8) a broken ring of heavy chain links (encircled army). 1914 military map style.

## 9. Uzak zoom birlik sayaçları: 1 sayfa, 6 levha (tamamlandı, oyunda)

Dosya adı: `harita/birlik-levhalari.webp`

> One image, 1200×800, a 3 × 2 grid of six separate small rectangular enamel plaques on a
> solid pure magenta (#FF00FF) background with 40 px magenta gutters. Each plaque is a
> landscape rectangle (3:2) with a thin brass frame and a dark field bearing one bold
> engraved brass military map symbol, as on 1914 staff maps. Top row: infantry (a
> rectangle with an X), cavalry (a rectangle with one diagonal stroke), artillery (a
> rectangle with a filled dot). Bottom row: armour (a rectangle with an oval), warship (a
> small battleship silhouette), submarine (a submarine silhouette). Reads at 24 px, no text.

## Kalan kodla çizilenler (2026-11-20 sayımı)

`scripts/ui/art-coverage.plan.mjs` 15 durumda (harita + bütün ekranlar) görünen ikonları
saydı. Ekran ikonlarının çoğu artık resim; kodla çizilen kalanlar her ekranda aynı küçük
parçalar: yetenek yıldızları (126 kez), kaynak tepsisinin halkaları (120), üst çubuk sikke
halkaları (60), kapat düğmesi (23), saat düğmeleri, ayarlar, zil, gazete ve katman simgesi.
Bir de oyunun her yerindeki denetimler: anahtar, onay kutusu, kaydırıcı, açılır liste,
ilerleme çubukları. Haritadakiler 8. ve 9. sayfada.

## 10. Küçük arayüz simgeleri: 1 sayfa, 16 simge (tamamlandı, oyunda)

Dosya adı: `arayuz/kucuk-simgeler.webp`

> One image, 1024×1024, a strict 4 × 4 grid of sixteen separate small icons on a solid pure
> magenta (#FF00FF) background with 32 px magenta gutters. Cast brass on dark enamel, seen
> straight on, bold simple silhouettes that read at 16 px, no text. Row 1: a filled
> five-point brass star; the same star as an empty dark socket with a thin brass rim; a
> close button (an X on a round brass button); a menu button (three horizontal bars on a
> round brass button). Row 2: a play triangle; a pause sign; a brass hand bell; a folded
> newspaper. Row 3: a house (home); a crosshair (locate); an hourglass; a stack of three map
> sheets (map layers). Row 4: crossed sabres; a forward chevron arrow; a raised open palm
> (halt); a check mark.

## 11. Denetimler: 1 sayfa, 10 parça (tamamlandı, oyunda)

Dosya adı: `arayuz/denetimler.webp`

> One image, 1536×1024, game UI control parts laid out on a solid pure magenta (#FF00FF)
> background with 40 px magenta gutters between parts, matching a brass-and-dark-enamel
> 1914 interface. Top row: a toggle switch OFF (dark slot, brass knob on the left); the
> same toggle ON (slot glowing soft green, knob on the right); an empty square checkbox
> with a brass rim; the same checkbox with a brass check mark. Middle row: a long thin
> horizontal slider groove (dark, brass edges, about 600×24 px); a round knurled brass
> slider knob. Bottom row: a dropdown field frame (dark enamel rectangle, brass rim, a
> small brass chevron at the right end, about 360×56 px); a vertical scrollbar thumb
> (brass capsule, about 20×120 px); a round radio button empty; the same radio button
> selected. Flat front view, crisp edges, no text.

## 12. Göstergeler: 1 sayfa, 7 parça (tamamlandı, oyunda)

Dosya adı: `arayuz/gostergeler.webp`

> One image, 1536×1024 on a solid pure magenta (#FF00FF) background with 40 px gutters.
> Top row: a thin round brass bezel ring with an EMPTY transparent-looking dark centre
> (resource gauge ring, about 240 px); a heavier knurled brass coin bezel with an empty
> dark centre (about 240 px). Middle row: a long horizontal progress-bar frame, a recessed
> dark groove with brass edges, about 1000×40 px. Bottom row: four long enamel fill strips,
> each about 600×28 px, glossy with a soft highlight on top: green, amber, red, steel blue.
> Flat front view, no text.

## 13. Oyun logosu: 1 sayfa, 2 parça (dilimlendi; menüde kullanılmıyor, Kerem: "mobil oyun gibi")

Dosya adı: `arayuz/logo.webp`

Şu an menüde `assets/menu/eye-mark.png` amblemi ve yazı tipiyle yazılmış ad duruyor.

> One image, 1536×1024 on a solid pure magenta (#FF00FF) background. Left two-thirds: the
> game logo "IMPERIAL EYE" as a wordmark in engraved brass capital letters with a classic
> serif typeface, a slim laurel underline, and above it a stylised all-seeing eye set in a
> brass laurel wreath with a small crown, 1900s imperial poster style, dark enamel inlay.
> Right third: the same eye emblem alone as a square app icon on a dark enamel round plaque.
> Spell the text exactly "IMPERIAL EYE".

## 14. Muharebe efektleri (isteğe bağlı): 1 sayfa, 16 kare (tamamlandı, oyunda)

Dosya adı: `efekt/muharebe-kareleri.webp`

Yangın kaldırıldı (Kerem). Bu yalnız küçük namlu ışığı ve barut dumanı içindir.

> One image, 1024×1024, a strict 4 × 4 grid of sixteen animation frames on a PURE BLACK
> background (for additive blending), no gutters. Rows 1-2: eight frames of a single small
> rifle and cannon muzzle flash, from ignition to fade, warm orange-white, short and sharp.
> Rows 3-4: eight frames of a grey-white black-powder smoke puff growing and dissolving.
> Seen from above at a slight angle, realistic, no text.

## Sekme ve teknoloji simgeleri: yeniden (2026-11-20, Kerem: "korkunç, AI gibi")

Eski set (`assets/icons/tabs-medal`, `assets/tech`) silinmez; yeni set ayrı klasöre dilimlenir
(`assets/icons/tabs-flat`, `assets/tech-flat`) ve kod oraya geçer. Eskisinin kusuru: her sekmede aynı
tırtıllı sikke kenarı, alçı/kil gibi gri figürler, küçük madalyona sıkıştırılmış sahne, pirinçle grinin
karışması. Yeni dil 9. sayfadaki başkent, şehir ve liman işaretleri gibi: tek nesne, düz kalın pirinç
silüet, pürüzsüz ince kenarlı koyu emaye levha. Dilim: `python scripts/art/slice-sheets.py sekme teknoloji`.

## 15. Sekme simgeleri: 1 sayfa, 12 simge (tamamlandı, oyunda; pirinç efekti scripts/art/emboss-icons.py)

Dosya adı: `arayuz/sekme-simgeleri.webp` · dilim adları sırayla: `construction,industry,trade,budget,military,population,cultures,politics,technology,chronicle,diplomacy,navy`

> One image, 1536×1152, a strict 4x3 grid of 12 separate round icons on a solid pure magenta (#FF00FF) background with 40 px magenta gutters. Every icon is ONE object only, cast in polished brass as a bold flat relief silhouette on a round dark navy-black enamel plaque with a thin SMOOTH brass rim (no knurled or beaded edge). Same style as simple military map insignia: thick clean shapes, even line weight, reads at 32 px. NO people, NO faces, NO scenery or background, NO clay or plaster look, NO grey stone figures, NO soft painterly rendering, no text.
> Row 1: (1) a surveyor's theodolite on a tripod; (2) a factory with two chimneys and a gear; (3) a merchant steamship above a pair of scales; (4) a stack of coins beside a ledger.
> Row 2: (5) two crossed rifles under a steel helmet; (6) three plain head-and-shoulder silhouettes side by side, no facial features; (7) three overlapping heraldic shields; (8) a domed parliament building.
> Row 3: (9) a laboratory flask with a small spark; (10) a quill pen over an open book; (11) a treaty scroll with a wax seal; (12) a ship's anchor.

## 16. Teknoloji: sanayi ve altyapı, 20 simge (tamamlandı, oyunda)

Dosya adı: `tech/teknoloji-sanayi-altyapi.webp` · dilim adları sırayla: `electric_motors,assembly_line,mass_production,machine_tools,flow_production,electric_steel,refined_petroleum,industrial_chemistry,light_alloys,synthetic_fuel,trunk_lines,motor_lorries,paved_highways,electrified_railways,motorised_logistics,steam_threshers,agricultural_colleges,tractors,hybrid_crops,mechanised_agriculture`

> One image, 1600×1280, a strict 5x4 grid of 20 separate round icons on a solid pure magenta (#FF00FF) background with 40 px magenta gutters. Every icon is ONE object only, cast in polished brass as a bold flat relief silhouette on a round dark navy-black enamel plaque with a thin SMOOTH brass rim (no knurled or beaded edge). Same style as simple military map insignia: thick clean shapes, even line weight, reads at 32 px. NO people, NO faces, NO scenery or background, NO clay or plaster look, NO grey stone figures, NO soft painterly rendering, no text.
> Row 1: (1) an electric motor with copper windings; (2) a conveyor belt carrying three identical parts; (3) three identical motor cars in a row; (4) a metal lathe; (5) three interlocking gears.
> Row 2: (6) an electric arc furnace with three electrodes; (7) an oil refinery distillation tower; (8) a flask in front of a gear; (9) an aluminium ingot with an aircraft wing rib; (10) a jerrycan beside a chemical retort.
> Row 3: (11) a steam locomotive seen from the front; (12) a 1915 open-cab lorry in side view; (13) a steam road roller; (14) an electric locomotive with a pantograph; (15) a half-track truck with crates.
> Row 4: (16) a steam traction engine; (17) a college building with a wheat sheaf; (18) a 1920s tractor; (19) an ear of maize with a leaf; (20) a combine harvester.

## 17. Teknoloji: ordu ve hava, 16 simge (tamamlandı, oyunda)

Dosya adı: `tech/teknoloji-ordu.webp` · dilim adları sırayla: `fire_and_movement,trench_warfare,infiltration_tactics,combined_arms,mobile_warfare,smokeless_powder,light_machine_guns,landships,light_tanks,medium_tanks,observation_balloons,military_aviation,fighter_aircraft,metal_airframes,close_air_support,monoplane_fighters`

> One image, 1280×1280, a strict 4x4 grid of 16 separate round icons on a solid pure magenta (#FF00FF) background with 40 px magenta gutters. Every icon is ONE object only, cast in polished brass as a bold flat relief silhouette on a round dark navy-black enamel plaque with a thin SMOOTH brass rim (no knurled or beaded edge). Same style as simple military map insignia: thick clean shapes, even line weight, reads at 32 px. NO people, NO faces, NO scenery or background, NO clay or plaster look, NO grey stone figures, NO soft painterly rendering, no text.
> Row 1: (1) a rifle with two forward chevrons; (2) a sandbag parapet with barbed wire; (3) a stick grenade crossed with a trench knife; (4) a rifle, an artillery shell and a tank track crossed.
> Row 2: (5) an armoured car; (6) a clip of five rifle cartridges; (7) a light machine gun on a bipod; (8) a 1916 rhomboid tank.
> Row 3: (9) a small light tank with a turret; (10) a 1930s medium tank; (11) a tethered observation balloon; (12) a biplane.
> Row 4: (13) a biplane fighter with a machine gun; (14) a riveted metal wing frame; (15) a dive bomber diving with a falling bomb; (16) a 1930s monoplane fighter.

## 18. Teknoloji: donanma ve toplum, 20 simge (tamamlandı, oyunda)

Dosya adı: `tech/teknoloji-donanma-toplum.webp` · dilim adları sırayla: `pre_dreadnoughts,dreadnoughts,submarines,aircraft_carriers,radar,blue_water_doctrine,fire_control,convoy_system,naval_aviation,carrier_task_forces,social_insurance,total_mobilisation,propaganda_ministry,planned_economy,welfare_state,wireless_telegraphy,research_laboratories,mass_higher_education,electronics,nuclear_physics`

> One image, 1600×1280, a strict 5x4 grid of 20 separate round icons on a solid pure magenta (#FF00FF) background with 40 px magenta gutters. Every icon is ONE object only, cast in polished brass as a bold flat relief silhouette on a round dark navy-black enamel plaque with a thin SMOOTH brass rim (no knurled or beaded edge). Same style as simple military map insignia: thick clean shapes, even line weight, reads at 32 px. NO people, NO faces, NO scenery or background, NO clay or plaster look, NO grey stone figures, NO soft painterly rendering, no text.
> Row 1: (1) a pre-dreadnought battleship; (2) a dreadnought battleship with big turrets; (3) a submarine; (4) an aircraft carrier; (5) a radar antenna.
> Row 2: (6) a compass rose behind a battleship; (7) a naval rangefinder; (8) three merchant ships in a line; (9) a seaplane on floats; (10) a carrier with two escort ships.
> Row 3: (11) an umbrella sheltering a coin; (12) a gear crossed with a rifle; (13) a megaphone; (14) a ledger with a bar chart; (15) a house with a red-cross shield.
> Row 4: (16) a radio mast with waves; (17) a microscope; (18) a mortarboard on a stack of books; (19) a vacuum tube; (20) an atom model with three orbits.

## 19. Ok ve seçim dokuları: 1 sayfa, 4 parça (tamamlandı, oyunda)

Dosya adı: `harita/ok-dokulari.webp`. Kodla çizilen yürüyüş ve saldırı oklarının içine desen olarak
döşenir (yol boyunca bükülmez, tekrar eder); seçili sayacın çerçevesi 9 dilim olarak kullanılır.

> One image, 1536×1024 on a solid pure magenta (#FF00FF) background with 48 px gutters, four parts,
> flat front view, no text. (1) Top left, 512×128: a SEAMLESS horizontally tileable strip of glossy
> orange enamel with fine diagonal brush grain and a soft highlight along the top edge (HOI4 march
> arrow fill). (2) Top right, 512×128: the same strip in deep red enamel (attack arrow fill).
> (3) Bottom left, 256×256: a square frame for a selected unit counter, a thin polished brass border
> with a soft warm golden glow on the outside and an EMPTY transparent-looking dark centre, corners
> slightly rounded. (4) Bottom right, 256×256: a large solid arrowhead in the same orange enamel with
> a brass rim, pointing right.

## 20-22. Gösterge kartı ikonları, ultra gerçekçi: 3 sayfa × 8 madalyon (tamamlandı, oyunda: assets/icons/kpi-real)

Kerem 2026-11-20: "buradaki ikonların ultrarealistik versiyonları gerekli". Ekran kartlarındaki ve
üst çubuktaki 22 ikonun (sekiz ayrı setten, alçı/boya karışık) yerine tek üslupta gerçek nesne
fotoğrafı. Literacy'nin iki ikonu (okul, toplum) tek oldu; Army draws ve Officers ikonsuzdu, eklendi.
Dosyalar `arayuz/gosterge-gercek-1.webp`, `-2`, `-3`; dilim `scripts/art/slice-sheets.py gosterge-gercek`
→ `assets/icons/kpi-real/`. Sıra soldan sağa, üst satır önce.

### 20. Sayfa 1: üst çubuk ve halk

> One image, 1536×1024, a strict 4x2 grid of 8 separate round medallions on a solid pure magenta
> (#FF00FF) background with 48 px magenta gutters; nothing touches the edges. ULTRA-REALISTIC product
> photography: each medallion is a real physical object, a thick polished aged-brass bezel ring
> with fine knurling around a deep dark-slate enamel disc, and ON the disc a real miniature object in
> its true materials (steel, leather, wood, wax, glass, cloth, paper) with natural colours, not gold.
> Studio light from the upper left, crisp micro detail, soft contact shadow on the enamel, shallow
> depth of field only on the bezel edge. The object fills about 70% of the disc and reads at 48 px.
> NO text, NO letters, NO numbers, NO people or faces, NO painted or cartoon look, NO flat icons.
> Row 1: (1) a heavy cast-iron factory gear wheel with a tiny brick smokestack rising behind it;
> (2) a deep red wax seal pressed with a crown, a torn ribbon under it; (3) a white marble Doric column
> fragment, upright; (4) a dented brass army bugle with a red-white cord and tassel.
> Row 2: (5) a tarnished dark iron crown with one cracked red jewel; (6) a battered steel infantry helmet
> with a blood-stained bandage tied around it; (7) three small bronze figurines of a working family,
> father, mother and child (figurines, no faces detailed); (8) a pair of worn brown leather army boots
> with puttees.

### 21. Sayfa 2: ekonomi

> One image, 1536×1024, a strict 4x2 grid of 8 separate round medallions on a solid pure magenta
> (#FF00FF) background with 48 px magenta gutters; nothing touches the edges. ULTRA-REALISTIC product
> photography: each medallion is a real physical object, a thick polished aged-brass bezel ring
> with fine knurling around a deep dark-slate enamel disc, and ON the disc a real miniature object in
> its true materials (steel, leather, wood, wax, glass, cloth, paper) with natural colours, not gold.
> Studio light from the upper left, crisp micro detail, soft contact shadow on the enamel, shallow
> depth of field only on the bezel edge. The object fills about 70% of the disc and reads at 48 px.
> NO text, NO letters, NO numbers, NO people or faces, NO painted or cartoon look, NO flat icons.
> Row 1: (1) a brass surveyor's theodolite on a small wooden tripod; (2) a miniature red-brick factory
> with two smoking chimneys and saw-tooth roof; (3) a round loaf of bread beside a small milk can and a
> tin of preserves; (4) a wooden shipping crate with rope handles and a red customs stamp.
> Row 2: (5) a stack of paper invoices held by a brass bulldog clip, a rubber stamp on top; (6) an open
> black iron strongbox full of gold coins; (7) a canvas supply sack leaning on a wooden ammunition
> crate; (8) a school slate in a wooden frame with a stick of chalk on an open book.

### 22. Sayfa 3: ordu, devlet, diplomasi

> One image, 1536×1024, a strict 4x2 grid of 8 separate round medallions on a solid pure magenta
> (#FF00FF) background with 48 px magenta gutters; nothing touches the edges. ULTRA-REALISTIC product
> photography: each medallion is a real physical object, a thick polished aged-brass bezel ring
> with fine knurling around a deep dark-slate enamel disc, and ON the disc a real miniature object in
> its true materials (steel, leather, wood, wax, glass, cloth, paper) with natural colours, not gold.
> Studio light from the upper left, crisp micro detail, soft contact shadow on the enamel, shallow
> depth of field only on the bezel edge. The object fills about 70% of the disc and reads at 48 px.
> NO text, NO letters, NO numbers, NO people or faces, NO painted or cartoon look, NO flat icons.
> Row 1: (1) a steel Adrian infantry helmet with a small brass badge; (2) three embroidered folk sashes
> in different colours, rolled side by side; (3) a citizenship certificate, folded parchment with a red
> ribbon and wax seal; (4) a burning tar torch with real flame.
> Row 2: (5) a glass laboratory flask with green liquid beside a small brass microscope; (6) two steel
> gauntlets clasping each other in a handshake; (7) an open wooden rack of four bolt-action rifles;
> (8) an officer's peaked cap with a polished brass insignia and leather visor.

## 23. Saat bloğu, ultra gerçekçi: 1 sayfa, 6 parça

Kerem 2026-11-20: "sağ üstteki saat yerini de ChatGPT'ye yaptıralım, ultrarealistik". Üst çubuğun
sağındaki takvim yaprağı + telgraf kadranı + oynat düğmesi. Ay, gün, yıl ve hız rakamları KODLA
yazılır (dil ve tarih değişir): resimlerde yazı YOK. İbreyi CSS döndürür, ayrı parça olmalı.
Dosya: `arayuz/saat-blogu.webp`; dilim `assets/ui/clock/`.

> One image, 1536×1024, six separate parts on a solid pure magenta (#FF00FF) background with 48 px
> magenta gutters, nothing touching the edges. ULTRA-REALISTIC product photography of a 1910s
> government office desk instrument set, aged brass, dark walnut and ivory enamel, studio light from
> the upper left, crisp micro detail. ABSOLUTELY NO text, letters, numbers or month names anywhere.
> (1) Top row, wide: a long horizontal backing plate 640×170, dark walnut with a bevelled polished
> brass frame and four small brass screws, empty centre (the instruments sit on it).
> (2) A tear-off desk calendar block 150×170 in a small brass holder: blank cream paper page with an
> empty dark red header band at the top, the paper slightly curled, no printing.
> (3) A half-round engine-order telegraph dial face 300×170: ivory enamel semicircle with five
> evenly spaced short black tick marks along the arc and a brass rim, blank (no numerals), pivot
> boss at the bottom centre.
> (4) Bottom row: a single slim blued-steel telegraph needle 30×150 pointing straight up, with a round
> brass pivot at its lower end, on its own.
> (5) A round domed brass push button 120×120 with a raised PLAY triangle cast into it.
> (6) The same push button 120×120 with two raised PAUSE bars cast into it.


## 24-25. Çerçeve armaları ve süsleri, ultra gerçekçi: 2 sayfa × 6 parça (tamamlandı, oyunda)

Oyundaki set CİLALI bronzdur (`arayuz/arma-1-cilali.webp`, `arma-2-cilali.webp`; Kerem 2026-11-23:
"polishlenmiş armalar eskisinden daha iyi"); ilk parlak set `assets/ui/crest/v1/` altında saklı.
Bağlandı (hud.css "ÇERÇEVE ARMALARI"): minimap ve olay kartı kartal, savaş kutusu kılıç, donanma
paneli çapa, olay kartı başlığı ayraç, yönetim penceresi dört köşe süsü (corner + aynadaki üç
kopya). Henüz kullanılmayan: wheat, shield, gear, finial, keystone, pendant, wings.

Kerem 2026-11-23: "arayüz karelerinin üstünde kartal olur, yanlara doğru süsler olur, ya da başak
bir simge olur yanlara kanat açar; süsleyelim etrafı". Ekran penceresinin üst ortasına oturan arma
(ekranın konusuna göre), modal ve olay kartlarının tepesi, çerçeve köşeleri, başlık ayraçları.
Hepsi düz önden, simetrik; ölçek CSS'te küçülür (ekranda ~40-60 px boy), kaynak büyük olmalı.
Renk pirinçtir: parti tonu (ui/partyTint.js) üstüne CSS ile biner, resimde renkli emaye yok.
Dosyalar: `arayuz/arma-1.webp`, `arayuz/arma-2.webp`; dilim `assets/ui/crest/`.
Dilimden sonra saydam kenar kırpılır (finish_arrows gibi), kare tuval kalmaz.

slice-sheets.py satırları:
    ('arayuz/arma-1.webp','assets/ui/crest','2x3',720,'eagle,wheat,shield,gear,sabres,anchor'),
    ('arayuz/arma-2.webp','assets/ui/crest','2x3',720,'corner,divider,finial,keystone,pendant,wings'),

### 24. Sayfa 1: konu armaları (kanatlı, yanlara açılan)

> One image, 1536×1024, six separate ornaments in a 2-column × 3-row grid on a solid pure magenta
> (#FF00FF) background, 48 px magenta gutters, nothing touching the edges or each other.
> ULTRA-REALISTIC studio product photography of cast architectural ornaments from a 1910s ministry
> building: aged polished brass with dark bronze patina in the recesses, crisp cast relief, fine
> chasing marks, warm studio light from the upper left, sharp focus. Every ornament is PERFECTLY
> FRONT-ON, bilaterally symmetric, wide and low (about 3:1), with a flat bottom edge so it can sit on
> top of a frame. ABSOLUTELY NO text, letters, numbers, ribbons with writing, flags or real-country
> coats of arms. No drop shadow on the background, no magenta reflections on the metal.
> (1) A single-headed eagle with wings spread wide and flat to both sides, head turned left, perched
> on a short moulded plinth, long feathered wing tips sweeping outward.
> (2) A tied wheat sheaf in the centre with a pair of feathered wings opening to both sides and small
> laurel sprigs at the base.
> (3) A blank heraldic shield under a simple closed crown, flanked by curling acanthus scrolls that
> run out to both sides.
> (4) A toothed industrial gear wheel in the centre with a pair of wings opening to both sides
> (winged wheel of industry), plain hub, no tools or political symbols.
> (5) Two crossed cavalry sabres behind a laurel wreath, with a pair of wings opening to both sides.
> (6) A ship's anchor with a coiled rope in the centre, flanked by curling wave scrolls and small
> wings running out to both sides.

### 25. Sayfa 2: çerçeve süsleri

> One image, 1536×1024, six separate ornaments in a 2-column × 3-row grid on a solid pure magenta
> (#FF00FF) background, 48 px magenta gutters, nothing touching the edges or each other.
> Same material and light as a matching set: ULTRA-REALISTIC cast aged brass with dark bronze patina,
> crisp relief, warm studio light from the upper left, PERFECTLY FRONT-ON, no perspective.
> ABSOLUTELY NO text, letters or numbers. No drop shadow on the background, no magenta reflections.
> (1) A corner bracket for the TOP-LEFT corner of a rectangular frame: an L-shaped acanthus leaf
> ornament, about 220×220, both arms tapering to a thin point, a small rosette at the corner.
> (2) A long thin horizontal divider about 640×70: a slim moulded bar that tapers to fine points at
> both ends, with a small round rosette in the exact centre and tiny leaf scrolls either side of it.
> (3) A title bar end cap for the LEFT end of a header, about 120×120: a curling scroll volute with a
> small acorn finial, flat on its right side so it butts against the bar.
> (4) A keystone medallion about 200×200: a round brass boss with a raised rim and an EMPTY, flat,
> slightly recessed centre (an icon is placed there by code), small leaf scrolls at left and right.
> (5) A hanging pendant ornament about 200×140 for the bottom centre of a frame: a small downward
> pointing drop with acanthus leaves, flat top edge.
> (6) A pair of feathered wings only, spread wide and flat, about 600×170, with an EMPTY gap in the
> centre (an emblem is placed between them by code).

## 26-28. Codex ile üretilenler (2026-11-25, tamamlandı, oyunda)

Kerem 2026-11-25: "ChatGPT Codex gpt-6.2-sol yüksek ayarına bağlan, arayüzleri kodla yapmaktan çıkar,
etrafı diz". Sayfaları Codex CLI üretti (istem kalıbı: "Use your image generation tool to create ONE
image ..., save it as sheet.png"). Dilim `scripts/art/slice-sheets.py` NATIVE (kendi çözünürlüğünde,
zemine uzaklıktan alfa; ikon dilimleyicisi parçaları ikon boyuna büyütüyordu).

- §26 `arayuz/panel-parcalari.webp` (macenta): yüzer bilgi paneli 9 dilimi (köşe süslü pirinç kenar,
  `assets/ui/skin/bilgi-cerceve.webp` + vurgu eşleri), bilgi satırı levhası, camlı gösterge kanalı,
  tırtıllı pasta halkası, kademe lambası boş/yanan. Bağlar skin.css §15.
- §27 `arayuz/bos-durum-gravur.webp` (siyah, 3x2): boş durum çelik gravürleri (barış, defter, liman
  zinciri, anlaşma, talim davulu, cep saati) → `assets/ui/vignette/`, `data-vig`.
- §28 `arayuz/diplomasi-gravur.webp` (siyah, 3x2): çapraz sancak, küre, mühürlü antlaşma destesi,
  pusula gülü, pergel, mühürlü mektup → diplomasi masasının kartları ve harita pusulası.
- `arayuz/parsomen.webp`: düz atlas parşömeni (yazısız) → `assets/ui/paper/parsomen.webp`
  (doygunluk %55, parlaklık %86), diplomatik durum levhasının kâğıdı.
- Diplomasi ekranı konsepti (Codex, mevcut ekran görüntüsü + stil referansıyla): solda ulus defteri,
  sağda parşömen levha (biz + komşular, ilişki çizgileri, sınır baskısı oku) ve üç kısa kart, altta
  seçili ulusun şeridi (lider, ilişki, dosyanın eylem kutuları). Uygulama `ui/diplomacyScreen.js`
  + `ui/dipSituation.js`, düzen `src/diplomacy.css` "MASA".

## 29. Harita ikonları Blender'da (2026-11-28; Kerem: "arayüzdeki yapay zekalığı söküp atmamız gerekli, gerekirse ikonları 3d blenderde yap")

Bu sayfa İSTEM DEĞİLDİR: ikonlar `scripts/art/bake_icons.py` ile Blender'da prosedürel modellenip
pişer (`python scripts/art/bake_icons.py [ad...]`, Blender 5.3 başsız). ChatGPT/Codex sayfalarının
kusuru: her ikonda ayrı ışık ve ayrı pirinç, defne çelenkli madalyonlar 26 px'te çamur, şehir
levhasının çatıları 16 px'te leke, kuşatma zinciri çelenk gibi, iğneler parlak plastik. Yeni dil: tek
malzeme seti (eskitilmiş pirinç, koyu emaye, iğne/ok için tek renk emaye), tek ışık (sol üst anahtar +
sağ alt gölgesiz dolgu), dik ortografik kamera, saydam zemin, iki kat çözünürlük sonra küçültme.

- `map-marks`: province (dört yüzlü baklava), capital (yıldız), city (kule + iki çatı), port (çapa),
  encircled (sekiz halkalı açık zincir), rally (çatal sancak), reorg (çelik kum saati), retreat
  (kehribar çift şerit; eskiden sayacın yanına tuvalle "Z" ve "«" yazılıyordu).
- `war-map`: attack, defend, goal, shell (çelenksiz levha), pin-green/amber/red/grey (oyuk ölçüsü
  renderer `PIN_ART`; çerçeve değişirse yeniden ölç).
- `arrows`: betikte var ama varsayılan sette DEĞİL (adıyla istenir): düz emaye şerit fırça dokulu
  eski şeritten daha "Paint" durdu, oklar 19. sayfadan kalır.
- `scripts/art/slice-sheets.py` BAKED kümesi bu dosyaların üzerine eski sayfalardan yazmaz.
- Önce/sonra: `node scripts/ui/hx.mjs --plan scripts/ui/map-icons.plan.mjs` (oyunun çizim yolundan galeri).

## 31. Saat, fotoğraf gerçekliğinde (2026-11-29, tamamlandı, oyunda)

Kerem Blender'da pişen döner sayaç saat için "hiç beğenmedim uyumsuz" dedi (düz, soluk sarı pirinç;
yanındaki kriz küresi fotoğraf gerçekliğinde) ve "konseptteki gibi fotogerçekçi"yi seçti. İki Codex
sayfası, konsept B (`ekran-goruntuleri/konsept/saat-secenekleri.png` orta şerit) `-i` referansıyla:
- `arayuz/saat-foto-taban.webp`: tek satır levha; üç döner kart penceresi (kartlar boş, menteşe
  çizgili), etiket yarığı, beş boş kol yuvası, boş şalter yuvası, iki boş düğme yuvası.
- `arayuz/saat-foto-parca.webp` (3x2): kol yukarı/aşağı, şalter yukarı/aşağı, + ve − düğmesi.
Dilim NATIVE → `assets/ui/clock3`; yerleşim (hud.css "DÖNER SAYAÇ") levha resminin 1020×201
ölçüsünden oranlanır. Sınama `scripts/ui/clock.plan.mjs`.

## 32. Dünya krizleri küresi (2026-11-28, Codex gpt-6.2-sol, tamamlandı, oyunda)

- `arayuz/kriz-kure.webp` (macenta, tek satır dört UZUN sütun): ultra gerçekçi antika yer küresi,
  pirinç meridyen halkası; sakin → için için yanan → yanan → alevler içinde. Kerem: "dünya ikonunda
  kesik var ve aşırı realistik olacak": 2×2 ızgarada duman hücre kenarında kesiliyordu, uzun sütun
  dumana yer bırakır. Dilim `scripts/art/crisis-globe.py` → `assets/ui/crisis/globe-0..3.webp`
  (dört kademe aynı kutuyla kesilir, küre her resimde aynı yerde; yarı saydam duman nötr gri
  ayrıştırılır, macenta sızıntısı mor bırakıyordu). Bağlar `src/crises.css` (`.crisis-globe`).

## 33. Saat, kanatlı küre (2026-12-02, Codex gpt-6.2-sol, tamamlandı, oyunda)

Kerem eski saat için "bok gibi, minnacık, tıklayamıyorum" dedi ve konsept C'yi seçti. Üç sayfa:
- `arayuz/saat4-levha.webp`: simetrik koyu çelik kanat levhası, ortada boş küre yuvası.
- `arayuz/saat4-tus.webp`: altı yuvarlak daktilo tuşu (duraklat, oynat, 1-5), sönük ve yanık.
- `arayuz/saat4-kure.webp`: dört kademe küre (sakin → alevler içinde), §32 ile aynı düzen.
Dilim `scripts/art/clock4.py` → `assets/ui/clock4` (ölçünün 3 katı). Sınama `scripts/ui/clock.plan.mjs`.

## 34. Düğme gövdeleri ve küçük denetimler Blender'da (2026-12-02)

İstem DEĞİLDİR. `scripts/art/bake_buttons.py` düğme 9 dilimlerini (bronz halka, camlı emaye yüz,
üstüne eski çizik dokusu), `scripts/art/bake_controls.py` AUTO şalterini, dört partinin meclis
koltuğunu ve devletin rotası levhasını pişirir. Işık aynıdır (üst-sol güneş).
