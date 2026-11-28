// Barış görüşmesi. EU4'teki gibi: savaş bir yerde biter, ama *neyin* el
// değiştireceği pazarlıkla belirlenir.
//
// Eskiden `makePeace` işgal altındaki her kareyi otomatik devrediyordu; oyuncu
// ne isteyeceğini seçemiyor, karşı taraf da hiçbir şey teklif edemiyordu.
// Burada iki şey var: savaşın kim tarafından kazanıldığını ölçen **warscore**
// ve o puanın satın alabileceği kadar toprak isteyen bir **teklif**.
//
// Katman notu: saf hesap. DOM'a dokunmaz, çizim bilmez.

import { MIN_WAR_TURNS, atWar, makePeace, nationStrength, relation, warLossesOf } from './diplomacy.js';
import { controllerOf } from './control.js';
import { soldiersOf } from './units.js';
import { annexInfamy, repeatScaleOf } from './infamy.js';
import { POPULATION_SCALE } from './populationScale.js';
import { deed } from './relations.js';
import { TOOK_LAND_MAX } from './dipDefs.js';

/** Warscore 0-100 arasıdır; 100 tam teslimiyet demektir. */
export const MAX_WAR_SCORE = 100;

/**
 * Bir barışta alınabilecek azami province (küme) sayısı — MUTLAK tavan.
 * Fiilen bağlayan sınır WARSCORE BÜTÇESİDİR (kümelerin fiyatı toplamı skoru
 * aşamaz); `demandLimit(score)` yalnız bütçenin yanında duran güvenlik
 * tavanıdır, bu sabit de hiçbir anlaşmanın aşamayacağı üst çizgi.
 *
 * 3'ten 8'e (2026-11-23, Kerem: "peacede çok az toprak alabiliyoruz, o yüzden
 * cansız kalıyor dünya"): sayı tavanı bütçeden önce bağlıyordu. Topraklı
 * barışın ortalaması 1.1 kümeydi; büyük bir ülkenin %5'lik kümesi 6-7 puan
 * ettiği hâlde 60 puanlık zafer üç kümede kesiliyordu.
 */
export const MAX_DEMAND_PROVINCES = 8;

/**
 * Warscore'un satın alabileceği küme sayısı. Victoria'da savaşlar ülke
 * yutmaz, sınır düzeltir: küçük bir zafer bir-üç eyalet, ezici bir zafer daha
 * fazlasını getirir — ama hiçbir zafer haritayı silmez.
 *
 * NEDEN KADEMELİ: tek bir sabit tavan (eski 3) iki hatayı birden yapıyordu.
 * Küçük başarıya üç eyalet fazlaydı, ezici zafere üç eyalet azdı. Tavan artık
 * kazanılan üstünlükle büyür; 10'un altında hiç toprak yoktur (sınır kımıldatan
 * her savaş "kazanılmış" sayılmasın).
 */
/**
 * SAVAS HEDEFI (wargoal) — Victoria'nin savas amaci, HexWar olceginde.
 *
 * Bir savasin NEDEN acildigi hicbir yerde yaziyordu. Ilan ediliyor, yillarca
 * suruyor, masaya oturuluyor ve masada "ne istiyordum?" sorusunun cevabi
 * yoktu; oyuncu isgal ettigi kumelere bakip o an karar veriyordu. Hedef, bu
 * soruyu savasin BASINDA sorar ve masada geri gosterir.
 *
 * Kapsam bilerek dar: bir savasin bir hedefi olur ve o hedef bir KUMEDIR.
 * Vic2'nin CB agaci (humiliate, dismantle, free peoples...) burada yok --
 * `PEACE_TERMS` zaten o isi goruyor. Hedef yalnizca "bu savas su topragi
 * almak icin acildi" der ve masada birinci sirada durur.
 *
 * Saklama yeri iliskinin kendisi: savas biterken hedef de silinir.
 */
export function setWarGoal(world, a, b, provinceId) {
  const rec = relation(world, a, b);
  if (!rec) return false;
  (rec.goals ??= {})[a] = provinceId ?? null;
  return true;
}

/** Bu savasta `a`nin hedefledigi kume (yoksa null). */
/**
 * BARIŞ DEVLET SİLMEZ: başkent state'i masada istenemez. Victoria kuralı —
 * savaş sınır düzeltir, ülke yutmaz. Yokken 1900 dünyası 45 yılda ulusların
 * yarısını kaybediyordu (audit:borders, 78×62: 27 → 14, 23 → 13) ve
 * silinmelerin çoğu tek barışla bütünüyle ilhak edilen 1-3 state'lik küçük
 * devletlerdi. Küçük devlet küçülür, vasal olabilir; silinme çöküşle (ordusu
 * ve şehri kalmayan devlet) ya da barışçıl birleşmeyle olur.
 */
export function capitalProvinceOf(world, nationId) {
  const nation = world.nations?.[nationId];
  const province = world.provinces?.[nation?.capital?.provinceId];
  return province && province.owner === nationId ? province : null;
}

/**
 * EZİCİ ZAFERİN İSTİSNASI (2026-11-23): `taker` başkenti ve varlığın yarısını
 * tutuyorsa (crushingVictory) başkent de masaya gelir. Devlet yine silinmez:
 * en az bir kümesi kalır (demandLimitFor), başkenti en değerli kalan kümesine
 * taşınır (relocateCapital). Kapalıyken eski kural birebir: başkent hiç
 * masaya gelmez.
 */
export const CRUSHING_TAKES_CAPITAL = true;

/** Masada korunan başkent kümesi (`taker` ezici zaferdeyse null). */
export function protectedCapital(world, taker, owner) {
  if (CRUSHING_TAKES_CAPITAL && taker != null && crushingVictory(world, taker, owner)) return null;
  return capitalProvinceOf(world, owner);
}

/**
 * Başkentini masada yitiren ama toprağı kalan devlet: başkent en değerli
 * kalan kümenin merkezine taşınır. Taşınmasaydı `nation.capital` yabancı
 * karede kalır, capitalProvinceOf null döner ve bir sonraki barış kalan her
 * kümeyi başkent korumasız alırdı.
 */
export function relocateCapital(world, nationId) {
  const nation = world.nations?.[nationId];
  if (!nation?.alive || capitalProvinceOf(world, nationId)) return false;
  let best = null;
  let bestValue = -1;
  for (const province of world.provinces ?? []) {
    if (province.owner !== nationId || !province.center) continue;
    const value = provinceValue(world, province);
    if (value > bestValue) { bestValue = value; best = province; }
  }
  if (!best) return false;
  // Şehirli kare önce: başkent bir şehirdir (çizim, prestij, ikmal).
  const city = best.tileIdx.map((idx) => world.tiles[idx]).find((tile) => tile.city);
  nation.capital = city ?? best.center;
  return true;
}

export function warGoalOf(world, a, b) {
  const id = relation(world, a, b)?.goals?.[a];
  return id == null ? null : (world.provinces?.[id] ?? null);
}

/**
 * YZ ve "hedefsiz ilan" icin makul bir hedef secer: kendi sinirina KOMSU,
 * dusmanin en degerli kumesi. Komsu yoksa en degerlisi.
 */
export function suggestWarGoal(world, a, b) {
  const mine = new Set();
  for (const province of world.provinces ?? []) {
    if (province.owner === a) for (const id of province.neighbors ?? []) mine.add(id);
  }
  let best = null;
  let bestScore = -Infinity;
  const capital = capitalProvinceOf(world, b);
  for (const province of world.provinces ?? []) {
    if (province.owner !== b || !province.econ) continue;
    // Başkent masada istenemez: hedef olamaz (bkz. capitalProvinceOf).
    if (province === capital) continue;
    // Bitisik kume daha degerli: alindiginda harita temiz kalir.
    const score = provinceValue(world, province) * (mine.has(province.id) ? 2 : 1);
    if (score > bestScore) { bestScore = score; best = province; }
  }
  return best;
}

/**
 * Güvenlik tavanı: skor başına en çok kaç küme. Bağlayan sınır bütçedir
 * (`offerCost ≤ score`); bu eğri yalnız çok ucuz kümelerin (dev ülkenin boş
 * sınır kümeleri, taban fiyat 6) tek barışta yığılmasını keser ve YZ'nin
 * "masaya oturma" sinyalidir (ai.js `landSaturated`).
 *
 * Eski basamaklar 15 → 1, 30 → 2, 70 → 3'tü (2026-09-04/10-08 ölçümleri):
 * o zaman savaş payı 50 yılda %39-45'e çıkıyordu ve kartopunu kesmenin yolu
 * buydu. Bugün kartopunu başka kapılar tutuyor (müttefik ağırlığı, cephe
 * sektörleri, barış devlet silmez, kuşatma); savaş payı 160×96'da %11'e indi
 * ve sayı tavanı oyuncunun en sık şikâyeti oldu. Eğri `LAND_STEP` puanda bir
 * küme: 6, en ucuz kümenin fiyatıdır (PROVINCE_PRICE.floor), yani tavan
 * bütçenin önüne geçmez. 12 denendi: teslim barışlarının çoğu 15-37 puanda
 * imzalanıyor ve tavan orada yine 1-2 kümede kesiyordu, savaş payı
 * kımıldamadı (%11.3 → %11.7, audit:borders 160×96 × 45 yıl).
 */
