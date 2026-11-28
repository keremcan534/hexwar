// EU5 tarzı AUTO devri: her yönetim alanı için tek bir açık/kapalı anahtar.
//
// NEDEN BU KADAR SADE: mikro yönetim mobilde en hızlı büyüyen maliyettir
// (bkz. CLAUDE.md). Ama doktrin ağacı / eşik tablosu / politika betiği eklemek
// maliyeti azaltmaz, YERİNİ DEĞİŞTİRİR — oyuncu artık bakanlığı ayarlamakla
// uğraşır. Bu yüzden tek karar var: bu alanı ben mi yönetiyorum, hükûmet mi.
//
// AUTO ON, YZ ülkelerinin kullandığı fonksiyonun TA KENDİSİNİ oyuncunun
// ülkesine bağlar. Ayrı bir "oyuncu otomasyonu" yazılmaz; yazılsaydı iki
// davranış sessizce ayrışır ve biri diğerinden avantajlı olurdu. Hazine,
// kaynak, yasa, inşaat gücü, teçhizat ve antlaşma sınırları aynıdır: devir
// bir kolaylıktır, bir bonus değil.

/** Devredilebilir alanlar. Sıra ekranda göründükleri sıradır. */
export const DELEGATION_AREAS = {
  economy: {
    id: 'economy',
    name: 'Economy',
    // Anahtar YALNIZ kendi kaldıracının durduğu ekrandadır. Eskiden bu alan
    // dört ekranın (Factories, Trade, Economy, Development) başlığında aynı
    // anahtardı: birinde kapatılan AUTO dördünde birden kapanıyordu (Kerem
    // 2026-11-15: "auto tuşu bozulmuş, çoğu şeyi açıp kapatıyor"). Ticaret
    // yasası kendi alanına ayrıldı; hat ağırlıkları zaten hat başına Auto
    // kipidir, Development'ın anahtarı kendi alanıdır (aşağıda).
    screen: 'budget',
    desc: 'The ministry sets how well the people are fed. When the state’s bills outrun its output it cuts school spending, lengthens the working week or, in peacetime, stands down a regiment.',
  },
  trade: {
    id: 'trade',
    name: 'Trade',
    screen: 'trade',
    // Eski kayıtta bu alan yoktur: Economy'nin hâlini ve ısınmasını devralır
    // (restoreDelegation), davranış kayıttan önceki gibi sürer.
    desc: 'The ministry sets the trade law to the balance of resources: it opens the market when there is a surplus to sell and keeps it open while the country needs imports.',
  },
  reforms: {
    id: 'reforms',
    name: 'Government',
    screen: 'politics',
    // Hükûmet biçimi kararları devredilmez: rejimi oyuncu seçer.
    desc: 'The cabinet passes laws the situation demands, hires advisors, and settles restless minorities. Regime changes stay yours.',
  },
  // Parti programı (programme.js, TASARIM §20): F1 sekmesinin anahtarı. Yasalardan
  // ayrı: yetkiyi kabine harcarsa oyuncu yasaları yine elde tutabilir.
  programme: {
    id: 'programme',
    name: 'Programme',
    screen: 'programme',
    desc: 'The cabinet spends the governing party\'s mandate as soon as it has a point: it finishes a reform it has started, follows the nation\'s character (economy, army or administration) and puts the army first in wartime. Which party governs stays yours.',
  },
  agenda: {
    id: 'agenda',
    name: 'Agenda',
    screen: 'politics',
    // Politics başlığındaki hap Government'ındır; gündemin anahtarı kendi
    // panelinde durur (iki hap sekme şeridine sığmaz, şeridi kaydırır).
    inPanel: true,
    desc: 'The cabinet picks the national agenda that fits the country best when the last one completes.',
  },
  development: {
    id: 'development',
    name: 'Development',
    // Kerem 2026-11-23: "Development kısmında auto yok". Fon kademeyi zaten
    // kendisi alır (investment.buyDevelopment); oyuncunun state başına işi
    // odaktır. AUTO, YZ'nin kuralını (stateFocus.autoFocus) çeyrekte bir koşar.
    // Eskiden bu iş Government'ın içindeydi: eski kayıt onun hâlini devralır.
    screen: 'construction',
    desc: 'The planning office fills every empty focus slot each quarter by the rule the AI uses: Develop where a level is within a year, Integration for conquered states, Assimilation for large minorities — and clears a focus that is done. The fund buys levels by itself: Develop-focus states first, then the best gain for the cost.',
  },
  recruitment: {
    id: 'recruitment',
    name: 'Recruitment',
    screen: 'military',
    desc: 'The general staff orders regiments, keeps half the manpower as a reserve that mobilises when an enemy outweighs the army, stands down regiments beyond that in peacetime — and stands down regiments when the state cannot supply them.',
  },
  research: {
    id: 'research',
    name: 'Research',
    screen: 'technology',
    desc: 'When your queue runs dry the academy picks what the country needs most. Your own queue always comes first.',
  },
  diplomacy: {
    id: 'diplomacy',
    name: 'Diplomacy',
    screen: 'diplomacy',
    desc: 'The foreign ministry answers peace offers, proposals, demands and calls to arms, and opens wars or demands it can win. It never posts envoys, gives guarantees unasked, proposes pacts, names rivals or breaks a pact.',
  },
};

