// DİPLOMASİ SABİTLERİ — ilişki defteri, elçi, ittifak, garanti, saldırmazlık,
// toprak talebi, vassal özerkliği (TASARIM §12; şartname
// scripts/audit/_tmp/pass/design/diplomacy.md).
//
// Bu dosya HİÇBİR ŞEY import etmez (econ/defs.js gibi): ai.js, alliances.js,
// diplomacy.js, politics.js modül yüklenirken buradan sabit okur ve bir
// içe-alma döngüsü TDZ'ye ("before initialization") düşürmesin.
//
// Her sayının gerekçesi yanında: bir sayı ancak okuyan bir eşik varsa
// yaşar (TASARIM ilke 5); okuyucusu ölçümde ölü çıkan kol kapatılır,
// ayarlanmaz.

/**
 * YZ KOLLARI. Oyunda hepsi açık. Denetim tezgâhı `DIP_ARMS` ortam
 * değişkeniyle kapatır (scripts/audit/harness.mjs): hepsi kapalıyken YZ
 * bugünkü kararların AYNISINI verir (parmak izi bayt bayt, şartname §18.1).
 * Oyuncunun kendi elle yaptığı (elçi, garanti, pakt) kollardan bağımsızdır.
 */
export const DIP_AI = {
  alliances: true,  // allianceAppeal: bozulma bekleme süresi + şöhret > 30 kapısı (DIP-03)
  relations: true,  // defterin YZ okuyucuları: ittifak çekiciliği, kin, koalisyon, ittifak bozma
  guarantees: true, // YZ garanti verir (oyuncunun verdiği her zaman sayılır)
  pacts: true,      // YZ oyuncuya pakt önerir, paktı feshi bildirir (YZ-YZ paktı ölçüldü, silindi; mevcut pakt her zaman bağlar)
  demands: true,    // YZ savaştan önce toprak talep eder
  vassals: true,    // vassal-efendi savunma bağı, özerklik, vassalın kendi dış siyaseti yok
  envoys: true,     // YZ elçi gönderir
  proposals: true,  // YZ → oyuncu bekleyen teklifler (ittifak, pakt, garanti isteği)
  passage: true,    // aynı cephedekilere geçiş + withdrawTrespassers / ikmal / runPassages düzeltmesi
  leaders: true,    // liderin kişiliği YZ eşiklerini oynatır (leaderDefs.leverOf); kapalıyken lider yalnız yüz ve sestir
  // Yeni seçenekler (TASARIM §21). Kol YZ'nin kullanmasını açar; oyuncunun
  // elle yaptığı her zaman işler. Hepsi kapalıyken dünya §21'den öncekidir.
  trade: true,      // YZ ticaret antlaşması imzalar ve oyuncuya önerir
  subsidy: true,    // büyük güç tehdit altındaki dostunu besler
  arms: true,       // deposu taşan YZ savaştaki dostuna silah verir/satar
  access: true,     // YZ oyuncunun geçiş isteğini hükmüyle tartar (YZ istemez)
  mediation: true,  // savaşta olmayan büyük güç donmuş savaşlara aracı olur
  funding: true,    // ideolojik YZ komşusundaki kardeş partiyi besler
  submission: true, // YZ bazı savaşların yerine "vassalım ol" der
  neutrality: true, // küçük devlet tarafsızlık ilan eder; saldıran YZ tarafsızı az seçer
  minority: true,   // azınlık antlaşması: zayıf soydaş önerir, ev sahibi tartar
  exchange: true,   // karşılıklı azınlık çiftleri barışta mübadele eder
  purchase: true,   // zengin YZ fakir komşusundan iddia ettiği ili satın alır
  propaganda: true, // milliyetçi soydaş devlet komşudaki halkını kışkırtır
};

/** Kol adları (tezgâh ve denetim listesi için). */
export const DIP_ARM_IDS = Object.keys(DIP_AI);