export const LAND_STEP = 6;
/** Bu skorun altında toprak istenemez: sınır kımıldatan her savaş kazanılmış sayılmaz. */
export const LAND_FLOOR = 15;

export function demandLimit(score, { crushing = false } = {}) {
  const s = Math.max(0, score);
  if (s < LAND_FLOOR) return 0;
  // EZİCİ ZAFER (başkent bizde, varlığının çoğu işgalde): tavan kalkar,
  // yalnız bütçe ve mutlak çizgi kalır — büyük parçalar masaya gelir.
  if (crushing) return MAX_DEMAND_PROVINCES;
  return Math.min(MAX_DEMAND_PROVINCES, 1 + Math.floor((s - LAND_FLOOR) / LAND_STEP));
}

/**
 * Bir kümenin barış masasındaki fiyat aralığı ve kuru.
 *
 * ÖLÇÜLDÜ (beta 2, 68 yıl): tek bir kümenin bedeli 80-85'e kadar çıkıyordu ama
 * warscore tavanı 100'dü ve orta ölçekli bir ülkenin bütün kümelerinin toplam
 * bedeli 700-900'ü buluyordu. Yani iki büyüklük AYNI PARA BİRİMİNDE DEĞİLDİ:
 * fiyat mutlak (nüfus + gelişim + şehir), warscore ise oransal (düşmanın
 * toprağının yüzdesi). Sonuç, 68 yılda hiçbir sınırın değişmemesiydi.
 *
 * Fiyat artık düşmanın ÜLKESİNE ORANLA hesaplanır: bir küme, sahibinin
 * varlığının ne kadarıysa o kadar warscore eder. Böylece fiyat ile skor aynı
 * para birimindedir ve "warscore'um 40, ne alabilirim" sorusunun cevabı
 * gerçekten haritaya bakarak verilebilir.
 */
export const PROVINCE_PRICE = {
  /** Her kümenin taban bedeli: bomboş sınır kümesi bile bedava değildir. */
  base: 5,
  /** Ülke payının warscore karşılığı. 130 → 70 (2026-11-23): teslim barışları 37-47 puanla 1-2 kümede kalıyordu, sınır payı %11 idi (TASARIM §12 "Masada toprak"). */
  shareWeight: 70,
  /**
   * Pay büyüdükçe fiyat yavaşlar. Sönümleme olmadan üç kümeli bir devletin her
   * kümesi 48 ederdi: küçük devletler hiçbir zaman parçalanamaz, üstelik sert
   * bir tavan koyduğumuzda o devletin şehirli kümesi ile bomboş kümesi AYNI
   * fiyata düşerdi (ölçüldü). Sönümleme sırayı korur, tavan yalnız güvenliktir.
   */
  shareDamping: 1.5,
  floor: 6,
  cap: 45,
  /** Fiilen işgal edilen kümenin indirimi (tamamı tutuluyorsa %60; 2026-11-23 öncesi %40). */
  occupationDiscount: 0.6,
};

/**
 * Masada istenebilmesi için kümenin en az bu kadarının işgal altında olması
 * gerekir. Tam işgal şartı ölçümde ölü bir kapıydı: 50 yıllık koşuda hiçbir
 * taraf hiçbir kümeyi TAMAMEN işgal edemedi (cephe hex hex ilerliyor, kümenin
 * son karesi hep savunanın elinde kalıyor). Üçte bir, cephenin gerçekten
 * geçtiği kümeyi masaya taşır; kalan kısım fiyata yansır.
 */
export const OCCUPATION_CLAIM_SHARE = 1 / 3;

/**
 * Warscore'un bileşenleri. Toplamları 1'dir.
 *
 * Eski dağılım işgal 0.75 / güç 0.25'ti ve iki gerçek olguyu hiç saymıyordu:
 * düşman başkentini tutmak ve düşman ordusunu yok etmek. Ölçümde 105 tümenle,
 * 6.1 kat üstünlükle üç yıl savaşan taraf yalnız +28 topluyordu.
 */
export const WAR_SCORE_WEIGHTS = {
  occupation: 0.55,
  capital: 0.15,
  attrition: 0.18,
  strength: 0.12,
};

/**
 * İşgal payının doyum noktası: düşman varlığının %55'ini tutmak tam işgal
 * sayılır. Aksi halde büyük bir ülkenin sınırında kazanılan gerçek bir zafer
 * skora hiç yansımıyor (payı %5, katkısı 4 puan).
 */
const OCCUPATION_GAIN = 1.8;

/**
 * ZAFER PUANI (HOI4): ordu hex hex yürür ama kümenin warscore payının çoğu
 * MERKEZ hexinden gelir; kalan kısmı işgal edilen hex payıdır. Hex
 * yürüyüşünde savunan birkaç hexi tutarken saldıran boş hexlere akıyor, skor
 * hızla birikiyordu: ortanca savaş 51 → 19 haftaya indi, 50 yılda el
 * değiştiren pay %35 → %41-53'e çıktı. Merkez kümenin kalesi, şehri ve
 * yönetimidir; onu almadan küme kazanılmış sayılmaz.
 */
export const VICTORY_POINT_SHARE = 0.75;

