# HexWar

Hex tabanlı, prosedürel dünya üreten, **PC için** (masaüstü tarayıcı, fare ve
klavye) gerçek zamanlı strateji oyunu prototipi. Bağımlılık yok: saf ES
modülleri ve Canvas2D; derleme adımı gerekmez. Dokunmatik girdi çalışır ama
tasarım hedefi değildir (bkz. CLAUDE.md).

## Çalıştırma

**Oyuncu için (Windows):** kök klasördeki `Imperial Eye.cmd` dosyasına çift
tıkla. Yerel sunucuyu görünmez başlatır, oyunu adres çubuğu olmayan tam ekran
bir Edge (yoksa Chrome) penceresinde açar; pencere kapanınca sunucu da kapanır.
Node.js kurulu olmalı. Tarayıcı modülleri `file://` üzerinden yüklemediği için
`index.html`e doğrudan çift tıklamak çalışmaz. Başlatıcının penceresi kendi
tarayıcı profilini kullanır (`%LOCALAPPDATA%\ImperialEye`); başka bir
pencerede oynanan kampanyayı taşımak için eski pencerede **Settings → Export
save**, başlatıcının penceresinde **Settings → Import save**.

**Geliştirici için:**

```bash
npm run dev
```

Ardından `http://localhost:5173` adresini aç. Belirli bir dünyayı paylaşmak için
seed'i URL'ye ekle: `http://localhost:5173/?seed=TNGZT4`.

Ekonomi denge simülasyonu:

```bash
npm run diagnose:economy -- 30 VERIFY
npm run diagnose:system -- VERIFY 250
npm run diagnose:policy
npm run diagnose:military
```

## Kontroller

| Hareket | Mobil | Masaüstü |
| --- | --- | --- |
| Kaydır | tek parmak sürükle | orta tuş sürükle · `WASD` / ok tuşları |
| Yakınlaş | iki parmak pinch | fare tekerleği |
| Seç | dokun | sol tık |
| Çoklu seç | basılı tut + sürükle | sol tuş basılı + sürükle (kutu seçimi) |
| Yürüt | seç, sonra hedefe dokun | sağ tık |
| Seçimi bırak | boş yere dokun | boş yere sol tık · `Esc` |
| Cephe yönet | general + hedef + Offensive | general + hedef + Offensive |
| Seçime ekle / çıkar | — | `Shift`+tık · `Ctrl`+tık (kutu seçimde de) |
| Bütün ordu | — | tümene çift tık (generalinin bütün tümenleri) |
| Kontrol grubu | — | `Ctrl`+`1-9` kaydet · `1-9` çağır · iki kez bas: kamera gider |
| Bekle / Dur / Taarruz | kart düğmeleri | `H` bekle · `X` dur · `O` seçili generalin taarruzu |
| Zaman | duraklat, 1×, 2×, 4×, 8× | `boşluk` duraklat · `+` / `−` hız |

Giriş HOI4 semantiğindedir: **sol tuş seçer, sağ tuş yürütür**. Sol tuş sürükleme
masaüstünde klasör seçer gibi kutu seçimi yapar, bu yüzden kamera orta tuş ve
`WASD`/ok tuşlarıyla gezer. Sağ tuşu tıklamak ya da sürükleyip bırakmak seçili
tümenleri hedef province'e yürütür; birden çok tümen seçiliyse hedefler çevreye
yayılır, hepsi tek province'e tıkışmaz.

Savaş haritası: bütün generallerin **cephesi** görünür (taarruzdaki kırmızı, bekleyen mavi; seçili general dolgulu), her cephede generalin baş harfi ve planlama yayı. Seçiliyken fareyi düşmanın üstüne getirmek **saldırı oranını** muharebenin kendi terazisiyle gösterir (yeşil = generalin duruş eşiğinin üstü). Haritada bir orduya tıklamak generalini etkin yapar; general kartında ATK/HOLD ve planlama çubuğu, ordu panelinin tümen listesinde yürüyüşün kalan haftası durur. Listede satıra tıklamak yalnız o tümeni seçer, `Shift`+tık seçimden çıkarır.

Oyun haftalık adımlarla gerçek zamanlı akar. Saat penceresi sağ üsttedir; boşluk
tuşu duraklatır ve duraklatmadan önceki hızı hatırlar, `+`/`−` kademe değiştirir.
Yeni oyun ve yüklenen kayıt duraklatılmış başlar. Savaş, kriz ve açlık gibi
sonucu olan olaylar saati kendileri durdurur; tarihin altındaki "Paused" rozeti
sebebini yazar.

Yeni dünya kurulunca sağda **ülke seçim paneli** açılır: haritada bir ülkeye
tıklamak ya da listeden seçmek kartı o ülkeye çevirir (sıra, hammadde, sanayi,
komşuların gücü, dikkat satırları); "Play as" oyuncu ulusunu değiştirir. Saat
akmaya başlarsa kartta duran ülke seçilmiş sayılır.

Ekran yerleşimi Vic2 düzenindedir: seçili province penceresi **sol altta**, saat
**sağ üstte**, harita kipleri **sağ altta**, komutan kartları ikisinin arasında
**orta altta**. Dar ekranda panel genişler ve kipler onun üstüne çıkar.

Üst çubuk üç bölgedir ve tek eksene oturur: solda künye (dalgalanan bayrak +
ülke adı + tek satır özet), **ortada oyunun bütün ekonomisi** (altın ve haftalık
akış, Siyasi Güç, istikrar, savaş desteği, şöhret, nüfus, ordu, insan gücü,
IC ve altı kaynağın karşılanma çipi), sağda tarih, saat durumu ve hız kanalı. Sekme künyeleri de ortalanır ve pencere genişledikçe büyür.

Harita kipleri HOI4 düzenindedir: iki önemli görünüm **büyük düğme** — **Army**
(siyasi harita: tümenler, cepheler, muharebeler) ve **Navy** (denizler, `M`) —
geri kalanlar yanlarında küçük ızgara: coğrafya (arazi, coğrafya, kültür, kaynak,
nüfus), **veri** ve katmanlar. Hava gücü sistemi yok; Air düğmesi o gelince
eklenir. Veri kipleri simülasyondan boyanır ve her hafta tazelenir:

| Kip | Ne gösterir |
| --- | --- |
| Diplomacy | Bakılan ülkenin gözünden savaş, ültimatom, ittifak, ateşkes, rakip; başkasıyla savaşanlar ayrı ton, işgal edilen topraklar taralı. Haritada bir ülkeye tıklamak bakış açısını ona çevirir. |
| Unrest | Küme başına huzursuzluk (0–10); 6'nın üstü ulusal hareketi besler. |
| Industry | Küme başına fabrika kademesi — bütün ülkeler, sanayi kalpleri. |
| Infamy | Ülkelerin şöhreti; koalisyon eşiğine (22) yaklaşan kızarır. |
| Seas (M) | Deniz bölgeleri hâkimiyet rengiyle (yeşil bizim, kırmızı düşman, kehribar çekişmeli), bölge adları, filoların bayraklı işaretleri ve son muharebeler; solda donanma paneli açılır (bkz. Donanma). |

Arayüz hareketleri (ekran/panel açılış-kapanışı, sekme ışığı, bayrak dalgası)
**Settings → Interface animations** anahtarındadır; varsayılan açık. Sistemin
"hareketi azalt" ayarına bağlı değildir — Windows animasyonları kapalı bir
makinede oyunun kendi hareketleri yine oynar.

## Ana sistemler

### Oyunun amacı: kampanya sonu puanı ve ulusal hedef