/**
 * §21'den ÖNCEKİ kollar: `DIP_ARMS=base` sınır ölçüsünün tabanıdır (yeni
 * seçeneklerin hepsi kapalı, eskilerin hepsi açık).
 */
export const DIP_ARM_BASE = [
  'alliances', 'relations', 'guarantees', 'pacts', 'demands', 'vassals', 'envoys', 'proposals', 'passage', 'leaders',
];

/**
 * SAVAŞ KAPISI. Değerler ai.js'in bugünkü sabitleridir (taşındılar, değişmediler).
 * ai.js kendi adlarını buradan tanımlar ki diğer kullanımları aynı kalsın.
 */
export const WAR_GATE = {
  /** 1.8 → 1.7 (2026-11-23, ai.js DECLARE_CHANCE ile birlikte ölçüldü). */
  THRESHOLD: 1.7,
  /** YZ oyuncuyu hedef almak için bu kat fazla üstünlük ister (Kerem: "oyuncu hafif korunabilir"). */
  PLAYER_GUARD: 1.15,
  ALLY_WEIGHT: 0.5,
  MAX_ATTACKERS: 2,
  MIN_REGIMENTS: 4,
  BILL_STRAIN: 0.45,
  MIN_STABILITY: 0.35,
  MIN_WAR_SUPPORT: 0.3,
  MIN_POWER: 20,
  NO_WAR_EXHAUSTION: 0.30,
  INFAMY_SHARE: 0.6,
};

/**
 * Çeyreklik YZ diplomasi adımının haftası (turn % 13). İttifak taraması
 * turn % 13 === 0'da koşar: ikisi aynı haftaya binmesin, tur dilimi şişmesin.
 */
export const QUARTER_OFFSET = 7;
export const QUARTER = 13;

/**
 * İLİŞKİ DEFTERİ. Gözlemci başka bir ulusun ona ne yaptığını hatırlar; her
 * kayıt haftada %1 söner (yarı ömür 69 hafta): bir ilişki yaklaşık bir
 * yıllık iştir ve yılların kini kalıcı değildir.
 */
export const REGARD = {
  DECAY: 0.99,
  /** Bu mutlak değerin altına inen kayıt silinir: defter kendi kendini budar. */
  PRUNE: 0.5,
  MIN: -100,
  MAX: 100,
  /** "fades by" satırı: |değer| bu sayının altına inince iz gitmiş sayılır. */
  FADE: 5,
};

/**
 * Defterin TEK yazıcıları. Etiket gözlemcinin ağzından ("How X regards us").
 * Büyüklükler okuyuculara göre (şartname §4.2):
 *   +25 tek bir onurlu çağrı ≈ bir ittifak çekiciliği puanı.
 *   −30 tarafsız bir müttefiği −25 bozma çizgisinin altına iter: reddedilen
 *       çağrı bir sonraki çeyreklik taramada ortaklığı bitirir. +25 kredisi
 *       olan müttefik bir reddi (−5) atlatır, ikincisini atlatamaz.
 *   −40 sebepsiz bozma çifti yaklaşık bir yıl ayrı tutar.
 *   −60 sırttan bıçak kurbanı 87 hafta −25'in altında tutar.
 */