export const DELEGATION_IDS = Object.keys(DELEGATION_AREAS);

/** Alanın anahtarının göründüğü ekranlar (bir alan birden çok ekranda olabilir). */
export function screensOfArea(areaId) {
  const screen = DELEGATION_AREAS[areaId]?.screen;
  return screen == null ? [] : [].concat(screen);
}

/**
 * Bir ekranın bütün devir alanları. Ekran→alan eşlemesi TEK yerdedir: sekme
 * lambası, sekme kartı ve hap ayrı ayrı `find`/`fromEntries` kurunca biri
 * ilk, biri son alanı seçiyor ve Politics'te lamba ile hap ayrışıyordu.
 */
export function areasOfScreen(screen) {
  return DELEGATION_IDS.filter((id) => screensOfArea(id).includes(screen));
}

/** Ekran başlığındaki hapın alanı (panel içi anahtarlar hariç). */
export function headerAreaOf(screen) {
  return areasOfScreen(screen).find((id) => !DELEGATION_AREAS[id].inPanel) ?? null;
}

/**
 * Üst sekme şeridindeki bütün portföyler. DİPLOMASİ BİLEREK DIŞARIDA: sekmesi yok
 * ve devri oyuncu adına savaş ilan eder. Denetim koşucusu (harness, stats-dashboard)
 * oyuncuyu bununla yönetir: tabanlar 2026-11-28'den önceki ölçümlerle karşılaştırılabilir kalsın.
 */
export const ALL_TAB_AREAS = [
  'economy', 'trade', 'reforms', 'programme', 'agenda', 'development', 'recruitment', 'research',
];

/**
 * Yeni kampanyada hükûmete devredilmiş BAŞLAYAN alanlar: yalnız araştırma
 * (Kerem 2026-11-28: "oyun başı research hariç otomatik başlamasın"; önceden
 * bütün sekmeler AUTO başlıyordu).
 */
export const DEFAULT_AUTO_AREAS = ['research'];

/**
 * Devir açıldıktan sonraki koruma süresi. Oyuncunun elle kurduğu ayar bir
 * anda ezilmesin diye DEĞİL — devrin ilk haftasında YZ'nin "kriz" dalına
 * düşüp tek hafta içinde her kaldıracı oynatmasını engellemek için.
 *
 * Salınımın asıl freni zaten mevcut YZ'de: tarife haftada ±2 sürüklenir,
 * vergi ±5 ve yalnız "broke/rich" bandında oynar (bkz. adjustFiscalAI).
 * Bu pencere onun üstüne yalnız bir nefes payı koyar.
 */
export const DELEGATION_WARMUP = 4;

function emptyDelegation() {
  const state = { since: {}, last: {} };
  for (const id of DELEGATION_IDS) state[id] = false;
  return state;
}

export function ensureDelegation(nation) {
  if (!nation) return null;
  const state = nation.delegation ?? (nation.delegation = emptyDelegation());
  state.since ??= {};
  state.last ??= {};
  for (const id of DELEGATION_IDS) state[id] = Boolean(state[id]);
  return state;
}

/** Alan devredilmiş mi? Isınma penceresi burada değil, çağıranda okunur. */
export function isDelegated(nation, areaId) {
  return Boolean(nation?.delegation?.[areaId]);
}

/**
 * Devredilmiş VE ısınma penceresini geçmiş mi? Haftalık YZ çağrılarının
 * kapısı budur; anahtarın kendisi (`isDelegated`) ekran içindir.
 */