/** Toprak dışı talepler. Hepsinin gerçek bir oyun etkisi vardır. */
export const PEACE_TERMS = {
  REPARATIONS: {
    id: 'REPARATIONS', name: 'War Reparations', icon: '⚙', cost: 18, turns: 260,
    desc: 'They pay you a tenth of their output for five years, into your development fund.',
  },
  DEMILITARIZE: {
    id: 'DEMILITARIZE', name: 'Demilitarisation', icon: '⚔', cost: 24, turns: 208,
    desc: 'They cannot raise new divisions for four years.',
  },
  CONCESSION: {
    id: 'CONCESSION', name: 'Resource Concession', icon: '⛏', cost: 20, turns: 312,
    desc: 'A fifth of their raw production is shipped to you for six years.',
  },
  // FACTORY_RIGHTS kaldirildi: sart satin alinabiliyordu ama hicbir sistem
  // okumuyordu (industrialRightsOn'un tuketicisi yoktu) — warscore karsiligi
  // hicbir sey vermeyen bir tuzakti. Yabanci toprakta yatirim gercekten
  // kurulursa sart geri gelir.
  LIBERATE: {
    id: 'LIBERATE', name: 'Liberate Minorities', icon: '⚑', cost: 35,
    desc: 'Provinces of a culture foreign to them break away as a new state of their own people.',
  },
  VASSALIZE: {
    id: 'VASSALIZE', name: 'Vassalise', icon: '👑', cost: 65,
    desc: 'They become your vassal: permanent peace and a tribute of 7.5% of their output.',
  },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Bir province KÜMESİNİN ham değeri. Kalabalık, gelişmiş ve şehirli küme
 * değerlidir; kimsenin yaşamadığı sınır kümesi değersiz. Bu sayı bir FİYAT
 * DEĞİLDİR: warscore hesabında kümeleri birbirine göre tartar, fiyatı
 * `provinceWarCost` bundan türetir.
 */
export function provinceValue(world, province) {
  const econ = province?.econ;
  if (!econ || province.owner < 0) return 0;
  let cities = 0;
  for (const idx of province.tileIdx) {
    if (world.tiles[idx].city) cities++;
  }
  // Kalkınma ve kale değeri büyütür: sanayi havzası barış masasında da
  // pahalıdır. Binalar 2026-10-15'te kalktı (kademe başına 3 puandı); sanayi
  // artık kalkınmanın kendisidir, ağırlığı 1.2'den 1.5'e çıktı.
  return Math.max(1, Math.round(
    2 * econ.hexes + econ.population / (3000 * POPULATION_SCALE)
      + (econ.development ?? 1) * 1.5 * econ.hexes + (econ.fort ?? 0) * 3 + cities * 12,
  ));
}

/**
 * Ülke başına toplam ham değer. Tur başına bir kez hesaplanır: fiyat sorgusu
 * (barış ekranı, teklif kurma, YZ kararı) haftada onlarca kez gelir ve her
 * seferinde bütün kümeleri taramak gereksiz.
 */
const realmCache = new WeakMap();

function realmValues(world) {
  const cached = realmCache.get(world);
  if (cached && cached.turn === (world.turn ?? 0)) return cached.values;
  const values = new Float64Array(world.nations.length);
  for (const province of world.provinces ?? []) {
    if (province.owner < 0 || !province.econ) continue;
    values[province.owner] += provinceValue(world, province);
  }
  realmCache.set(world, { turn: world.turn ?? 0, values });
  return values;
}

/**
 * Kümenin sahibinin ülkesindeki payı (0-1). Toprak talebinin "ne kaybeder"
 * terimi okur (pacts.demandVerdict): %10'luk küme −0.4.
 */
export function realmShare(world, province) {
  const value = provinceValue(world, province);
  if (!value) return 0;
  return value / Math.max(value, realmValues(world)[province.owner] ?? value);
}

/** Toprak el değiştirdi: fiyat tablosu aynı tur içinde bile tazelenmeli. */
export function invalidateWarCosts(world) {
  realmCache.delete(world);
}

/** Kümenin kaçta kaçı sahibinden başkasının kontrolünde? */
function occupiedShareOf(world, province) {
  let held = 0;
  for (const idx of province.tileIdx) {
    if (controllerOf(world.tiles[idx]) !== province.owner) held++;
  }
  return held / Math.max(1, province.tileIdx.length);
}

/**
 * Bir province KÜMESİNİN barış masasındaki bedeli — WARSCORE cinsinden.
 *
 * İki kural: (1) fiyat kümenin sahibinin ülkesindeki payından gelir, yani
 * warscore ile aynı para birimindedir; (2) fiilen işgal edilen küme ucuzlar —
 * cephede kanıtlanan şeyi masada ikinci kez satın almazsın.
 */
export function provinceWarCost(world, province) {
  const value = provinceValue(world, province);
  if (!value) return 0;
  const realm = Math.max(value, realmValues(world)[province.owner] ?? value);
  const share = value / realm;
  const damped = share / (1 + PROVINCE_PRICE.shareDamping * share);
  const price = clamp(
    PROVINCE_PRICE.base + damped * PROVINCE_PRICE.shareWeight,
    PROVINCE_PRICE.floor, PROVINCE_PRICE.cap,
  );
  const discount = 1 - PROVINCE_PRICE.occupationDiscount * occupiedShareOf(world, province);
  return Math.max(1, Math.round(price * discount));
}

/** Küme anahtarı: barış teklifi listeleri bu kimlikle taşınır. */
export function provinceKeyOf(province) {
  return `p${province.id}`;
}

/** Anahtardan küme kaydı; tanınmayan anahtar null döner. */
export function provinceFromKey(world, key) {
  if (typeof key !== 'string' || !key.startsWith('p')) return null;
  return world.provinces?.[Number(key.slice(1))] ?? null;
}

/**
 * `holder`, `owner`in başkentini fiilen tutuyor mu? Başkenti düşmüş ülke
 * savaşı kazanıyor sayılamaz; masadaki en görünür koz budur.
 */
function holdsCapital(world, holder, owner) {
  const capital = world.nations[owner]?.capital;
  // Eski fetihlerden kalan bayat başkent kaydı puan üretmemeli.
  if (!capital || capital.owner !== owner) return 0;
  return controllerOf(capital) === holder ? 1 : 0;
}

/** Ulusun sahadaki toplam asker mevcudu; yıpranma payının paydası. */
function soldiersOfNation(world, nationId) {
  let men = 0;
  for (const unit of world.units) {
    if (unit.nationId === nationId) men += soldiersOf(unit);
  }
  return men;
}

/**
 * Bir tarafın bu savaşta eriyen ordu payı: kaybettiği asker / (kaybettiği +
 * hâlâ sahada duran). Ordusunu yeniden kuran ülke payını geri kazanır — bu
 * kasıtlıdır, "toparlandı" demektir.
 */
function attritionShareOf(world, a, b, side) {
  const losses = warLossesOf(world, a, b);
  const fallen = losses[side] ?? 0;
  if (fallen <= 0) return 0;
  return fallen / Math.max(1, fallen + soldiersOfNation(world, side));
}

/**
 * Savaşın gidişatı. Dört kaynaktan beslenir: işgal ettiğin toprak, düşman
 * başkenti, yok ettiğin ordu ve kaba askerî üstünlük. Pozitif değer `a` önde
 * demektir.
 *
 * NEDEN DÖRT: eski hesap yalnız işgal + güçtü ve savaşın iki en somut
 * sonucunu görmüyordu. Ölçümde 6.1 kat üstün, 105 tümenlik bir ordu düşmanın
 * başkentini alıp ordusunu dağıttığı hâlde üç yılda +28 topluyordu; o skorla
 * tek bir sınır kümesi bile satın alınamıyordu.
 */
/**
 * Kümenin `nationId` elindeki zafer puanı payı (0-1): merkez hex %75, kalan
 * hexler %25. Küme döngüsü kısmi işgal payı kadar puan kımıldatır — savaş
 * temposu "son kareyi de al" şartına kilitlenmez, cephe ilerledikçe skor akar.
 */
function shareControlledBy(world, province, nationId) {
  let count = 0;
  for (const idx of province.tileIdx) {
    if (controllerOf(world.tiles[idx]) === nationId) count++;
  }
  const hexes = count / Math.max(1, province.tileIdx.length);
  const center = province.center && controllerOf(province.center) === nationId ? 1 : 0;
  return VICTORY_POINT_SHARE * center + (1 - VICTORY_POINT_SHARE) * hexes;
}

/** `b`nin ham varlığının `a` elindeki payı (0-1, zafer puanı tartısıyla). */
export function occupationShare(world, a, b) {
  let held = 0;
  let total = 0;
  for (const province of world.provinces ?? []) {
    if (province.owner !== b) continue;
    const value = provinceValue(world, province);
    total += value;
    held += value * shareControlledBy(world, province, a);
  }
  return total > 0 ? held / total : 0;
}

/** Ezici zaferin işgal eşiği: başkentle birlikte varlığın yarısı. */
export const CRUSHING_SHARE = 0.5;

/**
 * EZİCİ ZAFER: `a`, `b`nin başkentini ve varlığının en az yarısını tutuyor.
 * Masada iki şey açılır: küme tavanı kalkar (yalnız bütçe ve mutlak çizgi) ve
 * vassallık güç oranına bakmadan istenebilir — ordusu dağılmış, başkenti
 * düşmüş devletin "2.5 kat zayıf" olması beklenmez. Başkent yine masaya
 * gelmez: barış devlet silmez (capitalProvinceOf), kalan devlet vassal olur.
 */
export function crushingVictory(world, a, b) {
  if (!atWar(world, a, b) || !holdsCapital(world, a, b)) return false;
  return occupationShare(world, a, b) >= CRUSHING_SHARE;
}

/** Bu savaşta `a`nın masadaki küme tavanı (ezici zaferde kalkar). */
export function demandLimitFor(world, a, b, score = warScore(world, a, b)) {
  const limit = demandLimit(score, { crushing: score >= LAND_FLOOR && crushingVictory(world, a, b) });
  // BARIŞ DEVLET SİLMEZ, ezici zaferde de: en az bir küme kalır. Ezici
  // zaferde başkent de masaya geldiği için (protectedCapital) son kümeyi
  // tavan korur. Ölçüldü (160×96 × 45 yıl): bu kapı yokken ezici zafer
  // küçük devletleri bütünüyle ilhak ediyordu, ulus sayısı 204 → 182.
  if (!limit) return 0;
  let owned = 0;
  for (const province of world.provinces ?? []) {
    if (province.owner === b && province.econ) owned++;
  }
  return Math.min(limit, Math.max(0, owned - 1));
}

export function warScore(world, a, b) {
  return atWar(world, a, b) ? scoreCore(world, a, b).total : 0;
}

/**
 * SKORUN DÖKÜMÜ (barış masası): warScore ile AYNI çekirdekten okunur — iki
 * ayrı hesap olsaydı masadaki kırılım skorla ayrışırdı. Toplamın kayan nokta
 * sırası eskisiyle birebir (parmak izi değişmez). Kalemler tam sayıdır ve
 * toplamları skora eşittir (roundedParts).
 */
export function warScoreParts(world, a, b) {
  if (!atWar(world, a, b)) {
    return {
      total: 0, held: 0, lost: 0, theirCapitalHeld: false, ourCapitalHeld: false,
      theirLosses: 0, ourLosses: 0, edge: 0, parts: [],
    };
  }
  const core = scoreCore(world, a, b);
  return { ...core, parts: roundedParts(core.raw, core.total) };
}

function scoreCore(world, a, b) {
  let held = 0;
  let lost = 0;
  let theirTotal = 0;
  let ourTotal = 0;
  // Tartı HAM değerdir: masadaki fiyatın tavanı/indirimi cepheyi eğmesin.
  const shareOf = (province, nationId) => shareControlledBy(world, province, nationId);
  for (const province of world.provinces ?? []) {
    if (province.owner === b) {
      const value = provinceValue(world, province);
      theirTotal += value;
      held += value * shareOf(province, a);
    } else if (province.owner === a) {
      const value = provinceValue(world, province);
      ourTotal += value;
      lost += value * shareOf(province, b);
    }
  }
  // İşgal payı asıl belirleyicidir: toprak tutmadan savaş kazanılmış sayılmaz.
  // Doyum noktası var (bkz. OCCUPATION_GAIN): büyük bir imparatorluğun
  // sınırında kazanılan gerçek zafer, yüzde olarak küçük diye silinmesin.
  const gain = (share) => clamp(share * OCCUPATION_GAIN, 0, 1);
  const heldShare = held / Math.max(1, theirTotal);
  const lostShare = lost / Math.max(1, ourTotal);
  const occupation = gain(heldShare) - gain(lostShare);
  const theirCapital = holdsCapital(world, a, b);
  const ourCapital = holdsCapital(world, b, a);
  const capital = theirCapital - ourCapital;
  const theirLosses = attritionShareOf(world, a, b, b);
  const ourLosses = attritionShareOf(world, a, b, a);
  const attrition = theirLosses - ourLosses;
  const mine = nationStrength(world, world.nations[a]);
  const theirs = nationStrength(world, world.nations[b]);
  const edge = (mine - theirs) / Math.max(1, mine + theirs);
  const total = occupation * WAR_SCORE_WEIGHTS.occupation
    + capital * WAR_SCORE_WEIGHTS.capital
    + attrition * WAR_SCORE_WEIGHTS.attrition
    + edge * WAR_SCORE_WEIGHTS.strength;
  return {
    total: clamp(Math.round(total * MAX_WAR_SCORE), -MAX_WAR_SCORE, MAX_WAR_SCORE),
    held: heldShare,
    lost: lostShare,
    theirCapitalHeld: theirCapital > 0,
    ourCapitalHeld: ourCapital > 0,
    theirLosses,
    ourLosses,
    edge,
    raw: {
      occupation: occupation * WAR_SCORE_WEIGHTS.occupation * MAX_WAR_SCORE,
      capital: capital * WAR_SCORE_WEIGHTS.capital * MAX_WAR_SCORE,
      attrition: attrition * WAR_SCORE_WEIGHTS.attrition * MAX_WAR_SCORE,
      strength: edge * WAR_SCORE_WEIGHTS.strength * MAX_WAR_SCORE,
    },
  };
}

/**
 * Kalemleri tam sayıya yuvarlar ve TOPLAMI SKORA EŞİTLER (en büyük kalan
 * yöntemi): ayrı ayrı yuvarlanınca 12 + 15 + 5 = 33 yazıp skor 32 diyordu.
 * Tavan (±100) kestiyse fark en büyük kaleme yazılır.
 */
function roundedParts(raw, score) {
  const ids = Object.keys(raw);
  const out = ids.map((id) => ({
    id,
    max: WAR_SCORE_WEIGHTS[id] * MAX_WAR_SCORE,
    raw: raw[id],
    points: Math.trunc(raw[id]),
  }));
  let left = score - out.reduce((sum, part) => sum + part.points, 0);
  const step = Math.sign(left);
  // Kalanı, kesirli kısmı yöne en yakın kalemlere birer birer dağıt.
  const order = [...out].sort((x, y) => (
    step * ((y.raw - y.points) - (x.raw - x.points)) || ids.indexOf(x.id) - ids.indexOf(y.id)
  ));
  for (let i = 0; left !== 0 && i < order.length; i++) {
    order[i].points += step;
    left -= step;
  }
  if (left !== 0) {
    const biggest = [...out].sort((x, y) => Math.abs(y.raw) - Math.abs(x.raw))[0];
    biggest.points += left;
  }
  return out;
}

/** Teklifin toplam bedeli: istenen kümeler + talepler eksi verilen kümeler. */
export function offerCost(world, offer) {
  const provinces = (list) => (list ?? []).reduce((sum, key) => (
    sum + provinceWarCost(world, provinceFromKey(world, key))
  ), 0);
  const terms = (offer?.terms ?? []).reduce(
    (sum, id) => sum + (PEACE_TERMS[id]?.cost ?? 0), 0,
  );
  return provinces(offer?.demands) + terms - provinces(offer?.concessions);
}

/** Vassallik açık ara zayıf düşmandan ya da ezici zaferde istenebilir. */
export function canVassalize(world, a, b) {
  if (!(world.nations[b].tiles > 0)) return false;
  const mine = nationStrength(world, world.nations[a]);
  const theirs = nationStrength(world, world.nations[b]);
  return mine > theirs * 2.5 || crushingVictory(world, a, b);
}

/**
 * Serbest bırakılan kümenin gideceği devlet: aynı kültürden, yaşayan, iki
 * tarafın dışında bir ulus. Sınır komşusu olan önce gelir (akraba toprağa
 * yapışır); yoksa başkenti en yakın akraba. Akraba yoksa kayıtlı yedek
 * (halkın Özgür Devlet yuvası, bkz. registerLiberationFallback) denenir.
 * Hiçbiri yoksa -1: küme serbest bırakılamaz — sahipsiz toprak üretilmez.
 */
export function liberationHeir(world, province, a, b) {
  return resolveLiberationHeir(world, province, a, b).heir;
}

/** Yaşayan akraba mirasçı (eski kural, değişmedi): komşu önce, yoksa en yakın başkent. */
function livingKinHeir(world, province, a, b) {
  const kin = (id) => {
    const nation = world.nations[id];
    return id >= 0 && id !== a && id !== b && nation?.alive && nation.culture === province.culture;
  };
  for (const neighborId of province.neighbors ?? []) {
    const owner = world.provinces?.[neighborId]?.owner;
    if (kin(owner)) return owner;
  }
  let best = -1;
  let bestDistance = Infinity;
  for (const nation of world.nations) {
    if (!kin(nation.id) || !nation.capital) continue;
    const distance = world.wrapDistance(
      nation.capital.q, nation.capital.r, province.center.q, province.center.r,
    );
    if (distance < bestDistance) {
      best = nation.id;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * KURTARMA YEDEĞİ KAYDI (redesign D2/D7, P1 dikişi). Yaşayan akraba yoksa
 * kümenin halkı kendi Özgür Devleti'ne (uyuyan yuvaya) gidebilmeli; yuvayı
 * uyandırma kodu nationBirth.js'te yaşar (P3) ve buraya kendini kaydeder.
 * peace.js hiçbir şey içe almaz: nationBirth → peace yönü serbest, tersi
 * döngü kurardı (§3 #14).
 *
 * Bir yedek iki fonksiyon taşır:
 *   heir(world, province, a, b) → ulus kimliği ya da -1 (taraflardan biri olamaz)
 *   claim(game, province, heir, {a, b}) → true: kümeyi devralır VE gerekiyorsa
 *     yuvayı AYNI çağrıda uyandırır. Uyuyan yuva tur evreleri ya da kayıt
 *     arasında toprak tutmaz (D7).
 * Kayıt boşken her şey eski kuraldır: akrabası olmayan küme serbest kalmaz.
 */
export function registerLiberationFallback(fallback) {
  if (typeof fallback?.heir !== 'function' || typeof fallback?.claim !== 'function') {
    throw new TypeError('registerLiberationFallback: { heir, claim } fonksiyonları gerekli');
  }
  return addTo(liberationFallbacks(), fallback);
}

/**
 * Kayıt listeleri modül gövdesi koşmadan da var olmalı: peace.js bir içe alma
 * döngüsünün içinde (peace → diplomacy → units → levy → provinces → culture →
 * culturePolicy → economy → peace). Döngüde peace.js'ten önce değerlendirilen
 * bir modül yükleme anında kaydolursa modül düzeyi `const` henüz TDZ'de olur
 * ve ReferenceError atar. Fonksiyon bildirimi örnekleme anında hazırdır;
 * liste onun özelliğinde tembel kurulur.
 */
function liberationFallbacks() {
  return (liberationFallbacks.list ??= []);
}

function peaceHooks() {
  return (peaceHooks.list ??= []);
}

/** Kayıt sırası korunur (determinizm), aynı fonksiyon iki kez girmez; dönen fonksiyon kaydı siler. */
function addTo(list, entry) {
  if (!list.includes(entry)) list.push(entry);
  return () => {
    const index = list.indexOf(entry);
    if (index >= 0) list.splice(index, 1);
  };
}

/**
 * Mirasçı ve onu veren yedek (yaşayan akrabaysa yedek null). Önce halkın
 * KENDİ devleti (yuva), akraba ancak yuva olamıyorsa (Kerem 2026-11-23:
 * kurtarılan halk var olan bir ülkeyi büyütmesin, yeni ülke olsun).
 */
function resolveLiberationHeir(world, province, a, b) {
  for (const fallback of liberationFallbacks()) {
    const heir = fallback.heir(world, province, a, b);
    if (Number.isInteger(heir) && heir >= 0 && heir !== a && heir !== b) return { heir, fallback };
  }
  return { heir: livingKinHeir(world, province, a, b), fallback: null };
}

export function termAvailable(world, a, b, termId) {
  // Koalisyonun hedefi üyeyi vasal yapamaz: ceza ödüle dönüyordu, hedef
  // üyelerden vasal ve tazminat topluyordu (toprak zaten kapalı, bkz.
  // occupiedProvincesOf). Tazminat ve imtiyaz açık kalır.
  if (termId === 'VASSALIZE') {
    const rec = relation(world, a, b);
    if (rec?.reason === 'coalition' && rec.aggressor === b) return false;
    return canVassalize(world, a, b);
  }
  if (termId === 'LIBERATE') return liberationTargets(world, a, b, { first: true }).length > 0;
  return true;
}

/**
 * Kurtarmanın koparacağı kümeler: `b`nin yabancı kültürlü, mirasçısı olan
 * kümeleri — BAŞKENT HARİÇ. Başkent kümesinin kültürü ulusunkinden farklı
 * olabiliyor (kardeş halk, mozaik; 6 tohumda dünya başına 4-8 ulus): kurtarma
 * başkenti de koparıyor, kayıt yabancı karede kalıyordu ve sonraki barış
 * kalan her kümeyi korumasız alıyordu. Barış devlet silmez: başkent kalır.
 * Ekran bu listeyi önizleme olarak basar (kaç state kopacak).
 */
export function liberationTargets(world, a, b, { first = false } = {}) {
  const target = world.nations[b];
  const capital = capitalProvinceOf(world, b);
  const out = [];
  for (const province of world.provinces ?? []) {
    if (province.owner !== b || !province.econ || province === capital) continue;
    if (province.culture === target.culture) continue;
    if (liberationHeir(world, province, a, b) < 0) continue;
    out.push(province);
    if (first) break;
  }
  return out;
}

/**
 * Haritadaki kareden masadaki küme: barış ekranı hexe tıklatır, teklif
 * kümeyi taşır. Yalnız karşı tarafın *egemenliğindeki* kümeler istenebilir.
 */
export function demandKeyForTile(world, tile, targetId, takerId = null) {
  const province = world.provinces?.[tile?.provinceId];
  if (!province || province.owner !== targetId) return null;
  // Haritadan tıklanan başkent de masaya gelmez (capitalProvinceOf).
  if (province === protectedCapital(world, takerId, targetId)) return null;
  return provinceKeyOf(province);
}

export function concedeKeyForTile(world, tile, ownId) {
  const province = world.provinces?.[tile?.provinceId];
  if (!province || province.owner !== ownId) return null;
  if (province === capitalProvinceOf(world, ownId)) return null;
  return provinceKeyOf(province);
}

/**
 * Karşı taraf bu teklifi kabul eder mi? Kural basit ve okunur: istediğin
 * toprağın bedeli, elindeki warscore'u aşamaz. Verdiğin toprak bedeli düşürür,
 * yani kaybeden taraf da masaya bir şey koyarak anlaşma satın alabilir.
 */
/**
 * Teklifi ALAN tarafin masadan kalkma esigi. Kazanan taraf bedava imzalamaz;
 * ikinci cephe, coken istikrar ve uzayan savas esigi gevsetir.
 *
 * Yorgunluk tavani 15 puan / 312 hafta (6 yil): boylece gercek bir tikanma
 * eninde sonunda beyaz barisla kapanabilir (donmus savas gec oyunun en buyuk
 * karar bosluguydu) ama TAZE bir zafer asla bedavaya geri verilmez.
 */
/** En ucuz barış şartı: hiç toprak tutmayan kazananın bile bir beklentisi var. */
const CHEAPEST_TERM = Math.min(...Object.values(PEACE_TERMS).map((term) => term.cost));

/**
 * Kazananın masada bekleyebileceği azami değer.
 *
 * Warscore tek başına yetmez. Fiyatlar artık düşmanın ülkesindeki paydan
 * türüyor ve tavanlı; bir ülkeden bir anlaşmayla alınabilecek TOPLAM da bu
 * yüzden sınırlı. Beklentiyi bu sınırla kesmezsek kazanan taraf masanın hiç
 * veremeyeceği bir bedeli bekler ve savaş donar.
 *
 * Ölçüt neden yalnız toprak: şart (tazminat, imtiyaz, vassallık) her zaman
 * TEKLİFİ VERENİN lehinedir, yani kaybeden taraf şart sunamaz. Kaybedenin
 * masaya koyabileceği tek şey topraktır; beklenti ondan büyük olamaz.
 */
export function warExpectation(world, receiverId, proposerId) {
  const score = warScore(world, receiverId, proposerId);
  if (score <= 0) return score;
  let held = 0;
  const limit = demandLimitFor(world, receiverId, proposerId, score);
  for (const { cost } of affordableOccupied(world, receiverId, proposerId, score, limit)) held += cost;
  // Hiç toprak tutmuyorsa bile bedavaya imzalamaz: en ucuz şart kadarını bekler.
  return Math.min(score, Math.max(held, CHEAPEST_TERM));
}

/**
 * Bütçenin satın aldığı işgal: `a`nın tuttuğu `b` kümeleri, pahalıdan ucuza,
 * toplamı `budget`ı aşmadan ve küme tavanı içinde. Kazananın beklentisi ile
 * kaybedenin teslim teklifi (ai.surrenderOffer) AYNI listeyi okur: biri sayı,
 * öteki bütçe saysaydı teslim teklifi beklentiyi hiç karşılamazdı.
 */
export function affordableOccupied(world, a, b, budget, maxTiles = demandLimitFor(world, a, b)) {
  const out = [];
  let spent = 0;
  for (const entry of occupiedProvincesOf(world, a, b)) {
    if (out.length >= maxTiles) break;
    if (spent + entry.cost > budget) continue;
    out.push(entry);
    spent += entry.cost;
  }
  return out;
}

/**
 * Kaybedenin TESLİM teklifi (ai.surrenderOffer): kazananın skorunun satın
 * aldığı toprak, kazananın masada kendi kuracağı sırayla — önce tuttuğu,
 * sonra ona komşu cephe ötesi (buildOffer ile aynı seçim). Eskiden yalnız
 * işgal edilmiş küme verilirdi; barışların yarısı teslimle bitiyor ve
 * savaşlar 20 haftada kapanıyordu: kazanan 37-47 puanla ortalama 1.5 küme
 * alıyordu (ölçüldü, 160×96, 400 hafta).
 */
export function surrenderLand(world, winner, loser, budget) {
  const limit = demandLimitFor(world, winner, loser);
  return contiguousPick(world, winner, occupiedProvincesOf(world, winner, loser),
    (entry, spent, count) => spent + entry.cost <= budget && count < limit,
    frontierProvincesOf(world, winner, loser));
}

/**
 * Toprak talebi doydu mu: küme tavanı doldu ya da bütçeye sığan işgal edilmiş
 * küme kalmadı. YZ kazananın masaya oturma sinyali (ai.js "saturated"):
 * eskiden sayı tavanına bakıyordu, tavan bütçeden önce bağladığı için.
 */
export function landSaturated(world, a, b, offer, budget) {
  const score = warScore(world, a, b);
  const demands = new Set(offer?.demands ?? []);
  if (demands.size >= demandLimitFor(world, a, b, score)) return true;
  let spent = 0;
  for (const key of demands) spent += provinceWarCost(world, provinceFromKey(world, key));
  return !occupiedProvincesOf(world, a, b).some((entry) => (
    !demands.has(provinceKeyOf(entry.province)) && spent + entry.cost <= budget
  ));
}

export function acceptanceTolerance(world, receiverId, proposerId) {
  const receiver = world.nations[receiverId];
  let fronts = 0;
  for (const other of world.nations) {
    if (other.alive && other.id !== receiverId && atWar(world, other.id, receiverId)) fronts++;
  }
  const rec = world.relations?.[receiverId]?.[proposerId];
  const weeks = Math.max(0, (world.turn ?? 0) - (rec?.since ?? 0));
  const weariness = clamp(weeks / 312, 0, 1) * 15;
  // YORGUNLUK DALI (redesign D5, P1'de uyur): `politics.exhaustion` sayıyken
  // "irade < 0.2 → +20" ile "hafta/312 × 15" yerine +35 × yorgunluk (aynı
  // azami). Barışı iradenin çöküşü değil savaşın bedeli getirir. Dal ayrı
  // ifade: eski toplamın sırası (kayan nokta) olduğu gibi kalır.
  const exhaustion = receiver?.politics?.exhaustion;
  const raw = typeof exhaustion === 'number'
    ? 10 + Math.max(0, fronts - 1) * 15
      + ((receiver?.stability ?? 0.6) < 0.4 ? 15 : 0)
      + 35 * clamp(exhaustion, 0, 1)
    : 10 + Math.max(0, fronts - 1) * 15
      + ((receiver?.stability ?? 0.6) < 0.4 ? 15 : 0)
      // TESLİM: savaş desteği çökmüş ülke kötü barışı da kabul eder.
      + ((receiver?.warSupport ?? 0.5) < 0.2 ? 20 : 0)
      + weariness;
  // TAVAN: tolerans, kazanilan ustunlugun tamamini silemez.
  //
  // Bu kapi canli oyunda yakalandi (seed BETA1836, 1840, Vasheim-Draesh):
  // Draesh 37-0 ondeydi ama iki cephede savasiyor ve istikrari %40'in
  // altindaydi; tolerans 45.9'a cikip 37'lik ustunlugu tamamen yutuyor ve
  // BEDAVA BEYAZ BARIS yine kabul ediliyordu — BUG-009 baska bir yoldan geri
  // gelmisti. Yorgunluk talebi ucuzlatmali, SIFIRLAMAMALI.
  //
  // Kazanan taraf ustunlugunun en az %40'ini masada ister.
  const lead = warExpectation(world, receiverId, proposerId);
  return lead > 0 ? Math.min(raw, lead * 0.6) : raw;
}

/**
 * Teklif, ALICININ beklentisini karsiliyor mu? Tek dogruluk kaynagi budur:
 * oyuncu masasi ve YZ karari ayni fonksiyondan gecer.
 *
 * NEDEN TEK KAYNAK: iki ayri yol vardi. `ai.js` zaten "kazanan beyaz barisi
 * reddeder" kuralini isletiyordu, ama YALNIZ YZ-YZ arasinda; oyuncunun
 * masasindaki `offerRefusal` bedeli sifir olan her teklifi kosulsuz kabul
 * ediyordu (`if (cost <= 0) return null`). Beta bunu tam olarak boyle yakaladi:
 * -25 skorla, iki sehri isgal altindayken bedava beyaz baris.
 */
export function offerMeetsExpectation(world, receiverId, proposerId, offer) {
  const hope = warExpectation(world, receiverId, proposerId);
  const tolerance = acceptanceTolerance(world, receiverId, proposerId);
  return offerValueFor(world, offer) >= hope - tolerance;
}

/**
 * Masanın açılmasına kalan hafta: savaşın ilk MIN_WAR_TURNS haftası kapalı.
 * Kapı eskiden yalnız düğmelerdeydi (diplomasi satırı, savaş çubuğu); ülke
 * özetindeki savaş bayrağı masayı ilk haftada açıyor ve imza geçiyordu.
 * Artık imzanın kendisi de bakar (offerRefusal). YZ zaten bu kapıdan sonra
 * teklif ediyordu (ai.js), sıra değişmez.
 */
export function talksLockedFor(world, a, b) {
  const rec = relation(world, a, b);
  if (!rec || !atWar(world, a, b)) return 0;
  return Math.max(0, MIN_WAR_TURNS - ((world.turn ?? 0) - (rec.since ?? 0)));
}

/** Teklifin neden reddedildiği; kabul edilirse null. */
export function offerRefusal(world, a, b, offer, { consent = false } = {}) {
  const locked = talksLockedFor(world, a, b);
  if (locked > 0) return `Peace talks open after ${locked} more week${locked === 1 ? '' : 's'} of war.`;
  const demands = offer?.demands ?? [];
  // RIZA: teklifi ALAN taraf (oyuncu, "Accept terms") kendi kararını verdi.
  // Bütçe ve beklenti onun yerine karar veren kapılardı; teklif kurulduktan
  // sonra cephe oyuncu lehine kayınca oyuncu kendi kabulünü imzalayamıyor,
  // teklif de masadan siliniyordu. Yapısal kapılar (şart uygulanabilir mi,
  // mutlak küme çizgisi) kalır.
  if (consent) {
    if (demands.length > MAX_DEMAND_PROVINCES) return 'Too many states in one treaty.';
    for (const termId of offer?.terms ?? []) {
      if (!termAvailable(world, a, b, termId)) return `${PEACE_TERMS[termId]?.name ?? 'That demand'} no longer applies.`;
    }
    return null;
  }
  const score = Math.max(0, warScore(world, a, b));
  const limit = demandLimitFor(world, a, b, score);
  if (demands.length > limit) {
    return limit === 0
      ? 'They will not cede an inch: your war score buys no territory yet.'
      : `Your war score supports no more than ${limit} state${limit === 1 ? '' : 's'} in one treaty.`;
  }
  for (const termId of offer?.terms ?? []) {
    if (!termAvailable(world, a, b, termId)) {
      return `${PEACE_TERMS[termId]?.name ?? 'That demand'} cannot be imposed on them.`;
    }
  }
  const cost = offerCost(world, offer);
  if (cost > score) return `They refuse: the demand exceeds your war score by ${cost - score}.`;
  if (!offerMeetsExpectation(world, b, a, offer)) {
    const shortfall = Math.max(1, Math.ceil(
      warExpectation(world, b, a) - acceptanceTolerance(world, b, a) + cost,
    ));
    return `They are winning and will not sign for nothing — they expect about ${shortfall} more at the table.`;
  }
  return null;
}

export function offerAcceptable(world, a, b, offer) {
  return offerRefusal(world, a, b, offer) === null;
}

/**
 * Masada istenebilecek şey, cephede tutulan şeydir: `a`nın en az
 * `OCCUPATION_CLAIM_SHARE` kadarını işgal ettiği `b` kümeleri, değerlisinden
 * ucuzuna. Devir küme bütünüyle olur (sınır kümeyi bölmez), o yüzden tutulmayan
 * kısım fiyata biner — bkz. `provinceWarCost` işgal indirimi.
 *
 * TAM işgal şartı ölçümde ölü bir kapıydı: 50 yıllık koşuda hiçbir taraf
 * hiçbir kümenin son karesini alamadığı için YZ hep boş teklif kuruyor ve her
 * savaş beyaz barışla kapanıyordu.
 */
export function occupiedProvincesOf(world, a, b) {
  // KOALISYONUN HEDEFI UYELERDEN TOPRAK ALAMAZ. Koalisyon cezaydi ama odule
  // donuyordu: uyeler hedefin %25 gucunde tek tek katiliyor, yenilip toprak
  // veriyordu. Olculdu (3 tohum, 18 yil): hedef uyelerden 111-181 kume aldi,
  // 29-58 kaybetti; savaslarin %73-83'u koalisyondu ve el degistiren toprak
  // koalisyon kapaliyken %12-18, acikken %23-31 idi. Hedef savunmayi
  // kazanabilir, masadan yalniz toprak disi sart alir.
  const rec = relation(world, a, b);
  if (rec?.reason === 'coalition' && rec.aggressor === b) return [];
  const held = [];
  const capital = protectedCapital(world, a, b);
  for (const province of world.provinces ?? []) {
    if (province.owner !== b || !province.econ) continue;
    // Başkent state'i masaya gelmez (barış devlet silmez), ezici zafer hariç (protectedCapital).
    if (province === capital) continue;
    let count = 0;
    for (const idx of province.tileIdx) {
      if (controllerOf(world.tiles[idx]) === a) count++;
    }
    const share = count / Math.max(1, province.tileIdx.length);
    // Merkezi (zafer puanı) tutulan küme de masaya gelir: warscore onun
    // payının %75'ini zaten sayıyor. Yalnız hex payına bakınca skor yüksek
    // ama masa boş kalıyordu — merkezleri alıp kenarlarına yayılamayan ordu
    // (ölçüldü: kazananın talep ettiği barışlarda ortalama skor 51, masaya
    // gelebilen küme 0.18).
    if (share < OCCUPATION_CLAIM_SHARE && controllerOf(province.center) !== a) continue;
    held.push({ province, share, cost: provinceWarCost(world, province) });
  }
  return held.sort((x, y) => y.cost - x.cost);
}

/**
 * TOPRAK SECIMI BITISIK OLUR — "border gore" buradan cikiyordu.
 *
 * Eski secim `occupiedProvincesOf`u maliyete gore siralayip butcenin yettigi
 * EN PAHALI kumeleri aliyordu; bitisiklige hic bakmiyordu. Sonucu haritanin
 * obur ucunda birakilan ada kumelerdi. Olculdu (800 hafta, iki tohum):
 * savasli dunyada ulke basina ortalama parca sayisi 1.89-2.38, barisci
 * dunyada 1.18-1.40 — ve en kotu ornekler 48 kumeyi ALTI ayri parcada
 * tasiyordu.
 *
 * Yeni kural: her adimda, alanin BUGUNKU sinirina (ya da bu masada daha once
 * secilmis bir kumeye) komsu olan adaylardan en degerlisi alinir. Komsu aday
 * kalmadiginda secim durur -- kalan butce sartlara akar. Bilerek: "bitisik
 * kalamiyorsam toprak yerine tazminat" bir devletin makul davranisidir,
 * kopuk bir cep acmaktan iyidir.
 */
function contiguousPick(world, taker, candidates, canAfford, frontier = []) {
  const picked = [];
  if (!candidates.length && !frontier.length) return picked;
  // Alanin mevcut sinirina komsu olan her kume "ulasılabilir" sayilir.
  const reachable = new Set();
  const addNeighbours = (province) => {
    for (const id of province.neighbors ?? []) reachable.add(id);
  };
  for (const province of world.provinces ?? []) {
    if (province.owner === taker) addNeighbours(province);
  }
  const rest = [...candidates];
  let spent = 0;
  for (;;) {
    // Adaylar zaten deger sirasinda (occupiedProvincesOf maliyete gore
    // siralar). Iki kapi: bana KOMSU olacak, ve dusmani IKIYE BOLMEYECEK.
    // Bitisiklik TERCIHTIR, SART DEGIL. Sart yapinca muzaffer saldirgan
    // hicbir sey alamiyordu: isgal ettigi kume kendi kume grafina komsu
    // degilse masadan eli bos kalkiyordu (audit:war-outcome CRITICAL verdi,
    // "Your war score supports no more than 1 province"). Once komsu adaya
    // bakilir; yoksa en degerli uygun adaya dusulur.
    let index = rest.findIndex((entry) => reachable.has(entry.province.id)
      && canAfford(entry, spent, picked.length));
    if (index < 0) index = rest.findIndex((entry) => canAfford(entry, spent, picked.length));
    if (index < 0) break;
    const [entry] = rest.splice(index, 1);
    picked.push(entry);
    spent += entry.cost;
    addNeighbours(entry.province);
  }
  // CEPHE ÖTESİ (ikinci kat): işgal edilmiş toprak bittiyse artan bütçe,
  // yalnız bize ya da bu masada alınana KOMŞU kümeye harcanır — ada olmaz.
  const beyond = [...frontier];
  for (;;) {
    const index = beyond.findIndex((entry) => reachable.has(entry.province.id)
      && canAfford(entry, spent, picked.length));
    if (index < 0) break;
    const [entry] = beyond.splice(index, 1);
    picked.push(entry);
    spent += entry.cost;
    addNeighbours(entry.province);
  }
  return picked;
}

/**
 * CEPHE ÖTESİ: `b`nin işgal edilmemiş (masaya `occupiedProvincesOf`dan
 * gelmeyen), başkent olmayan ve `a`nın toprağına ya da işgaline komşu
 * kümeleri; tam fiyatla (işgal indirimi yok), pahalıdan ucuza.
 *
 * NEDEN: oyuncu masada haritadan HER kümeye tıklayabiliyordu (fiyatı tam),
 * YZ ise yalnız işgal ettiğini isteyebiliyordu. Kazananın talep ettiği
 * barışlarda ortalama skor 43-51 iken masaya gelebilen küme 0.2-0.3'tü:
 * bütçe şartlara akıyor, sınır kımıldamıyordu (Kerem: "peacede çok az toprak
 * alabiliyoruz, o yüzden cansız kalıyor dünya"). HOI4 de işgal edilmemiş
 * state'i daha pahalıya verir. Koalisyon kuralı aynıdır.
 */
export function frontierProvincesOf(world, a, b) {
  const rec = relation(world, a, b);
  if (rec?.reason === 'coalition' && rec.aggressor === b) return [];
  const occupied = new Set(occupiedProvincesOf(world, a, b).map((entry) => entry.province.id));
  const touching = new Set();
  for (const province of world.provinces ?? []) {
    if (province.owner === a || occupied.has(province.id)) {
      for (const id of province.neighbors ?? []) touching.add(id);
    }
  }
  const capital = capitalProvinceOf(world, b);
  const out = [];
  for (const province of world.provinces ?? []) {
    if (province.owner !== b || !province.econ || province === capital) continue;
    if (occupied.has(province.id) || !touching.has(province.id)) continue;
    out.push({ province, share: 0, cost: provinceWarCost(world, province), beyond: true });
  }
  return out.sort((x, y) => y.cost - x.cost);
}

/**
 * Şartların istenme sırası. Kalıcı olanlar (vassallık, bağımsızlık) önce
 * denenir; bütçe yetmezse süreli olanlara düşülür.
 */
const TERM_PRIORITY = [
  'VASSALIZE', 'LIBERATE', 'REPARATIONS', 'CONCESSION', 'DEMILITARIZE',
];

/**
 * Warscore bütçesiyle bir teklif kurar. Oyuncunun masada elle yaptığının
 * aynısı: önce tutulan toprak, kalan bütçe şartlara. Bütçe yoksa sonuç beyaz
 * barıştır — "savaşı bitirelim, kimse bir şey almasın".
 *
 * `appetite` bütçenin ne kadarının harcanacağını söyler; YZ her seferinde
 * son kuruşuna kadar dayatmasın diye vardır.
 */
export function buildOffer(world, a, b, options = {}) {
  const score = Math.max(0, warScore(world, a, b));
  const {
    appetite = 1, maxTiles = demandLimitFor(world, a, b, score), termShare = 0, frontier = true,
  } = options;
  const offer = { demands: [], concessions: [], terms: [] };
  const budget = Math.floor(score * clamp(appetite, 0, 1));
  if (budget <= 0) return offer;

  // Toprak her zaman önce gelirse şartlar hiç alınmaz: en ucuz şart bile birkaç
  // province ediyor. `termShare` bütçenin bir kısmını masada tutar, böylece
  // "toprak yerine tazminat" diyen bir barış da mümkün olur.
  const reserved = Math.floor(budget * clamp(termShare, 0, 1));
  let left = budget - reserved;
  // NOT: sayim `contiguousPick`in KENDI sayacindan gelir. Ilk yazimda burada
  // `offer.demands.length` okunuyordu, ama demands secim BITTIKTEN sonra
  // dolduruluyor: sayac hep 0 kaliyor, tavan hic uygulanmiyor ve teklif
  // warscore'un izin verdiginden fazla kume istiyordu. Muzaffer saldirgan
  // masadan eli bos kalkiyordu (audit:war-outcome CRITICAL).
  for (const { province, cost } of contiguousPick(world, a, occupiedProvincesOf(world, a, b),
    (entry, spent, count) => spent + entry.cost <= left && count < maxTiles,
    frontier ? frontierProvincesOf(world, a, b) : [])) {
    offer.demands.push(provinceKeyOf(province));
    left -= cost;
  }
  // Toprağa harcanmayan bütçe de şartlara akar; hiçbir puan boşa gitmez.
  left += reserved;
  for (const termId of TERM_PRIORITY) {
    const term = PEACE_TERMS[termId];
    if (!term || term.cost > left) continue;
    if (!termAvailable(world, a, b, termId)) continue;
    offer.terms.push(termId);
    left -= term.cost;
  }
  return offer;
}

/**
 * Teklifin *alıcı* için net değeri. Negatif sayı "bu kadarını kaybediyorum"
 * demektir. `offerCost` teklifi verenin gözünden bakar; masanın iki tarafı
 * olduğu için karşı tarafın hesabı da gerekli.
 */
export function offerValueFor(world, offer) {
  return -offerCost(world, offer);
}

/**
 * Süreli anlaşma şartını kaydeder. Etkiler tek yerde tutulur ki hangi ülkenin
 * neye tabi olduğu tek bakışta okunsun ve süre dolunca temizlenebilsin.
 */
function addTreaty(nation, treaty) {
  nation.treaties = (nation.treaties ?? []).filter(
    (existing) => existing.type !== treaty.type || existing.partner !== treaty.partner,
  );
  nation.treaties.push(treaty);
}

export function treatiesOf(nation) {
  return nation?.treaties ?? [];
}

/** Bir ülke şu an bu şarta tabi mi? */
export function underTreaty(nation, type, turn) {
  return treatiesOf(nation).some(
    (treaty) => treaty.type === type && (treaty.until ?? Infinity) > turn,
  );
}

/** Süresi dolan şartlar temizlenir; her tur bir kez çağrılır. */
export function expireTreaties(world, turn) {
  for (const nation of world.nations) {
    if (!nation.treaties?.length) continue;
    nation.treaties = nation.treaties.filter((treaty) => (treaty.until ?? Infinity) > turn);
  }
}

/** Toprak dışı şartların uygulanması. */
function applyTerms(game, a, b, terms) {
  const world = game.world;
  const turn = game.turns.turn;
  const winner = world.nations[a];
  const loser = world.nations[b];
  for (const termId of terms ?? []) {
    const term = PEACE_TERMS[termId];
    if (!term || !termAvailable(world, a, b, termId)) continue;
    if (termId === 'LIBERATE') {
      // Yabancı kültürlü kümeler kendi halkının devletine katılır: imparatorluk
      // küçülür ama toprak fatihe geçmez. Eskiden küme SAHİPSİZ bırakılıyordu;
      // komşular ona şöhretsiz yerleşiyordu (ölçüldü: 20-21 küme, ilhakın
      // bedeli 191-221 şöhret) ve haritada kimsenin olmayan toprak kalıyordu.
      // Akrabası olmayan küme serbest bırakılamaz (bkz. liberationHeir).
      // Başkent kopmaz (liberationTargets): barış devlet silmez.
      const capital = capitalProvinceOf(world, b);
      for (const province of world.provinces ?? []) {
        if (province.owner !== b || !province.econ || province === capital) continue;
        if (province.culture === loser.culture) continue;
        const { heir, fallback } = resolveLiberationHeir(world, province, a, b);
        if (heir < 0) continue;
        // Yedek mirasçı (Özgür Devlet yuvası) kümeyi kendisi alır ve uyanır;
        // reddederse küme yerinde kalır (eski "akrabasız küme" kuralı).
        if (fallback) {
          if (!fallback.claim(game, province, heir, { a, b })) continue;
        } else {
          game.turns.claimAtPeace(province.center, heir);
        }
        province.econ.control = 60;
      }
      continue;
    }
    if (termId === 'VASSALIZE') {
      // Özerklik 0'dan başlar (vassals.runVassals onu hedefe taşır).
      addTreaty(loser, { type: 'VASSALIZE', partner: a, since: turn, autonomy: 0 });
      deed(world, b, a, 'vassalized', turn);
      continue;
    }
    addTreaty(loser, {
      type: termId, partner: a, since: turn, until: turn + (term.turns ?? 0),
    });
  }
  game.turns.addLog?.(`${winner.name} imposed terms on ${loser.name}.`, { silent: true });
}

/**
 * Anlaşmayı uygular. `settleOccupations` yerine *yalnız anlaşılan* kareler el
 * değiştirir; geri kalan işgaller barışla birlikte kalkar.
 */
export function signPeace(game, a, b, offer, { consent = false } = {}) {
  const world = game.world;
  if (!atWar(world, a, b)) return false;
  // `consent`: alıcı (oyuncu) teklifi kendisi kabul etti, bkz. offerRefusal.
  if (offerRefusal(world, a, b, offer, { consent }) !== null) return false;

  // Ayni kurbana kacinci savas? Seri yagma masada pahalilasir (salam freni).
  // Tavan x2.5: sinirsiz birakinca 14-tekrarli ciftler x7.5'e cikip kacak
  // dongu kuruyordu (koalisyon savasi -> ilhak -> daha cok sohret; olculdu:
  // zirve 286, esik ustu 1175 ulke-hafta/520hf). Fren isirmali, dunyayi yakmamali.
  const repeats = relation(world, a, b)?.wars ?? 1;
  const repeatScale = repeatScaleOf(repeats);
  const transfer = (keys, from, to) => {
    const taken = [];
    const capital = protectedCapital(world, to, from);
    let left = world.provinces?.filter((p) => p.owner === from && p.econ).length ?? 0;
    for (const key of keys ?? []) {
      const province = provinceFromKey(world, key);
      if (!province || province.owner !== from) continue;
      // Eski kayıttaki ya da bayat bir teklif başkenti taşısa bile devredilmez (ezici zafer hariç).
      if (province === capital) continue;
      // Son küme devredilmez: barış devlet silmez (demandLimitFor ile aynı kural).
      if (left <= 1) break;
      left--;
      taken.push(province);
      // Devir küme bütünüyle: sınır hiçbir kümeyi ikiye bölmez.
      game.turns.claimAtPeace(province.center, to);
    }
    // Fethin KALICI diplomatik bedeli masada ödenir. İşgal şöhreti yerinde
    // kalır ama asıl kaynak burasıdır — bkz. infamy.annexInfamy.
    annexInfamy(world, world.nations[to], taken, repeatScale);
    // Kaybeden hatırlar: province başına −10, tek barışta en çok −40.
    if (taken.length) deed(world, from, to, 'took_land', game.turns.turn, Math.min(TOOK_LAND_MAX, taken.length));
  };
  transfer(offer?.demands, b, a);
  transfer(offer?.concessions, a, b);
  // Ezici zaferde başkentini yitiren devlet kalan toprağında yaşar.
  relocateCapital(world, a);
  relocateCapital(world, b);
  applyTerms(game, a, b, offer?.terms);
  // Kurtarma da toprak koparır; başkent orada korunur (liberationTargets),
  // bu çağrı yalnız bayat başkent kaydını bir yuvaya taşır.
  relocateCapital(world, b);
  // ZAFER PRESTİJ GETİRİR (puan tablosu, hegemony.js): kazanan alır,
  // kaybeden verir. Beyaz barışta kimse kazanmaz. Net kazanç barış
  // kancalarına da gider (onPeace: kaybeden = net kazancı küçük olan).
  const gainA = (offer?.demands ?? []).length + (offer?.terms ?? []).length;
  const gainB = (offer?.concessions ?? []).length;
  {
    const award = (winner, loser, size) => {
      const prize = Math.min(20, 5 + size * 3);
      world.nations[winner].prestige = (world.nations[winner].prestige ?? 0) + prize;
      world.nations[loser].prestige = Math.max(0, (world.nations[loser].prestige ?? 0) - prize / 2);
    };
    if (gainA > gainB) award(a, b, gainA - gainB);
    else if (gainB > gainA) award(b, a, gainB - gainA);
  }
  // Egemenlik degisti: fiyatlar ulke toplamindan turedigi icin tablo bayat.
  invalidateWarCosts(world);
  // Anlaşma dışında kalan işgaller sahibine döner: barış cepheyi siler.
  const returned = [];
  for (const tile of world.tiles) {
    const controller = controllerOf(tile);
    if (controller === tile.owner) continue;
    if ((tile.owner === a && controller === b) || (tile.owner === b && controller === a)) {
      tile.controller = tile.owner;
      returned.push(tile);
    }
  }
  // İade haritaya da işlenmeli: tarama GPU dokusunda ve önbellekte yaşar,
  // kendiliğinden tazelenmez. Beyaz barışta başka bir geçersizleme olmadığı
  // için kurtulan topraklar taralı kalıyordu (ölçüldü: 3 sn sonra dokuda
  // hâlâ işgal bayrağı). Egemenlik değişmedi: etiket yerleşimi kirlenmesin.
  if (returned.length) game.renderer?.invalidateTiles(returned, false);
  // Baris bir SONUCTUR: kim ne aldi, ne odedi. Tek satirlik "terms imposed"
  // kor beta testcisine savasin nasil bittigini soylemiyordu.
  const player = game.turns.playerNation;
  if (a === player || b === player) {
    const other = world.nations[a === player ? b : a];
    const gained = (offer?.demands ?? []).length;
    const given = (offer?.concessions ?? []).length;
    const parts = [];
    if (a === player ? gained : given) parts.push(`${a === player ? gained : given} provinces annexed`);
    if (a === player ? given : gained) parts.push(`${a === player ? given : gained} provinces ceded`);
    for (const termId of offer?.terms ?? []) {
      const term = PEACE_TERMS[termId];
      if (term) parts.push(term.name.toLowerCase());
    }
    game.turns.addLog(`Peace signed with ${other?.name ?? 'a rival'}.`, {
      kind: 'PEACE',
      // Anahtar savasa ozel: anahtarsiz kart ture gore birlesiyor ve ikinci
      // baris ilkinin basligini tasiyordu.
      key: `peace-${other?.id ?? 'x'}`,
      tier: 2,
      title: `Peace with ${other?.name ?? 'a rival'}`,
      body: parts.length ? `${parts.join(' · ')}.` : 'A white peace: the borders stand as they are.',
    });
  }
  const signed = makePeace(game, a, b, { settle: false, logged: a === player || b === player });
  // BARIŞ KANCALARI en sonda: toprak, şartlar ve iadeler yerinde, ilişki
  // artık barış. Kayıt boşken (P8'e dek) hiçbir şey çağrılmaz.
  const hooks = peaceHooks();
  if (signed && hooks.length) {
    const event = {
      a, b, offer, gainA, gainB,
      loser: gainA > gainB ? b : gainB > gainA ? a : null,
      white: !(offer?.demands?.length || offer?.concessions?.length || offer?.terms?.length),
      turn: game.turns.turn,
    };
    // Kopya üzerinde: kanca kendini silerse sıra kaymasın.
    for (const hook of [...hooks]) hook(game, event);
  }
  return signed;
}

/**
 * BARIŞ KANCASI KAYDI (redesign D2, P1 dikişi). `fn(game, event)` her
 * `signPeace`in sonunda, kayıt sırasıyla, eşzamanlı çağrılır:
 *   event = { a, b, offer, gainA, gainB, loser (kimlik | null), white, turn }
 * Kaybeden, ödül kuralıyla aynı ölçüttür: net kazancı küçük olan taraf.
 * Yenilgi şoku (movements.defeatShock, P8) buradan kaydolur; peace.js onu
 * içe almaz — barış hareketlerden habersiz kalır, döngü kurulmaz (§3 #14).
 * Dönen fonksiyon kaydı siler.
 */
export function onPeace(fn) {
  if (typeof fn !== 'function') throw new TypeError('onPeace: fonksiyon gerekli');
  return addTo(peaceHooks(), fn);
}

/**
 * VASSALLIĞIN SONU (redesign D2, P1 dikişi): `overlordId`nin efendi olduğu
 * bütün VASSALIZE anlaşmaları düşer. Tükenmiş kaybedenin dominyonları kendi
 * yoluna gider (P8 yenilgi şoku çağırır). Serbest kalanların kimlikleri artan
 * sırayla döner (dünya listesi kimlik sırasındadır).
 */
export function endVassalage(world, overlordId) {
  const freed = [];
  for (const nation of world.nations) {
    if (!nation.treaties?.length) continue;
    const kept = nation.treaties.filter(
      (treaty) => !(treaty.type === 'VASSALIZE' && treaty.partner === overlordId),
    );
    if (kept.length === nation.treaties.length) continue;
    nation.treaties = kept;
    freed.push(nation.id);
  }
  return freed;
}

/** Savaş dengesi kaç haftada bir tazelenir (turn.js her hafta çağırır). */
export const WAR_BALANCE_WEEKS = 4;

/**
 * SAVAŞ DENGESİ ÖNBELLEĞİ (redesign D5, P1 dikişi). Dört haftada bir, her
 * savaşan ulus için düşmanlarına karşı en iyi ve en kötü warscore
 * `politics.warBalance = {best, worst}`a yazılır; savaşta olmayanın kaydı
 * silinir. turn.js siyasetten ÖNCE çağırır: irade ve yorgunluk (P5) bunu
 * okur, ama politics.js peace.js'i içe almaz (döngü olurdu).
 *
 * NEDEN ÖNBELLEK: warScore her kümeyi ve her birimi gezer; ulus × düşman ×
 * hafta okunsa savaş zirvesinde tur süresi şişerdi. Dört haftalık bayatlık
 * iradenin haftada 0.01-0.03'lük yaklaşımı yanında görünmez.
 * Kayda girer (politics bütün saklanır): yüklenen oyun ayrışmaz. Zar
 * çekmez, hiçbir şeyin sırasını değiştirmez, yalnız bu alanı yazar.
 */
export function updateWarBalance(world) {
  if ((world.turn ?? 0) % WAR_BALANCE_WEEKS !== 0) return false;
  for (const nation of world.nations) {
    const politics = nation.politics;
    if (!politics) continue;
    let best = -Infinity;
    let worst = Infinity;
    if (nation.alive) {
      for (const foe of world.nations) {
        if (foe === nation || !foe.alive || !atWar(world, nation.id, foe.id)) continue;
        const score = warScore(world, nation.id, foe.id);
        if (score > best) best = score;
        if (score < worst) worst = score;
      }
    }
    if (best > -Infinity) politics.warBalance = { best, worst };
    else if (politics.warBalance !== undefined) delete politics.warBalance;
  }
  return true;
}