Oyun 1 Ocak 1900'de başlar, bir tur bir haftadır ve **1945'in son haftasında
biter** (2401 hafta; dönem `calendar.js`'teki iki yıldır). Erken zafer yoktur:
kazanan, son turda en yüksek puana sahip ülkedir. 1900 dünyası kademeye göre
kurulur (`era.js`): sanayileşmiş çekirdek, yarı sanayi ve tarım ülkesi
arasındaki makas, 1836 dünyasının başsız 64 yılda vardığı 1900 halinden
ölçülmüştür; mutlak düzey onun yarısıdır (sanayi ülkesinde bina yuvalarının
~%56'sı, tarım ülkesinde ~%44'ü dolu başlar). Sanayileşme oyunun işidir.
Puan dört eksenden gelir (`hegemony.js`): **sanayi** (IC × 4), **nüfus**
(milyon × 3), **çekirdek province** (× 1) ve **prestij** (kazanılan savaş,
gündem, Büyük X). Her ülke kuruluşta bir **ulusal hedef** alır — bölünmüş
halk için *Birleşmiş Ulus*, çok uluslu devlet için *İmparatorluğu Koru*,
diğerleri için *Sanayi Devi* — tutarsa 80-100 puan bonus: küçük ülke de kendi
hikâyesini kazanabilir. Tasarımın bütünü: [TASARIM.md](TASARIM.md).

### Savaş ve barış masası

Aktif savaşlar üst menünün altında kırmızı parlayan kutucuklar olarak durur;
üzerlerinde anlık **warscore** yazar. Tıklamak barış masasını açar ve harita bir
seçim yüzeyine döner (Construction ekranıyla aynı kalıp): karşı tarafın toprağı
kırmızı, istediklerin yeşil, verdiklerin turuncu.

Her province'in bir bedeli vardır (nüfus + gelişmişlik + şehir primi) ve toplam
talep warscore'unu aşamaz. Başkent state'i masaya gelmez: barış devlet silmez,
küçük devlet küçülür ya da vasal olur. Warscore işgal ettiğin toprak, kaybettiğin toprak ve
askerî üstünlükten hesaplanır; işgal payı en ağır kalemdir.

Victoria'da olduğu gibi savaşlar ülke yutmaz, sınır düzeltir: **bir anlaşmada en
çok altı province** el değiştirir. Toprak dışı talepler de vardır ve hepsinin
gerçek bir oyun etkisi bulunur:

| Talep | Etkisi |
| --- | --- |
| Savaş tazminatı | Beş yıl boyunca gelirinin bir payı sana akar |
| Askersizleştirme | Dört yıl yeni tümen kuramaz |
| Kaynak imtiyazı | Yatak üretiminin (kömür, demir, kereste, at, güherçile) beşte biri altı yıl sana akar |
| Azınlıkları serbest bırak | Yabancı kültürlü province'leri bağımsızlaşır |
| Vassallaştırma | Kalıcı barış ve gelirinden haraç (yalnız çok zayıf ülkeye) |

Kaybeden taraf da masaya toprak koyarak anlaşmanın bedelini düşürebilir.

### Ekonomi: altın, sekiz kaynak, sanayi

Uluslar Çağı ekonomisi üç sayaç ve sekiz kaynaktır; sınıf, mal sepeti ve fiyat
zinciri yoktur (TASARIM.md §1-§8, `src/game/econ/`).

- **Altın** province vergisinden (nüfus × kalkınma × statü × vergi yasası ×
  istikrar) ve ihracattan gelir; ordu/donanma bakımı, bina bakımı, eğitim,
  ithalat ve faize gider. Yarım yıllık gelirden fazlası kasada yatarsa
  **enflasyon** fazlanın haftada %0.5'ini eritir: biriktirmek değil
  harcamak ödüllenir. Eksiye düşen hazine otomatik borçlanır; borç tavanı
  aşılırsa **iflas**: borç silinir, 52 hafta kredi yok, istikrar −20, ordu
  yarı hızda toplanır.
- **Sekiz kaynak** akıştır, stok yoktur. **Her province bir kaynak
  çıkarır** (gıda ambarı, kömür, demir, kereste, at, güherçile); gıda ayrıca
  her province'te topraktan gelir. Bazı province'lerde **petrol** ya da
  **kauçuk** lekesi yatar: 1836'da alıcısı yoktur, sanayi ve ordu
  teknolojileri yayıldıkça değerlenir (bonus, kaynak karşılandığı oranda).
  Fazla, ticaret yasasının izin verdiği payda satılır; açık altın yettiği
  sürece kendiliğinden alınır. Dünya fiyatı `taban × (dünya ihtiyacı ÷ dünya
  üretimi)^1.5`. Ambargo, abluka (düşmanın kıyının denizindeki hâkimiyeti,
  bkz. Donanma) ve bağımlılık uyarısı ikili akıştan gelir.
- **Sanayi (IC)** fabrika kademesinden gelir; kömür, istikrar, askerlik
  yasası ve teknoloji çarpar. **Ekonomi yasası** IC'nin ne kadarının orduya
  gideceğini söyler: sivil pay halkın **tüketim malıdır** (eksikse istikrar
  düşer, fazlası vergiyi artırır; beklenti her on yılda büyür), askerî pay
  **üretim hatlarına** (tüfek, top, gemi; teknolojiyle tank ve uçak) dağılır ve teçhizat stoğunu
  doldurur. Her hattın önceliği Auto (ordunun eksiğine göre) ya da elle
  Off/Low/Normal/High'dır; elle seçileni otomasyon ezmez. Teçhizat eksikken
  de alay eğitilir ve eksik oranında düşük güçle çıkar, takviye tamamlar.

### Nüfus, insan gücü, okuryazarlık

Province tek poptur: nüfus, kalkınma, binalar, uyum ve huzursuzluk. Nüfus
gıda, tüketim malı, istikrar ve barışla büyür; gıda %70'in altına inerse
kıtlıkta erir; ölen asker nüfustan düşer (savaş kaybının üçte biri ölür,
kalanı yaralı ve esir olarak evine döner). **İnsan gücü** askerlik yasasının
oranıdır (Gönüllü %3 · Sınırlı %6 · Yaygın %10 · Topyekûn %16), kışla,
vatandaşlık yasası ve uyumla çarpılır. **Okuryazarlık** ulusaldır; eğitim
yasası ve üniversiteyle bir nesilde hedefe yaklaşır, araştırmayı ve kalkınma
tavanını büyütür.

**Seferberliğin bedeli:** silah altındaki çalışmaz — state'in vergisi, gıdası,
madeni ve el tezgâhı asker/nüfus oranında düşer (state kartında "Under arms").

**State focus** (Victoria 2'nin ulusal odağı): kendi state'ine tıkla, kartta beş
madalyon — Production (çıktı +%25), Taxation (vergi +%30), Recruitment (insan
gücü +%30), Integration (uyum iki kat hızlı, tavan +15, huzursuzluk −1),
Assimilation (yılda nüfusun %2'si, tam okuryazarlıkta %4'ü ana kültüre geçer;
ana yurtta da işler, huzursuzlukla yavaşlar). Yuva: 1 + okuryazarlığın her
%25'i. Tooltip getiriyi oyunun formülüyle söyler (`src/game/stateFocus.js`);
Government AUTO boş yuvayı doldurur, senin koyduğuna dokunmaz.

### Ordu yığınları ve province muharebeleri

Haritadaki tümenler birkaç alaydan oluşur. Aynı province'te dört dost tümen yan
yana durabilir; birbirleriyle birleşmezler. Düşmanla temas province'e bağlı tek
bir muharebe açar: karedeki bütün savunanlar ve oraya saldıran takviyeler aynı
savaşa katılır. Arazi, kale ve siper savunanı güçlendirir; **nehir aşarak**
saldıran −%25 alır (hexler arası kenar nehirse); **barut** (güherçile)
kıtlığı gücü %30'a kadar, **at** kıtlığı süvari ve topçuyu %40'a kadar düşürür.
Düşman topraklarında kendi kontrolünden yedi hexten uzak tümen haftada güç
kaybeder (ikmal yıpranması). Asker sayısı ve moral 20 raunda kadar haftalar
boyunca aşınır. Morali kırılan taraf
iki province gerideki baskısı düşük bir hatta çekilir ve dört hafta toparlanır.
Kazanan province'i işgal eder ama ikmal kurmadan yeni taarruza geçemez.

**Muharebe penceresi:** haritadaki muharebe künyesine (ya da muharebe
bildirimine) tıkla. İki taraf bayrak ve generalleriyle, güç oranı, ortalama
moral/güç, tümenlerin moral ve güç çubukları, çarpan dökümü (arazi ve
tahkimat, nehir, plan, komutan, doktrin, barut, at, destek kolu, kuşatma) ve
"kimin hattı kaç haftada kırılır" tahmini — hepsi motorun kendi formülünden.
Muharebe bitince sonuç yazılır ve haritada bir an VICTORY / DEFEAT belirir.

**Cephe hattı:** her generalin kendi sektörü vardır (aynı sınırı tutanlar onu
tümen sayısı oranında bölüşür). Harita sektörün düşmana bakan kenarını
sınırın üstünde kalın, dişli bir çizgiyle çizer — taarruzda kırmızı ve iri
dişli, beklemede mavi — ve hiçbir generalin tutmadığı düşman sınırını kesik
kırmızıyla işaretler (boş cephe). Sayaçlarda siper kademesi (1-3 çizgi),
geri çekilme («) ve toparlanma (Z) görünür; bir yığının üstüne gelmek
tümenlerin künyesini açar (düşmanınki dahil). Savaş çiplerinin altındaki
**muharebe şeridi** süren bütün muharebeleri bizim açımızdan güç oranıyla
sıralar (önce tehlikede olanlar); çipe tık muharebe penceresini açar.
Barış masasında **Best deal** savaş puanını YZ'nin kuralıyla doldurur;
masa, puanın izin verdiği state sayısını yazar. Diplomasi ekranı: savaş
çubuğundaki **Diplomacy** ya da `P`.

**Kuşatma:** cephedeki tümenin çekilecek kendi toprağı kalmazsa cebe düşer:
gücü −%25, yenilirse teslim olur. Harita cepleri halkayla işaretler (bizimki
kırmızı ENCIRCLED, düşmanınki altın POCKET); yeni cep ve teslimler tek
bildirimle duyurulur ("4 tümen, 120 bin kişi teslim oldu"). Düşman toprağına
yürüyen tümenlerimiz kalın kırmızı **taarruz oklarıyla** çizilir.

### Seçim ve komuta arayüzü

Tümen seçilince sol alttaki pencere **ordu paneline** döner (`src/ui/armyPanel.js`),
tek bir panel: başlıkta kaç tümen ve bileşimi, dört gösterge (asker, güç, düzen,
yürüyen), **tümen listesi** (her satırda harita sayacı, kol, bulunduğu state, güç
ve düzen çubukları, durum rozeti: hafta / Ready / Battle / Retreat / Auto / Hold),
**komutan** (portre, yıldız, özellik; Change / Release), **cephe** (sektör,
planlama, Offensive) ve **emirler** (Auto / Hold `H` / Stop `X`, tek tümende
Disband). Liste panelin esneyen tek parçasıdır; panel sekme çubuğunun altına dek
boy alır. Tek tümen seçiliyken liste yerine durumu başlıkta yazar. Satıra
tıklamak yalnız o tümeni seçer, `Shift`+tık seçimden çıkarır. Eskiden liste sol
üstte ayrı bir panel, ayrıntı sol altta yalnız ilk tümendi; ikisi birbirini
sıkıştırıyordu (1600×900'de 9 tümenden 2 satır).

**Komutan kartları ekranın orta altında her zaman durur** (HOI4 ordu çubuğu):
her kara generali için dikey kart — üstte duruş (HOLD / ATK / RES = tümensiz
yedek) ve tümen sayısı, ortada madalyon portre, altta ad, yetenek yıldızları ve
planlama çubuğu — sonda **Assign** kartı. Karta **sol tık** o generalin bütün
tümenlerini seçer, **sağ tık** o an seçili tümenleri ona devreder — 10 tümenden
5'ini seçip başka bir generale sağ tıklamak onları o komutaya geçirir. **Assign**
seçimi listeden bir subaya bağlar. Kartlar sığmazsa 58 px'e dek daralır, satır
sarmaz (1280'de sekiz general + Assign tek satır).

Bir general seçiliyken kartların üstünde **hedef ülke**, **Offensive** ve
**duruş** (Careful / Balanced / Aggressive) araçları çıkar. Hedef, grubun hangi ülkeyle olan sınırı tutacağını;
duruş ise taarruz sıklığını ve kabul edilen güç riskini belirler. Hedef ülke
barıştayken de seçilebilir; tümenler savaş ilan etmeden o ülkenin sınırına dizilir.

### Komutanlar

Her ülke bir subay kadrosuyla başlar. Bir general tek tümene değil bir **ordu
grubuna** komuta eder; altındaki bütün tümenler onun bonuslarını alır ve bir
tümen aynı anda yalnız tek generalde olur. Yetenek (1–5) her kademede %6 güç
verir, nitelikler kendi alanlarında
ekler: saldırı/savunma doktrini, mühendis (arazi ve tahkimat bonusunu deler),
süvari/topçu uzmanı (yığındaki o kolun payı kadar), kurmay (cephe planını
hızlandırır), düzenbaz (muharebe zarının aralığını genişletir).

Generaller savaştıkça tecrübe kazanıp terfi eder. Altınla yeni subay yetiştirilir;
kadro büyüdükçe pahalanır.

### Cephe hatları ve muharebe planları

Cephe ayrı bir kare listesi değildir; **ülke ile hedef ülke arasındaki ilişki**dir.
Hat her hafta gerçek sınırdan türetilir. Oyuncu bir general seçip hedef ülkeyi
belirler; hedef boş bırakılırsa savaşta olunan bütün sınırlar birlikte tutulur.

Her tümenin kalıcı bir **mevkisi** vardır. Mevki hâlâ sınırdaysa tümen yerinde
kalır; sınırın başka bir ucundaki değişiklik bütün orduyu yeniden yürütmez.
Mevkisiz tümenler, dolu mevkilere hex mesafesi en büyük olan sınır karesine
yerleşir. Aynı karede en fazla dört tümen bulunur.

Tümenler mevzilerine oturdukça **planlama** birikir (kurmay generalle daha
hızlı); olgun plan taarruzda %25'e kadar muharebe bonusu verir. **Offensive**
açılınca soyut hat düşman toprağına itilmez: her tümen, önündeki uygun düşman
province'ine gerçek yürüyüş ya da saldırı emri alır. Province ele geçirilince
sınır ve dolayısıyla cephe kendiliğinden ilerler. Hedef seçimi dost kenarı çok,
düşman kenarı az olan province'leri tercih eder; tek karelik derin koridorlar
kanatlar ilerlemeden açılmaz. İlerledikçe hazırlık erir.

Cephe yalnız kimin nerede duracağını ve ne zaman ilerleyeceğini yönetir;
muharebenin kendisi hâlâ province muharebesidir. Ayrı bir soyut cephe gücü
havuzu yoktur, savaş sonucu haritadaki ordulardan çıkar.

### Askerî ekran ve eğitim kuyruğu

Military ekranı altı eşit göstergenin altında üç sütundur: solda **komuta**
(generaller, amiraller, seçili subayın çarpanları, toplu emir ve seferberlik),
ortada üç görünüm — **Build army** (kurulabilir kollar), **Who is drafted**
(kura) ve **Army stats** (ulusal askerî göstergeler) — sağda **eğitim
kuyruğu** ve teçhizat. Ordunun kol dağılımı, saha durumu ve haftalık takviyesi
Standing army kartının ipucundadır.

Alay artık düğmeye basılan hafta belirmez, **siparişe** dönüşür:

- Altın, teçhizat ve insan gücü sıraya girerken düşer: kışladaki adam
  havuzdan çıkmıştır, eğitimi biten alay "asker yok" diye beklemez. İptal,
  harcanmamış payı ve adamların hepsini geri verir.
- Depoda teçhizat yoksa sipariş yine verilir: eksik, üretim hattından
  geldikçe dolar; alay teçhizatı tamamlanana dek kışla yeri tutmadan bekler.
  Teçhizat: piyade 10 tüfek, süvari 6 tüfek, topçu 4 tüfek + 6 top, savaş
  gemisi 10 gemi, denizaltı 5 gemi, zırhlı 8 tank + 2 tüfek, hava 8 uçak.
- **Zırhlı** (Landships, 1916) ve **hava kolu** (Military Aviation, 1910)
  teknolojiyle açılır ve petrolle yürür: petrolsüz kol gücünün %60'ına dek
  kaybeder. Tank tümen başına en güçlü koldur ve saldırırken savunanın
  siperinin büyük kısmını yok sayar (atılım); uçak topçu gibi destek koludur,
  nehir cezası işlemez. İkisinin gücü kendi teknolojisiyle büyür.
- Eğitim süresi kola göredir (piyade 8, süvari 10, topçu 12, uçak 12, tank 14, gemi 16, denizaltı 10 hafta);
  doktrin ve danışman kısaltır, iflas iki katına çıkarır.
- Aynı anda kaç alayın eğitildiğini şehir sayısı ve kışlalar belirler; sıradakiler bekler.
  Öncelik okları kapasitenin kime gideceğini değiştirir.
- Kuyruk kendiliğinden eyaletlere yayılır: bir kışlaya söz verilen asker bir
  sonraki siparişte o kümeyi daha az çekici yapar.
- Kurulamayan kol sebebini yazar — hazine kaç altın
  yetmiyor, hangi antlaşma yasaklıyor, hangi yıl açılıyor.

Subay kadrosunun iki kolu vardır: general cephe tutar, **amiral** filoya komuta
eder ve cepheye sürüklenmez. Kadro yılda bir yenilenir (otomatik kadro açıkken),
boştaki tümenler istenirse haftalık olarak en az yüklü subaya dağıtılır.

Yapay zekâ aynı kuyruğu kullanır ve eğitimdeki alayları ordu hedefine sayar;
yoksa sipariş sahaya çıkana kadar her hafta yeniden sipariş verirdi.

**Who is drafted** (orta sütunun altı): halk başına kutu. Alay ve takviye yalnız
işaretli halklardan asker çeker; ölen kendi halkının payından düşer ve şehit
sütununa yazılır. Kendi halkını muaf tutmak mümkündür ama havuz küçülür
(azınlık vatandaşlık yasasının izin verdiği kadar gelir) ve kabul edilmiş bir
halk muafken kuraya kalan azınlıklar huzursuzlanır (`src/game/levy.js`).

Alay kurmak province nüfusundan asker alır: piyade, süvari ve topçu 30.000 kişi
(süvari ve topçu asker başına piyadenin 1.6-3.3 katı değerliydi); havuz askerlik yasasının oranıdır. Asker çıkış province'i ve komşularından toplanır, dağıtımda hayatta kalanlar
aynı yerlere döner. Muharebe ve teslim kaybının üçte biri ölür ve kalıcı
kayıptır; kalanı yaralı ve esir olarak province'ine (nüfusa ve havuza) döner. Üst şeritteki **MANPOWER**
kalan asker havuzunu gösterir.

Bir province seçilip **toplanma noktası** atanabilir; yeni kurulan alaylar
çıktıkları yerden oraya kendi yürür ve oradaki dost tümenlerle konumlanır. Nokta
haritada altın renkli artı-daire ile işaretlenir.

### Donanma: deniz hâkimiyeti

Savaş gemisi haritada sürülen bir birim değildir, ulusun **filosudur**; filo
gemi gemi değil **deniz deniz** yönetilir. Okyanus tohumdan adlı deniz
bölgelerine bölünür (Strait of …, … Bight, Bay of …; 160×96'da ~31). Gemi
eğitim kuyruğundan çıkıp limana katılır; mürettebatı nüfustan gelir, gemi
batarsa onlar da ölür (`src/game/navy.js`, `src/world/seaZones.js`).

- **Öncelik**: Seas haritasında (M) soldaki panelde her denizin Auto · Off ·
  Low · Normal · High düğmeleri vardır — Factories'teki üretim hatlarıyla aynı
  kademeler. Amirallik hazır gemileri ağırlığa göre böler, gemi kendisi gider
  (bölge grafında iki adım bir hafta). Düğmenin üstünde durmak yeni paylaşımı
  satırlarda önizler; **All to Auto** elle seçimleri siler.
- **Auto** yapay zekânın kuralıdır. Barışta iç sular; savaşta filo toplanır:
  düşmanla paylaşılan iç sular High, filo yetiyorsa düşman kıyısı (abluka).
  Düşman gemisinin olduğu denize ancak hazır filonun dörtte üçü oradakini
  geçiyorsa girilir, geçmiyorsa filo limanda bekler. Auto filoyu en az üç
  gemilik kollar hâlinde tutar: altı hazır gemi en çok iki denizi tutar.
- **Hâkimiyet** denizin tek sayısıdır: dost güç ÷ (dost + düşman); güç =
  sağlık × deniz teknolojisi × amiral, kendi kıyısında +%20. Üç şey ondan
  okunur:
  - **Abluka**: düşmanın kıyının denizindeki payı × kapsam (kıyı province'i
    başına 0.6 güç); ulusun ortalaması deniz ticaretini o oranda keser.
  - **Kapalı deniz**: düşmanın yarıdan fazlasını tuttuğu denize ordu binemez
    ve oradan geçemez; orada yakalanan ordu haftada %4 × pay adam kaybeder.
    Emir yürümezse sebebi yazılır (*the enemy navy holds …*).
  - **Muharebe**: aynı denizdeki savaşan filolar çarpışır ve muharebe adını
    alır (*Battle of …*). Teknoloji, amiral ve iç sular kimin daha çok hasar
    vereceğini belirler. Güçlünün yarısına varmayan taraf çatışmaz, limana
    çekilir (fleet in being). Yenilenin o denize giden bütün gemileri altı
    hafta limanda kalır; sağlığı 0.4'ün altına düşen gemi onarıma döner
    (haftada %5, gemi teçhizatı yer; tersanesiz yarı hız).
- **Gemi sınıfı**: gemi kızağa konduğu günün sınıfını taşır — dretnot öncesi
  ×1, dretnot ×1.7 (Dreadnoughts, 1906), uçak gemisi grubu ×2.4 (Aircraft
  Carriers, 1924). Teknoloji eski gövdeyi güçlendirmez; dünyada ilk dretnot
  denize inince herkesin filosu eskir ve haber adıyla gelir. Eskiyen gemiler
  panelin durum satırından iki tıkla hurdaya ayrılır (mürettebat eve, gemi
  teçhizatının %30'u depoya). Military ekranındaki kart kızağa konacak sınıfı
  rol satırında söyler (*Fleet · Dreadnought*).
- **Ticaret yolları ve denizaltı**: kara komşusu olmayan ülkelerle ticaret
  deniz haritasında görünen yollardan akar (kalınlık yük; bizimki pirinç).
  Yol düşmanın tuttuğu bir denizden geçerse yük kesilir, gemiler dolaşabiliyorsa
  dolaşır. **Denizaltı** (Submarines, 1914) hâkimiyet aramaz: savaşta düşmanın
  yollarının kesiştiği, eskortu zayıf denizlere kendiliğinden gider ve yük
  batırır (kesilen yol kırmızı kesik). Savaş gemisi denizaltıyı avlar; Auto,
  yükümüzün batırıldığı denize eskort yollar. Panelin durum satırı yollarda
  kesilen payı yazar.
- **Çıkarma**: ordu açık denizden karşı kıyıya yürür (orduya kıyıyı göster);
  düşmanın tuttuğu deniz kapalıdır. Yapay zekâ kara sınırı olmayan düşmanına
  güç üstünlüğü varsa savunmasız bir kıyıya 2-3 tümenlik öncü çıkarır; kıyı
  başı tutulunca generalin cephesi oraya taşınır ve ordunun gerisi denizden
  gelir. Kıyını denizde tutmak çıkarmanın tek kesin cevabıdır.
- Amiraller en kalabalık denizlere atanır (Military ekranı); panelin altında
  son muharebe durur.

### İnşaat ve kalkınma

Bina province'e aittir ve toprakla el değiştirir: çiftlik, maden, fabrika,
tersane, kışla, kale, demiryolu, üniversite. Bedel peşin, süre haftalarla;
aynı anda yürüyen proje inşaat yuvasıyla sınırlıdır, yürüyen proje kereste
(demiryolu ayrıca demir) yer. Bina yuvası **kalkınma + 1**'dir. **Kalkınma**
(1-10) altınla, 18 haftada bir kademe yükselir: vergi +%15, bir yuva, hızlı
büyüme; tavanı teknoloji ve okuryazarlık açar. Construction ekranı HOI4
kalıbındadır: önce bina seçilir, sonra bütün state'ler o binanın o state'te
getireceği **gerçek** kazançla sıralanır (`src/game/buildPreview.js`: kademe
geçici eklenir, oyunun kendi formülü yeniden okunur). Kaynak binaları değerle
sıralanır — evde kullanılan kaynak piyasa fiyatı, kullanılmayan ise yalnız
dünyanın aldığı oranda değerlidir. Satırda kur, ya da "en iyi N"; AUTO
kıtlığa göre kurar. Gıda her state'te nüfus × verimden doğar; çiftlik o
state'in gıdasını %25 artırır, yani kazancı nüfusa ve toprağa bağlıdır.

### Population ve Cultures ekranları

Tek döküm: `src/game/peoplesView.js`. **Population** nüfusun kendisidir:
büyüme çarpanları (`provinces.growthFactors`, `growthRateOf` aynı çarpanları
okur), okuryazarlık ve eğitim yasası, insan gücü ve halkının birleşmesi.

**Cultures** (sekmesi Population'ın yanında, kısayolu yok) ülkedeki bütün
halklardır. Solda halklar tablosu (pay, yaşadığı state, huzursuzluk, hareket
aşaması, politika rozetleri) ve huzursuz state'ler sebepleriyle; satıra
tıklanınca sağda halkın kartı açılır: nerede yaşadığı (state çipleri tıklanınca
haritada gider), soydaş devleti ve üç basamaklı politika zinciri:

1. **Haklar** — kabul; önizleme halk geçici olarak kabul edilmiş sayılıp
   `nationManpower` ve `unrestBreakdown` yeniden okunarak kurulur.
2. **Eritme** — en kalabalık state'lerine asimilasyon odağı; **zorla
   asimilasyon** (yeni doğanlar bizden sayılır: yılda ~%10'u erir, ana yurtta
   da; yaşadıkları yerde huzursuzluk, ilanında şöhret).
3. **Uzaklaştırma** — yalnız ayaklanan ya da hareketi Agitation'a varmış
   halka: soydaşa bırakma, **sürgün** (halk soydaş devlete, yoksa komşulara
   gider — varış devleti en çok kendi nüfusu kadarını alır) ve **toplama**
   (tek state'e rezervasyon: öteki state'ler temizlenir, orada huzursuzluk +3).

Sürgün ve toplamanın boşalttığı province'ler **Empty land** panelinde durur:
**iskân** kendi halkımızdan göçmeni en kalabalık province'lerden iki yılda
taşır (altın peşin; plan donörlerin verebileceğinden fazlasını vaat etmez).
Altında ulusal hareketler, bütün state odakları (kabine anahtarıyla) ve
vatandaşlık yasası. **Show on map** ya da province panelindeki halk adı, kültür
haritasında o halkın her province'teki payını (bizde ve yurt dışında) gösterir.
Kod: `src/game/culturePolicy.js`.

### Klavye

Saat: Space duraklat/sürdür, + / − hız. Sekmeler soldan sağa F1-F10;
P diplomasi ekranı.
Esc açık paneli/ekranı kapatır. Açık ekran tuşu önce alır, kullanmadığı tuş
haritaya düşer (WASD/oklar kamera). Otomasyonu olan ekranda **Shift+A** AUTO'yu
çevirir (düz A kameranındır). Her anahtar yalnız kendi ekranının kaldıracını
yönetir: Economy besleme ve ikmal kemerini, Trade ticaret yasasını, Politics
yasaları, Military alay alımını, Technology sıradaki araştırmayı; Factories'te
otomasyon hat başına Auto kipidir. Construction: 1-9 bina, ↑↓ state, Enter kur, B en iyi 3,
⇧B en iyi 5, F kaynak süzgeci, S kurulamayanları göster. Factories: ↑↓ hat,
←→ önceliği Auto · Off · Low · Normal · High sırasında kaydırır; bir
önceliğin üstünde durmak yeni paylaşımı çubukta ve satırlarda gösterir. **M** deniz
haritasını (Seas) ve donanma panelini açıp kapatır. Haritada kendi
state'in seçiliyken **B** kartın altındaki hızlı inşa şeridini açar (her bina
o state'teki kazancı ve bedeliyle; tık kuyruğa koyar). Ekranda her
kısayolun rozeti vardır.

### Ulusal hareketler

Kabul edilmeyen her halk, çoğunlukta olduğu kümelerde bir **ulusal hareket**
kurar. Hareket huzursuzlukla beslenir ve dört aşamadan geçer (Grievances,
Agitation, Resistance, Insurgency); her aşama o kümelerin sadakatini daha
hızlı aşındırır. %100'de kümeler kopar: halkın devleti doğar (ya da bitişik
akraba devlete katılır), ordusunu oradan toplar ve savaş açar. Sağ üstteki
panel hareketleri fitil gibi gösterir ve araçları sunar: sıkıyönetim ve taviz
(geçici), kabul, vassal olarak bırakma, katliam ve sürgün (kalıcı). YZ aynı
araçları kullanır; ödün ve baskı Siyasi Güç ister, sıkıyönetim altın.

### Siyaset: Siyasi Güç, istikrar, savaş desteği

**Siyasi Güç (SG)** hükûmetin para birimidir: yasa (50), hükûmet atama (80),
danışman (50), propaganda (50), kültür kabulü (100), ödün/baskı, savaş
gerekçesi (soydaş ya da talep varsa 20, yoksa 60), ambargo (25) ve kararlar
(sübvansiyon, savaş tahvili, manevra, nüfus sayımı, af, araştırma bursu...).
**İstikrar** ve **savaş desteği** dökümlü bir hedefe haftada bir puan
yaklaşır; ekran parçaları basar. Dört parti (Muhafazakâr, Liberal,
Milliyetçi, Sosyalist) iktidarda bonus verir ve yasa aralığını
sınırlar; halkın istediği parti iktidarda değilse **meşruiyet cezası**
istikrardan düşer. Mutlakiyette hükûmeti taç atar; Meşrutiyet ve Cumhuriyet
dört yılda bir seçer. **Altı yasa**: vergi, askerlik, ekonomi, ticaret,
vatandaşlık, eğitim. **Ulusal gündem** duruma uyan üç seçenekten birini
12-20 haftada somut bir sonuca çevirir; **olay kartları** saati durdurur ve
seçenek ister; **Büyük X** ana yurdun %80'i toplanınca kurulur.

### Parti programı (F1)

Dört parti tek büyük ağacın dört bölümüdür (TASARIM §20). Hükûmetteki parti
desteğini haftada **yetkiye** (mandate) çevirir (%40 destekle yılda ~2.3); bir
yetki o partinin bölümünde bir reform kademesi alır. Bölüm üç sütun × beş
satırdır, satırlar 4/8/12/16 kademede açılır, okla bağlı düğüm üstündekini tam
ister. Reform yalnız partisi hükûmetteyken çalışır, iktidar değişince **uyur**
(kaybolmaz); her bölümün iki **yasalaşmış** düğümü kim yönetirse yönetsin
çalışır. Hükûmet yıprandıkça (yılda 3 ham destek puanı, en çok 24) halk başka partiye döner;
böylece başka bölümler de açılır. Etkiler değiştirici toplamına yazılır; YZ ve AUTO kabinesi aynı kapıdan
(`programme.adoptReform`) kişiliğine göre seçer. Kod: `src/game/programmeDefs.js`
(ağaç), `src/game/programme.js` (yetki, kademe, YZ, döküm),
`src/ui/programmeScreen.js`; ikonlar `assets/programme/` (kaynak sayfalar
`assets/incoming/program/`, `scripts/art/slice-sheets.py` +
`emboss-icons.py`). Ölçü: `npm run audit:programme` (`-- --world` 160×96).

### Yönetimi devretme (AUTO)

Yedi alan — ekonomi (hat ağırlıkları, ticaret yasası, kemer sıkma), inşaat,
hükûmet (yasalar, danışmanlar, azınlıklar, kararlar), gündem, asker alımı,
araştırma ve diplomasi — tek bir **AUTO ON/OFF** anahtarıyla devredilir.
Diplomasi dışındakiler yeni kampanyada açık başlar. AUTO açıkken çalışan şey,
yapay zekâ ülkelerinin kullandığı fonksiyonun ta kendisidir; hükûmet biçimi ve
iktidar partisi devredilmez.

## Mimari

```text
src/
  core/      hex matematiği, seed'li PRNG, gürültü, yol bulma
  world/     arazi, prosedürel dünya, nehirler, province üreteci, hareket grafı, deniz bölgeleri
  render/    kamera, Canvas2D/WebGL harita, sınır ağı, deniz haritası (seaLayer.js)
  input/     birleşik fare ve klavye girişi
  game/
    game.js          gerçek zaman saati ve oyun kabuğu
    calendar.js      takvim: dönem (1900-1945), tur ↔ tarih, kampanya uzunluğu
    era.js           1900 kuruluş tabloları (kademe başına)
    turn.js          haftalık simülasyon adımı (sıra: TASARIM.md §16)
    economy.js       ekonomi orkestrası: vergi, bakım, okuryazarlık, borç/iflas
    econ/defs.js     kaynak, bina, teçhizat ve ekonomi sabitleri (formül yok)
    econ/deposits.js province kaynağı (her province bir tane + petrol/kauçuk lekesi), toprak verimi
    econ/resources.js province üretimi ve ulusal kaynak ihtiyacı
    econ/industry.js IC, tüketim malı, üretim hatları ve teçhizat stoğu
    econ/trade.js    dünya fiyatı, ikili akış, ambargo, abluka
    treasury.js      altının tek geçiş noktası ve haftalık defter
    laws.js          altı yasanın verisi ve okuyucuları
    modifiers.js     teknoloji/danışman/parti/olay değiştiricilerinin tek toplamı
    politics.js      SG, istikrar, savaş desteği, partiler, seçim, yasa, danışman
    agenda.js        ulusal gündem şablonları
    decisions.js     SG kararları
    eventCards.js    seçenekli olay kartları (devrim, güçlü adam, dünya olaylarının kartları)
    worldEvents.js   çağın dünya olayları: barut fıçısı, kızıl yıllar, büyük grip, buhran
    unification.js   Büyük X ve barışla birleşme
    provinces.js     tek pop: nüfus, uyum, çekirdek, statü
    construction.js  bina ve kalkınma kuyruğu
    culture.js       huzursuzluk, asimilasyon, kabul
    movements.js     ulusal hareketler ve isyan ordusu
    technology.js    56 teknoloji (1900-1940), 1836-1890 mirası, araştırma, yayılım
    hegemony.js      kampanya sonu puanı ve ulusal hedef
    command.js       generaller, cephe ve planlama
    battles.js       province muharebesi (nehir, barut, at, kale)
    navy.js          donanma: deniz önceliği, hâkimiyet, muharebe, abluka, kapalı deniz, gemi sınıfı
    seaLanes.js      deniz ticaret yolları, denizaltı akını ve eskort
    landings.js      yapay zekânın çıkarma harekâtı (kara sınırı olmayan düşmana)
    recruitment.js   alay siparişi, eğitim kuyruğu, insan gücü
    reinforcement.js insan ve teçhizat takviyesi
    diplomacy.js     savaş, gerekçe, ateşkes, temas
    ai.js            ülke yapay zekâsı (AUTO aynı fonksiyonları kullanır)
    save.js          sürümlü kayıt (v26)
  ui/
    hud.js           üst çubuk, il paneli, komuta rıhtımı (olaylar)
    armyPanel.js     ordu paneli (seçim listesi, komutan, cephe, emir) ve komutan kartları
    screens.js       ekran kabuğu, dosya kartı, barış masası, diplomasi, ordu
    stateScreens.js  Budget, Trade, Factories, Construction, Population, Politics
    navyDock.js      Seas haritasının donanma paneli (deniz önceliği, hâkimiyet, raporlar)
    eventCard.js     olay kartı penceresi
    tooltipData.js   gecikmeli bilgi kartlarının içerik sağlayıcıları
```

```

Katmanlar tek yönlüdür: `ui` ve `render`, `game` katmanını tanır; `world` ve
`core` üst katmanları tanımaz. Bu sayede ekonomi ve dünya simülasyonları
tarayıcı olmadan Node ile de test edilebilir.

## Tasarım notları

- Harita pointy-top eksenel `q,r` koordinatları kullanır.
- Nehirler hex KENARLARI boyunca akar (`world/rivers.js`): köşe grafında
  denizden geriye öncelikli taşma ile drenaj ağacı, nem birikimi eşiği aşan
  kenar nehirdir. RNG çekmez, araziye dokunmaz; çizimde hücre kenarı eğrisini
  izler (province çizgisinin üstünde, ülke çizgisinin altında).
- Province üreteci sürümlüdür (`world/provinces-gen.js`, `genOptions.provinceGen`).
  v2'de tohum vadi tabanına düşer, büyüme nehir ve sırt geçişinde ve yokuş
  yukarı pahalıdır: sınırlar nehir, sırt ve kıyıya oturur (ölçüldü: nehir
  kenarlarının %81-87'si sınır, v1'de %37-45). Boy yerel verimle (besin,
  nehir, kıyı) 0.8-1.15× ölçeklenir. Kayıt sürümü taşır; alanı olmayan eski
  kayıt v1 ile birebir aynı bölümlemeyle açılır.
- Harita birimi province'tir; hex altta veri ızgarası olarak kalır ve
  ızgara çizgileri varsayılan kapalıdır (Katmanlar → Hex grid; ülke ve
  province sınırları da oradan ayrı ayrı kapatılır, tercihler hatırlanır).
  Province, ülke ve kıyı çizgileri hex kenarlarından türer
  (`render/borderMesh.js`): kenarlar zincirlere dizilir, her zincir yay
  boyunca Gauss süzgecinden geçip konuma bağlı gürültüyle kıvrılır; hex
  merdiveni söner, eğri hex yolundan en çok 17 birim sapar (hex merkezi hep
  kendi tarafında kalır), kavşak uçları sabittir. GL yüzeyi kara/deniz
  kararını da bu eğriden verir; deniz katmanlarının kıyı uzaklığı alanı aynı
  eğriden (`coastMesh`). Canvas2D yedeğinde kıyı hex kenarında kalır (deniz
  dolgusu ve köpük orada hex yoluna bağlı). Dolgu aynı eğriyi izler: GL yüzeyinde shader pikselin hex
  merkezinden kendisine uzanan doğrunun eğriyi kesip kesmediğine bakıp
  komşu bölgenin rengini okur, hex başına ton bölge içinde komşu merkezler
  arasında süzülür; Canvas2D yedeğinde kara province çokgeni olarak dolar.
  Ülke kenar gölgesi GL'de uzaklık alanından, yedekte kırpılmış darbelerden
  gelir. Hex hücreleri de organiktir: zincir üstündeki köşe sınır eğrisine
  oturur, iç kenarlar hafif kavisle kıvrılır; province sınırı hücre
  kenarlarının tam birleşimidir. Dolgu (her kipte), tıklama, ızgara ve imleç
  aynı hücre tablosunu okur (`cellAt`/`cellOutline`); Canvas2D yedeğinde
  arazi/kaynak dolgusu hex kalır. Seçim ve imleç ızgara kapalıyken
  province'i gösterir; ordu seçiliyken çevresinde yerel hex ızgarası belirir
  ve imleç hedef hexi çerçeveler.
- HOI4 modeli: ekonomi, bina ve kültür province KÜMESİNDEDİR (oyuncunun
  gözünde "state"); ordular HEX hex yürür (`world/provinceGraph.js`) — her
  organik hücre bir HOI4 province'idir. Girilen hex işgal edilir; kümenin
  sahipliği barış masasında değişir, işgal payı kümenin üretimini düşürür.
  Adım maliyeti hedef hexin arazisi, gemiye binme/inme ayrıca 4; bindirilmiş
  ordu haftada 12 hareket yapar (okyanus hexi 2, kıyı suyu 1). Hex başına
  yığın tavanı 4; nehir kenarını aşan saldırı −%25; kendi kontrolünden 7
  hexten uzak tümen ikmal yıpranması yer. Cephe, komşuluk, saldırı ve geri
  çekilme bu graftan sorulur.
- Çizim sürekli çalışan bir animasyon döngüsü yerine gerektiğinde yenilenir;
  simülasyon saati hafif bir zamanlayıcıyla ilerler.
- Deniz yüzeyi `render/water.js`'te ayrı bir katmandır: açılışta üretilen
  döşenebilir dokular (geniş kabarma, kırışıklık, parıltı) dünya uzayına
  sabitlenmiş desenler olarak deniz hexlerine dolgulanır ve zamanla yavaşça
  kayar. Kıyı köpüğü ile kıyı kümesi dünya başına bir kez çıkarılıp saklanır.
  Animasyon rAF döngüsü açmaz; `Game.scheduleWaterFrame` kısılmış bir
  zamanlayıcıyla `requestRender`'ı dürter, seçim yüzeyi kiplerinde (inşaat,
  barış) ve sekme gizliyken kendiliğinden durur. `addWaterRipple` benzeri
  yerel bozulmalar (gemi dümen suyu, top şoku) için `water.addRipple(x, y)`
  hazırdır; gelecekteki hava sistemi `water.setEnvironment` üzerinden ışık
  yönü, fırtına ve rüzgâr şiddeti yazabilir.
- Diplomasi ilk 26 hafta barış süresi tanır. Yapay zekâ savaş kararını aylık
  değerlendirir; yalnız temas ettiği, istikrarlı, hazırlıklı ve tek cepheli
  ülkeler uygun gördüğü komşularla savaş açar.
- Kayıtlar her on haftada otomatik alınır; eski kayıt sürümleri güvenle yok
  sayılır.

## Sonraki adımlar

Uluslar Çağı'nın ilk tam sürümünden sonra açık kalanlar (TASARIM.md):

- Tümen şablonu (karma alaylı tümen kurma ekranı)
- Büyük güçlerin başkalarının savaşına müdahalesi
- Ulusal gündemde ülkeye özgü (kültür/bölge) şablonlar
- Olay kartlarının sayısını artırmak (şu an 14 kart + 3 dünya olayı kartı)
- Ticaret akışı harita kipi