export const DEEDS = {
  envoy: { d: 0.8, label: 'Envoy at our court' },
  honoured_call: { d: 25, label: 'Answered our call' },
  refused_call: { d: -30, label: 'Left us alone when we were attacked' },
  broke_alliance: { d: -40, label: 'Broke our alliance' },
  guaranteed_us: { d: 20, label: 'Guarantees our independence' },
  revoked: { d: -15, label: 'Withdrew their guarantee' },
  abandoned: { d: -40, label: 'Abandoned us under threat' },
  pact: { d: 10, label: 'Non-aggression pact' },
  denounced: { d: -15, label: 'Denounced our pact' },
  pact_broken: { d: -60, label: 'Broke our pact and attacked' },
  faithless: { d: -10, label: 'Broke faith with others' },
  attacked_us: { d: -30, label: 'Declared war on us' },
  demanded: { d: -20, label: 'Demanded our land' },
  yielded_to: { d: -20, label: 'Forced a cession on us' },
  took_land: { d: -10, label: 'Took our land' },
  vassalized: { d: -20, label: 'Made us their vassal' },
  freed_us: { d: 30, label: 'Granted us freedom' },
  embargoed_us: { d: -20, label: 'Embargoes us' },
  named_rival: { d: -20, label: 'Named us their rival' },
  declined_offer: { d: -10, label: 'Rebuffed our proposal' },
  // Politika paketi (policyDefs.js): üç ayda bir, biriken katsayıyla yazılır.
  // Haftalık küçük kayıt REGARD.PRUNE (0.5) altında kalıp budanıyordu (ölçüldü:
  // kaçırma kolunda ilişki hiç düşmedi). Denge değeri haftalık katsayı ÷ 0.01.
  abused_us: { d: -1, label: 'Bleeds us as their vassal' },
  aided_us: { d: 1, label: 'Treats us well as their vassal' },
  plundered_us: { d: -1, label: 'Plunders our occupied land' },
  interned_kin: { d: -1, label: 'Holds our people in penal states' },
  // Dünya krizleri (crises.js, TASARIM §19): taraf tutmak karşı liderin defterine,
  // arabuluculuk iki liderin defterine, tek taraflı vahşet davacı tarafının her üyesine.
  crisis_against: { d: -15, label: 'Sided against us in a crisis' },
  crisis_for: { d: 10, label: 'Stood with us in a crisis' },
  mediated: { d: 15, label: 'Mediated our crisis' },
  persecuted_kin: { d: -40, label: 'Expelled or suppressed a people we stood for' },
  // Yeni seçenekler (TASARIM §21). Haftalık birikenler (sübvansiyon, silah)
  // elçi gibi doğrudan büyür (accords.tendGifts); budama eşiğinin altında kalmaz.
  trade_pact: { d: 10, label: 'Trade treaty with us' },
  ended_trade: { d: -10, label: 'Ended our trade treaty' },
  subsidised_us: { d: 0.5, label: 'Subsidises us' },
  armed_us: { d: 0.5, label: 'Lends us arms' },
  sold_us_arms: { d: 0.2, label: 'Sells us arms' },
  armed_enemy: { d: -0.3, label: 'Arms our enemy' },
  cut_aid: { d: -10, label: 'Cut off their aid' },
  access_given: { d: 5, label: 'Military access' },
  access_revoked: { d: -10, label: 'Revoked our military access' },
  mediated_war: { d: 15, label: 'Brokered our peace' },
  meddled: { d: -40, label: 'Meddled in our politics' },
  demanded_submission: { d: -30, label: 'Demanded our submission' },
  violated_neutrality: { d: -20, label: 'Violated a neutral state' },
  minority_pact: { d: 15, label: 'Minority treaty' },
  broke_pledge: { d: -40, label: 'Broke the minority treaty' },
  exchanged: { d: 10, label: 'Exchanged populations with us' },
  sold_land: { d: -5, label: 'Bought our land' },
  stirred_kin: { d: -40, label: 'Stirs up our minorities' },
};

/** Toprak kaybı kaydı province başına −10, tek barışta en çok 4 province (−40). */
export const TOOK_LAND_MAX = 4;
/** Sözünden dönen ortağın diğer ortaklarına yazılan kayıt: terk −10, pakt ihlali −20. */
export const FAITHLESS = { abandoned: 1, pact_broken: 2 };