export function delegationActive(nation, areaId, turn) {
  if (!isDelegated(nation, areaId)) return false;
  const since = nation.delegation?.since?.[areaId] ?? 0;
  return (turn ?? 0) - since >= DELEGATION_WARMUP;
}

/**
 * Anahtarı çevirir. KAPATMAK anında etkilidir: aynı hafta içinde bile YZ
 * çağrısı bir daha koşmaz, oyuncu kaldıracı geri alır. AÇMAK ısınma
 * penceresini başlatır.
 */
export function setDelegation(game, nation, areaId, on) {
  if (!DELEGATION_AREAS[areaId]) return false;
  const state = ensureDelegation(nation);
  const next = Boolean(on);
  if (state[areaId] === next) return false;
  state[areaId] = next;
  state.since[areaId] = game?.world?.turn ?? 0;
  if (!next) delete state.last[areaId];
  game?.emit?.('delegation', state);
  return true;
}

/**
 * Oyuncunun yeni ulusu için varsayılan devir. Isınma penceresi GERİYE
 * yazılır: ısınma, oyuncunun elle kurduğu ayarın üstüne binen ilk haftayı
 * yumuşatmak içindir; kuruluşta ezilecek bir ayar yok, YZ ülkeleri de ilk
 * haftadan yönetiyor. Zaten devir kaydı olan ulusa dokunulmaz (yüklenen
 * kayıt, oyun içinde yeniden seçilen ulus).
 */
export function applyDefaultDelegation(nation, turn = 0, areas = DEFAULT_AUTO_AREAS) {
  if (!nation || nation.delegation) return null;
  const state = ensureDelegation(nation);
  for (const id of areas) {
    state[id] = true;
    state.since[id] = (turn ?? 0) - DELEGATION_WARMUP;
  }
  return state;
}

/**
 * Otomasyonun son ANLAMLI eylemi. Alan başına TEK kayıt tutulur: bu bir
 * günlük değil, "hükûmet en son ne yaptı" satırıdır. Aynı eylem tekrar
 * yazılırsa yalnız turu tazelenir, yeni satır açılmaz.
 */
export function noteDelegated(game, nation, areaId, text, reason = '') {
  if (!isDelegated(nation, areaId)) return;
  const state = ensureDelegation(nation);
  const previous = state.last[areaId];
  if (previous && previous.text === text) {
    previous.turn = game?.world?.turn ?? previous.turn;
    return;
  }
  state.last[areaId] = { turn: game?.world?.turn ?? 0, text, reason };
}

export function lastDelegatedAction(nation, areaId) {
  return nation?.delegation?.last?.[areaId] ?? null;
}

/** Kayıttan dönen anahtar seti. Bilinmeyen alanlar sessizce düşer. */
export function restoreDelegation(nation, saved) {
  const state = emptyDelegation();
  if (saved) {
    for (const id of DELEGATION_IDS) state[id] = Boolean(saved[id]);
    state.since = { ...(saved.since ?? {}) };
    // Ticaret alanı Economy'den ayrıldı: ayrılmadan önceki kayıt onu
    // Economy'nin hâli ve ısınmasıyla açar (aynı davranış sürer).
    if (!Object.hasOwn(saved, 'trade')) {
      state.trade = Boolean(saved.economy);
      if (saved.since?.economy != null) state.since.trade = saved.since.economy;
    }
    // State odağı Government'tan ayrıldı: eski kayıt onun hâliyle açar.
    if (!Object.hasOwn(saved, 'development')) {
      state.development = Boolean(saved.reforms);
      if (saved.since?.reforms != null) state.since.development = saved.since.reforms;
    }
    // Parti programı sonradan eklendi: eski kayıt Government'ın hâliyle açar.
    if (!Object.hasOwn(saved, 'programme')) {
      state.programme = Boolean(saved.reforms);
      if (saved.since?.reforms != null) state.since.programme = saved.since.reforms;
    }
    // Son eylem satırı sınırlıdır: alan başına bir kayıt, fazlası atılır.
    for (const id of DELEGATION_IDS) {
      const entry = saved.last?.[id];
      if (entry) state.last[id] = { turn: entry.turn ?? 0, text: String(entry.text ?? ''), reason: String(entry.reason ?? '') };
    }
  }
  nation.delegation = state;
  return state;
}