/**
 * DEFTERİN OKUYUCULARI (şartname §4.3). Her biri oyuncunun bir bilgi
 * kartında gördüğü sayıdır.
 *   ALLIANCE_DIV: +40 elçi = +1.6 çekicilik. Tek başına eşiğe (2) varmaz,
 *     bir yapısal sebeple (ortak rakip 1.5, ortak tehdit 1.5) varır: elçi
 *     ittifakı MÜMKÜN kılar, bedava değil.
 *   (BAR_DIV yok: sevilene saldırmak için ×(1 + ilişki/100) üstünlük, R2a,
 *     dokuz koşuda tek kararı döndürmedi ve silindi; bkz. pacts.aggressionOdds.)
 *   GRUDGE_DIV: olumsuz kayıt, uygun hedefler arasında öne geçirir (uygun
 *     olmayanı uygun yapmaz).
 *   COALITION_CAP/DIV: sevilen ülkeye koalisyon zarı en çok yarıya iner
 *     (+25'te; şartnamenin geri dönüşü §18.7-3, ilk sürüm +50'de sıfırdı).
 *     ÖLÇÜM: bu değişiklik 160×96 × 3 tohum × 20 yılda tek koalisyon ilanını
 *     değiştirmedi (45 / 60 / 55, aynen); census'taki −%24 / −%27 koalisyon
 *     farkı savaş gidişatından gelir, aynı kurallarla zar kayması da −%18 /
 *     −%22 / −%26 veriyor. YZ-YZ'de etkisi görülmedi; oyuncu için (şöhretli
 *     oyuncunun elçisi) ölçülmedi.
 */
export const READ = {
  ALLIANCE_DIV: 25,
  GRUDGE_DIV: 100,
  COALITION_CAP: 25,
  COALITION_DIV: 50,
  /** Bu değerin altında YZ ittifakı bozar, paktı feshi bildirir, garanti kabul etmez. */
  BREAK: -25,
  NAP_DIV: 25,
  DEMAND_DIV: 50,
};

/**
 * ELÇİ — barışın kaldıracı (DIP-05'in bilgi kartı nihayet çekilebilir bir
 * kola işaret eder). RATE 0.8: ilişki ~bir yıllık iş (+25 37 haftada, +40
 * 69 haftada). UPKEEP 0.2: iki elçi gelirin ~%30'u. SLOTS 2: iki kalıcı
 * görev, ulus başına tık değil (ev ödevi testi).
 */
export const ENVOY = {
  SLOTS: 2,
  RATE: 0.8,
  CAP: 40,
  UPKEEP: 0.2,
  /** YZ elçiyi ancak yasaları finanse ederken gönderir. */
  AI_MIN_POWER: 60,
  AI_TWO_POWER: 200,
  AI_RECALL_POWER: 30,
  /** YZ önce bu özerkliği aşan kendi vassalına gönderir. */
  AI_AUTONOMY: 40,
};

/**
 * İTTİFAK KURALLARI. Tek eşik (DIP-08): oyuncunun teklifi de YZ-YZ de 2.
 * BREAK_POWER 10: sebepsiz bozmanın bir fiyatı olsun, bir ceza değil.
 * COOLDOWN 104: bozulan çift iki yıl yeniden kurulmaz (DIP-03 sarkacı:
 * Marirria-Kazoria 18 ayda 4 tur). 52 ile audit:diplomacy "kur → boz → kur
 * 104 hafta içinde" değişmezini iki çiftte deldi (kuruldu 66, bozuldu 92,
 * yeniden 157): kısa ömürlü ittifak bir yıl sonra geri geliyordu.
 */
export const ALLIANCE_RULES = {
  APPEAL: 2,
  /** YZ oyuncuya ancak oyuncunun gözünden bu çekicilik varsa teklif eder (oyuncu kendi karar verir). */
  PLAYER_PLAUSIBLE: 0,
  BREAK_POWER: 10,
  // 30 → 36 (2026-11-23): şöhret kademeli; müttefik eşiğin üst kademesinde döner.
  BREAK_INFAMY: 36,
  COOLDOWN: 104,
  /** Bu kadar yeni bir "bizi yalnız bıraktı" kaydı bozmaya sebeptir. */
  CAUSE_WEEKS: 104,
  /** Sebepli bozma: −40'ın 15/40'ı = −15. */
  CAUSE_SCALE: 15 / 40,
};

/** Oyuncuya düşen çağrı: savaşın başlamasından bu kadar hafta sonra cevapsız sayılır. */
export const CALL = { AFTER_WAR: 4 };

/**
 * OYUNCUNUN MASASI. Panel bir yapılacaklar listesine dönmesin: en çok üç açık
 * teklif, teklifler arası 4 hafta, aynı gönderen yılda bir.
 * Çağrı ve talep KAPIYA TAKILMAZ: onlar sonuçtur, öneri değil.
 */
// Şartname geri dönüşü §18.7-6, ölçümle (160×96, STAT1-3 × 20 yıl, pasif
// oyuncu): GAP 8 / aynı gönderen 52 → yılda 0.45-0.70 teklif; GAP 4 /
// 26 → 0.65-1.0 (kapı bağlamıyordu, kaynak bağlıyordu); paktın "rakip de
// meşguliyettir" kolu eklenince (pacts.aiPacts) 2.9-3.5, 58-70 teklifin
// 48-62'si pakt: aynı komşu her 26 haftada bir yeniden sorabiliyordu.
// Gönderen bekleme süresi bu yüzden yine 52 (yılda bir kez).
export const DESK = {
  ANSWER: 13,
  MAX_OPEN: 3,
  GAP: 4,
  SENDER_COOLDOWN: 52,
};

/**
 * BAĞIMSIZLIK GARANTİSİ — tek yönlü savunma sözü.
 * COST 20 = haklı savaş: garanti önceden ödenmiş savunma gerekçesidir.
 * UPKEEP 0.15: tampon devlet sistemi süren bir siyasi faturadır.
 * MAX 3: ev ödevi sınırı, çağrıları da sınırlar.
 * RATIO 1.5: yalnız açık ara güçlü devlet garanti verir; 0.5 ağırlıkla
 * 1.8 kat üstün bir saldırganı eşiğin altına çekmeye yeter.
 */
export const GUARANTEE = {
  COST: 20,
  UPKEEP: 0.15,
  MAX: 3,
  RATIO: 1.5,
  AI_GREAT_POWERS: 8,
  AI_MAX: 2,
  AI_MIN_POWER: 100,
  AI_MAX_EXHAUSTION: 0.3,
  ABANDON_PRESTIGE: 5,
  /** Devredilmiş bakanlık garanti isteğini ancak bu SG ile kabul eder. */
  DELEGATED_MIN_POWER: 60,
};

/**
 * SALDIRMAZLIK PAKTI — beş yıl.
 * COST 15 < haklı savaş 20: barış satın almak savaştan ucuz.
 * WEEKS 260: en uzun ateşkesin (208) bir adım ötesi.
 * NOTICE 26: fesih bir uyarıdır, pusu değil; pusu ayrı ve fiyatlı ihlaldir.
 * BREACH_INFAMY 8: bir sırttan bıçak ≈ koalisyon eşiğinin üçte biri.
 * AI_MIN_POWER 35 = pakt 15 + YZ'nin savaşa hazır kalmak için tuttuğu 20.
 */
export const NAP = {
  COST: 15,
  WEEKS: 260,
  NOTICE: 26,
  RENEW_WINDOW: 26,
  EXPIRY_CARD: 13,
  VERDICT: 1,
  PLAYER_PLAUSIBLE: -1,
  BREACH_INFAMY: 8,
  MAX: 3,
  AI_MAX: 2,
  AI_MIN_POWER: 35,
  AI_PEER: 0.5,
  // 22 → 30 (2026-11-23): eşiğe değmek paktı hemen yakmaz (kademeli şöhret).
  AI_DENOUNCE_INFAMY: 30,
};

/**
 * TOPRAK TALEBİ — "{province}'i ver ya da savaş".
 * COST 25 = haklı savaş + 5 diplomatik sermaye; ret savaşı bedava yapar.
 * YIELD_INFAMY_SHARE 0.75 × ilhak şöhreti: bırakılan province savaş yolunun
 * bedeline yakın (işgal şöhreti yok, ilhak şöhreti var).
 * TRUCE 104: verilen province iki yıllık sükûnet alır; 52 olsaydı aynı çift
 * her yıl sıkıştırılırdı.
 * FOLLOW_RATIO 1.5: YZ reddi 1.5'te savaşla izler (1.8 açılış eşiğinin
 * hemen altı: söz vermiştir); müttefikler oranı çökerttiyse geri adım atar.
 */
export const DEMAND = {
  COST: 25,
  ISSUE_INFAMY: 2,
  WINDOW: 4,
  CB_WEEKS: 52,
  TRUCE: 104,
  YIELD_INFAMY_SHARE: 0.75,
  PRESTIGE: 5,
  FOLLOW_RATIO: 1.5,
  MAX_EXHAUSTION: 0.30,
  SHOWN: 3,
  MAX_TARGET_ATTACKERS: 3,
  MAX_OWN_HOSTILE: 2,
};

/**
 * VASSAL ÖZERKLİĞİ (0-100, VASSALIZE anlaşmasında saklanır).
 * hedef = 10 (haraç) + 60 × min(1.5, güç oranı) − 0.5 × ilişki + 40 × efendinin yorgunluğu.
 * Masadan çıkan tipik vassal (efendi 2.5× güçlü) barışta 34-44'te durur,
 * efendisi yorulunca 50'yi geçer. STEP 0.5: 0'dan 50'ye 100 hafta.
 */
export const AUTONOMY = {
  BASE: 10,
  POWER: 60,
  POWER_CAP: 1.5,
  REGARD: 0.5,
  EXHAUSTION: 40,
  STEP: 0.5,
  WARN: 50,
  NO_ANNEX: 50,
  PLAYER_INDEPENDENCE: 60,
  BREAK: 80,
  LEAVE_EXHAUSTION: 0.6,
  AI_RELEASE: 90,
  START_DOMINION: 30,
};

/** RAKİP İLANI (DIP-05): 25 SG, iki yıl kilit, refreshRivals'ın güç tabanı. */
export const RIVAL = { COST: 25, LOCK: 104, MIN_RATIO: 0.6 };

// ------------------------------------------- YENİ SEÇENEKLER (TASARIM §21) ---
//
// Her biri `nation.treaties` içinde bir kayıttır (NAP gibi `until` taşır,
// kayda kendiliğinden girer). Sayılar ölçümle ayarlanır; okuyucusu ölçümde
// ölü çıkan kol silinir (ilke 5).

/** YZ'nin §21 çeyreklik adımı (ittifak 0, dış siyaset 7): ayrı hafta, tur dilimi şişmesin. */
export const STATECRAFT_OFFSET = 10;

/**
 * TİCARET ANTLAŞMASI — en çok kayrılan ulus. Ortağın teklifi alıcı sırasında
 * PREFERENCE katıyla tartılır ve ticaret yasasının ihracat payı ortağa
 * uygulanmaz (econ/trade.js antlaşma geçişi): korumacı ülke de fazlasının
 * tamamını ortağına satar. GAIN_SCALE: ortakla takasın değeri haftalık
 * çıktının %5'iyse hüküm +1.
 */
export const TRADE_PACT = {
  COST: 10,
  WEEKS: 260,
  RENEW_WINDOW: 26,
  MAX: 3,
  AI_MAX: 1,
  PREFERENCE: 1.5,
  /**
   * Yasa payının üstündeki fazlanın ortağa açılan payı (antlaşma geçişi). 1'de
   * ve YZ ulus başına iki antlaşmayla dünyanın neredeyse her ulusu bağlıydı ve
   * savaş payı %21.3 → %14.3 düştü (78×62, 3 tohum × 30 yıl; placebo bandı
   * %18.1-23.1): ticaret dünyanın ekonomisini topluca kaydırıyordu.
   */
  RESERVE: 0.5,
  VERDICT: 1,
  GAIN_SCALE: 0.05,
  GAIN_CAP: 2,
  /** YZ yalnız gerçek tamamlayıcılıkta imzalar: kendi gözünden kazanç parçaları ≥ bu. */
  AI_GAIN: 1.5,
  AI_MIN_POWER: 60,
};

/**
 * SÜBVANSİYON — çıktımızın SHARE'i fatura satırı olarak onların kalkınma
 * fonuna (econ/bills.js TREATY_SHARE, turn.payTreaties: tazminatın yolu).
 * Yalnız RATIO kat büyük çıktı besler. Alan haftada RATE, CAP'e kadar.
 */
export const SUBSIDY = {
  COST: 5,
  SHARE: 0.03,
  MAX: 2,
  AI_MAX: 1,
  RATIO: 1.5,
  RATE: 0.5,
  CAP: 30,
  AI_GREAT_POWERS: 8,
  AI_MIN_POWER: 60,
  /** YZ savaş bittikten bu kadar hafta sonra keser. */
  AI_CALM_WEEKS: 13,
};

/**
 * SİLAH YARDIMI — deponun kendi ordumuzun hedefini aşan kısmının FLOW'u her
 * hafta alıcının deposuna akar. Satış: IC değerinin PRICE'ı alıcının fonundan
 * (ithalat gibi); ödünç bedava, ilişkiyle ödenir. Alıcının deposu kendi
 * hedefinin FULL katındaysa akış durur (dolu depoya silah yığılmaz).
 */
export const ARMS_AID = {
  MAX: 2,
  AI_MAX: 1,
  FLOW: 0.25,
  PRICE: 0.75,
  FULL: 1.5,
  RATE: 0.5,
  CAP: 40,
  SALE_RATE: 0.2,
  SALE_CAP: 20,
  ENEMY_RATE: 0.3,
  ENEMY_CAP: 30,
  /** YZ: deposu hedefinin bu katını aşınca verir. */
  AI_SURPLUS: 1.5,
  /** YZ yalnız yakın dosta satar (barış yapıcı kolların toplamı savaş payını düşürüyordu, §21 ölçüm). */
  AI_MIN_REGARD: 25,
  AI_CALM_WEEKS: 13,
};

/** ASKERÎ GEÇİŞ — savaşsız geçiş kaydı (nationBirth.hasPassage); bitince 13 hafta ve eve dönüş. */
export const ACCESS = { COST: 15, WEEKS: 260, VERDICT: 1, GRACE: 13, SOVEREIGNTY: -0.5 };

/**
 * ARABULUCULUK — iki taraf beyaz barışı (peace.offerMeetsExpectation)
 * aracının ağırlığıyla (TOLERANCE + bakış ÷ REGARD_DIV puan) tartar.
 */
export const MEDIATION = {
  COST: 25,
  TOLERANCE: 15,
  REGARD_DIV: 5,
  PRESTIGE: 5,
  COOLDOWN: 26,
  AI_GREAT_POWERS: 8,
  AI_MIN_POWER: 60,
  /**
   * YZ yalnız kimsenin bir şey tutmadığı donmuş savaşa aracı olur: bir yılı aşmış, skoru
   * ±3 içinde. Beyaz barış o savaşın sınırını zaten değiştirmezdi. ±8-10'da aracı öndekinin
   * tuttuğu toprağı siliyordu ve savaş payı 6 tohumda ~3 puan düşüyordu; 104 hafta/±5'te
   * 78×62 dünyada 20 yılda hiç arabuluculuk yoktu (kol ölüydü). TASARIM §21 ölçüm.
   */
  AI_MIN_WEEKS: 52,
  AI_MAX_SCORE: 3,
};

/**
 * MUHALEFETE DESTEK — gizli. PULL ham destek (rotanın köşesi 24'ün yarısı),
 * haftada UPKEEP SG; çeyrekte EXPOSE ifşa zarı (oyunun zarı değil).
 */
export const FUNDING = {
  UPKEEP: 0.25,
  PULL: 12,
  EXPOSE: 0.1,
  INFAMY: 2,
  LOCK: 104,
  MAX: 1,
  AI_MIN_POWER: 100,
  AI_MIN_SUPPORT: 15,
};

/**
 * BOYUN EĞME TALEBİ — toprak talebinin vassallık hâli. RATIO: destekleriyle
 * birlikte en az bu kat zayıf hedef. SOVEREIGNTY: hükümde egemenliğin ağırlığı.
 */
export const SUBMISSION = {
  COST: 40,
  INFAMY: 4,
  RATIO: 3,
  /** YZ daha temkinlidir: 4 kat üstünlük ister (oyuncunun kapısı 3). */
  AI_RATIO: 4,
  SOVEREIGNTY: -1.5,
  PRESTIGE: 5,
  WINDOW: 4,
  CB_WEEKS: 52,
};

/**
 * TARAFSIZLIK — ittifak ve saldırı savaşı yok. Tarafsıza saldıran
 * VIOLATION şöhreti öder (pakt ihlali kadar); tarafsızın ihracatı çekici.
 * AI_TARGET: saldıran YZ tarafsız hedefin puanını bu katla sayar.
 */
export const NEUTRALITY = {
  COST: 10,
  VIOLATION: 8,
  // 0.1 ölçüde orta boy ihracatçının gelirini +%4.4 oynatıyordu (eşik %5): hissedilmiyordu.
  EXPORT: 0.2,
  RALLY: 0.15,
  LEAVE_PRESTIGE: 5,
  LOCK: 104,
  AI_TARGET: 0.6,
  /** YZ: gücü dünya ortancasının bu katının altındaki müttefiksiz devlet ilan eder. */
  AI_SMALL: 0.6,
};

/**
 * AZINLIK ANTLAŞMASI — ev sahibi o halka sert araç kullanmaz, soydaş davasını
 * açmaz (kıvılcım × SPARK), hareketin büyümesi × DAMPEN; on yıl.
 */
export const MINORITY = {
  COST: 15,
  WEEKS: 520,
  SPARK: 0.5,
  DAMPEN: 0.75,
  MAX: 3,
  VERDICT: 1,
  CB_WEEKS: 52,
  /** YZ: hareketi en az bu ilerlemedeki halk için önerilir (Agitation). */
  AI_PROGRESS: 25,
};

/** NÜFUS MÜBADELESİ — krizin çözümüyle aynı kod (crises.exchangePeoples). */
export const EXCHANGE = {
  COST: 30,
  LOSS: 0.03,
  STABILITY: 0.05,
  WEEKS: 52,
  VERDICT: 1,
  /** İki halkın da ülkede en az bu payı olmalı (yoksa mübadele boştur). */
  MIN_SHARE: 0.01,
  AI_PROGRESS: 25,
};

/**
 * TOPRAK SATIN ALMA — fiyat = ilin WEEKS haftalık çıktısı × (1 + 4 × realm
 * payı); alıcının fonundan (tek seferlik alım kapısı). Satıcının kendi halkının
 * çoğunluk olduğu il satılık değildir. İlhak şöhretinin INFAMY_SHARE'i.
 * Satıcının hükmü BASE'den başlar: ancak yoksulluk ve dostluk satar.
 */
export const PURCHASE = {
  WEEKS: 104,
  BASE: -0.5,
  INFAMY_SHARE: 0.25,
  PRESTIGE: 2,
  SHOWN: 2,
  COOLDOWN: 52,
  /** YZ: fonu haftalık çıktının bu katını aşan alıcı. */
  AI_RICH: 20,
};

/** SOYDAŞ PROPAGANDASI — gizli; hareket × GROWTH, kıvılcıma SPARK puan. */
export const PROPAGANDA = {
  UPKEEP: 0.25,
  GROWTH: 1.5,
  SPARK: 10,
  INFAMY: 0.5,
  EXPOSE: 0.1,
  LOCK: 104,
  MAX: 1,
  AI_MIN_POWER: 80,
};
